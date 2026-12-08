import test from 'node:test';
import assert from 'node:assert/strict';
import {deployStatic} from '../deploy/cloudflare-static.mjs';

function bundle() {
  const files = Object.fromEntries(['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'].map((path,i) => [path,{
    hash:String(i).repeat(32), size:1, type:'text/plain', base64:btoa(path === '/public-data.json' ? JSON.stringify({schemaVersion:1,release:'public-chain-aggregates-v1'}) : 'x'),
  }]));
  return {files, headers:'/*\n  X-Robots-Tag: noindex'};
}

test('static deployment uses upload JWT only at the upload endpoint and returns no credentials', async () => {
  const calls = [];
  const request = async call => {
    calls.push(call);
    if (call.path.endsWith('assets-upload-session')) return {result:{jwt:'UPLOAD_SECRET',buckets:[['0'.repeat(32)]]}};
    if (call.method === 'PUT') {
      const metadata = JSON.parse(await call.body.get('metadata').text());
      assert.equal(metadata.assets.jwt, 'COMPLETE_SECRET');
      assert.equal(metadata.main_module, undefined);
      assert.equal(metadata.bindings, undefined);
      assert.equal(metadata.assets.config.not_found_handling, '404-page');
      return {success:true,result:{has_assets:true,deployment_id:'version'}};
    }
    assert.deepEqual(call.body,{enabled:true,previews_enabled:false});
    return {success:true};
  };
  const fetcher = async (url, options) => {
    assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/ACCOUNT/workers/assets/upload?base64=true');
    assert.equal(options.headers.Authorization,'Bearer UPLOAD_SECRET');
    assert.equal(await options.body.get('0'.repeat(32)).text(), btoa('x'));
    return {ok:true,json:async()=>({success:true,result:{jwt:'COMPLETE_SECRET'}})};
  };
  const result = await deployStatic(request,fetcher,'ACCOUNT','synthetic-site',bundle());
  assert.equal(result.success,true);
  assert.equal(calls.length,3);
  assert.ok(!JSON.stringify(result).includes('SECRET'));
});

test('failed asset upload cannot publish a new version', async () => {
  let calls=0;
  const request=async()=>{calls++;return {result:{jwt:'secret',buckets:[['0'.repeat(32)]]}};};
  await assert.rejects(deployStatic(request,async()=>({ok:false,status:500}),'ACCOUNT','synthetic-site',bundle()),/upload failed/);
  assert.equal(calls,1);
});

test('deployment rejects extra paths and private-preview payloads before any request', async () => {
  const request=async()=>assert.fail('Must not contact Cloudflare');
  const extra=bundle(); extra.files['/.env']=extra.files['/app.js'];
  await assert.rejects(deployStatic(request,request,'ACCOUNT','synthetic-site',extra),/Unexpected asset/);
  const privateData=bundle();privateData.files['/public-data.json'].base64=btoa(JSON.stringify({schemaVersion:1,synthetic:false,payments:[]}));
  await assert.rejects(deployStatic(request,request,'ACCOUNT','synthetic-site',privateData),/public aggregate contract/);
});
