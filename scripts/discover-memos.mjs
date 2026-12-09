import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createMemoRpc, runMemoAcquisition, privateAcquisitionDirectory } from '../lib/memo-discover.mjs';
const [configPath, directory, ...extra] = process.argv.slice(2);
try {
  if (!configPath || !directory || extra.length || !process.env.TEMPO_RPC_URL)
    throw new Error('Usage: TEMPO_RPC_URL=https://PUBLIC_RPC node scripts/discover-memos.mjs config.json .local/memo-acquisition');
  const repository = fileURLToPath(new URL('../', import.meta.url));
  const output = await privateAcquisitionDirectory(repository, directory);
  const endpoint = new URL(process.env.TEMPO_RPC_URL);
  const state = await runMemoAcquisition(JSON.parse(await readFile(configPath, 'utf8')), output,
    createMemoRpc(endpoint), { source: endpoint.origin });
  console.log(JSON.stringify({ status: state.status, completedWindows: state.windows.filter(w => w.status === 'complete').length,
    windows: state.windows.length, logRequests: state.logRequests, receiptAttempts: state.receiptAttempts,
    snapshots: Object.keys(state.snapshots).length, chainCompletenessVerified: false }));
} catch (e) { console.error(`Memo acquisition stopped: ${e.message}`); process.exitCode = 1; }
