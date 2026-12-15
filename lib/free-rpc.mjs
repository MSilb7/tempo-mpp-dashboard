import { setTimeout as wait } from 'node:timers/promises';

export const endpoint = 'https://rpc.tempo.xyz';
export const limits = { rpc: 7000, receipts: 2000 };

export function reserve(ledger, rpc, receipts, now = Date.now()) {
  for (const row of [...ledger, {time:now,rpc,receipts}]) {
    if (![row.time,row.rpc,row.receipts].every(n => Number.isSafeInteger(n) && n >= 0) ||
        row.receipts > row.rpc) throw new Error('Invalid reservation');
  }
  if (ledger.some(row => row.time > now)) throw new Error('Clock moved backwards');
  const rows = ledger.filter(row => row.time > now - 3600000);
  rows.push({time: now, rpc, receipts});
  for (const key of Object.keys(limits)) {
    if (rows.reduce((n,row) => n + row[key], 0) > limits[key]) return null;
  }
  return rows;
}

// A batch can arrive out of order. Require one successful answer per ID.
export function ordered(body, requests) {
  if (!Array.isArray(body) || body.length !== requests.length) throw new Error('Incomplete RPC batch');
  const byId = new Map(body.map(r => [r.id, r]));
  return requests.map(({id}) => {
    const r = byId.get(id);
    if (r?.jsonrpc !== '2.0' || 'error' in r || !Object.hasOwn(r,'result'))
      throw new Error('Invalid RPC batch response');
    return r.result;
  });
}

export function freeRpc(stats, size = 25, fetchImpl = fetch) {
  if (!Number.isInteger(size) || size < 1 || size > 25) throw new Error('Invalid batch size');
  let id = 0;
  async function batch(calls) {
    const result = [];
    for (let i = 0; i < calls.length; i += size) {
      const requests = calls.slice(i,i+size).map(([method,params]) => {
        if (!['eth_chainId','eth_getTransactionReceipt','eth_getBlockByNumber'].includes(method))
          throw new Error('Unsupported verification call');
        return {jsonrpc:'2.0', id: ++id, method, params};
      });
      stats.http++;
      stats.rpc += requests.length;
      if (stats.rpc > stats.reserved) throw new Error('Reservation exceeded');
      await wait(100);
      const response = await fetchImpl(endpoint, {method:'POST', redirect:'error', credentials:'omit',
        signal:AbortSignal.timeout(15000), headers:{'Content-Type':'application/json'},
        body:JSON.stringify(requests)});
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('HTTP ' + response.status);
      }
      let bytes = 0;
      const chunks = [];
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > 16 * 1024 * 1024) throw new Error('Oversized RPC batch');
        chunks.push(chunk);
      }
      result.push(...ordered(JSON.parse(Buffer.concat(chunks).toString()), requests));
    }
    return result;
  }
  return Object.assign(async (method,params) => (await batch([[method,params]]))[0], {batch});
}
