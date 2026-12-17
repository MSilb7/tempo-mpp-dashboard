import {readFileSync} from 'node:fs';
import {summaryUsd} from '../../public-site/chart-format.mjs';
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
 await expect(apps).toContainText('the memo supplied no app ID');
 await expect(apps).toContainText('the ID has no registry match');
 await expect(tools).toContainText('the server ID has no catalog match');
 for(const [section,label,extra] of [[apps,'App / client',[]],[tools,'Tool / service',['Named apps / fingerprints']],[edges,'Connection',[]]]){
  const headers=[label,'USD equivalent','USD share','Payments','Payment share','Transactions','Payer addresses','Largest payer share',...extra];
  await expect(section.getByRole('columnheader')).toHaveText(headers);
  const first=section.locator('tbody tr').first();
  await expect(first.locator('td')).toHaveCount(headers.length);
  await expect(first.locator('[data-metric] small')).toHaveCount(4);
  await expect(first.locator('[data-metric=usdAtomic] small')).toHaveText(/^[+-]?\d+(\.\d+)?%$|^New$/);
  await expect(first.locator('[data-share=usdAtomic] small')).toHaveText(/^[+-]?\d+\.\d+ pp$/);
 }

 await apps.getByRole('button',{name:'▸ Example App 1',exact:true}).click();await expect(apps).toContainText('Payer-address concentration');await expect(apps).toContainText('Exact USD:');
 await expect(apps.locator('td:has(> .service-detail)')).toHaveAttribute('colspan','8');
 await apps.getByRole('searchbox').fill('Unknown');await apps.getByRole('searchbox').press('Enter');await expect(apps).toContainText('Unknown app');
 await page.locator('#comparison-horizon').selectOption('90');
 await expect(apps.locator('tbody tr').first().locator('[data-metric] small')).toHaveText(Array(4).fill('Change unavailable'));
 await page.locator('#comparison-horizon').selectOption('28');await expect(page.locator('#client-server-analysis')).toContainText('Jan 1, 2026');
 const flow=page.locator('#payment-flow');const values=await flow.locator('[data-flow-value]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-flow-value')));expect(values.reduce((n,v)=>n+BigInt(v),0n)).toBe(BigInt(fixture().windows[0].cells[0].amountAtomic));
 await flow.getByRole('combobox',{name:'Flow metric'}).selectOption('movements');await expect(flow).toContainText('141 payments');
 await page.getByRole('button',{name:'Funding',exact:true}).click();await expect(page.locator('#funding-panel')).toContainText('Reported and inferred funding are excluded');await page.getByRole('button',{name:'Overview',exact:true}).click();
 await page.screenshot({path:info.outputPath('app-tool-overview.png'),fullPage:true});
});
test('public tool rows show recipients, split evidence, and concentration without fetching payer addresses',async({page,previewURL})=>{
 const privateRequests=[];
 page.on('request',request=>{if(request.url().includes('/api/private/'))privateRequests.push(request.url());});
 await open(page,previewURL);
 const tools=page.locator('[data-graph=servers]');
 await tools.getByRole('button',{name:'▸ Example Tool 1',exact:true}).click();
 const details=tools.locator('.service-detail');
 await details.getByText('Settlement destinations',{exact:true}).click();
 const recipients=details.getByRole('table',{name:'Example Tool 1 settlement destinations'});
 await expect(recipients).toContainText('0x'+'a'.repeat(40));
 await expect(details.getByText('How this tool is identified',{exact:true})).toBeVisible();
 await details.getByText('Comparison periods and exact values',{exact:true}).click();
 await expect(details.getByText(/Previous comparison period:/)).toBeVisible();
 await details.getByText('Payer-address concentration details',{exact:true}).click();
 await expect(details.getByText(/Gini:/).first()).toBeVisible();
 await expect(tools.locator('[data-metric=largestPayerShare] > span').first()).toHaveText('100.0%');
 await expect(tools.locator('[data-metric=largestPayerShare] > small').first()).toHaveText('0.0 pp');
 await page.locator('#client').selectOption('client:app-1');
 await tools.locator('.service-detail').getByText('Settlement destinations',{exact:true}).click();
 await expect(tools.getByText('The app filter does not narrow these recipient rankings.')).toBeVisible();
 expect(privateRequests).toEqual([]);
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
 await edges.getByText('Comparison periods and exact values',{exact:true}).click();
 await expect(edges).toContainText('Selected comparison period: 0 USD · 0 payments · 0 transactions');
});

