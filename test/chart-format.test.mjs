import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compactNumber,axisTicks,periodLabel,sameYear,exactNumber,exactAmount,dateLabel,timestampLabel,shareLabel} from '../public-site/chart-format.mjs';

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

test('exact table and counter values preserve all integer and decimal precision',()=>{
  assert.equal(exactNumber('9007199254740993'), '9,007,199,254,740,993');
  assert.equal(exactNumber('9007199254740993',6), '9,007,199,254.740993');
  assert.equal(exactNumber('-1234567890',6), '−1,234.56789');
  assert.equal(exactNumber('1',18), '0.000000000000000001');
  assert.equal(exactNumber(0), '0');
  assert.equal(exactNumber(null), 'Unavailable');
  assert.throws(()=>exactNumber(Number.MAX_SAFE_INTEGER+1),RangeError);
  assert.throws(()=>exactNumber(1,-1),RangeError);
  assert.equal(exactAmount('12340000',{decimals:6,symbol:'USDC.e'}),'12.34 USDC.e');
  assert.equal(exactAmount('1234567',{}),'1,234,567 atomic units');
  assert.equal(exactAmount(null,{decimals:6}),'Unavailable');
});
test('detail dates retain UTC, year and subsecond precision without local-time shifts',()=>{
  assert.equal(dateLabel('2026-12-31'),'Dec 31, 2026');
  assert.equal(dateLabel('2027-01-01'),'Jan 1, 2027');
  assert.equal(dateLabel(null),'Unavailable');
  assert.equal(timestampLabel('2026-12-31T00:01:02.123456+00:00'),'Dec 31, 2026, 00:01:02.123456 UTC');
  assert.equal(timestampLabel('2027-01-01T00:00:00Z'),'Jan 1, 2027, 00:00:00 UTC');
  assert.equal(timestampLabel(null),'Unavailable');
});
test('share labels distinguish zero, tiny positive and unavailable denominators',()=>{
  assert.equal(shareLabel(0n,1000n),'0.0%');
  assert.equal(shareLabel(1n,10000n),'<0.1%');
  assert.equal(shareLabel(1n,3n),'33.3%');
  assert.equal(shareLabel(0n,0n),'Unavailable');
});

test('USD summaries round display only, compact large values and preserve tiny activity',async()=>{
  const {summaryUsd}=await import('../public-site/chart-format.mjs');
  assert.equal(summaryUsd('20544080',6),'$20.54');
  assert.equal(summaryUsd('20000000',6),'$20.00');
  assert.equal(summaryUsd('0',6),'$0.00');
  assert.equal(summaryUsd('1',6),'<$0.01');
  assert.equal(summaryUsd('999999999',6),'$1K');
  assert.equal(summaryUsd('11200000000000',6),'$11.2M');
  assert.equal(summaryUsd('-20544080',6),'−$20.54');
});
