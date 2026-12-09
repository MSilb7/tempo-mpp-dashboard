import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createMemoRpc, privateAcquisitionDirectory } from '../lib/memo-discover.mjs';
import { runMemoCampaign, validateCampaignConfig, validateCampaignManifest } from '../lib/memo-campaign.mjs';
const [command, first, second, flag, ...extra] = process.argv.slice(2);
try {
  if (command === 'validate' && first && !second) {
    const path = resolve(first);
    await validateCampaignManifest(JSON.parse(await readFile(path, 'utf8')), dirname(dirname(path)));
    console.log('verified-memo-campaign-manifest-v1');
  } else {
    if (!['run','status'].includes(command) || !first || !second || extra.length ||
      (command === 'run' ? flag !== '--new-batch' : flag !== undefined))
      throw new Error('Usage: node scripts/memo-campaign.mjs run config.json .local/campaign --new-batch | status config.json .local/campaign | validate manifest.json');
    const config = validateCampaignConfig(JSON.parse(await readFile(first, 'utf8')));
    const home = await privateAcquisitionDirectory(fileURLToPath(new URL('../', import.meta.url)), second);
    const state = await runMemoCampaign(config, home, createMemoRpc(config.endpoint), { newBatch: command === 'run' });
    console.log(JSON.stringify({ status: state.status, campaignId: state.campaignId, counters: state.counters, runs: state.runs.length,
      snapshots: state.snapshots.length, servingValid: state.servingValid, latestManifest: state.latestManifest,
      queriedWindows: state.windows.filter(w => w.discovery !== null).length, plannedWindows: state.windows.length,
      chainCompletenessVerified: false }));
  }
} catch (e) { console.error(`Memo campaign stopped: ${e.message}`); process.exitCode = 1; }