test('stacked bar tooltip ranks the whole date, matches colors, and supports focus and tap',async({page,previewURL},info)=>{
 await open(page,previewURL);
 const apps=page.locator('[data-graph=clients]');
 await apps.getByText('Apps & clients over time · top 10 + Other',{exact:true}).click();
 const chart=apps.locator('.stacked-chart').last(), bars=chart.locator('[data-bar-period]');
 const first=bars.first();await first.hover();const tip=chart.getByRole('tooltip');await expect(tip).toBeVisible();
 const period=await first.getAttribute('data-bar-period');const d=fixture(),day=d.clientServer.windows[0].cells[0].series.find(x=>x.period===period);
 const named=d.clientServer.clients.filter(c=>c.status==='resolved').map(c=>c.id);
 const top=[...d.clientServer.windows[0].cells[0].clients].filter(r=>named.includes(r.key[0])).sort((a,b)=>BigInt(a.usdAtomic)>BigInt(b.usdAtomic)?-1:1).slice(0,10).map(r=>r.key[0]);
 const folded=new Map();for(const r of day.clients){const c=d.clientServer.clients.find(c=>c.id===r.key[0]),label=c.status!=='resolved'||top.includes(c.id)?c.label:'Other';folded.set(label,(folded.get(label)||0n)+BigInt(r.usdAtomic));}
 const labels=[...folded].sort((a,b)=>a[1]>b[1]?-1:1).map(([label])=>label);
 expect(await tip.locator('li > span:nth-child(2)').allTextContents()).toEqual(labels);
 await expect(tip.locator('strong')).toHaveText('Jan 1, 2026');await expect(tip).toContainText('USD equivalent');await expect(tip).toContainText('Total USD equivalent:');await expect(tip).toContainText('Exact values');
 for(const row of await tip.locator('li').all()){
  const label=await row.locator('span').nth(1).textContent();const swatch=await row.locator('.tooltip-swatch').evaluate(n=>n.style.backgroundColor);
  const legend=apps.locator('.graph-legend').getByText(label,{exact:true});expect(await legend.evaluate(n=>n.style.borderLeftColor)).toBe(swatch);
 }
 await page.screenshot({path:info.outputPath('stacked-tooltip-desktop.png')});
 await expect(tip.locator('.tooltip-total')).toHaveText(`Total USD equivalent: ${summaryUsd([...folded.values()].reduce((a,b)=>a+b,0n),d.tokens[0].decimals)}`);
 const compact=await tip.boundingBox();expect(compact.width).toBeLessThanOrEqual(290);expect(compact.height).toBeLessThanOrEqual(300);
 await tip.getByText('Exact values',{exact:true}).click();await expect(tip.locator('details')).toHaveAttribute('open','');
 await first.focus();await expect(tip).toBeVisible();await first.press('Escape');await expect(tip).toBeHidden();
 await bars.nth(1).focus();await expect(tip).toBeVisible();await bars.nth(1).press('Enter');await bars.nth(1).press('Enter');await expect(tip).toBeHidden();
 await page.setViewportSize({width:390,height:844});await first.dispatchEvent('click');await expect(tip).toBeVisible();
 const bounds=await tip.boundingBox();expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.x+bounds.width).toBeLessThanOrEqual(390);expect(bounds.y+bounds.height).toBeLessThanOrEqual(844);
 await page.screenshot({path:info.outputPath('stacked-tooltip-mobile.png')});
 await first.dispatchEvent('click');await expect(tip).toBeHidden();
 await apps.getByRole('button',{name:'▸ Example App 1',exact:true}).click();
 await apps.getByRole('combobox',{name:'Example App 1 chart metric'}).selectOption('movements');
 // Keep the pointer clear of newly rendered marks while testing keyboard focus across resize.
 await page.mouse.move(0,0);
 const detail=apps.locator('.service-detail');await detail.locator('[data-bar-period]').first().focus();
 await expect(detail.getByRole('tooltip')).toContainText('Total payments:');await expect(detail.getByRole('tooltip')).not.toContainText('$');
 await page.setViewportSize({width:1280,height:900});await page.locator('#client').selectOption('unknown');await expect(page.locator('[role=tooltip]:visible')).toHaveCount(0);
});

