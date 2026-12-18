import {readFileSync} from 'node:fs';
import {test, expect} from '../fixtures.mjs';
import {deployStatic} from '../../deploy/cloudflare-static.mjs';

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
  for(const [path,file,type] of [['/client-server.mjs','public-site/client-server.mjs','text/javascript'],['/chart-format.mjs','public-site/chart-format.mjs','text/javascript'],['/','public-site/index.html','text/html'],['/app.js','public-site/app.js','text/javascript'],['/style.css','overview.css','text/css']]) {
    await page.route(previewURL+path,route=>route.fulfill({contentType:type,body:readFileSync(new URL('../../'+file,import.meta.url),'utf8')}));
  }
  await page.route(previewURL+'/public-data.json',route=>route.fulfill({json:source}));
  await page.goto(previewURL);
  // Legacy compatibility checks below exercise explicit native-token views.
  if(source.schemaVersion<3) {
    const collapsed=await page.locator('#filter-panel').getAttribute('open')===null;
    if(collapsed) await page.locator('#filter-panel summary').click();
    await page.getByRole('combobox',{name:'Token',exact:true}).selectOption('token-1');
    if(collapsed) await page.locator('#filter-panel summary').click();
  }
}

test('public snapshot links to the existing JSON and describes its coverage and fields',async({page,previewURL})=>{
  await openPublic(page,previewURL);
  const downloadLink=page.locator('#dashboard > footer:last-child').getByRole('link',{name:'Download data (JSON)'});
  await expect(page.locator('#methodology + footer')).toContainText('Download data (JSON)');
  const downloadPromise=page.waitForEvent('download');
  await downloadLink.click();
  const download=await downloadPromise;
  expect(download.suggestedFilename()).toBe('public-data.json');
  expect(download.url()).toBe(previewURL+'/public-data.json');
  await page.getByRole('link',{name:'View methodology'}).click();
  await expect(page.locator('#coverage')).toContainText('Jan 5, 2026 through Jan 19, 2026');
  await expect(page.locator('#download-fields')).toContainText('time-series volumes');
  await expect(page.locator('#footer')).toContainText('Feb 1, 2026');
  await page.locator('#methodology summary').click();
});

test('public BI synchronizes chart, precomputed counts, sorting and window filters',async({page,previewURL},testInfo)=>{
  await openPublic(page,previewURL);
  await expect(page.locator('#mode')).toHaveText('Synthetic aggregate test');

  await expect(page.locator('#acquisition-panel')).toBeHidden();
  await expect(page.locator('#amount')).toHaveText('11.5 SYN');
  await expect(page.locator('#chart-zone')).toBeHidden();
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
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText(['Jan 5, 2026','Jan 19, 2026','Jan 8, 2026']);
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
  await expect(page.locator('#coverage')).toContainText('Acquired Feb 1, 2026');
  await expect(page.locator('#payment-rows, #funding-rows, #funding-composition')).toHaveCount(0);
  await expect(page.locator('#funding-panel')).toContainText('Reported and inferred funding are excluded');
});

