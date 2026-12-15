import {readFileSync} from 'node:fs';
import {classify,fact,project} from './project.mjs';
import assert from 'node:assert/strict';
const {hours,data}=JSON.parse(readFileSync(0));
const policy=JSON.parse(readFileSync(process.argv[2]));
let records=0,matched=0;
for(const hour of hours){
  hour.observed=data.coverage.acquiredThrough;
  hour.rows=[];
  for(const [t,expected] of hour.records){
    records++;
    const p=fact(t);
    assert.equal(classify(t),expected[0]);
    assert.equal(p?.id??null,expected[1]);
    if(!p)continue;
    const token=policy.tokens[p.token];
    const client=p.fp?policy.clients[p.fp]?.key??'unknown':'missing';
    const server=policy.servers[p.server]?.key??'unknown';
    const usd=token?.usdPeg==='1'?String(BigInt(p.amount)*10n**BigInt(6-token.decimals)):null;
    assert.deepEqual([client,server,usd,'4217:'+p.token,p.amount],expected.slice(2));
    hour.rows.push(p);matched++;
  }
}
const actual=project(hours,policy,data.coverage.acquisition.manifestSha256,true);
// Acquisition observation times and release time are independent of the payment model.
actual.generatedAt=data.generatedAt;
actual.synthetic=data.synthetic; // Test fixtures are private and never promoted.
actual.coverage.acquiredFrom=data.coverage.acquiredFrom;
function compare(a,b,path){
  if(typeof a==='number'&&typeof b==='number'&&!Number.isInteger(b)&&Math.abs(a-b)<1e-12)return;
  if(a===b)return;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')throw Error('Mismatch at '+path);
  assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path);
  for(const k in a)compare(a[k],b[k],path+'.'+k);
}
compare(actual,data,'release');
console.log({hours:hours.length,records,matched,allPublicCells:true});