test('basic activity inspection shows readable date, formatted value and accessible precision',async({page,previewURL},info)=>{
 await open(page,previewURL);
 const chart=page.locator('#activity-chart'),bar=chart.locator('[data-period]').first(),tip=chart.getByRole('tooltip');
 await bar.hover();await expect(tip).toBeVisible();await expect(tip.locator('strong')).toHaveText('Jan 1, 2026');
 await expect(tip.locator('.tooltip-total')).toContainText('USD equivalent: $');
 await expect(chart.locator('svg title')).toHaveCount(0);
 // Move into empty SVG space without leaving the chart.
 const plot=await chart.locator('svg').boundingBox(),mark=await bar.boundingBox();
 const gap={x:mark.x+mark.width/2,y:plot.y+4};
 await page.mouse.move(gap.x,gap.y);await expect(tip).toBeHidden();
 await bar.click();await expect(tip).toBeVisible();
 await page.mouse.move(gap.x,gap.y);await expect(tip).toBeHidden();
 await bar.hover();
 await tip.getByText('Exact value',{exact:true}).click();await expect(tip.locator('details div')).toContainText('USD');
 await bar.focus();await bar.press('Escape');await expect(tip).toBeHidden();
 await page.setViewportSize({width:390,height:844});await bar.dispatchEvent('click');await expect(tip).toBeVisible();
 const box=await tip.boundingBox();expect(box.width).toBeLessThanOrEqual(290);expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(390);
 await page.screenshot({path:info.outputPath('basic-tooltip-mobile.png')});
 // Move to the control as a pointer user would. A synthetic option change can leave the cursor over a replacement bar.
 const metric=page.locator('#chart-metric');
 await metric.hover();await expect(tip).toBeVisible();
 await metric.selectOption('movements');await expect(chart.getByRole('tooltip')).toBeHidden();
 await chart.locator('[data-period]').first().focus();await expect(chart.getByRole('tooltip')).toContainText('Movements:');
});

for(const viewport of [{width:1920,height:720},{width:390,height:844}])test(`chart sizing and cursor inspection at ${viewport.width}px`,async({page,previewURL},info)=>{
 await page.setViewportSize(viewport);await open(page,previewURL);
 const apps=page.locator('[data-graph=clients]');await apps.getByText('Apps & clients over time · top 10 + Other',{exact:true}).click();
 const chart=apps.locator('.stacked-chart').last(),plot=chart.locator('svg'),bar=chart.locator('[data-bar-period]').first();
 await expect.poll(()=>plot.evaluate(n=>Math.abs(n.viewBox.baseVal.width-n.getBoundingClientRect().width))).toBeLessThan(1);
 await bar.scrollIntoViewIfNeeded();const box=await bar.boundingBox();const point={x:box.x+box.width/2,y:box.y+box.height*.8};await page.mouse.move(point.x,point.y);
 const tip=chart.getByRole('tooltip');await expect(tip).toBeVisible();const tb=await tip.boundingBox();
 expect(Math.min(Math.abs(tb.x-point.x-12),Math.abs(tb.x+tb.width-point.x+12))).toBeLessThan(10);
 expect(Math.min(Math.abs(tb.y-point.y-12),Math.abs(tb.y+tb.height-point.y+12))).toBeLessThan(10);
 const ph=(await plot.boundingBox()).height,lh=(await apps.locator('.graph-legend').last().boundingBox()).height;
 expect(ph+lh).toBeLessThan(viewport.height-120);expect(ph).toBeLessThanOrEqual(viewport.height*.32+1);
 const labels=await plot.locator('text').evaluateAll(nodes=>nodes.map(n=>({font:getComputedStyle(n).fontFamily,size:n.getBoundingClientRect().height,color:getComputedStyle(n).fill})));
 expect(labels.every(l=>l.size<=16&&l.size>=9)).toBe(true);
 await page.screenshot({path:info.outputPath('cursor-chart.png')});
 const svgBox=await plot.boundingBox();
 await page.mouse.move(svgBox.x+4,svgBox.y+4);await expect(tip).toBeHidden();
 await page.mouse.move(point.x,point.y);await expect(tip).toBeVisible();
 await bar.press('Escape');await expect(tip).toBeHidden();
 await page.setViewportSize({width:1280,height:900});await page.locator('#chart-metric').selectOption('movements');
 const basic=page.locator('#activity-chart'),first=basic.locator('[data-period]').first();await first.scrollIntoViewIfNeeded();
 const b=await first.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+Math.max(.1,b.height*.8));await expect(basic.getByRole('tooltip')).toBeVisible();
});

