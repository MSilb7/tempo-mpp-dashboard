import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {select, formatAmount, period} from '../lib/dashboard-model.mjs';
const data=JSON.parse(readFileSync(new URL('../data/dashboard-demo.json',import.meta.url)));
const base={token:data.tokens[0].id,role:'customer_charge',tool:'all',from:'',to:'',cadence:'week'};
test('mixed sources stay separate; split funding does not multiply counts',()=>{
  const r=select(data,base);
  assert.equal(r.amount,9500000n); assert.equal(r.payments.length,2); assert.equal(r.transactions,2); assert.equal(r.payers,1);
  assert.deepEqual(Object.fromEntries(r.groups.map(g=>[g.origin+'|'+g.evidence,g.amount])),{
    'free_credit|operator-reported':5000000n,'paid_inferred|model-inferred':500000n,
    'paid_reported|operator-reported':1000000n,'paid_reported|user-reported':3000000n});
  assert.equal(r.groups.reduce((n,g)=>n+g.ids.size,0),4);
  assert.equal(select(data,{...base,from:'2026-01-08'}).amount,1000000n);
  assert.equal(select(data,{...base,tool:'synthetic_parallel'}).payments.length,0);
  assert.equal(select(data,{...base,role:'provider_settlement'}).amount,2000000n);
});
test('large atomic amounts and token isolation do not round or pool',()=>{
  assert.equal(formatAmount('9007199254740993',{decimals:6,symbol:'T'}),'9,007,199,254.740993 T');
  assert.equal(formatAmount('9007199254740993',{}),'9,007,199,254,740,993 atomic units');
  const mixed=structuredClone(data); mixed.payments.push({...data.payments[0],id:'other-token',token:'other',amount:'99999999999999999999'});
  assert.equal(select(mixed,base).amount,9500000n);
  mixed.payments.push({...data.payments[0],id:'another-leg'});
  const r=select(mixed,{...base,role:'all'});
  assert.equal(r.transactions,4); assert.equal(r.payments.length,5);
});
test('calendar buckets use UTC and missing periods are not zero-filled',()=>{
  assert.equal(period('2026-01-01','week'),'2025-12-29');
  assert.equal(period('2026-01-05','week'),'2026-01-05');
  assert.equal(period('2026-01-05','month'),'2026-01');
  assert.equal(select(data,{...base,cadence:'day'}).timeline.length,2);
  assert.equal(data.synthetic,true);
});
