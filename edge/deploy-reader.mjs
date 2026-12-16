// Generate a connector call without credentials. Use the approved bundle from the merged tree.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const [path,account,expected]=process.argv.slice(2);
if(!/^[0-9a-f]{32}$/.test(account)||!/^[0-9a-f-]{36}$/.test(expected))throw Error('Account and predecessor required');
const checked=JSON.parse(execFileSync(process.execPath,['deploy/check-production.mjs',path]));
const bundle=JSON.parse(readFileSync(path));
const manifest={};
for(const [key,file] of Object.entries(bundle.files)){
  if(key==='/public-data.json')continue;
  const bytes=readFileSync(key==='/style.css'?'overview.css':'public-site'+key);
  const hash=createHash('sha256').update(file.base64+key.split('.').at(-1)).digest('hex').slice(0,32);
  if(file.base64!==bytes.toString('base64')||hash!==file.hash||file.size!==bytes.length)throw Error('Asset changed');
  manifest[key]={size:file.size,hash};
}
if(Object.keys(manifest).length!==7||readFileSync('public-site/_headers','utf8')!==bundle.headers)throw Error('Asset set');
delete bundle.files['/public-data.json'];
const reader=execFileSync(process.execPath,['edge/build-reader.mjs'],{encoding:'utf8'});
console.log(`async()=>{
 const account='/accounts/${account}',path=account+'/workers/scripts/tempo-mpp-observatory';
 const verify=async()=>{
   const versions=(await cloudflare.request({method:'GET',path:path+'/deployments'})).result.deployments[0].versions;
   if(versions.length!==1||versions[0].version_id!=='${expected}'||versions[0].percentage!==100)throw Error('Predecessor changed');
   const value=await cloudflare.request({method:'GET',path:account+'/r2/buckets/tempo-usage-hourly-v1/objects/current.json'});
   const p=typeof value==='string'?JSON.parse(value):value;
   if(p.key!=='releases/${checked.digest}.gz'||p.history?.end!==p.end||p.end!==Date.parse('${checked.end}')||Date.now()-p.end>7200000)
     throw Error('Expired, incomplete or changed index');
 };
 await verify();
 const files=${JSON.stringify(bundle.files)};
 const session=(await cloudflare.request({method:'POST',path:path+'/assets-upload-session',body:{manifest:${JSON.stringify(manifest)}}})).result;
 let jwt=session.buckets.length?null:session.jwt;
 for(const bucket of session.buckets){
   const body=new FormData();
   for(const hash of bucket){
     const file=Object.values(files).find(f=>f.hash===hash);
     if(!file)throw Error('Unknown asset');
     body.append(hash,new Blob([file.base64],{type:file.type}),hash);
   }
   const r=await cloudflare.request({method:'POST',path:account+'/workers/assets/upload',query:{base64:true},headers:{Authorization:'Bearer '+session.jwt},body});
   if(!r.success)throw Error('Asset staging failed');
   if(r.result?.jwt)jwt=r.result.jwt;
 }
 if(!jwt)throw Error('Incomplete upload');
 const metadata={main_module:'main.mjs',compatibility_date:'2026-12-01',assets:{jwt,config:{_headers:${JSON.stringify(bundle.headers)},html_handling:'auto-trailing-slash',not_found_handling:'404-page'}},bindings:[{type:'assets',name:'ASSETS'},{type:'r2_bucket',name:'ARCHIVE',bucket_name:'tempo-usage-hourly-v1'}],limits:{cpu_ms:75}};
 const body=new FormData();
 body.append('metadata',new Blob([JSON.stringify(metadata)],{type:'application/json'}));
 body.append('main.mjs',new Blob([${JSON.stringify(reader)}],{type:'application/javascript+module'}),'main.mjs');
 await verify();
 const r=await cloudflare.request({method:'PUT',path,body});
 return {success:r.success,version:r.result?.deployment_id,assets:r.result?.has_assets};
}`);