test('share denominators include hidden rows and respond to filters; changes require complete coverage',async({page,previewURL})=>{
 await open(page,previewURL);const d=fixture(),c=d.clientServer.windows[0].cells[0];
 for(const kind of ['clients','servers','edges']){
 const section=page.locator(`[data-graph=${kind}]`),row=section.locator('tbody tr').first();
 const label=await row.locator('button').innerText(),before=await row.locator('[data-share]').allTextContents();
 const sum=c[kind].reduce((n,r)=>n+BigInt(r.usdAtomic),0n),max=[...c[kind]].sort((a,b)=>BigInt(a.usdAtomic)>BigInt(b.usdAtomic)?-1:1)[0];
 const expected=(Number(BigInt(max.usdAtomic)*10000n/sum)/100).toFixed(1)+'%';
 await expect(row.locator('[data-share=usdAtomic] > span')).toHaveText(expected);
 await section.getByRole('searchbox').fill(label.slice(2));await section.getByRole('searchbox').press('Enter');
 expect(await section.locator('tbody tr').first().locator('[data-share]').allTextContents()).toEqual(before);
 await section.getByRole('searchbox').fill('');await section.getByRole('searchbox').press('Enter');
 }
 await page.locator('#client').selectOption('client:app-1');
 await expect(page.locator('[data-graph=clients] [data-share=movements] > span')).toHaveText('100.0%');
 await page.locator('#comparison-horizon').selectOption('90');await expect(page.locator('[data-graph=clients] [data-share=movements] small')).toHaveText('Change unavailable');
});
for(const width of [1280,390])test(`Sankey node and connection inspect both metrics at ${width}px`,async({page,previewURL},info)=>{
 await page.setViewportSize({width,height:844});await open(page,previewURL);
 const flow=page.locator('#payment-flow'),tip=flow.getByRole('tooltip');
 await expect(flow).toContainText('Link width: USD equivalent');
 const link=flow.locator('path[data-flow-value]').first();await link.focus();await expect(tip).toBeVisible();await expect(tip.locator('strong')).toContainText(' → ');await expect(tip).toContainText('USD equivalent:');await expect(tip).toContainText('Payments:');
 await link.press('Escape');await expect(tip).toBeHidden();
 const nodes=flow.locator('g[role=button]');await nodes.first().focus();await expect(tip).toContainText('App total · all shown outgoing connections');await nodes.last().focus();await expect(tip).toContainText('Tool total · all shown incoming connections');
 await nodes.last().press('Enter');await tip.getByText('Exact values',{exact:true}).click();await expect(tip.locator('details')).toHaveAttribute('open','');
 const b=await tip.boundingBox();expect(b.x).toBeGreaterThanOrEqual(0);expect(b.x+b.width).toBeLessThanOrEqual(width);expect(b.y+b.height).toBeLessThanOrEqual(844);
 await nodes.last().press('Escape');await flow.getByRole('combobox').selectOption('movements');await expect(flow.getByRole('tooltip')).toBeHidden();await expect(flow).toContainText('Link width: payment count');
 await flow.locator('svg').scrollIntoViewIfNeeded();const point=await flow.locator('path[data-flow-value]').first().evaluate(n=>{const p=n.getPointAtLength(n.getTotalLength()/2).matrixTransform(n.getScreenCTM());return {x:p.x,y:p.y};});await page.mouse.move(point.x,point.y);await expect(flow.getByRole('tooltip')).toContainText('USD equivalent:');await expect(flow.getByRole('tooltip')).toContainText('Payments:');
 await page.screenshot({path:info.outputPath('sankey-inspection.png')});
});

