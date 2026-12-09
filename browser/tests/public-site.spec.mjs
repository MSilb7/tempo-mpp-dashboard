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
  await expect(page.locator('#acquisition-panel')).toBeHidden();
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

// Invented v2 partition: the first transaction/payer appears in two service
// groups, so summed group distincts must never become the overall distincts.
function attributedData() {
  const source=structuredClone(data);
  source.schemaVersion=2;source.release='public-service-aggregates-v2';
  source.serviceAttribution={schemaVersion:1,method:'public-catalog-memo-v1',evidence:'model-inferred',confidence:'unverified-memo',
    catalog:{source:'https://mpp.dev/api/services',observedAt:'2026-02-01T00:00:00Z',snapshotSha256:'a'.repeat(64),maxAgeDays:7},historicalValidity:'unverified',
    services:[{id:'service-1',label:'Synthetic Search',status:'resolved'},{id:'service-2',label:'Shared gateway: shared.example',status:'shared_gateway'},{id:'service-3',label:'Unknown service',status:'unknown'}]};
  const group=(service,amountAtomic,movements=1,transactions=1)=>({service,amountAtomic,movements,transactions,payerAddresses:1,recipientAddresses:1});
  const resolved=group('service-1','5000000'),shared=group('service-2','3500000'),unknown=group('service-3','1000000'),later=group('service-1','2000000');
  const totalResolved=group('service-1','7000000',2,2);
  const main=source.windows[0].cells[0];main.serviceBreakdown=[totalResolved,shared,unknown];
  main.series.day[0].serviceBreakdown=[resolved,shared];main.series.day[1].serviceBreakdown=[unknown];main.series.day[2].serviceBreakdown=[later];
  main.series.week[0].serviceBreakdown=[resolved,shared,unknown];main.series.week[1].serviceBreakdown=[later];main.series.month[0].serviceBreakdown=main.serviceBreakdown;
  const token2=source.windows[0].cells[1];token2.serviceBreakdown=[group('service-3','9007199254740993')];
  for(const rows of Object.values(token2.series)) for(const row of rows) row.serviceBreakdown=token2.serviceBreakdown;
  const day=source.windows[1].cells[0];day.serviceBreakdown=[unknown];
  for(const rows of Object.values(day.series)) for(const row of rows) row.serviceBreakdown=[unknown];
  source.windows[1].cells[1].serviceBreakdown=[];
  return source;
}

test('public service attribution preserves coverage, shared gateways, unknowns and exact counts',async({page,previewURL},testInfo)=>{
  await page.clock.install({time:new Date('2026-02-03T12:00:00Z')});
  await openPublic(page,previewURL,attributedData());
  await expect(page.locator('#service-panel')).toBeVisible();
  await expect(page.locator('#acquisition-panel')).toBeHidden();
  await expect(page.locator('#attribution-unavailable')).toBeHidden();
  await expect(page.locator('#amount')).toHaveText('11.5 SYN');
  await expect(page.locator('#tx-count')).toHaveText('3'); // Not sum of per-service distincts (4).
  await expect(page.locator('#payer-count')).toHaveText('1'); // Not sum of per-service distincts (3).
  await expect(page.locator('#service-coverage [data-status=resolved]')).toContainText('2 movements · 50.0% of movements');
  await expect(page.locator('#service-coverage [data-status=resolved]')).toContainText('7 SYN · 60.9% of volume');
  await expect(page.locator('#service-coverage [data-status=shared_gateway]')).toContainText('1 movement · 25.0%');
  await expect(page.locator('#service-coverage [data-status=unknown]')).toContainText('1 SYN · 8.7% of volume');
  await expect(page.locator('#service-panel')).toContainText('before the service filter');
  await expect(page.locator('#service-panel')).toContainText('Catalog-matched memo; unauthenticated');
  await expect(page.locator('#service-panel')).toContainText('Historical validity is unverified');
  await expect(page.locator('#catalog-freshness')).toContainText('Within 7-day freshness limit');
  await expect(page.locator('#catalog-version')).toContainText('aaaaaaaaaaaa · public-catalog-memo-v1');
  await expect(page.getByRole('link',{name:'Public MPP catalog',exact:true})).toHaveAttribute('href','https://mpp.dev/api/services');
  await expect(page.locator('#service-rows tr td:nth-child(2)')).toHaveText(['Resolved service','Shared gateway','Unknown']);
  await page.getByRole('button',{name:'Filter service: Synthetic Search',exact:true}).click();
  await expect(page.locator('#service')).toHaveValue('service-1');
  await expect(page.locator('#amount')).toHaveText('7 SYN');
  await expect(page.locator('#payment-count')).toHaveText('2');
  await expect(page.locator('#tx-count')).toHaveText('2');
  await expect(page.locator('#payer-count')).toHaveText('1');
  await expect(page.locator('#activity-chart [data-period]')).toHaveCount(2);
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText(['2026-01-05','2026-01-19']);
  // Coverage remains explicitly scoped before the service filter.
  await expect(page.locator('#service-coverage [data-status=resolved]')).toContainText('50.0% of movements');
  await page.getByRole('combobox',{name:'Service',exact:true}).selectOption('all');
  await expect(page.locator('#tx-count')).toHaveText('3');
  await page.screenshot({path:testInfo.outputPath('public-services-desktop.png'),fullPage:true});
});

