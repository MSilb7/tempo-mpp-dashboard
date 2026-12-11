import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReceipt} from '../lib/tempo.mjs';
import {fixture, token} from './fixtures.mjs';

// Invented receipt counterexample: attribution belongs to each movement, even
// when a sender batches several clients/servers through one shared recipient.
test('one transaction preserves more than ten independently attributed payments', () => {
  const f=fixture(); const logs=[];
  for(let i=0;i<12;i++) {
    const transfer=f.log(i*2,false,BigInt(i+1));
    const memo=f.log(i*2+1,true,BigInt(i+1));
    const server=(10+i%3).toString(16).padStart(2,'0').repeat(10);
    const client=(20+i%2).toString(16).padStart(2,'0').repeat(10);
    memo.topics[3]='0xef1ed71201'+server+client+(i+1).toString(16).padStart(14,'0');
    logs.push(transfer,memo);
  }
  // A separate untagged transfer must not inherit its siblings' attribution.
  logs.push(f.log(24,false,99n));
  const rows=normalizeReceipt({...f.receipt,logs}, {chainId:'4217',tokens:[token],block:f.block,synthetic:true});
  const payments=rows.filter(r=>r.attribution.status==='mpp-v1');
  assert.equal(rows.length,13);
  assert.equal(payments.length,12);
  assert.equal(new Set(payments.map(r=>r.transactionHash)).size,1);
  assert.equal(new Set(payments.map(r=>r.recipient)).size,1);
  assert.equal(new Set(payments.map(r=>r.attribution.clientFingerprint)).size,2);
  assert.equal(new Set(payments.map(r=>r.attribution.serverFingerprint)).size,3);
  assert.equal(payments.reduce((n,r)=>n+BigInt(r.amountAtomic),0n),78n);
  assert.equal(new Set(payments.map(r=>r.id)).size,12);
  for(let i=0;i<12;i++) {
    assert.equal(payments[i].amountAtomic,String(i+1));
    assert.equal(payments[i].attribution.serverFingerprint,'0x'+(10+i%3).toString(16).padStart(2,'0').repeat(10));
    assert.equal(payments[i].attribution.clientFingerprint,'0x'+(20+i%2).toString(16).padStart(2,'0').repeat(10));
    assert.deepEqual(payments[i].evidenceLogIndexes,[String(i*2),String(i*2+1)]);
  }
  assert.equal(rows.at(-1).attribution.status,'absent');
  assert.equal(rows.at(-1).attribution.clientFingerprint,undefined);
});
