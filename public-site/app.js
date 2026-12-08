const $ = id => document.getElementById(id);
function amount(value, token) {
  const n = BigInt(value);
  if (token.decimals == null) return `${n} atomic units`;
  const scale = 10n ** BigInt(token.decimals);
  const fraction = (n % scale).toString().padStart(token.decimals, '0').replace(/0+$/, '');
  return `${n / scale}${fraction ? '.' + fraction : ''} ${token.symbol}`;
}
function option(id, value, label) {
  const el = document.createElement('option'); el.value = value; el.textContent = label; $(id).append(el);
}
function render(data) {
  const token = data.tokens.find(t => t.id === $('token').value);
  const window = data.windows.find(w => w.id === $('window').value);
  const cell = window.cells.find(c => c.token === token.id);
  $('amount').textContent = amount(cell.amountAtomic, token);
  for (const [id, key] of [['payment-count','movements'],['tx-count','transactions'],['payer-count','payerAddresses'],['recipient-count','recipientAddresses']]) $(id).textContent = cell[key];
  $('status').textContent = cell.movements ? '' : 'No observed payments in this selection; this does not establish zero chain activity.';
  $('aggregate-rows').replaceChildren(); $('timeline').replaceChildren();
  const series = cell.series[$('cadence').value];
  const max = series.reduce((n, r) => BigInt(r.amountAtomic) > n ? BigInt(r.amountAtomic) : n, 1n);
  for (const row of series) {
    const tr = document.createElement('tr');
    for (const value of [row.period, amount(row.amountAtomic, token), row.movements, row.transactions, row.payerAddresses, row.recipientAddresses]) {
      const td = document.createElement('td'); td.textContent = value; tr.append(td);
    }
    $('aggregate-rows').append(tr);
    const div = document.createElement('div'); div.className = 'chart-row';
    const label = document.createElement('span'); label.textContent = row.period;
    const bar = document.createElement('meter'); bar.min = 0; bar.max = 1000;
    bar.value = Number(BigInt(row.amountAtomic) * 1000n / max);
    bar.setAttribute('aria-label', `${row.period}: ${amount(row.amountAtomic, token)}`);
    const value = document.createElement('span'); value.textContent = `${amount(row.amountAtomic, token)} / ${row.movements} movements`;
    div.append(label, bar, value); $('timeline').append(div);
  }
}
async function start() {
  const response = await fetch('/public-data.json', {cache:'no-store'});
  if (!response.ok) throw new Error('Aggregate snapshot unavailable.');
  const data = await response.json();
  if (data.schemaVersion !== 1 || data.release !== 'public-chain-aggregates-v1' || typeof data.synthetic !== 'boolean') throw new Error('Unsupported public snapshot.');
  $('mode').textContent = data.synthetic ? 'Synthetic aggregate test' : 'Real data · frozen snapshot';
  const c = data.coverage;
  $('coverage').textContent = `Observed dates: ${c.start} through ${c.end}. Selected MPP receipts only; incomplete coverage and selection bias apply. Acquired ${c.acquiredFrom} through ${c.acquiredThrough}. Not live or chain-wide.`;
  for (const t of data.tokens) option('token', t.id, `${t.symbol || 'Unreviewed token'} · ${t.id}`);
  for (const w of data.windows) option('window', w.id, w.label);
  for (const id of ['token','window','cadence']) $(id).addEventListener('change', () => render(data));
  $('footer').textContent = `Public aggregate export generated ${data.generatedAt}. Frozen snapshot; refresh requires an audited rebuild and explicit release. No telemetry or paid API calls from this page.`;
  $('dashboard').hidden = false; render(data);
}
start().catch(error => { $('dashboard').hidden = true; $('status').textContent = error.message; });