test('Sankey node values reconcile and unvalued comparison populations suppress USD share changes',async({page,previewURL})=>{
 const d=fixture(),c=d.clientServer.windows[0].cells[0];
 for(const w of d.clientServer.windows)for(const cell of w.cells)for(const cmp of Object.values(cell.comparisons))if(cmp.ready)for(const kind of ['clients','servers','edges'])cmp.previous[kind][0].unvalued=1;
 await open(page,previewURL,d);
 await expect(page.locator('[data-graph=clients] [data-share=usdAtomic] small').first()).toHaveText('Change unavailable');
 await expect(page.locator('[data-graph=clients] [data-share=movements] small').first()).toContainText('pp');
 const flow=page.locator('#payment-flow'),app=d.clientServer.clients.find(x=>x.label==='Example App 0'),r=c.clients.find(x=>x.key[0]===app.id);
 await flow.getByRole('button',{name:'Example App 0 · App total · all shown outgoing connections · inspect flow',exact:true}).focus();
 const tip=flow.getByRole('tooltip');await expect(tip.locator('.tooltip-total')).toHaveText(`USD equivalent: ${summaryUsd(r.usdAtomic,d.clientServer.usdDecimals)}`);await expect(tip).toContainText(`Payments: ${r.movements}`);
});

test('activity breakdown switches series without changing filters or totals',async({page,previewURL},info)=>{
  await open(page,previewURL);
  const chart=page.locator('#activity-chart');
  await page.selectOption('#chart-group','clients');
  await expect(chart.locator('.graph-legend')).toContainText('Missing app identity');
  await expect(chart.locator('.graph-legend')).toContainText('Unknown app');
  await expect(chart.locator('.graph-legend')).toContainText('Other');
  await chart.locator('[data-period]').first().focus();
  await expect(chart.locator('li').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.selectOption('#chart-type','lines');
  await expect(chart.locator('path[aria-label]')).toHaveCount(13);
  await page.selectOption('#chart-group','servers');
  await page.selectOption('#cadence','week');
  await expect(chart.locator('.graph-legend')).toContainText('Example Tool');
  await expect(page.locator('#payment-count')).toHaveText('141');
  await page.locator('#activity').screenshot({path:info.outputPath('tools.png')});
  await page.selectOption('#chart-metric','transactions');
  await expect(page.locator('#chart-group')).toHaveValue('total');
});

for(const width of [1280,390])test('recipient and concentration explanations at '+width+'px',async({page,previewURL},info)=>{
 const data=fixture(),tool=data.serviceAttribution.services.find(t=>t.status==='unknown');
 const group=data.windows[0].cells[0].serviceBreakdown.find(r=>r.service===tool.id);
 const row=data.clientServer.windows[0].cells[0].servers.find(r=>r.key[0]===tool.id);
 // Synthetic distribution for checking different leaders and omitted client volume.
 Object.assign(row,{usdAtomic:'100000000',amountAtomic:'100000000',movements:20,transactions:20,payers:7,
  payerConcentration:{counterparties:7,topOne:0.4,topFive:0.88,hhi:0.23,effective:1/0.23,gini:0.4,omitted:'0'},
  clientConcentration:{counterparties:2,topOne:0.8,topFive:1,hhi:0.68,effective:1/0.68,gini:0.3,omitted:'25000000'}});
 group.destinations=['a','b'].map((c,i)=>({...group.destinations[0],address:'0x'+c.repeat(40),
   amountAtomic:i?'40000000':'60000000',movements:i?16:4,transactions:i?16:4}));
 await page.setViewportSize({width,height:960});
 await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}}));
 await open(page,previewURL,data);
 const tools=page.locator('[data-graph=servers]');
 await tools.getByRole('searchbox').fill('Unknown service');
 await tools.getByRole('searchbox').press('Enter');
 await tools.getByRole('button',{name:'▸ Unknown service',exact:true}).click();
 const panel=tools.locator('.service-detail');
 await panel.getByText('Settlement destinations',{exact:true}).click();
 const leaders=panel.locator('.recipient-leaders');
 await expect(leaders).toContainText('60.0%');
 await expect(leaders).toContainText('80.0%');
 const first=panel.locator('.address-table tbody tr').first();
 await expect(first.locator('code')).toHaveText('0x'+'a'.repeat(40));
 const chain=first.locator('small').first();
 await expect(chain).toHaveText('Tempo · Chain 4217');
 expect((await chain.boundingBox()).y).toBeGreaterThan((await first.locator('code').boundingBox()).y);
 await first.getByRole('button').click();
 expect(await page.evaluate(()=>window.copied)).toBe('0x'+'a'.repeat(40));
 await panel.getByRole('combobox',{name:'Rank by',exact:true}).selectOption('movements');
 await expect(first.locator('code')).toHaveText('0x'+'b'.repeat(40));
 const split=panel.locator('.concentration-grid');
 expect(await panel.locator('.address-table').evaluate(el=>el.scrollWidth<=el.parentElement.clientWidth+1)).toBe(true);
 await expect(split).toContainText('88.0%');
 const client=split.locator('.concentration-card').last();
 await expect(client).toContainText('$100.00 total');
 await expect(client).toContainText('No ID includes $25.00');
 await expect(client.locator('.concentration-key span')).toHaveText(['Largest 60.0%','Second 15.0%','No ID 25.0%']);
 await expect(client.locator('.concentration-bar .share-3')).toHaveCSS('width',/px$/);
 expect(await client.locator('.concentration-bar .share-3').evaluate(el=>el.style.width)).toBe('25%');
 await expect(split).not.toContainText('atomic USD');
 await expect(split.getByText(/HHI: 0.680/)).toBeHidden();
 expect(await split.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await panel.locator('details').first().screenshot({path:info.outputPath('recipients-'+width+'.png')});
 await split.screenshot({path:info.outputPath('split-'+width+'.png')});
 await split.getByText('Declared-client concentration details',{exact:true}).click();
 await expect(split.getByText(/HHI: 0.680/)).toBeVisible();
 await expect(client).toContainText('scores use 75 USD with a recorded ID');
 await expect(split.getByText(/Effective count · An even split/).last()).toBeVisible();
});

