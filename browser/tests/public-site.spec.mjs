import {readFileSync} from 'node:fs';
import {test, expect} from '../fixtures.mjs';

test('public aggregate page renders exact window counts without payment-level detail', async ({page, previewURL}) => {
  const day = {period:'2026-01-05',amountAtomic:'8500000',movements:1,transactions:1,payerAddresses:1,recipientAddresses:1};
  const cell = {token:'token-1',amountAtomic:'9500000',movements:2,transactions:2,payerAddresses:1,recipientAddresses:1,
    series:{day:[day,{...day,period:'2026-01-08',amountAtomic:'1000000'}],week:[{...day,amountAtomic:'9500000',movements:2,transactions:2}],month:[{...day,period:'2026-01-01',amountAtomic:'9500000',movements:2,transactions:2}]}};
  const data={schemaVersion:1,release:'public-chain-aggregates-v1',synthetic:true,generatedAt:'2026-02-01T00:00:00Z',
    coverage:{start:'2026-01-05',end:'2026-01-08',completeForDays:false,acquiredFrom:'2026-02-01T00:00:00Z',acquiredThrough:'2026-02-01T00:00:00Z'},
    tokens:[{id:'token-1',symbol:'SYN',decimals:6}],
    windows:[{id:'all',label:'All observed dates',cells:[cell]},{id:'day',label:'One observed day',cells:[{...cell,...day,series:{day:[day],week:[day],month:[day]}}]}]};
  for (const [path,file,type] of [['/','index.html','text/html'],['/app.js','app.js','text/javascript']]) {
    await page.route(previewURL+path,route=>route.fulfill({contentType:type,body:readFileSync(new URL('../../public-site/'+file,import.meta.url),'utf8')}));
  }
  await page.route(previewURL+'/public-data.json',route=>route.fulfill({json:data}));
  await page.goto(previewURL);
  await expect(page.locator('#mode')).toHaveText('Synthetic aggregate test');
  await expect(page.locator('#amount')).toHaveText('9.5 SYN');
  await expect(page.locator('#payer-count')).toHaveText('1');
  await expect(page.locator('#aggregate-rows tr')).toHaveCount(2);
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('week');
  await expect(page.locator('#aggregate-rows tr')).toHaveCount(1);
  await expect(page.locator('#timeline meter')).toHaveAttribute('aria-label','2026-01-05: 9.5 SYN');
  await page.getByRole('combobox',{name:'Observed window',exact:true}).selectOption('day');
  await expect(page.locator('#amount')).toHaveText('8.5 SYN');
  await expect(page.locator('#payment-count')).toHaveText('1');
  await expect(page.locator('#payment-rows')).toHaveCount(0);
  await expect(page.locator('#coverage')).toContainText('incomplete coverage');
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