test('public service filters retain custom-range nonadditivity, token isolation and tab state',async({page,previewURL})=>{
  await openPublic(page,previewURL,attributedData());
  await page.getByRole('combobox',{name:'Service',exact:true}).selectOption('service-1');
  await page.getByLabel('Through',{exact:true}).fill('2026-01-08');
  await expect(page.locator('#amount')).toHaveText('5 SYN');
  await expect(page.locator('#payment-count')).toHaveText('1');
  await expect(page.locator('#tx-count')).toHaveText('Unavailable');
  await expect(page.locator('#service-rows tr td:nth-child(5)')).toHaveText(['Unavailable','Unavailable','Unavailable']);
  await expect(page.locator('#service-coverage [data-status=resolved]')).toContainText('52.6% of volume');
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('week');
  await expect(page.locator('#activity-chart [data-period]')).toHaveAttribute('aria-label','2026-01-05: 5 SYN');
  await page.getByRole('combobox',{name:'Service',exact:true}).selectOption('service-2');
  await expect(page.locator('#amount')).toHaveText('3.5 SYN');
  await page.getByRole('button',{name:'Funding',exact:true}).click();
  await expect(page.locator('#service')).toHaveValue('service-2');
  await expect(page.locator('#funding-panel')).toContainText('Reported and inferred funding are excluded');
  await page.getByRole('button',{name:'Overview',exact:true}).click();
  await expect(page.locator('#amount')).toHaveText('3.5 SYN');
  await page.getByRole('button',{name:'All observed dates',exact:true}).click();
  await page.getByRole('combobox',{name:'Token',exact:true}).selectOption('token-2');
  await expect(page.locator('#amount')).toHaveText('0 atomic units');
  await expect(page.locator('#activity-chart [data-period]')).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('does not establish zero chain activity');
  await page.getByRole('combobox',{name:'Service',exact:true}).selectOption('service-3');
  await expect(page.locator('#amount')).toHaveText('9007199254740993 atomic units');
  await expect(page.locator('#service-coverage [data-status=unknown]')).toContainText('100.0% of volume');
  await page.getByLabel('From',{exact:true}).fill('2026-01-20');
  await expect(page.locator('#amount')).toHaveText('—');
  await expect(page.locator('#service-rows tr')).toHaveCount(0);
  await expect(page.locator('#service-empty')).toHaveText('Choose a valid date range to inspect attribution.');
});

test('public service metadata exposes stale catalogs and mobile controls without external data',async({page,previewURL},testInfo)=>{
  await page.clock.install({time:new Date('2026-02-09T00:00:00Z')});
  await page.setViewportSize({width:390,height:844});
  const source=attributedData();source.serviceAttribution.services[0].label='Synthetic <img src=x> Search';
  await openPublic(page,previewURL,source);
  await expect(page.locator('#catalog-freshness')).toContainText('Stale or invalid catalog timestamp — refresh required');
  await expect(page.locator('#service-panel img')).toHaveCount(0);
  await expect(page.locator('#service-rows')).toContainText('Synthetic <img src=x> Search');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('#filter-panel summary').click();
  await page.getByRole('combobox',{name:'Service',exact:true}).selectOption('service-3');
  await expect(page.locator('#amount')).toHaveText('1 SYN');
  await page.screenshot({path:testInfo.outputPath('public-services-mobile.png'),fullPage:true});
});

