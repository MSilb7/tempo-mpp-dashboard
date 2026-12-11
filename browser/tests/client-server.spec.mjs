import {readFileSync} from 'node:fs';
import {test,expect} from '../fixtures.mjs';
const fixture=()=>JSON.parse(readFileSync(new URL('../data/client-server.json',import.meta.url)));
async function open(page,url,data=fixture()){
 for(const [path,file,type]of [['/','public-site/index.html','text/html'],['/app.js','public-site/app.js','text/javascript'],['/client-server.mjs','public-site/client-server.mjs','text/javascript'],['/chart-format.mjs','public-site/chart-format.mjs','text/javascript'],['/style.css','overview.css','text/css']])await page.route(url+path,r=>r.fulfill({contentType:type,body:readFileSync(new URL('../../'+file,import.meta.url),'utf8')}));
 await page.route(url+'/public-data.json',r=>r.fulfill({json:data}));await page.goto(url);
 await expect(page.locator('#dashboard')).toBeVisible();
}
test('business headings, exact app/tool metrics, expansion, unknowns and comparison horizons',async({page,previewURL},info)=>{
 await open(page,previewURL);await expect(page.locator('#payment-count')).toHaveText('141');await expect(page.locator('#tx-count')).toHaveText('56');
 const apps=page.locator('[data-graph=clients]'),tools=page.locator('[data-graph=servers]'),edges=page.locator('[data-graph=edges]');
 await expect(apps.getByRole('heading',{name:'Apps & clients',exact:true})).toBeVisible();await expect(tools).toContainText('server field');
 await expect(apps).toContainText('not necessarily a frontend');
 await apps.getByRole('button',{name:'▸ Example App 1',exact:true}).click();await expect(apps).toContainText('Payer-address concentration');await expect(apps).toContainText('Exact USD:');
 await apps.getByRole('searchbox').fill('Unknown');await apps.getByRole('searchbox').press('Enter');await expect(apps).toContainText('Unknown app');
 await page.locator('#comparison-horizon').selectOption('90');await expect(apps).toContainText('Unavailable');
 await page.locator('#comparison-horizon').selectOption('28');await expect(page.locator('#client-server-analysis')).toContainText('Jan 1, 2026');
 const flow=page.locator('#payment-flow');const values=await flow.locator('[data-flow-value]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-flow-value')));expect(values.reduce((n,v)=>n+BigInt(v),0n)).toBe(BigInt(fixture().windows[0].cells[0].amountAtomic));
 await flow.getByRole('combobox',{name:'Flow metric'}).selectOption('movements');await expect(flow).toContainText('141 payments');
 await page.getByRole('button',{name:'Funding',exact:true}).click();await expect(page.locator('#funding-panel')).toContainText('Reported and inferred funding are excluded');await page.getByRole('button',{name:'Overview',exact:true}).click();
 await page.screenshot({path:info.outputPath('app-tool-overview.png'),fullPage:true});
});
test('partial coverage, custom dates, service filter and mobile remain honest',async({page,previewURL},info)=>{
 const d=fixture();for(const w of d.clientServer.windows)for(const c of w.cells)for(const cmp of Object.values(c.comparisons)){cmp.ready=false;cmp.current=cmp.previous=null;}
 await open(page,previewURL,d);await expect(page.locator('#client-server-analysis')).toContainText('Unavailable: complete comparable periods');
 await page.locator('#from').fill('2026-01-03');await page.locator('#from').dispatchEvent('change');await page.locator('#to').fill('2026-01-10');await page.locator('#to').dispatchEvent('change');
 await expect(page.locator('#client-server-analysis')).toContainText('unavailable for custom dates');
 await page.locator('#service').selectOption(d.serviceAttribution.services.find(s=>s.label==='Example Tool 1').id);
 await expect(page.locator('[data-graph=servers] tbody tr')).toHaveCount(1);
 await page.setViewportSize({width:390,height:844});await page.locator('[data-graph=clients]').scrollIntoViewIfNeeded();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('app-tool-mobile.png'),fullPage:true});
});

test('app and connection filters preserve scoped totals and daily activity',async({page,previewURL})=>{
 await open(page,previewURL);const d=fixture(),g=d.clientServer.windows[0].cells[0],app=g.clients.find(c=>c.key[0]==='client:app-1');
 await page.locator('#client').selectOption('client:app-1');await expect(page.locator('#payment-count')).toHaveText(String(app.movements));await expect(page.locator('#tx-count')).toHaveText(String(app.transactions));
 const edge=g.edges.find(e=>e.key[0]==='client:app-1'),tool=edge.key[1];await page.locator('#service').selectOption(tool);await expect(page.locator('#payment-count')).toHaveText(String(edge.movements));
 await expect(page.locator('[data-graph=edges] tbody tr')).toHaveCount(1);
 await page.locator('[data-graph=clients] tbody button').first().click();await expect(page.locator('[data-graph=clients] .service-detail')).toContainText('daily payment activity');
 await page.locator('#cadence').selectOption('week');await expect(page.locator('#dashboard')).toBeVisible();await expect(page.locator('#chart-metric option[value=transactions]')).toBeDisabled();
});

test('prior-only connections expand safely with complete zero current activity',async({page,previewURL})=>{
 await open(page,previewURL);await page.locator('#window').selectOption('day:2026-01-14');
 const edges=page.locator('[data-graph=edges]');await edges.getByRole('searchbox').fill('Example App 2 →');await edges.getByRole('searchbox').press('Enter');
 await expect(edges).toContainText('-100%');await edges.locator('tbody button').first().click();
 await expect(edges).toContainText('Share of app USD: Unavailable');
 await edges.getByText('Identity evidence and comparison values',{exact:true}).click();
 await expect(edges).toContainText('Comparison current 0 USD / 0 payments / 0 transactions');
});
