import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverWallet } from '../lib/wallet-discovery.mjs';
import { hash, token, payer } from './fixtures.mjs';
const options = { chainId: '4217', wallet: payer, tokens: [token], fromBlock: 10, toBlock: 20, maxPages: 1 };
const row = (address, field) => ({ [field]: payer, blockNumber: 15, sourceToken: { address }, transactionHash: hash(1) });
test('unknown token cannot introduce a receipt; both directions retain truncation', async () => {
  let calls = 0;
  const result = await discoverWallet(options, { pause: async () => {}, fetchImpl: async url => {
    const direction = url.searchParams.has('sender') ? 'sender' : 'recipient'; calls++;
    return new Response(JSON.stringify({ data: [row(token, direction), { ...row('0x20c0' + 'f'.repeat(36), direction), transactionHash: hash(2) }], nextCursor: 'more' }));
  } });
  assert.equal(calls, 2);
  assert.deepEqual(result.selections[0].transactionHashes, [hash(1)]);
  assert.equal(result.excludedTokens[0].apiRows, 2);
  assert.ok(result.windows.every(w => w.budgetExhausted && !w.paginationExhausted));
  assert.equal(result.completeForBlockRange, false);
});
test('wrong address/window and paid endpoints fail closed', async () => {
  for (const response of [new Response('', { status: 402 }), new Response(JSON.stringify({ data: [{ ...row(token, 'sender'), blockNumber: 21 }], nextCursor: null }))]) {
    await assert.rejects(discoverWallet(options, { fetchImpl: async () => response, pause: async () => {} }));
  }
});
test('empty exhausted history remains incomplete provider coverage', async () => {
  const result = await discoverWallet(options, { fetchImpl: async () => new Response(JSON.stringify({ data: [], nextCursor: null })), pause: async () => {} });
  assert.deepEqual(result.selections, []);
  assert.ok(result.windows.every(w => w.paginationExhausted));
  assert.equal(result.completeForBlockRange, false);
});
test('resume keeps pinned bounds and cursor without rescanning completed directions', async () => {
  let calls = 0;
  const result = await discoverWallet({ ...options, directions: ['recipient'], cursors: { recipient: 'resume-here' } }, {
    pause: async () => {}, fetchImpl: async url => {
      calls++; assert.equal(url.searchParams.get('cursor'), 'resume-here');
      assert.equal(url.searchParams.get('blockNumber.to'), '20');
      assert.equal(url.searchParams.get('recipient'), payer);
      return new Response(JSON.stringify({ data: [row(token, 'recipient')], nextCursor: null }));
    }
  });
  assert.equal(calls, 1); assert.equal(result.resumeRequest, null);
  assert.equal(result.windows[0].initialCursor, 'resume-here');
});
