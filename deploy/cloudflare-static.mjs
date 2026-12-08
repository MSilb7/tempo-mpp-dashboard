// Connector-friendly direct-upload implementation. No credentials are persisted
// or returned; API authentication stays with the caller's connected account.
export async function deployStatic(request, fetcher, accountId, script, bundle) {
  if (!/^[a-z0-9-]+$/.test(script)) throw new Error('Invalid site name');
  const expected = ['/index.html', '/app.js', '/style.css', '/404.html', '/robots.txt', '/public-data.json'];
  if (JSON.stringify(Object.keys(bundle.files).sort()) !== JSON.stringify(expected.sort())) throw new Error('Unexpected asset paths');
  const data = JSON.parse(atob(bundle.files['/public-data.json'].base64));
  if (data.release !== 'public-chain-aggregates-v1' || data.schemaVersion !== 1 ||
      Object.keys(data).some(k => !['schemaVersion','release','synthetic','generatedAt','coverage','tokens','windows'].includes(k))) {
    throw new Error('Only the public aggregate contract may be deployed');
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
