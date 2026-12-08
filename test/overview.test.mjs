import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewDemo} from '../scripts/overview-demo.mjs';
import {overview,percentChange} from '../lib/dashboard-overview.mjs';
const data=overviewDemo();
const f={token:data.tokens[0].id,role:'customer_charge',tool:'all',from:'2026-02-02',to:'2026-03-01',cadence:'week'};
test('eight-week scenario has fixed independent totals, unioned addresses and conserving separate origins',()=>{
  const r=overview(data,f);
  assert.equal(r.amount,86000000n);assert.equal(r.payments.length,12);assert.equal(r.transactions,12);assert.equal(r.payers,6);
  assert.deepEqual(r.timeline.map(x=>x.amount),[17000000n,20000000n,23000000n,26000000n]);
  assert.equal(r.previous.amount,38000000n);assert.equal(percentChange(r.amount,r.previous.amount),'+126.3%');
  assert.deepEqual(Object.fromEntries(r.groups.map(g=>[g.origin+'|'+g.evidence,g.amount])),{
    'free_credit|operator-reported':34400000n,'paid_inferred|model-inferred':8600000n,
    'paid_reported|operator-reported':17200000n,'paid_reported|user-reported':21500000n,'unknown|unknown':4300000n});
  assert.equal(r.groups.reduce((s,g)=>s+g.amount,0n),r.amount);
  assert.equal(overview(data,{...f,from:'2026-01-05'}).amount,124000000n);
  assert.equal(overview(data,{...f,tool:'Search'}).amount,52000000n);
  assert.equal(overview(data,{...f,token:data.tokens[1].id}).amount,1000000n);
  assert.equal(overview(data,{...f,role:'provider_settlement'}).amount,26000000n);
});
test('date boundaries, empty selections and incomplete coverage never manufacture comparisons',()=>{
  assert.equal(overview(data,{...f,from:'2026-02-02',to:'2026-02-02'}).amount,10000000n);
  assert.equal(overview(data,{...f,from:'2026-03-02'}).amount,0n);
  assert.equal(overview(data,{...f,from:'2026-01-05'}).comparisonAvailable,false);
  for(const altered of [{...data,synthetic:false},{...data,scenario:undefined}]) {
    const r=overview(altered,{...f,cadence:'day'});
    assert.equal(r.comparisonAvailable,false);assert.equal(r.timeline.length,12);
  }
  assert.equal(overview(data,{...f,cadence:'day'}).timeline.length,28);
  assert.equal(percentChange(5n,0n),null);assert.equal(percentChange(900719925474099300n,900719925474099300n),'+0.0%');
});
