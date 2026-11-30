// Synthetic multi-token settlement; never real customer/issuer identifiers.
import { ingest } from '../../lib/ingest.mjs';
import { fixture, token, hash } from '../../test/fixtures.mjs';
let text = ''; for await (const chunk of process.stdin) text += chunk;
const options = JSON.parse(text);
const f = fixture();
const credit = '0x20c0' + '0'.repeat(35) + '2';
const customer = '0x' + '1'.repeat(40), settlement = '0x' + '3'.repeat(40), merchant = '0x' + '4'.repeat(40);
const legs = options.direct ? [] : [{ payer: customer, recipient: settlement, token: credit },
  { payer: settlement, recipient: '0x' + '0'.repeat(40), token: credit }];
if (options.ambiguous) legs.push({ payer: '0x' + '5'.repeat(40), recipient: settlement, token: credit });
legs.push({ payer: settlement, recipient: merchant, token });
f.receipt.logs = legs.flatMap((leg, i) => [f.log(i * 2), f.log(i * 2 + 1, true)].map(log => ({ ...log, address: leg.token,
  topics: [log.topics[0], '0x'+'0'.repeat(24)+leg.payer.slice(2), '0x'+'0'.repeat(24)+leg.recipient.slice(2), ...(log.topics.length === 4 ? [leg.token === credit ? hash(99) : log.topics[3]] : [])] })));
const s = await ingest({ chainId: '4217', tokens: [token, credit], transactionHashes: [hash(1)] }, f.rpc, { synthetic: true, source: 'synthetic-cohort' });
process.stdout.write(JSON.stringify(s));
