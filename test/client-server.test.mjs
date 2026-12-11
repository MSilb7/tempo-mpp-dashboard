import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {foldFlow,graphCell,change} from '../public-site/client-server.mjs';
import {validateGraph} from '../deploy/graph-contract.mjs';
const fixture=()=>JSON.parse(readFileSync(new URL('../browser/data/client-server.json',import.meta.url)));
test('graph guard and stable top-ten flow conserve all edges including Unknown and Other',()=>{
 const d=fixture();assert.equal(validateGraph(d),true);const g=d.clientServer,c=g.windows[0].cells[0];
 const links=foldFlow(c.edges,g.clients,d.serviceAttribution.services,'usdAtomic');
 assert.equal(links.reduce((n,e)=>n+BigInt(e.value),0n),BigInt(d.windows[0].cells[0].amountAtomic));
 assert.ok(links.some(e=>e.key.includes('Other')));assert.ok(links.some(e=>e.key[0]==='["unknown"]'));assert.ok(links.some(e=>e.key[0]==='["missing"]'));
 const reverse=foldFlow([...c.edges].reverse(),g.clients,d.serviceAttribution.services,'usdAtomic');
 assert.deepEqual([...links].sort((a,b)=>JSON.stringify(a.key).localeCompare(JSON.stringify(b.key))),reverse.sort((a,b)=>JSON.stringify(a.key).localeCompare(JSON.stringify(b.key))));
});
test('custom dates cannot fabricate distincts or concentrations and growth handles zero/missing',()=>{
 const d=fixture();const c=graphCell(d,{from:'2026-01-03',to:'2026-01-10',token:'all'});assert.equal(c.exact,false);assert.equal(c.clients[0].transactions,null);assert.equal(c.clients[0].payerConcentration,null);
 assert.equal(change({movements:4},{movements:2},'movements',true),'+100%');assert.equal(change({movements:1},{movements:0},'movements',true),'New');assert.equal(change({movements:0},{movements:2},'movements',true),'-100%');assert.equal(change({movements:1},{movements:2},'movements',false),'Unavailable');
});
test('independent graph contract rejects private fields, edge tampering, invented live comparisons and registry promotion',()=>{
 for(const mutate of [
 d=>d.clientServer.clients[0].privateJob='PRIVATE',
 d=>d.clientServer.windows[0].cells[0].edges[0].usdAtomic='999999',
 d=>d.clientServer.windows[0].cells[0].edges[0].payer='PRIVATE',
 d=>d.synthetic=false,
 d=>d.clientServer.confidence='confirmed',
 d=>d.clientServer.windows[0].cells[0].clients[0].payerConcentration.hhi=9,
 ]){const d=fixture();mutate(d);assert.throws(()=>validateGraph(d),/Invalid public/);}
});

test('guard rejects a coherent graph server-ID swap against the independent service totals',()=>{
 const d=fixture();const a=d.serviceAttribution.services[0].id,b=d.serviceAttribution.services[1].id;
 const swap=x=>x===a?b:x===b?a:x;
 const walk=o=>{if(!o||typeof o!=='object')return;if(o.servers)for(const r of o.servers)r.key[0]=swap(r.key[0]);if(o.edges)for(const r of o.edges)r.key[1]=swap(r.key[1]);for(const [k,v]of Object.entries(o))if(k!=='servers'&&k!=='edges')walk(v);};walk(d.clientServer.windows);
 assert.throws(()=>validateGraph(d),/Invalid public/);
});

test('bar tooltip ranking uses exact values and stable identity ties',async()=>{
 const {rankedBarParts}=await import('../public-site/client-server.mjs');
 const parts=[['z',9007199254740992n],['b',9007199254740993n],['a',9007199254740993n],['Unknown',0n]];
 assert.deepEqual(rankedBarParts(parts).map(([k])=>k),['a','b','z','Unknown']);
 assert.equal(parts[0][0],'z');
});

test('shares use exact ratios and percentage-point differences with honest missing denominators',async()=>{
 const {share,shareChange}=await import('../public-site/client-server.mjs');
 assert.equal(share(46,100),'46.0%');assert.equal(shareChange(46,100,43,100,true),'+3.0 pp');
 assert.equal(shareChange(43,100,46,100,true),'-3.0 pp');assert.equal(shareChange(1,2,2,4,true),'0.0 pp');
 assert.equal(share(0,100),'0.0%');assert.equal(share(0,0),'Unavailable');
 assert.equal(shareChange(1,10,0,0,true),'Unavailable');assert.equal(shareChange(1,10,2,10,false),'Unavailable');
 assert.equal(share(9007199254740993n,18014398509481986n),'50.0%');
});
test('flow folding preserves both metrics under either ranking, including Other and unvalued counts',()=>{
 const d=fixture(),g=d.clientServer,c=g.windows[0].cells[0];
 for(const metric of ['usdAtomic','movements']){
 const links=foldFlow(c.edges,g.clients,d.serviceAttribution.services,metric);
 for(const field of ['usdAtomic','movements','unvalued'])assert.equal(links.reduce((n,r)=>n+BigInt(r[field]),0n),c.edges.reduce((n,r)=>n+BigInt(r[field]),0n));
 assert.ok(links.some(r=>r.key.includes('Other')));
 }
});