test('public BI isolates exact token amounts and treats empty sample cells as unobserved',async({page,previewURL})=>{
  await openPublic(page,previewURL);
  await page.getByRole('combobox',{name:'Token',exact:true}).selectOption('token-2');
  await expect(page.locator('#amount')).toHaveText('9,007,199,254,740,993 atomic units');
  await expect(page.locator('#activity-chart [data-period]')).toHaveAttribute('aria-label','2026-01-05: 9,007,199,254,740,993 atomic units');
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
  await expect(page.locator('#service-panel')).toContainText('before app and tool filters');
  await expect(page.locator('#service-panel')).toContainText('Catalog-matched memo; unauthenticated');
  await expect(page.locator('#service-panel')).toContainText('Historical validity is unverified');
  await expect(page.locator('#catalog-freshness')).toContainText('Within 7-day freshness limit');
  await expect(page.locator('#catalog-version')).toContainText('aaaaaaaaaaaa · public-catalog-memo-v1');
  await expect(page.getByRole('link',{name:'Public MPP catalog',exact:true})).toHaveAttribute('href','https://mpp.dev/api/services');
  await expect(page.locator('#service-rows tr td:nth-child(2)')).toHaveText(['Resolved service','Shared gateway','Unknown']);
  await page.getByRole('button',{name:'Explore service: Synthetic Search',exact:true}).click();
  await expect(page.locator('.destination-unavailable')).toContainText('older snapshot');
  await page.getByRole('button',{name:'Filter dashboard to this service',exact:true}).click();
  await expect(page.locator('#service')).toHaveValue('service-1');
  await expect(page.locator('#amount')).toHaveText('7 SYN');
  await expect(page.locator('#payment-count')).toHaveText('2');
  await expect(page.locator('#tx-count')).toHaveText('2');
  await expect(page.locator('#payer-count')).toHaveText('1');
  await expect(page.locator('#activity-chart [data-period]')).toHaveCount(2);
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText(['Jan 5, 2026','Jan 19, 2026']);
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
  await expect(page.locator('#amount')).toHaveText('9,007,199,254,740,993 atomic units');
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
  await expect(page.locator('#acquisition-rows tr[data-date="2026-01-06"] td')).toHaveText(['Jan 6, 2026','Pending','0 / 2','0','2','0 / 0','0']);
  await expect(page.locator('#acquisition-rows tr[data-date="2026-01-08"] td')).toHaveText(['Jan 8, 2026','Partial','1 / 2','2','1','2 / 3','1']);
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
  await expect(page.locator('#amount')).toHaveText('9,007,199,254,740,993 atomic units');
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
    await bar.focus();
    const tip=page.locator('#activity-chart').getByRole('tooltip');
    await expect(tip.locator('strong')).toHaveText('Jan 5, 2026');
    await tip.getByText('Exact value',{exact:true}).click();
    await expect(tip.locator('details div')).toHaveText('123.456789 SYN');
    await bar.press('Escape');
    const labels=page.locator('#activity-chart text[text-anchor=end]');
    await expect(labels).toHaveText(['0','50','100','150']);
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

// Synthetic v3 values deliberately reuse a transaction/payer across tokens.
// The precomputed union is smaller than summed token counts.
function usageData({days=3,unknown=false}={}) {
  const source=attributedData();
  source.schemaVersion=3;source.release='public-usage-aggregates-v3';
  source.generatedAt=source.serviceAttribution.catalog.observedAt=new Date().toISOString();
  source.valuation={method:'reviewed-token-peg-v1',currency:'USD',marketPrice:false};
  source.tokens=[{id:'all',symbol:'USD',decimals:6,usdPeg:null,usdBasis:null},
    {id:'token-1',symbol:'SYN-USD',decimals:6,usdPeg:'1',usdBasis:'stablecoin-peg'},
    {id:'token-2',symbol:'SYN-CREDIT',decimals:2,usdPeg:unknown?null:'1',usdBasis:unknown?null:'credit-face-value'}];
  const events=[
    {token:'token-1',amount:1000000n,time:'2026-01-05T00:01:00Z',tx:'A'},
    {token:'token-1',amount:1000000n,time:'2026-01-05T00:02:00Z',tx:'B'},
    {token:'token-2',amount:200n,time:'2026-01-05T00:02:00Z',tx:'B'},
    {token:'token-1',amount:500000n,time:'2026-01-05T01:01:00Z',tx:'C'}];
  const metrics=(rows,token)=>{
    const valued=rows.filter(r=>source.tokens.find(t=>t.id===r.token).usdPeg==='1');
    const amount=token==='all'?valued.reduce((n,r)=>n+r.amount*(r.token==='token-2'?10000n:1n),0n):rows.reduce((n,r)=>n+r.amount,0n);
    const counts={amountAtomic:String(amount),movements:rows.length,transactions:new Set(rows.map(r=>r.tx)).size,
      payerAddresses:rows.length?1:0,recipientAddresses:rows.length?1:0,valuedMovements:valued.length,unvaluedMovements:rows.length-valued.length};
    return {...counts,serviceBreakdown:rows.length?[{service:'service-1',...counts}]:[]};
  };
  const end=new Date(Date.UTC(2026,0,5+days-1)).toISOString().slice(0,10);
  const cells=source.tokens.map(({id:token})=>{
    const selected=events.filter(e=>token==='all' || e.token===token);
    const series={};
    for(const cadence of ['minute','hour','day','week','month']) {
      if(cadence==='minute' && days>=31 || cadence==='hour' && days>=366) {series[cadence]=null;continue;}
      const groups=new Map();
      for(const e of selected) {
        const period=cadence==='minute'?e.time:cadence==='hour'?e.time.slice(0,13)+':00:00Z':cadence==='month'?'2026-01-01':'2026-01-05';
        if(!groups.has(period)) groups.set(period,[]);groups.get(period).push(e);
      }
      series[cadence]=[...groups].map(([period,rows])=>({period,...metrics(rows,token)}));
    }
    return {token,...metrics(selected,token),series};
  });
  source.coverage.start='2026-01-05';source.coverage.end=end;
  source.windows=[{id:'all',start:'2026-01-05',end,label:'All observed dates',cells}];
  return source;
}

test('synthetic v3 browser oracle satisfies the independent deployment guard without networking',async()=>{
  for(const source of [usageData(),usageData({unknown:true}),usageData({days:31}),usageData({days:366})]) {
    const files=Object.fromEntries(['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'].map((path,i)=>[path,
      {hash:String(i).repeat(32),size:1,type:'text/plain',base64:Buffer.from(path==='/public-data.json'?JSON.stringify(source):'synthetic').toString('base64')}]));
    let reached=false;
    const stop=async()=>{reached=true;throw new Error('synthetic-stop-before-network');};
    await expect(deployStatic(stop,stop,'synthetic-account','synthetic-site',{files,headers:''})).rejects.toThrow('synthetic-stop-before-network');
    expect(reached).toBe(true);
  }
});

test('all tokens default uses exact USD-equivalent union counts and preserves native denominations',async({page,previewURL})=>{
  await openPublic(page,previewURL,usageData());
  await expect(page.locator('#token')).toHaveValue('all');
  await expect(page.locator('#token option:checked')).toHaveText('All tokens');
  await expect(page.locator('#amount')).toHaveText('$4.50');
  await expect(page.locator('#payment-count')).toHaveText('4');
  await expect(page.locator('#tx-count')).toHaveText('3');
  await expect(page.locator('#payer-count')).toHaveText('1');
  await expect(page.locator('#valuation-note')).toContainText('credit face value');
  await expect(page.locator('#valuation-note')).toContainText('not market price or revenue');
  await page.getByRole('combobox',{name:'Token',exact:true}).selectOption('token-2');
  await expect(page.locator('#amount')).toHaveText('$2.00');
  await expect(page.locator('#amount-native')).toHaveText('2 SYN-CREDIT');
  await expect(page.locator('#valuation-note')).toContainText('credit face value');
  await page.getByRole('button',{name:'Funding',exact:true}).click();
  await expect(page.locator('#funding-panel')).toContainText('Unknown origin is not free or confirmed paid');
  await expect(page.locator('#funding-panel')).toContainText('user-reported paid, operator-reported paid, inferred paid');
});

test('minute and hour groupings preserve intraday spacing, exact values and selection counts',async({page,previewURL})=>{
  await openPublic(page,previewURL,usageData());
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('minute');
  const bars=page.locator('#activity-chart [data-period]');
  await expect(bars).toHaveCount(3);
  await expect(bars.nth(1)).toHaveAttribute('aria-label','2026-01-05T00:02:00Z: 3 USD');
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText(['Jan 5, 2026, 00:01 UTC','Jan 5, 2026, 00:02 UTC','Jan 5, 2026, 01:01 UTC']);
  const xs=await bars.evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('x'))));
  expect((xs[2]-xs[1])/(xs[1]-xs[0])).toBeCloseTo(59);
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('hour');
  await expect(bars).toHaveCount(2);
  await expect(bars.first()).toHaveAttribute('aria-label','2026-01-05T00:00:00Z: 4 USD');
  await expect(page.locator('#payer-count')).toHaveText('1');
  await expect(page.locator('#amount')).toHaveText('$4.50');
  await page.getByLabel('Through',{exact:true}).fill('2026-02-04'); // 31 inclusive days.
  await expect(page.locator('#cadence option[value=minute]')).toBeHidden();
  await expect(page.locator('#cadence')).toHaveValue('hour');
  await page.getByLabel('Through',{exact:true}).fill('2027-01-05'); // 366 inclusive days.
  await expect(page.locator('#cadence option[value=hour]')).toBeHidden();
  await expect(page.locator('#cadence')).toHaveValue('day');
  await page.getByRole('button',{name:'All observed dates',exact:true}).click();
  await expect(page.locator('#cadence option[value=minute]')).not.toBeDisabled();
});

