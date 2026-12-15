import { setTimeout as wait } from 'node:timers/promises';

export const endpoint = 'https://rpc.tempo.xyz';
export const limits = { rpc: 140000, receipts: 40000 };

// One sequential HTTP stream. Grow only on clean passes, never on a timer alone.
export const initialPace = { groupLimit:1000, delayMs:200, strikes:0, resumeAt:0 };

export class Congestion extends Error {
  constructor(reason, retryAfter = null) {
    super(reason);
    this.retryAfter = retryAfter;
  }
}

export function slowDown(pace, error, now = Date.now(), jitter = Math.random()) {
  const header = error.retryAfter?.trim();
  const requested = !header ? 0 : /^\d+$/.test(header) ? now + Number(header)*1000 : Date.parse(header);
  const minimum = Math.min(3600000, 300000 * 2 ** Math.min(4,pace.strikes));
  const resumeAt = Math.max(now + minimum, requested || 0) + Math.floor(30000*jitter);
  return {
    groupLimit: Math.max(25, Math.floor(pace.groupLimit/2)),
    delayMs: Math.min(2000,pace.delayMs*2),
    strikes: pace.strikes+1,
    resumeAt: Math.min(Number.MAX_SAFE_INTEGER,resumeAt)
  };
}

export function speedUp(pace, verified) {
  if (verified < Math.min(250, pace.groupLimit)) return pace;
  return {groupLimit:Math.min(4000,pace.groupLimit*2),delayMs:Math.max(100,Math.floor(pace.delayMs*0.75)),
    strikes:Math.max(0,pace.strikes-1),resumeAt:0};
}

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
  const errors = (Array.isArray(body) ? body : [body]).map(r => r?.error).filter(Boolean);
  if (errors.some(e => e.code === 402 || /payment required/i.test(e.message))) throw new Error('HTTP 402');
  if (errors.some(e => [429,-32005].includes(e.code) || /rate.?limit|too many requests|throttl|quota exceeded/i.test(e.message)))
    throw new Congestion('RPC throttle');
  if (!Array.isArray(body) || body.length !== requests.length) throw new Error('Incomplete RPC batch');
  const byId = new Map(body.map(r => [r.id, r]));
  return requests.map(({id}) => {
    const r = byId.get(id);
    if (r?.jsonrpc !== '2.0' || 'error' in r || !Object.hasOwn(r,'result'))
      throw new Error('Invalid RPC batch response');
    return r.result;
  });
}

export function freeRpc(stats, size = 25, fetchImpl = fetch, delayMs = 100) {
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
      await wait(delayMs);
      let response;
      try {
        response = await fetchImpl(endpoint, {method:'POST', redirect:'error', credentials:'omit',
          signal:AbortSignal.timeout(15000), headers:{'Content-Type':'application/json'},
          body:JSON.stringify(requests)});
      } catch (error) {
        if (error.name === 'TimeoutError' || error instanceof TypeError) throw new Congestion('Transport failure');
        throw error;
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        if (response.status === 429 || response.status === 408 || response.status >= 500)
          throw new Congestion('HTTP ' + response.status, response.headers.get('Retry-After'));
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
