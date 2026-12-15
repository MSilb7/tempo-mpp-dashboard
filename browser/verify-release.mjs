// Only serve the eight aggregate assets in the candidate. Never expose its parent.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
const bundle=JSON.parse(await readFile(process.argv[2]));
const hosted=process.argv[3]==='--hosted';
const data=JSON.parse(Buffer.from(bundle.files['/public-data.json'].base64,'base64'));
const all=data.windows[0].cells[0];
const server=createServer((req,res)=>{
  const f=bundle.files[req.url==='/'?'/index.html':req.url];
  if(!f?.base64){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',f.type);
  res.end(Buffer.from(f.base64,'base64'));
});
if(!hosted) await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=hosted?'https://tempo-mpp-observatory.msilb7.workers.dev':'http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch();
try {
  for(const [path,f] of Object.entries(bundle.files)){
    const res=await fetch(origin+(path==='/index.html'?'/':path));
    assert.equal(res.status,200);
    if(hosted) {
      assert.match(res.headers.get('x-robots-tag')||'',/noindex/);
      assert.match(res.headers.get('cache-control')||'',/no-store/);
      assert.equal(res.headers.get('x-frame-options'),'DENY');
    }
    const hash=b=>createHash('sha256').update(b).digest('hex');
    assert.equal(hash(new Uint8Array(await res.arrayBuffer())),hash(Buffer.from(f.base64,'base64')),path);
  }
  for(const path of ['/api/dashboard','/api/private/payer-rankings','/latest.json','/.local/','/data/dashboard-demo.json'])
    assert.equal((await fetch(origin+path)).status,404,path);
  for(const width of [1280,390]){
    const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin);
    await page.locator('#dashboard').waitFor({state:'visible',timeout:15000});
    const number=async id=>Number((await page.locator('#'+id).innerText()).replaceAll(',',''));
    assert.equal(await number('payment-count'),all.movements);
    assert.equal(await number('tx-count'),all.transactions);
    assert.match(await page.locator('#coverage-summary').innerText(),/MPP v1/);
    await page.locator('#acquisition-panel summary').click();
    assert.equal(await page.locator('#acquisition-rows tr').count(),data.coverage.acquisition.requestedDays.length);
    assert.equal(await page.evaluate(()=>document.body.scrollWidth>window.innerWidth+1),false);
    if(width===390) await page.locator('#filter-panel summary').click();
    await page.selectOption('#token',data.tokens[1].id);
    assert.equal(await number('payment-count'),data.windows[0].cells[1].movements);
    await page.selectOption('#token','all');
    if(data.clientServer.clients.some(c=>c.id==='unknown')) await page.selectOption('#client','unknown');
    await page.selectOption('#client','all');
    assert.equal(await number('payment-count'),all.movements);
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Eight assets, private routes, totals, coverage and filters passed at both widths.');
} finally { await browser.close();server.close(); }