test('all missing client volume stays in No ID without inventing a client',async({page,previewURL})=>{
 await open(page,previewURL);
 const tools=page.locator('[data-graph=servers]');
 await tools.getByRole('searchbox').fill('Unknown service');
 await tools.getByRole('searchbox').press('Enter');
 await tools.getByRole('button',{name:'▸ Unknown service',exact:true}).click();
 const cards=tools.locator('.concentration-card');
 await expect(cards.first()).toContainText('1 payer address');
 await expect(cards.first()).toContainText('100.0%');
 await expect(cards.last()).toContainText('$9.12 total');
 await expect(cards.last().locator('.concentration-key span')).toHaveText(['No ID 100.0%']);
 await expect(cards.last().locator('.concentration-bar .share-3')).toHaveCount(1);
 await expect(cards.last()).not.toContainText('Largest');
 await expect(cards.last()).not.toContainText('HHI');
});

test('probable app and generic service retain the original payment total',async({page,previewURL})=>{
 const data=fixture();
 data.clientServer.clients.find(c=>c.label==='Example App 1').label='Example App 1* (Probable)';
 const service=data.serviceAttribution.services.find(s=>s.status==='resolved');
 Object.assign(service,{status:'generic',label:'localhost:8000'});
 await open(page,previewURL,data);
 await expect(page.locator('#payment-count')).toHaveText('141');
 await expect(page.locator('[data-graph=clients]')).toContainText('Example App 1* (Probable)');
 await expect(page.locator('#service-coverage [data-status=generic]')).toContainText('Generic literal');
 await expect(page.locator('#service')).toContainText('localhost:8000');
});

test('explains likely randomized IDs separately from missing IDs',async({page,previewURL})=>{
 const data=fixture();
 data.clientServer.clients.push({id:'randomized',label:'Likely randomized ID',status:'randomized',source:null});
 await open(page,previewURL,data);
 await expect(page.getByText(/Likely randomized ID groups one-use/)).toBeVisible();
 await expect(page.locator('#client')).toContainText('Likely randomized ID');
});