test('missing intraday timestamps and unknown valuations remain explicit',async({page,previewURL})=>{
  const source=usageData({unknown:true});
  for(const cell of source.windows[0].cells) cell.series.minute=cell.series.hour=null;
  await openPublic(page,previewURL,source);
  await expect(page.locator('#amount')).toHaveText('$2.50 (partial)');
  await expect(page.locator('#service-coverage [data-status=resolved]')).toContainText('100.0% of valued USD subtotal');
  await expect(page.locator('#valuation-note')).toContainText('1 unvalued movements excluded');
  await expect(page.locator('#cadence option[value=minute]')).toBeDisabled();
  await expect(page.locator('#cadence option[value=hour]')).toBeDisabled();
  await page.getByRole('combobox',{name:'Token',exact:true}).selectOption('token-2');
  await expect(page.locator('#amount')).toHaveText('2 SYN-CREDIT');
  await expect(page.locator('#valuation-note')).toHaveText('Native token amount; USD valuation unavailable.');
});

for(const width of [1280,390]) test(`sticky analysis tabs remain usable after scrolling at ${width}px`,async({page,previewURL})=>{
  await page.setViewportSize({width,height:844});await openPublic(page,previewURL,usageData());
  await page.locator('#methodology').scrollIntoViewIfNeeded();
  expect(await page.evaluate(()=>scrollY)).toBeGreaterThan(0);
  const header=await page.locator('.sidebar').boundingBox();
  expect(header.y).toBeCloseTo(0);
  await page.getByRole('button',{name:'Funding',exact:true}).click();
  await expect(page.locator('#funding-panel')).toBeVisible();
  const title=await page.locator('#view-title').boundingBox();
  const nav=await page.locator('.sidebar').boundingBox();
  expect(title.y).toBeGreaterThanOrEqual(nav.y+nav.height);
  await expect(page.locator('#token')).toHaveValue('all');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('dense minute charts retain all points with bounded labels and a paginated exact table',async({page,previewURL})=>{
  const source=usageData();
  const base=source.windows[0].cells[0].series.minute[0];
  source.windows[0].cells[0].series.minute=Array.from({length:1001},(_,i)=>({...base,period:new Date(Date.UTC(2026,0,5,0,i<500?i:i+1)).toISOString().replace('.000Z','Z')}));
  await openPublic(page,previewURL,source);
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('minute');
  await expect(page.locator('#activity-chart path[aria-label]')).toHaveAttribute('aria-label','1,001 observed buckets; exact values in the paginated table');
  const line=await page.locator('#activity-chart path[aria-label]').getAttribute('d');
  expect(line.match(/[ML]/g)).toHaveLength(1001);
  expect(line.match(/M/g)).toHaveLength(2); // Break at the missing minute.
  const marks=page.locator('#activity-chart path[data-observed-points]');
  await expect(marks).toHaveAttribute('data-observed-points','1001');
  expect((await marks.getAttribute('d')).match(/v0.01/g)).toHaveLength(1001); // Isolated points stay visible.
  expect(await page.locator('#activity-chart text').count()).toBeLessThan(20);
  await expect(page.locator('#aggregate-rows tr')).toHaveCount(100);
  await expect(page.locator('#period-page')).toHaveText('1,001 observed buckets · Page 1 of 11');
  await page.getByRole('button',{name:'Next periods',exact:true}).click();
  await expect(page.locator('#period-page')).toHaveText('1,001 observed buckets · Page 2 of 11');
  await expect(page.locator('#aggregate-rows tr:first-child td:first-child')).toHaveText('Jan 5, 2026, 01:40 UTC');
});

test('legacy All avoids adding native token amounts or per-token distinct counts',async({page,previewURL})=>{
  await openPublic(page,previewURL,data);
  await page.getByRole('combobox',{name:'Token',exact:true}).selectOption('all');
  await expect(page.locator('#amount')).toHaveText('USD unavailable');
  await expect(page.locator('#payment-count')).toHaveText('5');
  await expect(page.locator('#payer-count')).toHaveText('Unavailable');
  await expect(page.locator('#tx-count')).toHaveText('Unavailable');
  await expect(page.locator('#valuation-note')).toContainText('Combined USD unavailable in this legacy export');
});


test('fully unvalued all-token selections stay unavailable through resize and service coverage',async({page,previewURL})=>{
  const source=usageData({unknown:true});
  for(const token of source.tokens) {token.usdPeg=null;token.usdBasis=null;}
  for(const cell of source.windows[0].cells) {
    const visit=object=>{
      if(Array.isArray(object)) {object.forEach(visit);return;}
      if(!object || typeof object!=='object') return;
      if('movements' in object) {object.valuedMovements=0;object.unvaluedMovements=object.movements;if(cell.token==='all') object.amountAtomic='0';}
      Object.values(object).forEach(visit);
    };visit(cell);
  }
  await openPublic(page,previewURL,source);
  await expect(page.locator('#amount')).toHaveText('USD unavailable');
  await expect(page.locator('#service-coverage [data-status=resolved]')).toContainText('USD unavailable');
  await expect(page.locator('#service-rows tr td:nth-child(3)')).toHaveText('USD unavailable');
  await expect(page.locator('#activity-chart')).toContainText('USD volume unavailable for this selection');
  await expect(page.locator('#activity-chart svg')).toHaveCount(0);
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('#activity-chart')).toContainText('USD volume unavailable for this selection');
  await expect(page.locator('#activity-chart svg')).toHaveCount(0);
  await expect(page.locator('#payment-count')).toHaveText('4');
});

test('public currency axes and calendar labels stay concise with exact details intact',async({page,previewURL},testInfo)=>{
  const source=usageData();
  await openPublic(page,previewURL,source);
  await expect(page.locator('#activity-chart text[text-anchor=end]')).toHaveText(['$0','$1','$2','$3','$4','$5']);
  await expect(page.locator('#activity-chart [data-axis=date]')).toHaveText(['Jan 5']);
  await expect(page.locator('#amount')).toHaveText('$4.50');
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('month');
  await expect(page.locator('#activity-chart [data-axis=date]')).toHaveText(['Jan 2026']);
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText(['Jan 2026']);
  await page.getByRole('combobox',{name:'Group chart by',exact:true}).selectOption('hour');
  await expect(page.locator('#activity-chart [data-axis=date]').first()).toContainText('Jan 5, 00:00 UTC');
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:testInfo.outputPath('formatted-chart-mobile.png'),fullPage:true});
  const bounds=await page.locator('#activity-chart text').evaluateAll(nodes=>nodes.map(n=>{const b=n.getBBox();return {box:{x:b.x,width:b.width},width:n.ownerSVGElement.viewBox.baseVal.width};}));
  for(const {box,width} of bounds) {expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);}
});

