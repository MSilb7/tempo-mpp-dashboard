import {test,expect} from '../fixtures.mjs';
test.use({demo:'overview'});

test('BI overview synchronizes fixed multi-week totals, chart, ranking and funding evidence',async({page,previewURL},testInfo)=>{
  await page.goto(previewURL);
  await expect(page.locator('#mode')).toHaveText('Synthetic multi-week scenario');
  await expect(page.locator('#amount')).toHaveText('86 USDC.e');
  await expect(page.locator('#payment-count')).toHaveText('12');
  await expect(page.locator('#payer-count')).toHaveText('6');
  await expect(page.locator('#amount-change')).toHaveText('+126.3% vs previous period');
  const bars=page.locator('#activity-chart [data-period]');
  await expect(bars).toHaveCount(4);
  await expect(bars.first()).toHaveAttribute('aria-label','2026-02-02: 17 USDC.e');
  await expect(page.locator('#funding-composition [data-kind=user]')).toContainText('21.5 USDC.e');
  await expect(page.locator('#funding-composition [data-kind=operator]')).toContainText('17.2 USDC.e');
  await expect(page.locator('#funding-composition [data-kind=inferred]')).toContainText('8.6 USDC.e');
  await expect(page.locator('#funding-composition [data-kind=inferred]')).toContainText('model-inferred • low');
  await expect(page.locator('#tool-rows tr').first()).toContainText('Search');
  expect(await page.locator('#activity-chart').evaluate(el=>el.getBoundingClientRect().bottom<innerHeight)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('overview-desktop.png'),fullPage:true});
  await page.getByRole('link',{name:'View methodology',exact:true}).click();
  await expect(page.locator('#methodology')).toHaveAttribute('open','');
  await expect(page.locator('#scenario-note')).toContainText('not an audited SQLMesh publication');
  await page.getByRole('button',{name:'Filter to Search',exact:true}).click();
  await expect(page.locator('#amount')).toHaveText('52 USDC.e');
  await expect(page.locator('#payment-count')).toHaveText('4');
  await expect(page.locator('#funding-composition [data-kind=inferred]')).toContainText('5.2 USDC.e');
  await page.getByRole('combobox',{name:'Chart metric',exact:true}).selectOption('payers');
  await expect(bars.first()).toHaveAttribute('aria-label','2026-02-02: 1 payer addresses');
  await page.getByRole('combobox',{name:'Tool',exact:true}).selectOption('all');
  await page.getByRole('button',{name:'All 8 weeks',exact:true}).click();
  await expect(page.locator('#amount')).toHaveText('124 USDC.e');
  await expect(page.locator('#amount-change')).toBeEmpty();
  await expect(page.locator('#comparison-note')).toContainText('unavailable');
  await expect(bars).toHaveCount(8);
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('month');
  await expect(bars).toHaveCount(3);
  await page.getByRole('combobox',{name:'Token',exact:true}).selectOption('synthetic:secondary');
  await expect(page.locator('#amount')).toHaveText('2 SYN');
  await expect(page.locator('#funding-composition')).not.toContainText('USDC.e');
});

test('mobile overview prioritizes metrics and chart with accessible collapsed filters',async({page,previewURL},testInfo)=>{
  await page.setViewportSize({width:390,height:844});await page.goto(previewURL);
  await expect(page.locator('#amount')).toHaveText('86 USDC.e');
  await expect(page.locator('#filter-panel')).not.toHaveAttribute('open','');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await page.locator('#activity-chart').evaluate(el=>el.getBoundingClientRect().top<innerHeight)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('overview-mobile.png'),fullPage:true});
  await page.locator('#filter-panel summary').click();
  await page.getByLabel('From',{exact:true}).fill('2026-03-02');
  await expect(page.locator('#amount')).toHaveText('0 USDC.e');
  await expect(page.getByRole('status')).toHaveText('The start date is after the end date.');
  await expect(page.locator('#activity-chart')).toContainText('No observed activity');
  await expect(page.locator('#funding-composition')).toContainText('No funding allocations');
});

test('count axes use truthful integer ticks and zero buckets have no positive bar',async({page,previewURL})=>{
  await page.goto(previewURL);
  await page.getByRole('combobox',{name:'Chart metric',exact:true}).selectOption('payments');
  await expect(page.locator('#activity-chart text[text-anchor="end"]')).toHaveText(['0','1','2','3','4']);
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('day');
  await expect(page.locator('#activity-chart [data-period="2026-02-05"]')).toHaveAttribute('height','0');
  await expect(page.locator('#activity-chart [data-period="2026-02-05"]')).toHaveAttribute('aria-label','2026-02-05: 0 movements');
  await expect(page.locator('#payment-count')).toHaveText('12');
});
