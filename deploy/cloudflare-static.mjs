// Connector-friendly direct-upload implementation. No credentials are persisted
// or returned; API authentication stays with the caller's connected account.
export async function deployStatic(request, fetcher, accountId, script, bundle) {
  if (!/^[a-z0-9-]+$/.test(script)) throw new Error('Invalid site name');
  const expected = ['/index.html', '/app.js', '/style.css', '/404.html', '/robots.txt', '/public-data.json'];
  if (JSON.stringify(Object.keys(bundle.files).sort()) !== JSON.stringify(expected.sort())) throw new Error('Unexpected asset paths');
  // Check every nested object before starting an upload. The exporter is the
  // source of truth; this independent guard prevents accidental schema leakage.
  const fail = () => { throw new Error('Only the public aggregate contract may be deployed'); };
  const require = condition => { if (!condition) fail(); };
  const keys = (value, names) => require(value !== null && typeof value === 'object' &&
    !Array.isArray(value) && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...names].sort()));
  const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const time = value => typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
  const counts = ['movements','transactions','payerAddresses','recipientAddresses'];
  const metrics = ['amountAtomic', ...counts];
  const totals = row => {
    require(typeof row.amountAtomic === 'string' && /^(0|[1-9]\d*)$/.test(row.amountAtomic));
    for (const key of counts) require(Number.isSafeInteger(row[key]) && row[key] >= 0);
  };
  const data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(
    Uint8Array.from(atob(bundle.files['/public-data.json'].base64), c => c.charCodeAt(0))));
  keys(data, ['schemaVersion','release','synthetic','generatedAt','coverage','tokens','windows']);
  require(data.release === 'public-chain-aggregates-v1' && data.schemaVersion === 1 &&
    typeof data.synthetic === 'boolean' && time(data.generatedAt));
  keys(data.coverage, ['start','end','completeForDays','acquiredFrom','acquiredThrough']);
  require(day(data.coverage.start) && day(data.coverage.end) && data.coverage.completeForDays === false);
  for (const key of ['acquiredFrom','acquiredThrough']) require(data.coverage[key] === null || time(data.coverage[key]));
  require(Array.isArray(data.tokens) && data.tokens.length > 0);
  const tokenIds = new Set();
  for (const token of data.tokens) {
    keys(token, ['id','symbol','decimals']);
    require(typeof token.id === 'string' && /^token-[1-9]\d*$/.test(token.id) && !tokenIds.has(token.id));
    require(token.symbol === null || (typeof token.symbol === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(token.symbol)));
    require(token.decimals === null || (Number.isInteger(token.decimals) && token.decimals >= 0 && token.decimals <= 255));
    tokenIds.add(token.id);
  }
  require(Array.isArray(data.windows) && data.windows.length > 0 && data.windows.length <= 1500);
  const windowIds = new Set();
  for (const window of data.windows) {
    keys(window, ['id','start','end','label','cells']);
    require(day(window.start) && day(window.end) && window.start <= window.end && !windowIds.has(window.id));
    const cadence = ['day','week','month'].find(c => window.id === `${c}:${window.start}`);
    require(window.id === 'all' || cadence);
    require(window.label === (window.id === 'all' ? 'All observed dates' :
      `${cadence[0].toUpperCase()}${cadence.slice(1)}: ${window.start} through ${window.end}`));
    windowIds.add(window.id);
    require(Array.isArray(window.cells) && window.cells.length === tokenIds.size);
    const cellTokens = new Set();
    for (const cell of window.cells) {
      keys(cell, ['token', ...metrics, 'series']); totals(cell);
      require(tokenIds.has(cell.token) && !cellTokens.has(cell.token)); cellTokens.add(cell.token);
      keys(cell.series, ['day','week','month']);
      for (const rows of Object.values(cell.series)) {
        require(Array.isArray(rows));
        for (const row of rows) { keys(row, ['period', ...metrics]); require(day(row.period)); totals(row); }
      }
    }
  }
  const manifest = Object.fromEntries(Object.entries(bundle.files).map(([path, file]) => [path, {hash:file.hash, size:file.size}]));
  const session = await request({method:'POST', path:`/accounts/${accountId}/workers/scripts/${script}/assets-upload-session`, body:{manifest}});
  const upload = session.result;
  let completion = upload.buckets.length ? null : upload.jwt;
  for (const bucket of upload.buckets) {
    const form = new FormData();
    for (const hash of bucket) {
      const file = Object.values(bundle.files).find(f => f.hash === hash);
      if (!file) throw new Error('Unrecognized requested asset');
      form.append(hash, new Blob([file.base64], {type:file.type}), hash);
    }
    const response = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/assets/upload?base64=true`, {
      method:'POST', headers:{Authorization:`Bearer ${upload.jwt}`}, body:form,
    });
    if (!response.ok) throw new Error(`Asset upload failed (${response.status})`);
    const result = await response.json();
    if (!result.success) throw new Error('Asset upload rejected');
    if (result.result?.jwt) completion = result.result.jwt;
  }
  if (!completion) throw new Error('Incomplete asset upload');
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({
    compatibility_date:'2026-12-08',
    assets:{jwt:completion, config:{_headers:bundle.headers, html_handling:'auto-trailing-slash', not_found_handling:'404-page'}},
  })], {type:'application/json'}));
  const deployed = await request({method:'PUT', path:`/accounts/${accountId}/workers/scripts/${script}`, body:form});
  await request({method:'POST', path:`/accounts/${accountId}/workers/scripts/${script}/subdomain`, body:{enabled:true, previews_enabled:false}});
  return {success:deployed.success, script, hasAssets:deployed.result?.has_assets, deploymentId:deployed.result?.deployment_id};
}
