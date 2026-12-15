import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignFixture } from './memo-campaign-fixtures.mjs';
import { ingest } from '../lib/ingest.mjs';
import { freeRpc, ordered, reserve, initialPace, speedUp, slowDown, Congestion } from '../lib/free-rpc.mjs';

test('batch order is irrelevant but every id must resolve exactly once', () => {
  const calls = [{id:1},{id:2}];
  const a = {id:1,jsonrpc:'2.0',result:0};
  const b = {...a,id:2,result:1};
  assert.deepEqual(ordered([b,a],calls),[0,1]);
  for (const body of [[a],[a,a],[b,{...a,error:{}}],[a,{...b,id:'2'}],{}])
    assert.throws(() => ordered(body,calls));
});

test('precharged rolling budget survives restart and includes failed attempts', () => {
  const ledger = JSON.parse(JSON.stringify(reserve([],139500,40000,1)));
  assert.equal(reserve(ledger,1,1,3600000),null);
  assert.equal(reserve(ledger,501,0,2),null);
  assert.throws(() => reserve(ledger,1,1,0));
  assert.equal(reserve(ledger,1,1,3600001).length,1);
});

test('batched broad evidence matches serial acquisition and detects reorg', async () => {
  const {rpc,receipts} = campaignFixture({days:1,receiptsPerDay:4,blocksPerDay:2});
  const selection = {chainId:'4217',tokens:'all-native',transactionHashes:[...receipts.keys()]};
  const serial = await ingest(selection,rpc,{synthetic:true});
  let reorder = false;
  const stats = {rpc:0,http:0,reserved:30};
  const client = freeRpc(stats,25,async (url, init) => {
    assert.equal(url,'https://rpc.tempo.xyz');
    assert.equal(init.redirect,'error');
    const requests = JSON.parse(init.body);
    const body = await Promise.all(requests.map(async ({id,method,params}) => {
      const result = await rpc(method,params);
      if (reorder && requests.length === 3) result.hash = '0x' + 'ff'.repeat(32);
      return {jsonrpc:'2.0',id,result};
    }));
    return Response.json(body.reverse());
  });
  const batched = await ingest(selection,client,{synthetic:true});
  assert.deepEqual({...batched,acquiredAt:serial.acquiredAt},serial);
  assert.deepEqual(stats,{rpc:11,http:5,reserved:30});
  reorder = true;
  await assert.rejects(ingest(selection,client,{synthetic:true}), /Canonical block changed/);
});

test('payment challenges, throttling and unapproved methods never trigger a fallback', async () => {
  for (const status of [402,429]) {
    const stats = {rpc:0,http:0,reserved:1};
    const client = freeRpc(stats,25,async () => new Response(null,{status}));
    await assert.rejects(client('eth_chainId',[]), new RegExp('HTTP '+status));
    await assert.rejects(client('eth_sendTransaction',[]),/Unsupported/);
    await assert.rejects(client('eth_chainId',[]),/Reservation/);
  }
});

test('clean passes ramp gradually and idle runs never raise throughput', () => {
  const middle = speedUp(initialPace,1000);
  assert.deepEqual([middle.groupLimit,middle.delayMs],[2000,150]);
  const fast = speedUp(middle,2000);
  assert.deepEqual([fast.groupLimit,fast.delayMs],[4000,112]);
  assert.equal(speedUp(fast,0),fast);
  assert.equal(speedUp(fast,4000).delayMs,100);
  assert.equal(speedUp(fast,4000).groupLimit,4000);
});

test('throttling halves throughput, honors both Retry-After forms and survives restart', async () => {
  const now = Date.parse('2026-12-14T20:00:00Z');
  for (const header of ['7200',new Date(now+7200000).toUTCString()]) {
    const stats = {http:0,rpc:0,reserved:1};
    const rpc = freeRpc(stats,25,async () => new Response(null,{status:429,headers:{'Retry-After':header}}));
    await assert.rejects(rpc('eth_chainId',[]), error => {
      assert.ok(error instanceof Congestion);
      const pace = JSON.parse(JSON.stringify(slowDown(initialPace,error,now,0)));
      assert.equal(pace.resumeAt,now+7200000);
      assert.equal(pace.groupLimit,500);
      assert.equal(pace.delayMs,400);
      const next = slowDown(pace,new Congestion('HTTP 503'),pace.resumeAt,0);
      assert.equal(next.resumeAt-pace.resumeAt,600000);
      return true;
    });
    assert.equal(stats.http,1);
  }
});

test('JSON-RPC limits stop the whole batch and payment challenges stay hard stops', () => {
  for (const error of [{code:-32005},{code:429},{message:'Too many requests'}]) {
    assert.throws(()=>ordered([{id:1,error}],[{id:1}]),Congestion);
    assert.throws(()=>ordered({error},[{id:1}]),Congestion);
  }
  assert.throws(()=>ordered({error:{code:402}},[{id:1}]),/HTTP 402/);
});
