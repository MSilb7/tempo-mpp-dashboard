import {readFileSync} from 'node:fs';
import {test, expect} from '../fixtures.mjs';

// Invented public-contract cells: repeated payers across weeks deliberately
// make period sums different from the precomputed all-window distinct count.
const first={period:'2026-01-05',amountAtomic:'8500000',movements:2,transactions:1,payerAddresses:1,recipientAddresses:1};
const second={...first,period:'2026-01-08',amountAtomic:'1000000',movements:1};
const third={...second,period:'2026-01-19',amountAtomic:'2000000'};
const week={...first,amountAtomic:'9500000',movements:3,transactions:2,recipientAddresses:2};
const all={...first,amountAtomic:'11500000',movements:4,transactions:3,recipientAddresses:2};
const huge={...second,period:'2026-01-05',amountAtomic:'9007199254740993'};
const zero={amountAtomic:'0',movements:0,transactions:0,payerAddresses:0,recipientAddresses:0};
function cell(token,totals,days,weeks,months) {
  const {period,...counts}=totals;
  return {token,...counts,series:{day:days,week:weeks,month:months}};
}
const data={schemaVersion:1,release:'public-chain-aggregates-v1',synthetic:true,generatedAt:'2026-02-01T00:00:00Z',
  coverage:{start:'2026-01-05',end:'2026-01-19',completeForDays:false,acquiredFrom:'2026-02-01T00:00:00Z',acquiredThrough:'2026-02-01T00:00:00Z'},
  tokens:[{id:'token-1',symbol:'SYN',decimals:6},{id:'token-2',symbol:null,decimals:null}],
  windows:[
    {id:'all',start:'2026-01-05',end:'2026-01-19',label:'All observed dates',cells:[cell('token-1',all,[first,second,third],[week,third],[{...all,period:'2026-01-01'}]),cell('token-2',huge,[huge],[huge],[{...huge,period:'2026-01-01'}])]},
    {id:'day:2026-01-08',start:'2026-01-08',end:'2026-01-08',label:'Day: 2026-01-08 through 2026-01-08',cells:[cell('token-1',second,[second],[{...second,period:'2026-01-05'}],[{...second,period:'2026-01-01'}]),cell('token-2',zero,[],[],[])]}
  ]};
async function openPublic(page,previewURL,source=data) {
  for(const [path,file,type] of [['/','public-site/index.html','text/html'],['/app.js','public-site/app.js','text/javascript'],['/style.css','overview.css','text/css']]) {
    await page.route(previewURL+path,route=>route.fulfill({contentType:type,body:readFileSync(new URL('../../'+file,import.meta.url),'utf8')}));
  }
  await page.route(previewURL+'/public-data.json',route=>route.fulfill({json:source}));
  await page.goto(previewURL);
}

test('public BI synchronizes chart, precomputed counts, sorting and window filters',async({page,previewURL},testInfo)=>{
  await openPublic(page,previewURL);
  await expect(page.locator('#mode')).toHaveText('Synthetic aggregate test');
  await expect(page.locator('#amount')).toHaveText('11.5 SYN');
  await expect(page.locator('#payment-count')).toHaveText('4');
  await expect(page.locator('#tx-count')).toHaveText('3');
  await expect(page.locator('#payer-count')).toHaveText('1');
  const bars=page.locator('#activity-chart [data-period]');
  await expect(bars).toHaveCount(3); // No zero-filled Jan 6–7 or intervening week.
  const xs=await bars.evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('x'))));
  expect((xs[2]-xs[1])/(xs[1]-xs[0])).toBeCloseTo(11/3);
  await expect(page.locator('#comparison-note')).toContainText('Growth comparison unavailable');
  expect(await page.locator('#activity-chart').evaluate(el=>el.getBoundingClientRect().bottom<innerHeight)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('public-bi-desktop.png'),fullPage:true});
  await page.getByRole('combobox',{name:'Sort periods by',exact:true}).selectOption('amountAtomic');
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText(['2026-01-05','2026-01-19','2026-01-08']);
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('week');
  await expect(bars).toHaveCount(2);
  await expect(bars.first()).toHaveAttribute('aria-label','2026-01-05: 9.5 SYN');
  await expect(page.locator('#payer-count')).toHaveText('1'); // Not sum of two weeks.
  await page.getByRole('combobox',{name:'Chart metric',exact:true}).selectOption('movements');
  await expect(bars.first()).toHaveAttribute('aria-label','2026-01-05: 3 movements');
  await expect(page.locator('#activity-chart text[text-anchor=end]')).toHaveText(['0','1','2','3','4']);
  await page.getByRole('combobox',{name:'Period',exact:true}).selectOption('day:2026-01-08');
  await expect(page.locator('#amount')).toHaveText('1 SYN');
  await expect(page.locator('#payment-count')).toHaveText('1');
  await expect(page.locator('#comparison-note')).toHaveText('One observed day; no trend or growth comparison.');
  await page.getByRole('button',{name:'All observed dates',exact:true}).click();
  await expect(page.locator('#amount')).toHaveText('11.5 SYN');
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('month');
  await expect(bars).toHaveCount(1);
  await page.getByRole('link',{name:'View methodology',exact:true}).click();
  await expect(page.locator('#methodology')).toHaveAttribute('open','');
  await expect(page.locator('#coverage')).toContainText('Acquired 2026-02-01');
  await expect(page.locator('#payment-rows, #funding-rows, #funding-composition')).toHaveCount(0);
  await expect(page.locator('#funding-panel')).toContainText('Reported and inferred funding are excluded');
});