test('millions use compact currency ticks and cross-year daily axes retain years',async({page,previewURL},testInfo)=>{
  const large=usageData();
  const scaleAmounts=value=>{if(!value || typeof value!=='object') return;
    for(const [key,item] of Object.entries(value)) {if(key==='amountAtomic') value[key]=String(BigInt(item)*10000000n);else scaleAmounts(item);}
  };
  scaleAmounts(large);
  await openPublic(page,previewURL,large);
  await expect(page.locator('#activity-chart text[text-anchor=end]')).toHaveText(['$0','$10M','$20M','$30M','$40M','$50M']);
  await expect(page.locator('#activity-chart [data-period]')).toHaveAttribute('aria-label','2026-01-05: 45,000,000 USD');
  const center=await page.locator('#activity-chart [data-period]').evaluate(n=>Number(n.getAttribute('x'))+Number(n.getAttribute('width'))/2);
  const dateX=await page.locator('#activity-chart [data-axis=date]').getAttribute('x');
  expect(Number(dateX)).toBeCloseTo(center);
  await page.screenshot({path:testInfo.outputPath('compact-millions-desktop.png'),fullPage:true});
  const years=structuredClone(data);
  years.tokens=[years.tokens[0]];
  years.coverage.start='2026-12-31';years.coverage.end='2027-01-01';
  years.windows=[{id:'all',start:years.coverage.start,end:years.coverage.end,label:'All observed dates',cells:[
    cell('token-1',{...all,amountAtomic:'9500000',movements:3,transactions:2},[{...first,period:'2026-12-31'},{...second,period:'2027-01-01'}],[],[])]}];
  await openPublic(page,previewURL,years);
  const dates=await page.locator('#activity-chart [data-axis=date]').allTextContents();
  expect(dates).toContain('Dec 31, 2026');
  // Sparse labels may omit the last point at a narrow edge; every shown label
  // must include its year, and the exact table contains both boundary dates.
  expect(dates.every(d=>/2026|2027/.test(d))).toBe(true);
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText(['Dec 31, 2026','Jan 1, 2027']);
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText(['Dec 31, 2026','Jan 1, 2027']);
});

