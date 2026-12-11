// Entirely invented chain evidence. No network, real wallets, jobs or payment records.
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { hash, token, payer, recipient, memo } from './fixtures.mjs';
import { TRANSFER, TRANSFER_WITH_MEMO } from '../lib/tempo.mjs';
import {initializeCampaignAuthority,runGuardedCampaign} from '../lib/campaign-authority.mjs';
import { runMemoCampaign } from '../lib/memo-campaign.mjs';
const q = n => '0x' + BigInt(n).toString(16);
export function campaignFixture({ days = 3, offsetDays = 0, receiptsPerDay = 2, blocksPerDay = 1, runCaps, campaignCaps, batchSize = 2 } = {}) {
  const start = Date.parse('2026-01-01T00:00:00Z') / 1000 + offsetDays * 86400;
  const blocks = new Map(); const receipts = new Map(); const calls = [];
  for (let offset = -1; offset <= days * blocksPerDay; offset++) {
    const height = 1001 + offsetDays * blocksPerDay + offset;
    const timestamp = offset < 0 ? start - 1 : start + Math.floor(offset / blocksPerDay) * 86400 + Math.floor((offset % blocksPerDay) * 86400 / blocksPerDay);
    blocks.set(q(height), { number: q(height), hash: hash(height), timestamp: q(timestamp), transactions: [] });
  }
  const segments = [];
  for (let day = 0; day < days; day++) {
    const startUtc = new Date((start + day * 86400) * 1000).toISOString().replace('.000Z', 'Z');
    const endUtc = new Date((start + (day + 1) * 86400) * 1000).toISOString().replace('.000Z', 'Z');
    const fromBlock = 1001 + (offsetDays + day) * blocksPerDay;
    segments.push({ id: startUtc.slice(0,10), startUtc, endUtc, fromBlock, toBlock: fromBlock + blocksPerDay - 1 });
    for (let n = 0; n < receiptsPerDay; n++) {
      const block = blocks.get(q(fromBlock + n % blocksPerDay)); const tx = hash(100000 + (offsetDays + day) * 10000 + n);
      block.transactions.push(tx);
      const log = isMemo => ({ address: token, blockHash: block.hash, blockNumber: block.number, transactionHash: tx,
        logIndex: q(n * 2 + (isMemo ? 1 : 0)), removed: false,
        topics: [isMemo ? TRANSFER_WITH_MEMO : TRANSFER, '0x' + '0'.repeat(24) + payer.slice(2),
          '0x' + '0'.repeat(24) + recipient.slice(2), ...(isMemo ? [memo] : [])], data: hash(1000000 + (offsetDays + day) * 1000 + n) });
      receipts.set(tx, { transactionHash: tx, blockHash: block.hash, blockNumber: block.number, status: '0x1', logs: [log(false), log(true)] });
    }
  }
  const config = { chainId: '4217', tokens: [token], fingerprints: ['0x' + 'ab'.repeat(10)], endpoint: 'https://synthetic.example.test/',
    segments, windowBlocks: blocksPerDay, batchSize,
    campaignCaps: campaignCaps ?? { rpc: 12000, logs: 120, receipts: 3000 },
    runCaps: runCaps ?? { rpc: 1400, logs: 20, receipts: 300 } };
  const rpc = async (method, params) => {
    calls.push([method, params]);
    if (method === 'eth_chainId') return '0x1079';
    if (method === 'eth_getBlockByNumber') return structuredClone(blocks.get(params[0] === 'finalized' ? q(1001 + (offsetDays + days) * blocksPerDay) : params[0]));
    if (method === 'eth_getTransactionReceipt') return structuredClone(receipts.get(params[0]));
    if (method === 'eth_getLogs') return [...receipts.values()].flatMap(r => r.logs.filter(l => l.topics[0] === TRANSFER_WITH_MEMO &&
      BigInt(l.blockNumber) >= BigInt(params[0].fromBlock) && BigInt(l.blockNumber) <= BigInt(params[0].toBlock))).map(value => structuredClone(value));
    throw new Error('Unexpected synthetic RPC method');
  };
  return { config, blocks, receipts, calls, rpc };
}
export async function writeCampaignFixture(home, options, authority) {
  const f = campaignFixture(options);
  if(authority) await initializeCampaignAuthority(f.config,authority,{synthetic:true});
  const state = authority
    ? await runGuardedCampaign(f.config,home,authority,f.rpc,{newBatch:true,synthetic:true})
    : await runMemoCampaign(f.config, home, f.rpc, { newBatch: true, synthetic: true });
  return { state, manifestPath: join(home, state.latestManifest.file), manifest: JSON.parse(await readFile(join(home, state.latestManifest.file), 'utf8')) };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('Usage: node test/memo-campaign-fixtures.mjs /temporary/fixture-home');
  const result = await writeCampaignFixture(resolve(process.argv[2]),undefined,process.argv[3] ? resolve(process.argv[3]) : undefined);
  console.log(result.manifestPath);
}
