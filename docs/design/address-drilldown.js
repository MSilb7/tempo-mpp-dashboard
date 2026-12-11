'use strict';

const preview = JSON.parse(document.getElementById('preview-data').textContent);
const comparison = document.getElementById('comparison');
const scope = document.getElementById('scope');
const output = document.getElementById('results');
const usd = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'});
const integer = new Intl.NumberFormat('en-US');
const expanded = new Map();
const amount = cents => usd.format(cents / 100);
const percent = ratio => `${(ratio * 100).toFixed(1)}%`;
const signed = (number, unit) => `${number > 0 ? '+' : number < 0 ? '−' : ''}${Math.abs(number).toFixed(1)}${unit}`;
const relative = (now, previous) => previous ? signed((now - previous) / previous * 100, '%') : 'Change unavailable';

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function note(text) {
  const node = element('p', text);
  node.className = 'note';
  return node;
}

function table(label, headers) {
  const scroll = element('div');
  scroll.className = 'scroll';
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', label);
  const grid = element('table');
  grid.append(element('caption', label));
  const row = grid.createTHead().insertRow();
  for (const label of headers) {
    const header = element('th', label);
    header.scope = 'col';
    row.append(header);
  }
  scroll.append(grid);
  return {scroll, body:grid.createTBody()};
}

function cell(row, primary, subtitle) {
  const td = row.insertCell();
  td.textContent = primary;
  if (subtitle !== undefined) td.append(element('small', subtitle));
  return td;
}

function disclosure(title) {
  const group = element('details');
  group.append(element('summary', title));
  return group;
}

function rankings(entity) {
  const title = preview.mode === 'private' ? 'Payer addresses' : 'Settlement destinations';
  const group = disclosure(title);
  const description = preview.mode === 'private'
    ? 'Payments debited from these addresses. A payer can act as an intermediary or serve several apps.'
    : 'Payments credited to these addresses. The address is a mapping lead. App-level recipient rankings require a separate data slice.';
  group.append(note(description));
  const label = element('label', 'Rank by ');
  const sort = element('select');
  for (const [value, display] of [['cents','USD equivalent'],['payments','Payments'],['transactions','Transactions']]) {
    const option = element('option', display);
    option.value = value;
    sort.append(option);
  }
  label.append(sort);
  group.append(label);
  const {scroll,body} = table(`${entity.label}: ${title}`, ['Tempo address','USD equivalent','USD share','Payments','Transactions']);
  function draw() {
    body.replaceChildren();
    const rows = [...entity.addresses].sort((a,b) => b[sort.value] - a[sort.value] || a.address.localeCompare(b.address));
    for (const address of rows) {
      const row = body.insertRow();
      row.insertCell().append(element('code', address.address));
      cell(row, amount(address.cents));
      cell(row, percent(address.cents / entity.cents));
      cell(row, integer.format(address.payments));
      cell(row, integer.format(address.transactions));
    }
  }
  sort.addEventListener('change', draw);
  draw();
  group.append(scroll);
  return group;
}

function evidence(entity) {
  const group = disclosure(`How this ${entity.kind} is identified`);
  group.append(element('p', entity.evidence));
  group.append(note('Memo attribution is inferred. The memo alone does not verify who operated a service or originated a payment.'));
  return group;
}

function comparisonDetails(entity, ready) {
  const group = disclosure('Comparison periods and exact values');
  if (!ready) {
    group.append(note('Change unavailable. The previous window has incomplete coverage.'));
    return group;
  }
  const {scroll,body} = table('Comparison periods and exact values', ['Metric','Apr 8–14, 2026','Apr 1–7, 2026']);
  for (const values of [
    ['USD equivalent',amount(entity.cents),amount(entity.previousCents)],
    ['Payments',integer.format(entity.payments),integer.format(entity.previousPayments)],
    ['Largest payer share',percent(entity.largest),percent(entity.previousLargest)],
  ]) {
    const row = body.insertRow();
    for (const value of values) cell(row, value);
  }
  group.append(scroll);
  return group;
}

function concentration(entity) {
  const group = disclosure('Concentration details');
  group.append(element('p', `Gini: ${entity.gini === null ? 'Unavailable with fewer than two valued payers' : entity.gini.toFixed(3)}`));
  group.append(note('Gini describes how unevenly valued USD is distributed across payer addresses. Largest payer share measures the fraction attributable to the single largest payer in this row.'));
  return group;
}

function render() {
  const ready = comparison.value === 'complete';
  const unavailable = 'Change unavailable';
  const entities = preview.entities.filter(entity => entity.kind === scope.value);
  output.replaceChildren();
  const {scroll,body} = table('App or tool comparison', [
    scope.value === 'tool' ? 'Tool / service' : 'App / client','USD equivalent','Payments','Largest payer share',
  ]);
  for (const [index, entity] of entities.entries()) {
    const row = body.insertRow();
    const trigger = element('button');
    trigger.type = 'button';
    trigger.className = 'row-toggle';
    const detailId = `detail-${entity.kind}-${index}`;
    trigger.setAttribute('aria-controls', detailId);
    row.insertCell().append(trigger);
    cell(row, amount(entity.cents), ready ? relative(entity.cents, entity.previousCents) : unavailable);
    cell(row, integer.format(entity.payments), ready ? relative(entity.payments, entity.previousPayments) : unavailable);
    cell(row, percent(entity.largest), ready ? signed((entity.largest - entity.previousLargest) * 100, ' pp') : unavailable);
    const detailRow = body.insertRow();
    detailRow.id = detailId;
    const detail = detailRow.insertCell();
    detail.colSpan = row.cells.length;
    detail.className = 'row-detail';
    const addresses = rankings(entity);
    addresses.open = true;
    detail.append(addresses, evidence(entity), comparisonDetails(entity, ready), concentration(entity));
    function setExpanded(open) {
      expanded.set(entity.label, open);
      trigger.textContent = `${open ? '▾' : '▸'} ${entity.label}`;
      trigger.setAttribute('aria-expanded', String(open));
      detailRow.hidden = !open;
    }
    setExpanded(expanded.get(entity.label) ?? entity.label.startsWith('Unknown'));
    trigger.addEventListener('click', () => setExpanded(detailRow.hidden));
  }
  output.append(scroll);
}

comparison.addEventListener('change', render);
scope.addEventListener('change', render);
render();
