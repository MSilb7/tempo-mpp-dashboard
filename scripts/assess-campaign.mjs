// Internal offline bridge used by analytics.acquisition_recovery.
import { inspectCampaignStore } from '../lib/memo-campaign.mjs';
try {
  if (process.argv.length !== 3) throw new Error('Invalid arguments');
  console.log(JSON.stringify(await inspectCampaignStore(process.argv[2])));
} catch {
  console.error('Campaign structural verification failed');
  process.exitCode = 1;
}