for(const width of [1280,390]) test(`public exact tables and counters stay readable and sort numerically at ${width}px`,async({page,previewURL},testInfo)=>{
  await page.setViewportSize({width,height:844});
  const source=structuredClone(data);
  // Invented aggregate-only display fixture with 9,000 versus 12,000: lexical sorting would be wrong.
  const c=source.windows[0].cells[0];c.amountAtomic='22000000000';
  const seen=new WeakSet();
  function scaleCounts(value) {
    if(!value || typeof value!=='object' || seen.has(value)) return;seen.add(value);
    for(const [key,v] of Object.entries(value)) {
      if(['movements','transactions','payerAddresses','recipientAddresses'].includes(key)) value[key]=v*1000;
      else scaleCounts(v);
    }
  }
  scaleCounts(source);
  c.series.day[0].amountAtomic='9000000000';c.series.day[1].amountAtomic='12000000000';c.series.day[2].amountAtomic='1000000000';
  c.series.week[0].amountAtomic='21000000000';c.series.week[1].amountAtomic='1000000000';
  c.series.month[0].amountAtomic='22000000000';
  const selected=source.windows[1].cells[0];selected.amountAtomic='12000000000';
  for(const rows of Object.values(selected.series)) for(const row of rows) row.amountAtomic='12000000000';
  await openPublic(page,previewURL,source);
  await expect(page.locator('#amount')).toHaveText('22,000 SYN');
  await expect(page.locator('#payment-count')).toHaveText('4,000');
  await expect(page.locator('#tx-count')).toHaveText('3,000');
  await expect(page.locator('#payer-count')).toHaveText('1,000');
  await page.getByRole('combobox',{name:'Sort periods by',exact:true}).selectOption('amountAtomic');
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText(['Jan 8, 2026','Jan 5, 2026','Jan 19, 2026']);
  await expect(page.locator('#aggregate-rows tr td:nth-child(2)')).toHaveText(['12,000 SYN','9,000 SYN','1,000 SYN']);
  const table=page.getByRole('table',{name:'Observed periods',exact:true});
  await expect(table.getByRole('columnheader',{name:'Movements',exact:true})).toHaveAttribute('scope','col');
  await expect(page.locator('#aggregate-rows td').nth(1)).toHaveCSS('font-variant-numeric','tabular-nums');
  const region=page.getByRole('region',{name:'Observed periods scroll area',exact:true});
  await region.evaluate(el=>{el.scrollLeft=0;});await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:testInfo.outputPath(`exact-public-table-${width}.png`),fullPage:true});
  await region.focus();await expect(region).toBeFocused();
  if(width<800) {await page.keyboard.press('ArrowRight');await expect.poll(()=>region.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(width<800) await page.locator('#filter-panel summary').click();
  await page.getByRole('combobox',{name:'Period',exact:true}).selectOption('day:2026-01-08');
  await expect(page.locator('#amount')).toHaveText('12,000 SYN');
  await expect(page.locator('#payment-count')).toHaveText('1,000');
  await expect(page.locator('#aggregate-rows tr')).toHaveCount(1);
});

