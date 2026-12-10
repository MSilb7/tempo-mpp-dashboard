import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compactNumber,axisTicks,periodLabel,sameYear} from '../public-site/chart-format.mjs';

test('compact amounts retain units and useful precision without floating point conversion',()=>{
  for(const [n,d,expected] of [['11200000000000',6,'$11.2M'],['999999000',6,'$1K'],['1120000000',6,'$1.1K'],['0',6,'$0'],['45852852',6,'$45.85'],['123',6,'$0.000123'],['1',18,'$1e-18'],['9007199254740993',0,'$9007.2T'],['-11200000000000',6,'−$11.2M']])
    assert.equal(compactNumber(n,d,{usd:true}),expected);
  assert.equal(compactNumber('1500'), '1.5K');
  assert.equal(compactNumber('25',null), '25');
});

test('nice amount ticks bracket the data, remain distinct, and small counts stay integer',()=>{
  assert.deepEqual(axisTicks(45852852n,{amount:true}),[0n,10000000n,20000000n,30000000n,40000000n,50000000n]);
  assert.deepEqual(axisTicks(3n),[0n,1n,2n,3n,4n]);
  for(const max of [0n,1n,3n,123456789n,10n**70n]) {
    const ticks=axisTicks(max,{amount:true});assert.ok(ticks.at(-1)>=max);assert.ok(ticks.length<=6);
    assert.equal(new Set(ticks.map(n=>compactNumber(n,18,{usd:true}))).size,ticks.length);
  }
});

test('calendar labels are cadence-specific and deterministic across timezones',()=>{
  assert.equal(periodLabel('2026-11-18','day'), 'Nov 18, 2026');
  assert.equal(periodLabel('2026-11-18','day',{includeYear:false}), 'Nov 18');
  assert.equal(periodLabel('2026-11-01','month',{includeYear:false}), 'Nov 2026');
  assert.equal(periodLabel('2026-11','month'), 'Nov 2026');
  assert.equal(periodLabel('2026-11-16','week'), 'Week of Nov 16, 2026');
  assert.equal(periodLabel('2026-11-18T00:01:00Z','minute',{includeYear:false}), 'Nov 18, 00:01 UTC');
  assert.equal(periodLabel('2026-11-18T23:00:00Z','hour'), 'Nov 18, 2026, 23:00 UTC');
  assert.equal(sameYear(['2026-12-31','2027-01-01']), false);
});