test('public BI isolates exact token amounts and treats empty sample cells as unobserved',async({page,previewURL})=>{
  await openPublic(page,previewURL);
  await page.getByRole('combobox',{name:'Token',exact:true}).selectOption('token-2');
  await expect(page.locator('#amount')).toHaveText('9007199254740993 atomic units');
  await expect(page.locator('#activity-chart [data-period]')).toHaveAttribute('aria-label','2026-01-05: 9007199254740993 atomic units');
  await page.getByRole('combobox',{name:'Period',exact:true}).selectOption('day:2026-01-08');
  await expect(page.locator('#amount')).toHaveText('0 atomic units');
  await expect(page.getByRole('status')).toContainText('does not establish zero chain activity');
  await expect(page.locator('#activity-chart')).toContainText('No observed payments');
  await expect(page.locator('#aggregate-rows tr')).toHaveCount(0);
});

test('public BI mobile keeps coverage, metrics and chart visible with collapsed filters',async({page,previewURL},testInfo)=>{
  await page.setViewportSize({width:390,height:844});await openPublic(page,previewURL);
  await expect(page.locator('#filter-panel')).not.toHaveAttribute('open','');
  await expect(page.locator('#coverage-summary')).toContainText('Incomplete coverage · Not live');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await page.locator('#activity-chart').evaluate(el=>el.getBoundingClientRect().top<innerHeight)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('public-bi-mobile.png'),fullPage:true});
  await page.locator('#filter-panel summary').click();
  await page.getByRole('combobox',{name:'Period',exact:true}).selectOption('day:2026-01-08');
  await expect(page.locator('#amount')).toHaveText('1 SYN');
});

test('one-day incomplete public sample never becomes synthetic trend or funding attribution',async({page,previewURL})=>{
  const sample=structuredClone(data);
  sample.coverage.end=sample.coverage.start='2026-01-08';sample.windows=[sample.windows[1]];sample.windows[0].id='all';sample.windows[0].label='All observed dates';
  // Still invented input; exercising the production display flag is not live validation.
  sample.synthetic=false;
  await openPublic(page,previewURL,sample);
  await expect(page.locator('#mode')).toHaveText('Real data · frozen snapshot');
  await expect(page.locator('#comparison-note')).toHaveText('One observed day; no trend or growth comparison.');
  await expect(page.locator('#activity-chart [data-period]')).toHaveCount(1);
  await expect(page.locator('#funding-panel')).toContainText('Unknown origin is not free or confirmed paid');
  await expect(page.locator('#role, #tool')).toHaveCount(0);
});


test('public calendar ranges sum only additive facts and retain selection across tabs',async({page,previewURL})=>{
  await openPublic(page,previewURL);
  await expect(page).toHaveTitle('Tempo MPP Dashboard');
  await expect(page.locator('#from')).toHaveAttribute('type','date');
  await expect(page.locator('#to')).toHaveAttribute('type','date');
  await page.getByLabel('Through',{exact:true}).fill('2026-01-08');
  await expect(page.locator('#window')).toHaveValue('custom');
  await expect(page.locator('#amount')).toHaveText('9.5 SYN');
  await expect(page.locator('#payment-count')).toHaveText('3');
  for(const id of ['payer-count','tx-count','recipient-count']) await expect(page.locator('#'+id)).toHaveText('Unavailable');
  await expect(page.locator('#chart-metric option[value=payerAddresses]')).toBeDisabled();
  await expect(page.locator('#date-note')).toContainText('daily distincts are never summed');
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('week');
  await expect(page.locator('#activity-chart [data-period]')).toHaveAttribute('aria-label','2026-01-05: 9.5 SYN');
  await page.getByRole('button',{name:'Growth & retention',exact:true}).click();
  await expect(page.locator('#overview-panel')).toBeHidden();
  await expect(page.locator('#growth-panel')).toBeVisible();
  await expect(page.locator('#growth-panel .unavailable')).toHaveText(['Unavailable','Unavailable']);
  await expect(page.locator('#to')).toHaveValue('2026-01-08');
  await page.getByRole('button',{name:'Funding',exact:true}).click();
  await expect(page.locator('#funding-panel')).toBeVisible();
  await expect(page.locator('#funding-panel')).toContainText('Unknown origin is not free');
  await page.getByRole('combobox',{name:'Period',exact:true}).selectOption('last7');
  await expect(page.locator('#from')).toHaveValue('2026-01-13');
  await expect(page.locator('#to')).toHaveValue('2026-01-19');
  await page.getByRole('button',{name:'Overview',exact:true}).click();
  await expect(page.locator('#amount')).toHaveText('2 SYN');
  await page.getByLabel('From',{exact:true}).fill('2026-01-20');
  await expect(page.getByRole('status')).toHaveText('The start date is after the end date.');
  await expect(page.locator('#amount')).toHaveText('—');
  await expect(page.locator('#aggregate-rows tr')).toHaveCount(0);
  await page.getByLabel('From',{exact:true}).fill('');
  await expect(page.getByRole('status')).toHaveText('Choose both a start and end date.');
  await page.getByRole('button',{name:'All observed dates',exact:true}).click();
  await expect(page.locator('#amount')).toHaveText('11.5 SYN');
  await expect(page.locator('#payer-count')).toHaveText('1');
  await expect(page.locator('#chart-metric option[value=payerAddresses]')).toBeEnabled();
});
