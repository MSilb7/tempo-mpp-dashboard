import {test, expect, synthetic, openDashboard} from '../fixtures.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const expectedFunding = [
  ['Free credit', 'operator-reported', 'reported', '5 USDC.e', '1'],
  ['Inferred paid', 'model-inferred', 'low', '0.5 USDC.e', '1'],
  ['Reported paid', 'operator-reported', 'reported', '1 USDC.e', '1'],
  ['Reported paid', 'user-reported', 'reported', '3 USDC.e', '1'],
];

async function metrics(page, amount, payments, transactions, payers, recipients) {
  for (const [id, value] of Object.entries({amount, 'payment-count': payments,
    'tx-count': transactions, 'payer-count': payers, 'recipient-count': recipients})) {
    await expect(page.locator(`#${id}`)).toHaveText(String(value));
  }
}

async function fundingRows(page) {
  return page.locator('#funding-rows tr').evaluateAll(rows => rows.map(row =>
    [...row.cells].map(cell => cell.textContent)));
}

async function assertMixedFunding(page) {
  assert.deepEqual(await fundingRows(page), expectedFunding);
}

test('customer totals preserve separate free, reported and inferred funding with provenance', async ({page, previewURL}) => {
  await openDashboard(page, previewURL);
  await page.getByRole('combobox', {name: 'Payment role', exact: true}).selectOption('customer_charge');
  await metrics(page, '9.5 USDC.e', 2, 2, 1, 1);
  await assertMixedFunding(page);
  await expect(page.locator('#payment-rows tr')).toHaveCount(2);
  const provenance = page.locator('#payment-rows tr').first().locator('td').nth(5);
  for (const text of ['Allocation: fifo', 'model-inferred', 'History assumption:',
    'Wallet membership:', 'Source ', 'Assertion ', 'Valid ', 'exclusive end', 'confidence: unknown']) {
    await expect(provenance).toContainText(text);
  }
  await expect(page.locator('#coverage')).toContainText('Incomplete daily coverage');
  await expect(page.locator('#coverage')).toContainText('Self-transfers excluded: 1');
  await expect(page.locator('#amount-note')).toContainText('USD unavailable');
  // Inbound credits are a different population, never added to customer spending.
  await expect(page.locator('#credit-rows tr')).toHaveCount(5);
  const inferredCredit = page.locator('#credit-rows tr').filter({hasText: 'model-inferred'});
  await expect(inferredCredit).toContainText('2 USDC.e');
  await expect(inferredCredit).toContainText('confidence: low');
  await expect(page.locator('#rule')).toHaveText('No provisional funding rule selected.');
});

test('negative control rejects rendered inferred funding relabeled as reported', async ({page, previewURL}) => {
  const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
  const original = "paid_inferred:'Inferred paid'";
  expect(app.split(original)).toHaveLength(2);
  // Change only the served synthetic-test script; never edit app.js or a warehouse.
  await page.route(`${previewURL}/app.js`, route => route.fulfill({
    contentType: 'text/javascript',
    body: app.replace(original, "paid_inferred:'Reported paid'"),
  }));
  await openDashboard(page, previewURL);
  await page.getByRole('combobox', {name: 'Payment role', exact: true}).selectOption('customer_charge');
  await metrics(page, '9.5 USDC.e', 2, 2, 1, 1);
  const mutated = await fundingRows(page);
  expect(mutated[1]).toEqual(['Reported paid', 'model-inferred', 'low', '0.5 USDC.e', '1']);
  // Exactly the same oracle as the positive test must reject this rendered defect.
  // A timeout, transport error or unrelated exception cannot satisfy this check.
  await assert.rejects(() => assertMixedFunding(page), error =>
    error.code === 'ERR_ASSERTION' && error.operator === 'deepStrictEqual' &&
    error.actual[1][0] === 'Reported paid' && error.expected[1][0] === 'Inferred paid');
});

test('role and tool filters change payments without changing inbound funding', async ({page, previewURL}) => {
  await openDashboard(page, previewURL);
  await metrics(page, '14 USDC.e', 4, 4, 2, 1);
  await expect(page.locator('#amount-note')).toContainText('Gross transfers across roles; not customer demand');
  await page.getByRole('combobox', {name: 'Tool', exact: true}).selectOption('synthetic_parallel');
  await metrics(page, '2 USDC.e', 1, 1, 1, 1);
  expect(await fundingRows(page)).toEqual([['Unknown', 'unknown', 'unknown', '2 USDC.e', '1']]);
  await expect(page.locator('#credit-rows tr')).toHaveCount(5);
  await page.getByRole('combobox', {name: 'Payment role', exact: true}).selectOption('customer_charge');
  await metrics(page, '0 USDC.e', 0, 0, 0, 0);
  await expect(page.getByRole('status')).toContainText('does not establish zero chain activity');
  await expect(page.locator('#funding-rows tr')).toHaveCount(0);
  await expect(page.locator('#timeline .chart-row')).toHaveCount(0);
  await page.getByRole('combobox', {name: 'Tool', exact: true}).selectOption('synthetic_search');
  await metrics(page, '9.5 USDC.e', 2, 2, 1, 1);
  await page.getByRole('combobox', {name: 'Tool', exact: true}).selectOption('all');
  await page.getByRole('combobox', {name: 'Payment role', exact: true}).selectOption('provider_settlement');
  await metrics(page, '2 USDC.e', 1, 1, 1, 1);
});

