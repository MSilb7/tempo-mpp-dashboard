import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createMemoRpc, privateAcquisitionDirectory } from '../lib/memo-discover.mjs';
import { campaignSearch, runMemoCampaign, validateCampaignConfig, validateCampaignManifest } from '../lib/memo-campaign.mjs';
const [command, first, second, flag, ...extra] = process.argv.slice(2);
try {
  if (command === 'scope' && first && process.argv.length === 4) {
    const path = resolve(first);
    const record = JSON.parse(await readFile(path, 'utf8'));
    if (record.kind === 'memo-campaign-manifest') {
      await validateCampaignManifest(record, dirname(dirname(path)));
      console.log(JSON.stringify({ ...campaignSearch(record.config), synthetic: record.synthetic, status: record.status,
        windowsRequested: record.windows.length, windowsQueried: record.windows.filter(w => w.queryCompleted).length,
        candidatesDiscovered: record.windows.reduce((n,w) => n + w.candidateHashes.length,0),
        receiptsVerified: record.windows.reduce((n,w) => n + w.verifiedHashes.length,0),
        receiptsPending: record.windows.reduce((n,w) => n + w.candidateHashes.length - w.verifiedHashes.length,0),
        chainCompletenessVerified: false }));
    } else {
      console.log(JSON.stringify(campaignSearch(record)));
    }
  } else if (command === 'validate' && first && !second) {
    const path = resolve(first);
    await validateCampaignManifest(JSON.parse(await readFile(path, 'utf8')), dirname(dirname(path)));
    console.log('verified-memo-campaign-manifest-v1');
  } else {
    if (!['run','status'].includes(command) || !first || !second ||
      (extra.length && !(command === 'run' && extra.length === 2 && extra[0] === '--search-scope')) ||
      (command === 'run' ? flag !== '--new-batch' : flag !== undefined))
      throw new Error('Usage: node scripts/memo-campaign.mjs run config.json .local/campaign --new-batch [--search-scope broad|targeted] | scope config-or-manifest.json | status config.json .local/campaign | validate manifest.json');
    const config = validateCampaignConfig(JSON.parse(await readFile(first, 'utf8')));
    const expectedScope = command === 'run' ? extra[1] ?? 'broad' : undefined;
    const search = campaignSearch(config, expectedScope);
    const home = await privateAcquisitionDirectory(fileURLToPath(new URL('../', import.meta.url)), second);
    const state = await runMemoCampaign(config, home, createMemoRpc(config.endpoint), { newBatch: command === 'run', expectedScope });
    console.log(JSON.stringify({ ...search, status: state.status, campaignId: state.campaignId, counters: state.counters, runs: state.runs.length,
      snapshots: state.snapshots.length, servingValid: state.servingValid, latestManifest: state.latestManifest,
      queriedWindows: state.windows.filter(w => w.discovery !== null).length, plannedWindows: state.windows.length,
      chainCompletenessVerified: false }));
  }
} catch (e) { console.error(`Memo campaign stopped: ${e.message}`); process.exitCode = 1; }
