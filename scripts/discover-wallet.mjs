import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { discoverWallet } from '../lib/wallet-discovery.mjs';
const [input, output] = process.argv.slice(2);
try {
  if (!input || !output || process.argv.length !== 4) throw new Error('Usage: node scripts/discover-wallet.mjs request.json .local/discovery.json');
  const result = await discoverWallet(JSON.parse(await readFile(input, 'utf8')));
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(`Saved ${result.selections.length} receipt selections; complete range coverage remains unverified.`);
} catch (e) { console.error(e.message); process.exitCode = 1; }