function acquisitionData() {
  const source=attributedData(), main=source.windows[0].cells[0];
  source.generatedAt='2026-02-03T00:00:00Z';
  source.coverage.end=source.windows[0].end='2026-01-08';
  Object.assign(main,{amountAtomic:'9500000',movements:3,transactions:2});
  main.series.day.pop();main.series.week=[main.series.week[0]];
  main.serviceBreakdown=[main.series.day[0].serviceBreakdown[0],main.serviceBreakdown[1],main.serviceBreakdown[2]];
  main.series.month=[{period:'2026-01-01',amountAtomic:main.amountAtomic,movements:main.movements,
    transactions:main.transactions,payerAddresses:main.payerAddresses,recipientAddresses:main.recipientAddresses,serviceBreakdown:main.serviceBreakdown}];
  source.coverage.acquisition={schemaVersion:1,method:'bounded-memo-campaign-v1',manifestSha256:'b'.repeat(64),
    updatedAt:'2026-02-02T00:00:00Z',sourceKind:'anonymous-public-rpc',tokenCount:2,fingerprintCount:1,
    scope:'memo-selected-receipts',selection:'MPP v1 server OR client fingerprint match; unauthenticated declarations, not project membership',
    completeForDays:false,chainCompletenessVerified:false,candidateCountIsLowerBound:true,
    requestedDays:[
      {date:'2026-01-05',windowsRequested:2,windowsQueried:2,windowsComplete:2,candidatesDiscovered:5,receiptsVerified:5,receiptsPending:0,status:'complete'},
      {date:'2026-01-06',windowsRequested:2,windowsQueried:0,windowsComplete:0,candidatesDiscovered:0,receiptsVerified:0,receiptsPending:0,status:'pending'},
      {date:'2026-01-08',windowsRequested:2,windowsQueried:2,windowsComplete:1,candidatesDiscovered:3,receiptsVerified:2,receiptsPending:1,status:'partial'}],
    totals:{windowsRequested:6,windowsQueried:4,windowsComplete:3,candidatesDiscovered:8,receiptsVerified:7,receiptsPending:1}};
  return source;
}

test('acquisition coverage distinguishes completed, partial and unqueried UTC days without inventing zero payments',async({page,previewURL})=>{
  await openPublic(page,previewURL,acquisitionData());
  await expect(page.locator('#acquisition-panel')).toBeVisible();
  await expect(page.locator('#acquisition-summary')).toHaveText('3/6 windows complete · 7/8 discovered receipts verified');
  await expect(page.locator('#amount')).toHaveText('9.5 SYN');
  await expect(page.locator('#payment-count')).toHaveText('3');
  await expect(page.locator('#activity-chart [data-period]')).toHaveCount(2);
  await expect(page.locator('#comparison-note')).toContainText('uneven or incomplete acquisition coverage');
  await page.locator('#acquisition-panel summary').click();
  await expect(page.locator('#acquisition-selection')).toContainText('server OR client fingerprint match');
  await expect(page.locator('#acquisition-selection')).toContainText('does not establish the originating app');
  await expect(page.locator('#acquisition-panel')).toContainText('before dashboard filters');
  await expect(page.locator('#acquisition-note')).toContainText('unqueried windows may contain additional receipts');
  await expect(page.locator('#acquisition-rows tr td:nth-child(2)')).toHaveText(['Selected windows complete','Pending','Partial']);
  await expect(page.locator('#acquisition-rows tr[data-date="2026-01-06"] td')).toHaveText(['2026-01-06','Pending','0 / 2','0','2','0 / 0','0']);
  await expect(page.locator('#acquisition-rows tr[data-date="2026-01-08"] td')).toHaveText(['2026-01-08','Partial','1 / 2','2','1','2 / 3','1']);
  await page.getByLabel('From',{exact:true}).fill('2026-01-06');
  await page.getByLabel('Through',{exact:true}).fill('2026-01-06');
  for(const id of ['amount','payment-count','tx-count','payer-count','recipient-count']) await expect(page.locator('#'+id)).toHaveText('No observations');
  await expect(page.locator('#status')).toContainText('missing observations do not establish zero activity');
  await expect(page.locator('#activity-chart [data-period]')).toHaveCount(0);
  await expect(page.locator('#aggregate-rows tr')).toHaveCount(0);
  await expect(page.locator('#acquisition-rows tr.acquisition-selected')).toHaveAttribute('data-date','2026-01-06');
  await expect(page.locator('#service-empty')).toContainText('No observed payments');
  await expect(page.locator('#service-coverage [data-status=unknown]')).toContainText('No observations · volume coverage unavailable');
  await page.getByRole('button',{name:'All observed dates',exact:true}).click();
  await page.getByRole('combobox',{name:'Service',exact:true}).selectOption('service-3');
  await expect(page.locator('#amount')).toHaveText('1 SYN');
  await expect(page.locator('#activity-chart [data-period]')).toHaveCount(1);
  await expect(page.locator('#acquisition-summary')).toHaveText('3/6 windows complete · 7/8 discovered receipts verified');
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('week');
  await expect(page.locator('#activity-chart [data-period]')).toHaveAttribute('aria-label','2026-01-05: 1 SYN');
  await expect(page.locator('#payer-count')).toHaveText('1');
});

