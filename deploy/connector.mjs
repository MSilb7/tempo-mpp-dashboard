// Produce a self-contained, credential-free Cloudflare connector invocation on stdout.
// Review the exact deployed predecessor before use. A different version fails closed.
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const [path,account,expected,action]=process.argv.slice(2);
if (!/^[a-f0-9]{32}$/.test(account)||!/^[a-f0-9-]{36}$/.test(expected)||!['check','promote'].includes(action))
  throw Error('Expected guarded bundle, account, pinned previous version and check|promote');
const candidate=JSON.parse(execFileSync(process.execPath,['deploy/check-production.mjs',path]));
const bundle=JSON.parse(readFileSync(path));
for (const [name,file] of Object.entries(bundle.files)) {
  if(name!=='/public-data.json') {
    const asset=readFileSync(name==='/style.css'?'overview.css':'public-site'+name);
    if (file.base64!==asset.toString('base64')) throw Error('Asset differs from release checkout');
  }
  if (file.hash!==createHash('sha256').update(file.base64+name.split('.').at(-1)).digest('hex').slice(0,32) ||
      file.size!==Buffer.from(file.base64,'base64').length) throw Error('Asset digest mismatch');
}
if(bundle.headers!==readFileSync('public-site/_headers','utf8')) throw Error('Headers changed');
const source=readFileSync('deploy/cloudflare-static.mjs','utf8').replace(/^import .*\n/,'').replace('export async function','async function');
const guard=readFileSync('deploy/graph-contract.mjs','utf8').replace('export function','function');
const compressed=gzipSync(JSON.stringify(bundle),{level:9}).toString('base64');
console.log(`async()=>{
${guard}
${source}
const data=Uint8Array.from(atob('${compressed}'),c=>c.charCodeAt(0));
const bundle=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
const route='/accounts/${account}/workers/scripts/tempo-mpp-observatory';
const versions=(await cloudflare.request({method:'GET',path:route+'/deployments'})).result.deployments[0].versions;
if (versions.length!==1||versions[0].version_id!=='${expected}'||versions[0].percentage!==100) throw Error('Predecessor changed');
if (Date.now()-Date.parse('${candidate.end}')>7200000) throw Error('Stale bundle');
const request=async args=>{
  if ('${action}'==='check') throw Error('dry check reached');
  const r=await cloudflare.request(args);
  if(!r.success) throw Error('Cloudflare request failed');
  return r;
};
const uploader=async (url,opts)=>{
  const path='/accounts/${account}/workers/assets/upload';
  if(url!=='https://api.cloudflare.com/client/v4'+path+'?base64=true') throw Error('Unexpected upload origin');
  const r=await request({method:'POST',path,query:{base64:true},headers:opts.headers,body:opts.body});
  return {ok:r.success,json:async()=>r};
};
try {return await deployStatic(request,uploader,'${account}','tempo-mpp-observatory',bundle);}
catch(e){if('${action}'==='check' && e.message==='dry check reached')return {ready:true,digest:'${candidate.digest}'};throw e;}
}`);
