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
  const attributed = data.schemaVersion === 2 && data.release === 'public-service-aggregates-v2';
  keys(data, ['schemaVersion','release','synthetic','generatedAt','coverage','tokens','windows', ...(attributed?['serviceAttribution']:[])]);
  require((attributed || data.release === 'public-chain-aggregates-v1' && data.schemaVersion === 1) &&
    typeof data.synthetic === 'boolean' && time(data.generatedAt));
  const services = new Set();
  if (attributed) {
    const a = data.serviceAttribution;
    keys(a, ['schemaVersion','method','evidence','confidence','historicalValidity','catalog','services']);
    require(a.schemaVersion===1 && a.method==='public-catalog-memo-v1' && a.evidence==='model-inferred' &&
      a.confidence==='unverified-memo' && a.historicalValidity==='unverified');
    keys(a.catalog, ['source','observedAt','snapshotSha256','maxAgeDays']);
    require(a.catalog.source==='https://mpp.dev/api/services' && time(a.catalog.observedAt) &&
      /^[0-9a-f]{64}$/.test(a.catalog.snapshotSha256) && a.catalog.maxAgeDays===7);
    const age=Date.parse(data.generatedAt)-Date.parse(a.catalog.observedAt);
    require(age>=0 && age<=7*86400000);
    const currentAge=Date.now()-Date.parse(a.catalog.observedAt);
    require(currentAge>=0 && currentAge<=7*86400000);
    require(Array.isArray(a.services) && a.services.length>0 && a.services.length<=5000);
    for(const service of a.services) {
      keys(service,['id','label','status']);
      require(/^service-[1-9][0-9]*$/.test(service.id) && !services.has(service.id));
      require(typeof service.label==='string' && service.label.length>0 && service.label.length<=300 &&
        !/[<>\u0000-\u001f\u007f]/.test(service.label));
      require(['resolved','shared_gateway','unknown'].includes(service.status));
      if(service.status==='unknown') require(service.label==='Unknown service');
      if(service.status==='shared_gateway') require(service.label.startsWith('Shared gateway: '));
      services.add(service.id);
    }
  }
  const breakdown = row => {
    require(Array.isArray(row.serviceBreakdown));
    const seen=new Set();let volume=0n,movements=0;
    const distinctSums=Object.fromEntries(counts.slice(1).map(k=>[k,0]));
    for(const group of row.serviceBreakdown) {
      keys(group,['service',...metrics]);totals(group);
      require(services.has(group.service) && !seen.has(group.service));seen.add(group.service);
      require(group.movements>0);
      for(const key of counts.slice(1)) {
        require(group[key]>0 && group[key]<=group.movements && group[key]<=row[key]);
        distinctSums[key]+=group[key];
      }
      volume+=BigInt(group.amountAtomic);movements+=group.movements;
    }
    require(volume===BigInt(row.amountAtomic) && movements===row.movements);
    for(const key of counts.slice(1)) require(row[key]<=distinctSums[key]);
  };
  const acquisition = attributed && Object.hasOwn(data.coverage, 'acquisition') ? data.coverage.acquisition : null;
  keys(data.coverage, ['start','end','completeForDays','acquiredFrom','acquiredThrough', ...(acquisition?['acquisition']:[])]);
  const acquisitionDays = new Map();
  if (acquisition) {
    const a=acquisition;
    keys(a,['schemaVersion','method','manifestSha256','updatedAt','sourceKind','tokenCount','fingerprintCount',
      'scope','selection','completeForDays','chainCompletenessVerified','candidateCountIsLowerBound','requestedDays','totals']);
    require(a.schemaVersion===1 && a.method==='bounded-memo-campaign-v1' && /^[0-9a-f]{64}$/.test(a.manifestSha256) &&
      time(a.updatedAt) && Date.parse(a.updatedAt)<=Date.parse(data.generatedAt) && Date.parse(a.updatedAt)<=Date.now() &&
      a.sourceKind==='anonymous-public-rpc' && a.scope==='memo-selected-receipts' &&
      a.selection==='MPP v1 server OR client fingerprint match; unauthenticated declarations, not project membership' &&
      a.completeForDays===false && a.chainCompletenessVerified===false && a.candidateCountIsLowerBound===true);
    for(const k of ['tokenCount','fingerprintCount']) require(Number.isSafeInteger(a[k]) && a[k]>0 && a[k]<=20);
    const fields=['windowsRequested','windowsQueried','windowsComplete','candidatesDiscovered','receiptsVerified','receiptsPending'];
    const sums=Object.fromEntries(fields.map(k=>[k,0]));
    require(Array.isArray(a.requestedDays) && a.requestedDays.length>0 && a.requestedDays.length<=31);
    for(const [i,d] of a.requestedDays.entries()) {
      keys(d,['date',...fields,'status']);require(day(d.date) && (i===0 || a.requestedDays[i-1].date<d.date));
      for(const k of fields) { require(Number.isSafeInteger(d[k]) && d[k]>=0);sums[k]+=d[k]; }
      require(d.windowsRequested>0 && d.windowsComplete<=d.windowsQueried && d.windowsQueried<=d.windowsRequested &&
        d.receiptsVerified<=d.candidatesDiscovered && d.receiptsPending===d.candidatesDiscovered-d.receiptsVerified);
      require(d.windowsQueried>0 || d.candidatesDiscovered===0);
      require(d.receiptsPending>=d.windowsQueried-d.windowsComplete);
      if(d.windowsComplete===d.windowsQueried) require(d.receiptsPending===0);
      if(d.windowsComplete===d.windowsRequested) require(d.receiptsPending===0);
      const status=d.windowsComplete===d.windowsRequested?'complete':d.windowsQueried===0?'pending':'partial';
      require(d.status===status);acquisitionDays.set(d.date,d);
    }
    keys(a.totals,fields);
    for(const k of fields) require(Number.isSafeInteger(a.totals[k]) && a.totals[k]===sums[k]);
    require(acquisitionDays.has(data.coverage.start) && acquisitionDays.has(data.coverage.end));
  }
  require(day(data.coverage.start) && day(data.coverage.end) && data.coverage.completeForDays === false);
  for (const key of ['acquiredFrom','acquiredThrough']) {
    require(data.coverage[key] === null || time(data.coverage[key]));
    if(attributed && data.coverage[key]!==null) require(Date.parse(data.coverage[key])<=Date.now() && Date.parse(data.coverage[key])<=Date.parse(data.generatedAt));
  }
  if(attributed && data.coverage.acquiredFrom!==null && data.coverage.acquiredThrough!==null)
    require(Date.parse(data.coverage.acquiredFrom)<=Date.parse(data.coverage.acquiredThrough));
  require(Array.isArray(data.tokens) && data.tokens.length > 0);
  if(acquisition) require(data.tokens.length<=acquisition.tokenCount);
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
      keys(cell, ['token', ...metrics, 'series', ...(attributed?['serviceBreakdown']:[])]); totals(cell);
      if(attributed) breakdown(cell);
      require(tokenIds.has(cell.token) && !cellTokens.has(cell.token)); cellTokens.add(cell.token);
      keys(cell.series, ['day','week','month']);
      for (const [cadence,rows] of Object.entries(cell.series)) {
        require(Array.isArray(rows));
        for (const row of rows) {
          keys(row, ['period', ...metrics, ...(attributed?['serviceBreakdown']:[])]);
          require(day(row.period));totals(row);if(attributed) breakdown(row);
          if(acquisition && cadence==='day') {
            require(acquisitionDays.has(row.period) && row.transactions<=acquisitionDays.get(row.period).receiptsVerified);
          }
        }
        if(attributed) {
          for(let i=0;i<rows.length;i++) {
            const row=rows[i],start=new Date(row.period+'T00:00:00Z'),end=new Date(start);
            require(row.movements>0 && (i===0 || rows[i-1].period<row.period));
            if(cadence==='week') { require(start.getUTCDay()===1);end.setUTCDate(end.getUTCDate()+6); }
            if(cadence==='month') { require(start.getUTCDate()===1);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0); }
            require(row.period<=window.end && end.toISOString().slice(0,10)>=window.start);
          }
          const distinctBounds=(whole,parts)=>{
            for(const key of counts.slice(1)) {
              require(parts.every(p=>p[key]<=whole[key]));
              require(BigInt(whole[key])<=parts.reduce((n,p)=>n+BigInt(p[key]),0n));
            }
          };
          distinctBounds(cell,rows);
          require(rows.reduce((n,r)=>n+BigInt(r.amountAtomic),0n)===BigInt(cell.amountAtomic));
          require(rows.reduce((n,r)=>n+r.movements,0)===cell.movements);
          for(const group of cell.serviceBreakdown) {
            const parts=rows.flatMap(r=>r.serviceBreakdown.filter(g=>g.service===group.service));
            distinctBounds(group,parts);
            require(parts.reduce((n,g)=>n+BigInt(g.amountAtomic),0n)===BigInt(group.amountAtomic));
            require(parts.reduce((n,g)=>n+g.movements,0)===group.movements);
          }
          require(rows.every(r=>r.serviceBreakdown.every(g=>cell.serviceBreakdown.some(c=>c.service===g.service))));
        }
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