test('acquisition details fit mobile and retain scope through token and tab filtering',async({page,previewURL},testInfo)=>{
  await page.setViewportSize({width:390,height:844});await openPublic(page,previewURL,acquisitionData());
  await expect(page.locator('#acquisition-summary')).toBeVisible();
  await expect(page.locator('#acquisition-panel')).not.toHaveAttribute('open','');
  expect(await page.locator('#activity-chart').evaluate(el=>el.getBoundingClientRect().top<innerHeight)).toBe(true);
  await page.locator('#acquisition-panel summary').click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('public-acquisition-mobile.png'),fullPage:true});
  await page.locator('#filter-panel summary').click();
  await page.getByRole('combobox',{name:'Token',exact:true}).selectOption('token-2');
  await expect(page.locator('#amount')).toHaveText('9007199254740993 atomic units');
  await page.getByRole('button',{name:'Funding',exact:true}).click();
  await expect(page.locator('#acquisition-summary')).toHaveText('3/6 windows complete · 7/8 discovered receipts verified');
  await expect(page.locator('#funding-panel')).toContainText('Reported and inferred funding are excluded');
  await page.getByRole('button',{name:'Overview',exact:true}).click();
  await expect(page.locator('#token')).toHaveValue('token-2');
});

for (const viewport of [{width:1280,height:900},{width:390,height:844}]) {
  test(`public long-decimal axis labels fit the chart at ${viewport.width}px without changing exact values`,async({page,previewURL})=>{
    await page.setViewportSize(viewport);
    const source=structuredClone(data);
    const row={...first,amountAtomic:'123456789'};
    source.tokens=[source.tokens[0]];
    source.coverage.end=source.coverage.start;
    source.windows=[{id:'all',start:first.period,end:first.period,label:'All observed dates',
      cells:[cell('token-1',row,[row],[row],[{...row,period:'2026-01-01'}])]}];
    await openPublic(page,previewURL,source);
    await expect(page.locator('#amount')).toHaveText('123.456789 SYN');
    await expect(page.locator('#aggregate-rows tr td:nth-child(2)')).toHaveText('123.456789 SYN');
    const bar=page.locator('#activity-chart [data-period]');
    await expect(bar).toHaveAttribute('aria-label','2026-01-05: 123.456789 SYN');
    await expect(bar.locator('title')).toHaveText('2026-01-05: 123.456789 SYN');
    const labels=page.locator('#activity-chart text[text-anchor=end]');
    await expect(labels).toHaveText(['0','30.864198','61.728396','92.592594','123.456792']);
    const boxes=await labels.evaluateAll(nodes=>nodes.map(node=>{
      const box=node.getBBox(),bounds=node.ownerSVGElement.viewBox.baseVal;
      return {label:node.textContent,left:box.x,right:box.x+box.width,min:bounds.x,max:bounds.x+bounds.width};
    }));
    for(const box of boxes) {
      expect(box.left,`left edge of ${box.label}`).toBeGreaterThanOrEqual(box.min);
      expect(box.right,`right edge of ${box.label}`).toBeLessThanOrEqual(box.max);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  });
}
