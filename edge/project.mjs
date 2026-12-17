// Mirror tempo.usage_movements and public_payment_facts. Only the final projection leaves R2.
export function classify(t) {
  if(t.movement!=='transfer') return 'non-transfer';
  if(t.attribution.status!=='mpp-v1') return 'non-mpp-v1';
  if(t.amountAtomic==='0') return 'zero-value';
  if(t.payer===t.recipient) return 'self';
  if(!/^[1-9][0-9]{0,37}$/.test(t.amountAtomic)) throw Error('Amount outside model precision');
  return null;
}
export function fact(t) {
  if(classify(t)) return null;
  const {id,transactionHash:tx,payer,recipient,token,amountAtomic:amount,timestamp}=t;
  const {clientFingerprint:fp,serverFingerprint:server}=t.attribution;
  return {id,tx,payer,recipient,token,amount,timestamp,fp,server};
}
const iso=ms=>new Date(ms).toISOString().replace('.000Z','Z');
const day=ms=>iso(ms).slice(0,10);
const shift=(date,n)=>day(Date.parse(date)+n*86400000);
function bounds(date,cadence){
  const d=new Date(date);
  if(cadence==='week'){
    const start=shift(date,-((d.getUTCDay()+6)%7));
    return [start,shift(start,6)];
  }
  if(cadence==='month')return [date.slice(0,7)+'-01',day(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0))];
  return [date,date];
}
function group(rows,key) {
  const groups=new Map();
  for(const p of rows){
    const k=key(p);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(p);
  }
  return [...groups].sort(([a],[b])=>a<b?-1:a>b?1:0);
}
const sum=(rows,f)=>rows.reduce((s,p)=>s+f(p),0n);
const distinct=(rows,f)=>new Set(rows.map(f).filter(Boolean)).size;
function concentration(rows,key) {
  const weights=new Map();
  let missing=0n;
  for(const p of rows){
    if(!p[key])missing+=p.usd;
    else weights.set(p[key],(weights.get(p[key])??0n)+p.usd);
  }
  const a=[...weights.values()].filter(x=>x>0n).sort((x,y)=>x<y?-1:x>y?1:0);
  const total=sum(a,x=>x),n=a.length;
  const fraction=(x,y)=>y?Number(x)/Number(y):null;
  const hhi=fraction(sum(a,x=>x*x),total*total);
  return {counterparties:n,omitted:String(missing),hhi,effective:hhi?1/hhi:null,
    topOne:total?fraction(a[n-1],total):null,topFive:fraction(sum(a.slice(-5),x=>x),total),
    gini:n>1?fraction(a.reduce((s,x,i)=>s+BigInt(2*i+1-n)*x,0n),BigInt(n)*total):null};
}
function graph(rows) {
  const split=fields=>group(rows,p=>fields.map(k=>p[k]).join('|')).map(([k,g])=>({
    key:k.split('|'),amountAtomic:String(sum(g,p=>p.value)),usdAtomic:String(sum(g,p=>p.usd)),
    movements:g.length,transactions:distinct(g,p=>p.tx),payers:distinct(g,p=>p.payer),
    unvalued:g.filter(p=>!p.valued).length,clientFingerprints:distinct(g,p=>p.fp),
    resolvedClients:distinct(g,p=>p.client.startsWith('client:')&&p.client),
    payerConcentration:concentration(g,'payer'),clientConcentration:concentration(g,'fp')}));
  return {clients:split(['client']),servers:split(['service']),edges:split(['client','service'])};
}
function totals(rows) {
  const valuedMovements=rows.filter(p=>p.valued).length;
  return {movements:rows.length,amountAtomic:String(sum(rows,p=>p.value)),transactions:distinct(rows,p=>p.tx),
    payerAddresses:distinct(rows,p=>p.payer),recipientAddresses:distinct(rows,p=>p.recipient),
    valuedMovements,unvaluedMovements:rows.length-valuedMovements};
}
function metrics(rows,destinations) {
  return {...totals(rows),serviceBreakdown:group(rows,p=>p.service).map(([service,g])=>({
    service,...totals(g),...(destinations?{destinations:group(g,p=>p.recipient).map(([address,r])=>({
      chainId:'4217',address,...totals(r)}))}:{})}))};
}
function comparisons(end) {
  return Object.fromEntries([7,28,90,365].map(n=>[n,{ready:false,currentFrom:shift(end,1-n),
    currentThrough:end,previousFrom:shift(end,1-2*n),previousThrough:shift(end,-n),current:null,previous:null}]));
}
// Release-wide only. Never mutate retained facts or recompute after filtering.
export function randomizedIds(rows, policy) {
  const rule=policy.randomizedRule, out=new Set();
  if(!rule)return out;
  const counts=new Map(),payers=new Map();
  for(const {fp} of rows)if(fp)counts.set(fp,(counts.get(fp)??0)+1);
  const candidate=p=>p.server===rule.server && p.payer && p.fp &&
    p.fp!=='0x00000000000000000000' && !policy.clients[p.fp] && counts.get(p.fp)===1;
  for(const p of rows)if(candidate(p))payers.set(p.payer,(payers.get(p.payer)??0)+1);
  for(const p of rows)if(candidate(p)&&payers.get(p.payer)>=rule.minimum)out.add(p.fp);
  return out;
}
export function project(hours,policy,manifestSha256,minute=false) {
  const rows=hours.flatMap(h=>h.rows),ids=new Set(),services=new Map(),apps=new Map();
  if(!rows.length||rows.length>40000)throw Error('Outside aggregate capacity');
  const dates=hours.map(h=>h.at);
  if(hours.some((h,i)=>h.at%3600000||i&&(h.at!==dates[i-1]+3600000||h.lo!==hours[i-1].hi+1)||
    h.rows.some(p=>Math.floor(Number(p.timestamp)/3600)*3600000!==h.at)))throw Error('Gap or overlap');
  const addresses=[...new Set(rows.map(p=>p.token))].sort();
  const native=addresses.map((a,i)=>({id:'token-'+(i+1),...(policy.tokens[a]??
    {symbol:null,decimals:null,usdPeg:null,usdBasis:null})}));
  const prices=native.filter(t=>t.usdPeg==='1');
  const usdDecimals=prices.length?Math.max(...prices.map(t=>t.decimals)):6;
  const tokens=[{id:'all',symbol:'USD',decimals:usdDecimals,usdPeg:null,usdBasis:null},...native];
  const randomized=randomizedIds(rows,policy);
  const facts=rows.map(p=>{
    if(ids.has(p.id))throw Error('Duplicate movement');
    ids.add(p.id);
    const c=randomized.has(p.fp)?{key:'randomized',label:'Likely randomized ID',status:'randomized',source:null}:
      !p.fp||p.fp==='0x00000000000000000000'?policy.missing:policy.clients[p.fp]??{key:'unknown',status:'unknown',label:'Unknown app',source:null};
    const server=policy.servers[p.server]??policy.unknown;
    apps.set(c.key,{id:c.key,status:c.status,label:c.label,source:c.source});
    services.set(server.key,server);
    const token=policy.tokens[p.token],valued=token?.usdPeg==='1';
    const usd=valued?BigInt(p.amount)*10n**BigInt(usdDecimals-token.decimals):0n;
    const stamp=iso(Number(p.timestamp)*1000);
    return {...p,fp:['randomized','missing'].includes(c.status)?null:p.fp,stamp,date:stamp.slice(0,10),client:c.key,service:server.key,valued,usd,value:BigInt(p.amount)};
  });
  const keys=[...services.keys()].sort();
  const labels=keys.map((key,i)=>({id:'service-'+(i+1),label:services.get(key).label,status:services.get(key).status}));
  for(const p of facts)p.service=labels[keys.indexOf(p.service)].id;
  const observed=[...new Set(facts.map(p=>p.date))].sort(),start=observed[0],end=observed.at(-1);
  const windows=[{id:'all',start,end,label:'All observed dates'}],graphWindows=[];
  for(const cadence of ['day','week','month']){
    for(const date of observed){
      const [start,end]=bounds(date,cadence),id=cadence+':'+start;
      if(windows.at(-1).id!==id)windows.push({id,start,end,label:cadence[0].toUpperCase()+cadence.slice(1)+': '+start+' through '+end});
    }
  }
  const cross=facts.map(p=>({...p,value:p.usd}));
  for(const w of windows){
    const cells=[];
    w.cells=tokens.map(({id:token},i)=>{
      const selected=(i?facts:cross).filter(p=>(!i||p.token===addresses[i-1])&&p.date>=w.start&&p.date<=w.end);
      const series={};
      for(const cadence of ['minute','hour','day','week','month']){
        if(cadence==='minute'&&(!minute||Date.parse(w.end)-Date.parse(w.start)>=30*86400000)){
          series.minute=null;continue;
        }
        const bucket=p=>cadence==='minute'?p.stamp.slice(0,16)+':00Z':
          cadence==='hour'?p.stamp.slice(0,13)+':00:00Z':bounds(p.date,cadence)[0];
        series[cadence]=group(selected,bucket).map(([period,g])=>({period,...metrics(g,cadence==='day')}));
      }
      cells.push({token,...graph(selected),series:group(selected,p=>p.date).map(([period,g])=>({period,...graph(g)})),
        comparisons:comparisons(w.end)});
      return {token,...metrics(selected,true),series};
    });
    graphWindows.push({id:w.id,cells});
  }
  const counts=hs=>{
    const windows=hs.reduce((s,h)=>s+h.windows,0),n=hs.reduce((s,h)=>s+h.count,0);
    return {windowsRequested:windows,windowsQueried:windows,windowsComplete:windows,candidatesDiscovered:n,
      receiptsVerified:n,receiptsPending:0};
  };
  const requestedDays=group(hours,h=>day(h.at)).map(([date,hs])=>({date,fromUtc:iso(hs[0].at),
    untilUtc:iso(hs.at(-1).at+3600000),status:hs.length===24?'complete':'provisional',...counts(hs)}));
  const times=hours.map(h=>h.observed).sort(),updatedAt=times.at(-1);
  const acquisition={schemaVersion:3,method:'broad-hourly-v1',scope:'native-mpp-v1-all-fingerprints',
    selection:'All native Tempo MPP v1 tokens and all fingerprints',manifestSha256,updatedAt,
    sourceKind:'anonymous-public-rpc',tokenCount:native.length,fingerprintCount:0,completeForDays:false,
    chainCompletenessVerified:false,candidateCountIsLowerBound:true,requestedDays,totals:counts(hours)};
  const evidence={evidence:'model-inferred',confidence:'unverified-memo',historicalValidity:'unverified'};
  return {schemaVersion:6,release:'public-broad-usage-v6',synthetic:false,generatedAt:new Date().toISOString(),
    coverage:{start,end,completeForDays:false,acquiredFrom:times[0],acquiredThrough:updatedAt,acquisition},
    tokens,windows,valuation:{method:'reviewed-token-peg-v1',currency:'USD',marketPrice:false},
    serviceAttribution:{schemaVersion:1,method:'public-catalog-memo-v2',...evidence,catalog:policy.catalog,services:labels},
    clientServer:{version:1,method:'public-client-hostname-v1',...evidence,registryDigest:policy.registryDigest,
      usdDecimals,clients:[...apps.keys()].sort().map(k=>apps.get(k)),windows:graphWindows}};
}