function destinationsData() {
  const d=JSON.parse(readFileSync(new URL('../data/public-destinations.json',import.meta.url),'utf8'));
  d.generatedAt=d.serviceAttribution.catalog.observedAt=new Date().toISOString();return d;
}
test('synthetic recipient browser fixture passes the independent public upload guard',async()=>{
  const data=destinationsData();expect(data.synthetic).toBe(true);
  const files=Object.fromEntries(['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'].map(path=>[path,{base64:Buffer.from(path==='/public-data.json'?JSON.stringify(data):'synthetic').toString('base64')}]));
  let reached=false;
  await expect(deployStatic(async()=>{reached=true;throw Error('stop-before-network')},()=>{throw Error('unexpected-fetch')},'synthetic','synthetic',{files})).rejects.toThrow('stop-before-network');expect(reached).toBe(true);
});
for(const mobile of [false,true])test(`service drilldown reconciles concentration, ranking, exact USD and filters (${mobile?'mobile':'desktop'})`,async({page,previewURL},testInfo)=>{
  if(mobile)await page.setViewportSize({width:390,height:844});
  await openPublic(page,previewURL,destinationsData());
  await expect(page.locator('#cadence-note')).toContainText('UTC buckets. Minute: under 31 days');
  await expect(page.locator('#amount')).toHaveText('$62.12 (partial)');
  await page.locator('#amount-exact summary').click();await expect(page.locator('#amount-exact')).toContainText('62.123457 USD (partial)');
  const expand=page.getByRole('button',{name:'Explore service: Unknown service',exact:true});await expand.focus();await page.keyboard.press('Enter');
  await expect(expand).toHaveAttribute('aria-expanded','true');await expect(page.locator('#service')).toHaveValue('all');
  const detail=page.getByRole('region',{name:'Unknown service details',exact:true});
  await expect(detail).toContainText('54.123457 USD (partial)');await expect(detail).toContainText('10 movements · 7 transactions · 2 payer addresses');
  await expect(detail.locator('.destination-concentration')).toContainText('55.7% of valued USD subtotal');
  await expect(detail.locator('.destination-concentration')).toContainText('98.2% of valued USD subtotal');
  const rows=detail.locator('.destination-table tbody tr');await expect(rows).toHaveCount(5);
  await expect(rows.first()).toHaveAttribute('data-address','0x0000000000000000000000000000000000000001');
  await expect(rows.first()).toContainText('30.123457 USD');
  await expect(detail.locator('.service-chart [data-period]')).toHaveCount(3);
  await expect(detail.locator('.service-chart [data-period]').first()).toHaveAttribute('aria-label','2026-01-01: 21.123456 USD (partial)');
  await detail.getByRole('button',{name:'Next destinations',exact:true}).click();await expect(rows).toHaveCount(1);await expect(rows.first()).toHaveAttribute('data-address','0x0000000000000000000000000000000000000006');
  await detail.getByRole('combobox',{name:'Rank destinations by',exact:true}).selectOption('transactions');await expect(rows).toHaveCount(5);
  await expect(rows.nth(1)).toContainText('11 USD (partial)');await expect(rows.nth(1).locator('td').nth(5)).toHaveText('2');
  await detail.getByRole('combobox',{name:'Service chart metric',exact:true}).selectOption('transactions');
  await expect(detail.locator('.service-chart [data-period]').first()).toHaveAttribute('aria-label','2026-01-01: 2 transactions');
  // Full addresses and exact values stay keyboard reachable on narrow tables.
  const scroll=detail.getByRole('region',{name:'Unknown service recipient table',exact:true});await scroll.focus();await page.keyboard.press('ArrowRight');
  if(mobile) {
    expect(await scroll.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
    await expect.poll(()=>scroll.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  }
  await scroll.evaluate(el=>{el.scrollLeft=0;el.blur();});
  await page.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';scrollTo({top:0,behavior:'instant'});});
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
  await page.screenshot({path:testInfo.outputPath('service-destinations.png'),fullPage:true});
  await detail.getByRole('button',{name:'Filter dashboard to this service',exact:true}).click();
  await expect(detail.getByRole('button',{name:'Filter dashboard to this service',exact:true})).toBeFocused();
  await expect(page.locator('#amount')).toHaveText('$54.12 (partial)');await expect(page.locator('#tx-count')).toHaveText('7');
  // A non-precomputed range keeps additive ranking but does not sum daily distincts.
  if(await page.locator('#filter-panel').getAttribute('open')===null)await page.locator('#filter-panel summary').click();
  await page.locator('#from').fill('2026-01-02');await page.locator('#from').dispatchEvent('change');
  await expect(page.locator('#amount')).toHaveText('$33.00');await expect(page.locator('#tx-count')).toHaveText('Unavailable');
  await expect(detail.locator('.detail-totals')).toContainText('33.000001 USD');
  await expect(detail.getByRole('combobox',{name:'Rank destinations by'}).locator('option[value=transactions]')).toBeDisabled();
  await expect(detail.locator('.destination-table tbody tr').first().locator('td').nth(5)).toHaveText('Unavailable');
  await page.locator('#from').fill('');await page.locator('#from').dispatchEvent('change');await expect(detail).toHaveCount(0);
});


test('USD coverage disclosures do not turn invalid or unobserved ranges into exact zero claims',async({page,previewURL})=>{
  await openPublic(page,previewURL,destinationsData());
  await page.locator('#from').fill('');await page.locator('#from').dispatchEvent('change');
  await expect(page.locator('#service-coverage .exact-value')).toHaveCount(0);
  await page.locator('#to').fill('2026-01-05');await page.locator('#to').dispatchEvent('change');
  await page.locator('#from').fill('2026-01-04');await page.locator('#from').dispatchEvent('change');
  await expect(page.locator('#service-coverage .exact-value')).toHaveCount(0);
});

function composedAcquisitionData(){
 const d=acquisitionData(),a=structuredClone(d.coverage.acquisition),b=structuredClone(a);b.manifestSha256='c'.repeat(64);
 const u=d.coverage.acquisition;u.schemaVersion=2;u.method='bounded-memo-composition-v1';u.manifestSha256='d'.repeat(64);u.campaigns=[a,b];
 for(const row of [...u.requestedDays,u.totals])for(const k of ['windowsRequested','windowsQueried','windowsComplete'])row[k]*=2;
 return d;
}
test('composed coverage deduplicates receipts but retains campaign window work and source evidence',async({page,previewURL})=>{
 const d=composedAcquisitionData();await page.setViewportSize({width:390,height:844});await openPublic(page,previewURL,d);
 await expect(page.locator('#acquisition-summary')).toHaveText('6/12 windows complete · 7/8 discovered receipts verified');
 await page.locator('#acquisition-panel > summary').click();await expect(page.locator('#acquisition-note')).toContainText('2 pinned campaigns combined');
 await page.getByText('Coverage by source campaign',{exact:true}).click();await expect(page.locator('.campaign-coverage')).toContainText('Campaign 2');await expect(page.locator('.campaign-coverage')).toContainText('7/8 receipts verified');
 await expect(page.locator('#payment-count')).toHaveText('3');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('independent upload guard admits bounded composition and rejects altered child coverage',async()=>{
 const d=composedAcquisitionData();d.generatedAt=d.serviceAttribution.catalog.observedAt=new Date().toISOString();const files=Object.fromEntries(['/index.html','/app.js','/style.css','/404.html','/robots.txt','/public-data.json'].map(p=>[p,{base64:Buffer.from(p==='/public-data.json'?JSON.stringify(d):'synthetic').toString('base64'),size:1,hash:'a'.repeat(32),type:'text/plain'}]));
 const stop=async()=>{throw Error('stop-before-network')};
 await expect(deployStatic(stop,stop,'synthetic','synthetic',{files,headers:''})).rejects.toThrow('stop-before-network');
 d.coverage.acquisition.campaigns[0].privateJob='private';files['/public-data.json'].base64=Buffer.from(JSON.stringify(d)).toString('base64');
 await expect(deployStatic(stop,stop,'synthetic','synthetic',{files,headers:''})).rejects.not.toThrow('stop-before-network');
});

test('sparse activity uses local intraday labels and keeps calendar boundaries',async({page,previewURL},info)=>{
  await openPublic(page,previewURL,usageData());
  await page.selectOption('#cadence','hour');
  await page.selectOption('#chart-zone','local');
  await page.selectOption('#chart-group','servers');
  const chart=page.locator('#activity-chart');
  await expect(chart.locator('[data-period]')).toHaveCount(2);
  await expect(page.locator('#aggregate-rows tr td:first-child').first()).toHaveText('Jan 4, 2026, 19:00 GMT-5');
  await expect(page.locator('#chart-group option[value=clients]')).toBeDisabled();
  expect((await chart.locator('svg').boundingBox()).width).toBeLessThan(400);
  await page.setViewportSize({width:390,height:844});
  await page.locator('#activity').screenshot({path:info.outputPath('hours.png')});
  await page.selectOption('#chart-type','lines');
  await page.locator('#filter-panel summary').click();
  await page.selectOption('#cadence','minute');
  expect((await chart.locator('path[aria-label]').getAttribute('d')).match(/M/g)).toHaveLength(2);
  await page.selectOption('#cadence','day');
  await expect(page.locator('#aggregate-rows tr td:first-child')).toHaveText('Jan 5, 2026');
});

test('dense grouped lines support keyboard inspection',async({page,previewURL})=>{
  const source=usageData(),cell=source.windows[0].cells[0];
  const first=cell.series.minute[0];
  cell.series.minute=Array.from({length:501},(_,i)=>({...first,period:new Date(Date.UTC(2026,0,5,0,i)).toISOString().replace('.000Z','Z')}));
  await openPublic(page,previewURL,source);
  await page.selectOption('#cadence','minute');
  await page.selectOption('#chart-group','servers');
  const slider=page.locator('#activity-chart [role=slider]');
  await slider.focus();
  await slider.press('ArrowRight');
  await expect(page.locator('#activity-chart [role=tooltip]')).toContainText('00:01 UTC');
  await slider.press('Escape');
  await expect(page.locator('#activity-chart [role=tooltip]')).toBeHidden();
});

test('shared time filter switches the coverage clock and hourly labels without changing UTC dates',async({page,previewURL},info)=>{
  const source=usageData({days:1});
  source.schemaVersion=6;
  source.release='public-broad-usage-v6';
  const acquisition=acquisitionData().coverage.acquisition;
  source.coverage.acquisition={...acquisition,schemaVersion:3,method:'broad-hourly-v1',
    scope:'native-mpp-v1-all-fingerprints',requestedDays:[{...acquisition.requestedDays[0],
      status:'provisional',fromUtc:'2026-01-05T00:00:00Z',untilUtc:'2026-01-05T02:00:00Z'}]};
  await openPublic(page,previewURL,source);
  const zone=page.locator('#filter-panel').getByLabel('Time zone');
  await expect(zone).toHaveValue('utc');
  expect((await zone.boundingBox()).y).toBe((await page.locator('#cadence').boundingBox()).y);
  await zone.selectOption('local');
  await expect(page.locator('#coverage-summary')).toContainText('Jan 4, 2026, 19:00 GMT-5');
  await expect(page.locator('#cadence option:checked')).toHaveText('Hour (local)');
  await expect(page.locator('#from')).toHaveValue('2026-01-05');
  await page.locator('#filter-panel').screenshot({path:info.outputPath('time-filter.png')});
  await page.setViewportSize({width:390,height:844});
  await page.locator('#filter-panel summary').click();
  await expect(zone).toHaveValue('local');
  await zone.selectOption('utc');
  await expect(page.locator('#coverage-summary')).toContainText('Jan 5, 2026, 00:00:00 UTC');
  await expect(page.locator('#payment-count')).toHaveText('4');
  expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true);
});

test('historical days drill into verified hours without zero-filling gaps',async({page,previewURL})=>{
  const end=Date.parse('2026-02-02T00:00:00Z');
  await page.route(previewURL+'/history.json',route=>route.fulfill({json:{version:1,end,
    days:[['2026-01-30',1,4,2,2,2,1,'0'],['2026-02-01',1,4,1,2,1,0,'1234567']]}}));
  await page.route(previewURL+'/history/2026-02.json',route=>route.fulfill({json:{version:1,end,
    hours:[[end-3600000,4,1,2,1,0,'1234567']]}}));
  await openPublic(page,previewURL);
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:850});
    await page.locator('[data-tab=history]').click();
    await expect(page).toHaveURL(/#history$/);
    await page.reload();
    await expect(page.locator('#lineage-note')).toBeVisible();
    await expect(page.locator('#aisa-note')).toBeVisible();
    await expect(page.locator('#lineage-note')).toContainText('volume can exceed what customers paid');
    await expect(page.locator('#aisa-note')).toContainText('Gross totals include AIsa payments linked to circular funding');
    await expect(page.locator('#history-hours')).toHaveText('2 / 72');
    await expect(page.locator('#history-count')).toHaveText('4');
    await expect(page.locator('#history-txs')).toHaveText('3');
    await expect(page.locator('#history-results')).toBeVisible();
    await page.locator('#history-rows button').first().click();
    await expect(page.locator('.history-hour')).toHaveCount(24);
    await expect(page.locator('.history-hour').first()).toContainText('23:00 UTC');
    await expect(page.locator('.history-hour').last()).toContainText('Outside coverage');
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth+1)).toBe(true);
    await page.locator('#history-group').selectOption('month');
    await page.locator('#history-rows button').first().click();
    await expect(page.locator('#history-hours')).toHaveText('1 / 24');
    await page.locator('[data-tab=overview]').click();
    await expect(page.locator('#lineage-note')).toBeVisible();
    await expect(page.locator('#aisa-note')).toBeVisible();
    await expect(page.locator('#methodology')).toContainText('both transfers count when observed');
    await expect(page.locator('#methodology')).toContainText('Gross payment counts and volume include these payments');
    await expect(page.locator('#filter-panel')).toBeVisible();
  }
});
