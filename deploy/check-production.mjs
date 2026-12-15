// Run every public field and graph check offline, stop at the first network boundary.
import { deployStatic } from './cloudflare-static.mjs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const bundle = JSON.parse(await readFile(process.argv[2]));
const bytes = Buffer.from(bundle.files['/public-data.json'].base64,'base64');
const data = JSON.parse(bytes);
if (data.synthetic !== false || data.schemaVersion !== 6) throw Error('Expected a live broad aggregate');
const end=data.coverage.acquisition.requestedDays.at(-1).untilUtc;
if (Date.now()-Date.parse(end)>2*3600000) throw Error('Release older than two hours');
const stop = new Error('offline');
try {
  await deployStatic(async()=>{throw stop;},null,'offline','usage',bundle);
  throw Error('Missing deployment boundary');
} catch(error) { if (error!==stop) throw error; }
console.log(JSON.stringify({digest:createHash('sha256').update(bytes).digest('hex'),end,
  receipts:data.coverage.acquisition.totals.receiptsVerified,movements:data.windows[0].cells[0].movements,
  usdAtomic:data.windows[0].cells[0].amountAtomic,assets:Object.keys(bundle.files).length}));
