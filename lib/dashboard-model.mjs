// Exact arithmetic and set unions shared by the browser and offline tests.
export function formatAmount(value, token) {
  const n = BigInt(value);
  if (token.decimals == null) return `${n} atomic units`;
  const scale = 10n ** BigInt(token.decimals);
  const fraction = (n % scale).toString().padStart(token.decimals, '0').replace(/0+$/, '');
  return `${n / scale}${fraction ? '.' + fraction : ''} ${token.symbol}`;
}
export function period(date, cadence) {
  if (cadence === 'month') return date.slice(0, 7);
  if (cadence !== 'week') return date;
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}
export function select(data, filters) {
  const inWindow = p => p.token === filters.token && (!filters.from || p.date >= filters.from) && (!filters.to || p.date <= filters.to);
  const payments = data.payments.filter(p => inWindow(p) &&
    (filters.role === 'all' || p.role === filters.role) && (filters.tool === 'all' || p.tool === filters.tool));
  const ids = new Set(payments.map(p => p.id));
  const allocations = data.allocations.filter(a => ids.has(a.payment));
  const groups = new Map();
  for (const a of allocations) {
    const key = [a.origin, a.evidence.basis, a.evidence.confidence].join('|');
    if (!groups.has(key)) groups.set(key, {origin:a.origin, evidence:a.evidence.basis, confidence:a.evidence.confidence, amount:0n, ids:new Set()});
    const g = groups.get(key); g.amount += BigInt(a.amount); g.ids.add(a.payment);
  }
  const timeline = new Map();
  for (const p of payments) {
    const key = period(p.date, filters.cadence);
    if (!timeline.has(key)) timeline.set(key, {date:key, amount:0n, payments:0, payers:new Set()});
    const g = timeline.get(key); g.amount += BigInt(p.amount); g.payments++; g.payers.add(p.payer);
  }
  return {payments, allocations, credits:data.credits.filter(inWindow),
    amount:payments.reduce((n,p) => n + BigInt(p.amount), 0n),
    transactions:new Set(payments.map(p => p.transaction)).size,
    payers:new Set(payments.map(p => p.payer)).size,
    recipients:new Set(payments.map(p => p.recipient)).size,
    groups:[...groups.values()].sort((a,b) => a.origin.localeCompare(b.origin) || a.evidence.localeCompare(b.evidence)),
    timeline:[...timeline.values()].sort((a,b) => a.date.localeCompare(b.date))};
}
