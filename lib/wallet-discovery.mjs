import { hex } from './tempo.mjs';

// Bounded candidate history only. Unknown tokens are counted, never auto-approved.
export async function discoverWallet({ chainId, wallet, tokens, toBlock, fromBlock = 0, maxPages = 2, directions = ['sender', 'recipient'], cursors = {} },
  { fetchImpl = fetch, pause = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  if (!['4217', '42431'].includes(chainId)) throw new Error('Unsupported chain');
  wallet = hex(wallet, 20);
  if (!Array.isArray(tokens) || !tokens.length || tokens.length > 20) throw new Error('Expected 1–20 approved tokens');
  tokens = [...new Set(tokens.map(t => hex(t, 20)))];
  if (!Number.isSafeInteger(fromBlock) || !Number.isSafeInteger(toBlock) || fromBlock < 0 || toBlock < fromBlock || !Number.isInteger(maxPages) || maxPages < 1 || maxPages > 10) throw new Error('Invalid bounds');
  if (!Array.isArray(directions) || !directions.length || new Set(directions).size !== directions.length || directions.some(d => !['sender', 'recipient'].includes(d))) throw new Error('Invalid directions');
  if (Object.values(cursors).some(c => typeof c !== 'string' || !c)) throw new Error('Invalid cursors');
  const hashes = new Set(), unknown = new Map(), windows = [];
  let requests = 0;
  for (const direction of directions) {
    let cursor = cursors[direction] ?? null, pages = 0, rows = 0;
    const seenCursors = new Set(cursor ? [cursor] : []);
    do {
      if (requests++) await pause(3100);
      const url = new URL('https://api.tempo.xyz/v1/transfers');
      for (const [k, v] of Object.entries({ chainId, [direction]: wallet, 'blockNumber.from': fromBlock, 'blockNumber.to': toBlock, order: 'desc', limit: 50, ...(cursor ? { cursor } : {}) })) url.searchParams.set(k, String(v));
      const response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (!response.ok) { await response.body?.cancel(); throw new Error(`Discovery HTTP ${response.status}; stopped without payment`); }
      const reader = response.body.getReader(); const chunks = []; let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read(); if (done) break;
          size += value.length; if (size > 2 * 1024 * 1024) throw new Error('Response too large');
          chunks.push(value);
        }
      } finally { await reader.cancel(); }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!Array.isArray(body.data) || body.data.length > 50 || !(body.nextCursor === null || typeof body.nextCursor === 'string' && body.nextCursor)) throw new Error('Invalid page');
      for (const row of body.data) {
        if (hex(row[direction], 20) !== wallet || !Number.isSafeInteger(row.blockNumber) || row.blockNumber < fromBlock || row.blockNumber > toBlock) throw new Error('Provider filter mismatch');
        const token = hex(row.sourceToken?.address, 20);
        const tx = hex(row.transactionHash, 32);
        if (tokens.includes(token)) hashes.add(tx);
        else unknown.set(token, (unknown.get(token) ?? 0) + 1);
      }
      pages++; rows += body.data.length; cursor = body.nextCursor;
      if (cursor && seenCursors.has(cursor)) throw new Error('Repeated cursor');
      if (cursor) seenCursors.add(cursor);
    } while (cursor && pages < maxPages);
    windows.push({ direction, pages, apiRows: rows, paginationExhausted: cursor === null, budgetExhausted: cursor !== null, nextCursor: cursor, initialCursor: cursors[direction] ?? null });
  }
  const selections = []; const all = [...hashes].sort();
  for (let i = 0; i < all.length; i += 100) selections.push({ chainId, tokens, transactionHashes: all.slice(i, i + 100) });
  const pending = windows.filter(w => w.nextCursor !== null);
  return { schemaVersion: 1,
    resumeRequest: pending.length ? { chainId, wallet, tokens, fromBlock, toBlock, maxPages, directions: pending.map(w => w.direction), cursors: Object.fromEntries(pending.map(w => [w.direction, w.nextCursor])) } : null, acquiredAt: new Date().toISOString(), wallet, fromBlock, toBlock,
    source: 'https://api.tempo.xyz/v1/transfers', selections, windows,
    excludedTokens: [...unknown].map(([token, apiRows]) => ({ token, apiRows, status: 'not-approved' })),
    completeForBlockRange: false, limitation: 'Candidate history only; receipt verification required. Pagination exhaustion is not provider completeness. Unknown deposits do not approve tokens.' };
}