test('inclusive dates, empty and inverted ranges clear stale totals and funding rows', async ({page, previewURL}) => {
  await openDashboard(page, previewURL);
  await page.getByRole('combobox', {name: 'Payment role', exact: true}).selectOption('customer_charge');
  await page.getByLabel('From', {exact: true}).fill('2026-01-08');
  await page.getByLabel('Through', {exact: true}).fill('2026-01-08');
  await metrics(page, '1 USDC.e', 1, 1, 1, 1);
  expect(await fundingRows(page)).toEqual([['Reported paid', 'operator-reported', 'reported', '1 USDC.e', '1']]);
  await expect(page.locator('#credit-rows')).toContainText('No observed inbound funding');
  await page.getByLabel('From', {exact: true}).fill('2026-01-09');
  await metrics(page, '0 USDC.e', 0, 0, 0, 0);
  await expect(page.getByRole('status')).toHaveText('The start date is after the end date.');
  await expect(page.locator('#payment-rows tr')).toHaveCount(0);
  await expect(page.locator('#funding-rows tr')).toHaveCount(0);
  await page.getByLabel('Through', {exact: true}).fill('2026-01-10');
  await expect(page.getByRole('status')).toContainText('No observed payments match');
  await page.getByLabel('From', {exact: true}).fill('2026-01-01');
  await metrics(page, '9.5 USDC.e', 2, 2, 1, 1);
});

test('day, UTC Monday week and month buckets recompute after filtering', async ({page, previewURL}) => {
  await openDashboard(page, previewURL);
  await page.getByRole('combobox', {name: 'Payment role', exact: true}).selectOption('customer_charge');
  const buckets = page.locator('#timeline meter');
  await expect(buckets).toHaveCount(2);
  await expect(buckets.nth(0)).toHaveAttribute('aria-label', '2026-01-05: 8.5 USDC.e');
  await expect(buckets.nth(1)).toHaveAttribute('aria-label', '2026-01-08: 1 USDC.e');
  await page.getByRole('combobox', {name: 'Group chart by', exact: true}).selectOption('week');
  await expect(buckets).toHaveCount(1);
  await expect(buckets).toHaveAttribute('aria-label', '2026-01-05: 9.5 USDC.e');
  await expect(page.locator('#timeline')).toContainText('2 movements / 1 payers');
  await page.getByLabel('From', {exact: true}).fill('2026-01-08');
  await expect(buckets).toHaveAttribute('aria-label', '2026-01-05: 1 USDC.e');
  await page.getByRole('combobox', {name: 'Group chart by', exact: true}).selectOption('month');
  await expect(buckets).toHaveAttribute('aria-label', '2026-01: 1 USDC.e');
  await metrics(page, '1 USDC.e', 1, 1, 1, 1);
});

test('a second synthetic token stays isolated and large amounts render exactly', async ({page, previewURL}) => {
  // Supplemental browser-only case, not a claim of a second SQLMesh publication.
  const data = structuredClone(synthetic);
  const token = {id: 'synthetic:second-token', symbol: 'SYN', decimals: 6};
  data.tokens.push(token);
  const payment = {...data.payments[0], id: 'synthetic-second-payment',
    transaction: 'synthetic-second-transaction', token: token.id, amount: '9007199254740993'};
  data.payments.push(payment);
  data.allocations.push({...data.allocations[0], payment: payment.id, amount: payment.amount});
  await page.route(`${previewURL}/api/dashboard`, route => route.fulfill({json: data}));
  await openDashboard(page, previewURL);
  await page.getByRole('combobox', {name: 'Payment role', exact: true}).selectOption('customer_charge');
  await metrics(page, '9.5 USDC.e', 2, 2, 1, 1);
  await page.getByRole('combobox', {name: 'Token', exact: true}).selectOption(token.id);
  await metrics(page, '9007199254.740993 SYN', 1, 1, 1, 1);
  await expect(page.locator('#payment-rows')).not.toContainText('USDC.e');
  await expect(page.locator('#funding-rows')).toContainText('9007199254.740993 SYN');
  await expect(page.locator('#credit-rows')).toContainText('No observed inbound funding');
  await page.getByRole('combobox', {name: 'Token', exact: true}).selectOption(data.tokens[0].id);
  await metrics(page, '9.5 USDC.e', 2, 2, 1, 1);
  await expect(page.locator('#funding-rows tr')).toHaveCount(4);
});

test('narrow viewport preserves visible evidence and keyboard-reachable filters', async ({page, previewURL}) => {
  await page.setViewportSize({width: 390, height: 844});
  await openDashboard(page, previewURL);
  await page.locator('#filter-panel summary').click();
  await page.getByRole('combobox', {name: 'Payment role', exact: true}).selectOption('customer_charge');
  await metrics(page, '9.5 USDC.e', 2, 2, 1, 1);
  await expect(page.locator('#funding-rows tr')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('combobox', {name: 'Token', exact: true}).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', {name: 'Payment role', exact: true})).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', {name: 'Tool', exact: true})).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', {name: 'Period', exact: true})).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('From', {exact: true})).toBeFocused();
});
