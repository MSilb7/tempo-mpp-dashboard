import {summaryUsd,exactAmount,exactNumber,dateLabel,compactNumber,positionTooltip,leavesTooltipHover,periodLabel,sameYear} from './chart-format.mjs';
export const titles={clients:'Apps & clients',servers:'Tools & services',edges:'App → tool connections'};
export const descriptions={clients:'Apps, agents or backends declaring the memo’s client field—not necessarily a frontend or verified originating UI.',servers:'Underlying tools or service gateways inferred from the memo’s server field. Shared gateways do not identify downstream tools.',edges:'Each payment’s client → server pair. A transaction can contain several pairs; this is not proof of an API call or delivery.'};
const zeros=()=>({amountAtomic:'0',usdAtomic:'0',movements:0,transactions:null,payers:null,unvalued:0,clientFingerprints:null,resolvedClients:null,payerConcentration:null,clientConcentration:null});
const key=r=>JSON.stringify(r.key);
const value=(r,metric)=>BigInt(r[metric]??0);
const sortRows=(rows,metric)=>[...rows].sort((a,b)=>value(a,metric)===value(b,metric)?key(a).localeCompare(key(b)):value(a,metric)>value(b,metric)?-1:1);
export function sumGroups(groups){const map=new Map();for(const rows of groups) for(const r of rows){const k=key(r);if(!map.has(k))map.set(k,{key:r.key,...zeros()});const a=map.get(k);a.amountAtomic=String(BigInt(a.amountAtomic)+BigInt(r.amountAtomic));a.usdAtomic=String(BigInt(a.usdAtomic)+BigInt(r.usdAtomic));for(const f of ['movements','unvalued'])a[f]+=r[f];}return [...map.values()];}
export function change(current,previous,field,ready){if(!ready)return 'Unavailable';const a=value(current||zeros(),field),b=value(previous||zeros(),field);if(!b)return a?'New':'—';const tenths=(a-b)*1000n/b;return `${tenths>0n?'+':''}${Number(tenths)/10}%`;}
// Ratios use integer arithmetic; rounding is presentation-only.
const roundedRatio=(n,d)=>{const sign=n<0n?-1n:1n;return sign*((n*sign+d/2n)/d);};
const tenthsText=n=>`${n<0n?'-':''}${(n<0n?-n:n)/10n}.${(n<0n?-n:n)%10n}`;
export function share(value,total){const d=BigInt(total);return d?`${tenthsText(roundedRatio(BigInt(value)*1000n,d))}%`:'Unavailable';}
export function shareChange(current,currentTotal,previous,previousTotal,ready){
 const a=BigInt(currentTotal),b=BigInt(previousTotal);if(!ready||!a||!b)return 'Unavailable';
 const n=roundedRatio((BigInt(current)*b-BigInt(previous)*a)*1000n,a*b);
 return `${n>0n?'+':''}${tenthsText(n)} pp`;
}
const totals=rows=>rows.reduce((a,r)=>({usdAtomic:a.usdAtomic+value(r,'usdAtomic'),movements:a.movements+value(r,'movements'),unvalued:a.unvalued+(r.unvalued||0)}),{usdAtomic:0n,movements:0n,unvalued:0});
export function topGroups(rows,metric,explicit=new Set(),limit=10){const ranked=sortRows(rows,metric),top=new Set(ranked.filter(r=>!explicit.has(key(r))).slice(0,limit).map(key));return r=>explicit.has(key(r))||top.has(key(r))?key(r):'Other';}
export function foldFlow(edges,clients,servers,metric){
 const special=items=>new Set(items.filter(x=>x.status!=='resolved').map(x=>JSON.stringify([x.id])));
 const reduce=i=>{const m=new Map();for(const e of edges){const k=e.key[i];m.set(k,(m.get(k)||0n)+value(e,metric));}return [...m].map(([k,v])=>({key:[k],[metric]:String(v)}));};
 const c=topGroups(reduce(0),metric,special(clients)),s=topGroups(reduce(1),metric,special(servers)),out=new Map();
 for(const e of edges){const a=c({key:[e.key[0]]}),b=s({key:[e.key[1]]}),k=JSON.stringify([a,b]);if(!out.has(k))out.set(k,{value:0n,usdAtomic:0n,movements:0n,unvalued:0});const row=out.get(k);row.value+=value(e,metric);row.usdAtomic+=value(e,'usdAtomic');row.movements+=value(e,'movements');row.unvalued+=e.unvalued||0;}
 return [...out].map(([k,v])=>({key:JSON.parse(k),value:String(v.value),usdAtomic:String(v.usdAtomic),movements:String(v.movements),unvalued:v.unvalued}));
}
export function graphCell(data,{from,to,token}){
 const graph=data.clientServer;if(!graph)return null;
 const w=data.windows.find(w=>w.start===from&&w.end===to),exact=w&&graph.windows.find(g=>g.id===w.id)?.cells.find(c=>c.token===token);
 if(exact)return {...exact,exact:true};
 const all=graph.windows.find(w=>w.id==='all')?.cells.find(c=>c.token===token);if(!all)return null;
 const series=all.series.filter(d=>d.period>=from&&d.period<=to);
 return {exact:false,token,series,comparisons:{},...Object.fromEntries(['clients','servers','edges'].map(k=>[k,sumGroups(series.map(s=>s[k]))]))};
}
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
function metricCell(primary,delta){
 const cell=node('td',undefined,'metric-with-change');
 cell.append(node('span',primary),node('small',delta==='Unavailable'||delta==='—'?'Change unavailable':delta));
 return cell;
}
const svg=(tag,attrs,text)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;};
const pct=x=>x===null||x===undefined?'Unavailable':`${(x*100).toFixed(1)}%`;
const state={};
let tooltipEvents;
let tooltipSequence=0;
export function rankedBarParts(parts) {
 return [...parts].sort(([a,av],[b,bv])=>av===bv?a.localeCompare(b):av>bv?-1:1);
}

function amount(r,decimals,exact=false){if(r.unvalued&&BigInt(r.usdAtomic)===0n)return 'USD unavailable';return (exact?exactAmount(r.usdAtomic,{decimals,symbol:'USD'}):summaryUsd(r.usdAtomic,decimals))+(r.unvalued?' (partial)':'');}
function concentration(parent,row,decimals,client=false) {
 const c=client?row.clientConcentration:row.payerConcentration;
 const title=client?'Declared-client concentration':'Payer-address concentration';
 const unit=client?'client ID':'payer address';
 const plural=client?'client IDs':'payer addresses';
 const card=node('section',undefined,'concentration-card');
 card.append(node('h4',title));
 parent.append(card);
 if(!c){
  card.append(node('p','Choose a precomputed period to see concentration. Daily shares cannot be added.'));
  return;
 }
 const total=BigInt(row.usdAtomic),missing=BigInt(c.omitted),identified=total-missing;
 const usd=n=>summaryUsd(n,decimals);
 const exact=n=>exactAmount(n,{symbol:'USD',decimals});
 const n=c.counterparties;
 if(row.unvalued)card.append(node('p',exactNumber(row.unvalued)+' payments without a USD value excluded.','scope-warning'));
 if(!total){
  card.append(node('p','No valued volume to compare.'));
  return;
 }
 // Published concentration ratios are conditional on a present identifier.
 // Scale them to all valued volume, keeping missing observations separate.
 const weight=Number(identified)/Number(total);
 const largest=c.topOne*weight,topFive=c.topFive*weight;
 const scope=node('p',undefined,'concentration-scope');
 scope.append(node('strong',usd(total)+' total'),' · '+exactNumber(n)+' '+(n===1?unit:plural));
 card.append(scope);
 const top=Math.min(5,n);
 const parts=[];
 if(n){
  const summary=node('p');
  summary.append(n===1?'The only '+unit:'The largest '+unit,' accounted for ',node('strong',pct(largest)),' of total USD volume.');
  if(n>5)summary.append(' The top five together accounted for ',node('strong',pct(topFive)),'.');
  card.append(summary);
  parts.push(['Largest',largest,0]);
  if(n>1)parts.push([top===2?'Second':'Next '+(top-1),topFive-largest,1]);
  if(n>5)parts.push(['Remaining '+exactNumber(n-top),weight-topFive,2]);
 }
 if(missing>0n){
  parts.push(['No ID',Number(missing)/Number(total),3]);
  card.append(node('p','No ID includes '+usd(missing)+(client?' in payments with missing or likely randomized IDs.':' in payments without a '+unit+'.'),'scope-warning'));
 }
 const split=node('div',undefined,'concentration-bar'),legend=node('div',undefined,'concentration-key');
 split.setAttribute('aria-hidden','true');
 for(const [label,ratio,i] of parts){
  const seg=node('span',undefined,'share-'+i);
  seg.style.width=(ratio*100)+'%';
  split.append(seg);
  const key=node('span');
  key.append(node('i',undefined,'share-'+i),label+' ',node('b',i===3?share(missing,total):pct(ratio)));
  legend.append(key);
 }
 card.append(split,legend);
 if(!n){
  card.append(node('p','All '+exact(total)+' is included. Without IDs, there is no way to rank individual clients.','subtle'));
  return;
 }
 card.append(node('p',client
   ?'A client ID can represent a shared gateway. Check App → tool connections to see which IDs have names.'
   :'Compare the largest share across periods. One payer address can serve many customers.','subtle'));
 const details=node('details');
 details.append(node('summary',title+' details'),
   node('p',`The chart covers ${exact(total)} in total. These distribution scores use ${exact(identified)} with a recorded ID. No ID accounts for ${exact(missing)} and may represent multiple sources.`),
   node('p',`HHI: ${c.hhi?.toFixed(3)??'Unavailable'}. This sums squared volume shares. Closer to 1 means more volume comes from a single ${unit}.`),
   node('p',c.gini==null?`Gini: unavailable with only one ${unit}.`:`Gini: ${c.gini.toFixed(3)}. Zero means equal shares. Higher values mean a more uneven split.`),
   node('p',`Effective count · An even split across about ${c.effective?.toFixed(1)} ${c.effective===1?unit:plural} would have the same concentration.`));
 const precision=node('details');
 precision.append(node('summary','Full precision'));
 for(const [name,v] of [['Largest share of total',largest],['Top '+top+' share of total',topFive],['HHI',c.hhi],['Effective count',c.effective],['Gini',c.gini]]){
  if(v!=null)precision.append(node('p',name+' · '+v,'subtle'));
 }
 details.append(precision);
 card.append(details);
}

function addressCell(cell,entry) {
 const code=node('code',entry.address);
 const copy=node('button','Copy','address-copy');
 copy.type='button';
 copy.setAttribute('aria-label','Copy address '+entry.address);
 const chain=node('small',(String(entry.chainId)==='4217'?'Tempo · ':'')+'Chain '+entry.chainId);
 const line=node('div',undefined,'address-line');
 const status=node('small','','address-status');
 status.setAttribute('role','status');
 copy.onclick=async()=>{
  try {
   await navigator.clipboard.writeText(entry.address);
   status.textContent='Address copied';
  } catch {
   const range=document.createRange();
   range.selectNodeContents(code);
   const selection=window.getSelection();
   selection.removeAllRanges();
   selection.addRange(range);
   status.textContent='Address selected. Use Copy on your device.';
  }
 };
 line.append(code,copy);
 cell.append(line,chain,status);
}

function recipientSummary(rows,denominator,usd){
 const totalPayments=rows.reduce((sum,r)=>sum+BigInt(r.movements),0n);
 const leader=field=>rows.reduce((best,r)=>{
  const a=BigInt(r[field]),b=BigInt(best[field]);
  const tie=a===b && `${r.chainId}:${r.address}`.localeCompare(`${best.chainId}:${best.address}`)<0;
  return a>b || tie?r:best;
 });
 const short=r=>r.address.slice(0,8)+'…'+r.address.slice(-6);
 const summary=node('div',undefined,'recipient-leaders');
 const add=(title,entry,ratio,detail)=>{
  const item=node('div');
  item.append(node('span',title),node('strong',ratio),' · ',node('code',short(entry)),node('small',detail));
  summary.append(item);
 };
 if(denominator>0n){
  const byValue=leader('amountAtomic');
  add(usd?'Largest share of USD volume':'Largest share of token volume',byValue,
      share(byValue.amountAtomic,denominator),exactNumber(byValue.movements)+' payments');
 }
 if(totalPayments>0n){
  const byCount=leader('movements');
  add('Largest share of payments',byCount,share(byCount.movements,totalPayments),
      exactNumber(byCount.movements)+' of '+exactNumber(totalPayments)+' payments');
 }
 return summary;
}

function detailsBlock(title, text) {
 const details=node('details');
 details.append(node('summary',title),node('p',text,'subtle'));
 return details;
}

function payerShareChange(current, previous, ready) {
 const a=current?.payerConcentration?.topOne,b=previous?.payerConcentration?.topOne;
 if(!ready || a==null || b==null || current.unvalued || previous.unvalued)return 'Unavailable';
 const difference=a-b,rounded=Math.round(Math.abs(difference)*1000)/10;
 return `${rounded ? (difference>0 ? '+' : '−') : ''}${rounded.toFixed(1)} pp`;
}

function addressTable(details, rows, config) {
 if(!rows.length){details.append(node('p','No addresses observed in this selection.','subtle'));return;}
 const denominator=rows.reduce((total,row)=>total+BigInt(row.amountAtomic),0n);
 const partial=rows.some(row=>row.unvaluedMovements>0);
 const scroll=node('div',undefined,'scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');
 scroll.setAttribute('aria-label',config.title);
 const table=node('table',undefined,'address-table'),head=table.createTHead().insertRow();
 table.setAttribute('role','table');
 table.setAttribute('aria-label',config.title);
 for(const label of ['Address and network',config.volume,config.share,'Payments','Transactions']){
  const th=node('th',label);th.scope='col';head.append(th);
 }
 const body=table.createTBody(),sort=node('select'),sortLabel=node('label','Rank by ','address-sort');
 sortLabel.append(sort);
 for(const [name,label,enabled] of [['amountAtomic',config.volume,denominator>0n],['movements','Payments',true],
     ['transactions','Transactions',rows.every(row=>row.transactions!=null)]]){
  const option=node('option',label);option.value=name;option.disabled=!enabled;sort.append(option);
 }
 sort.value=denominator>0n?'amountAtomic':'movements';
 const pager=node('div',undefined,'table-pagination'),previous=node('button','Previous addresses'),next=node('button','Next addresses'),status=node('span');
 status.setAttribute('aria-live','polite');previous.type=next.type='button';pager.append(previous,status,next);
 let page=0;
 const pageCount=Math.ceil(rows.length/5);
 function render(){
  const field=sort.value;
  const ranked=[...rows].sort((a,b)=>{
   const av=BigInt(a[field]),bv=BigInt(b[field]);
   return av===bv?`${a.chainId}:${a.address}`.localeCompare(`${b.chainId}:${b.address}`):av>bv?-1:1;
  });
  body.replaceChildren();
  for(const entry of ranked.slice(page*5,page*5+5)){
   const row=body.insertRow(),address=row.insertCell();
   addressCell(address,entry);
   const values=[config.amount(entry),share(entry.amountAtomic,denominator),
       exactNumber(entry.movements),exactNumber(entry.transactions)];
   values.forEach((value,i)=>{
    const cell=row.insertCell();
    const caption=node('span',head.cells[i+1].textContent,'address-caption');
    caption.setAttribute('aria-hidden','true');
    cell.append(caption,document.createTextNode(value));
   });
  }
  previous.disabled=page===0;next.disabled=page+1===pageCount;
  status.textContent=`${exactNumber(rows.length)} addresses · Page ${page+1} of ${pageCount}`;
 }
 if(partial&&config.usd)details.append(node('p','USD values and shares use only valued payments. Counts include unvalued payments.','subtle'));
 if(config.recipient)details.append(recipientSummary(rows,denominator,config.usd));
 scroll.append(table);details.append(sortLabel,scroll,pager);
 sort.onchange=()=>{page=0;render();};
 previous.onclick=()=>{page--;render();};next.onclick=()=>{page++;render();};
 render();
}

function recipientDetails(group, selection, token, label) {
 const usd=token.id==='all'||token.usdPeg==='1';
 const title='Settlement destinations';
 const details=detailsBlock(title,'These addresses received funds across all apps for the selected dates and token. The memo contains a short hash. We compare it with service identifiers and domains in the directory. Several services can share one address.');
 if(selection.client!=='all')details.append(node('p','The app filter does not narrow these recipient rankings.','subtle'));
 if(!group?.destinations){details.append(node('p','Recipient-level aggregates are unavailable for this selection.','subtle'));return details;}
 addressTable(details,group.destinations,{
  recipient:true,title:`${label} settlement destinations`,volume:usd?'USD equivalent':'Token volume',
  share:usd?'USD share':'Volume share',usd,
  amount:row=>usd&&row.unvaluedMovements&&BigInt(row.amountAtomic)===0n?'Unavailable':exactAmount(row.amountAtomic,token),
 });
 return details;
}

function privatePayerDetails(selection, kind, key, decimals, label) {
 const details=detailsBlock('Payer addresses','Private ranking of settlement payers in this row. A payer can serve several apps or act as an intermediary.');
 const signal=tooltipEvents.signal;
 details.addEventListener('toggle',async()=>{
  if(!details.open)return;
  if(details.dataset.loaded)return;
  details.querySelector('[role=status]')?.remove();
  details.dataset.loaded='loading';
  const status=node('p','Loading payer rankings…','subtle');status.setAttribute('role','status');details.append(status);
  try {
   const params=new URLSearchParams({from:selection.from,to:selection.to,token:selection.token,
       kind,key,client:selection.client,service:selection.service});
   const response=await fetch(`/api/private/payer-rankings?${params}`,{cache:'no-store',signal});
   if(!response.ok)throw new Error('Ranking unavailable');
   const rows=await response.json();
   if(signal.aborted)return;
   status.remove();
   addressTable(details,rows,{title:`${label} payer addresses`,volume:'USD equivalent',share:'USD share',usd:true,
       amount:row=>row.unvaluedMovements&&BigInt(row.amountAtomic)===0n?'Unavailable':exactAmount(row.amountAtomic,{symbol:'USD',decimals})});
  } catch {
   if(!signal.aborted){delete details.dataset.loaded;status.textContent='Payer rankings unavailable. Close and reopen to retry.';}
  }
 });
 return details;
}

function identityDetails(kind, client, server, graph, catalog) {
 const type=kind==='clients'?'app':kind==='servers'?'tool':'connection';
 const details=detailsBlock(`How this ${type} is identified`,
    'Attribution uses unauthenticated memo declarations. The current registry and catalog interpret historical memos.');
 if(client){
  const text={randomized:'This unknown ID appeared once in the release. Its payer used at least two such IDs at Taskmarket. The CLI can generate random bytes per payment. The originating app remains unknown.',resolved:'The declared client matched a reviewed app registry entry.',unknown:'The declared client did not match a reviewed app registry entry.',missing:'The memo has no declared client identity.'};
  details.append(node('p',text[client.status]||'App identity remains unverified.'));
  if(client.source){const link=node('a','Public app source');link.href=client.source;link.rel='noreferrer';details.append(link);}
 }
 if(server){
  const text={resolved:'The declared server matched the catalog or a reviewed identifier.',generic:'This literal identifies no specific operator.',shared_gateway:'The declared server matched a shared gateway. Downstream tools remain unidentified.',unknown:'The declared server did not match a reviewed identity.'};
  details.append(node('p',text[server.status]||'Tool identity remains unverified.'));
  const link=node('a','Public tool catalog');link.href=catalog.source;link.rel='noreferrer';details.append(link);
 }
 details.append(detailsBlock('Technical references',`Client registry digest ${graph.registryDigest}. Tool catalog digest ${catalog.snapshotSha256}.`));
 return details;
}

function comparisonDetails(comparison,current,previous,decimals) {
 const details=detailsBlock('Comparison periods and exact values',comparison?.ready?
   `${dateLabel(comparison.currentFrom)} through ${dateLabel(comparison.currentThrough)} vs ${dateLabel(comparison.previousFrom)} through ${dateLabel(comparison.previousThrough)}.`:
   'Change unavailable. The comparison requires complete comparable coverage.');
 if(comparison?.ready){
  for(const [title,row] of [['Selected comparison period',current],['Previous comparison period',previous]]){
   details.append(node('p',`${title}: ${amount(row,decimals,true)} · ${exactNumber(row.movements)} payments · ${exactNumber(row.transactions)} transactions · ${pct(row.payerConcentration?.topOne)} largest payer share`));
  }
 }
 return details;
}
function mixChart(parent,series,kind,rows,labels,explicit,metric,decimals,title){
 const selectGroup=topGroups(rows,metric,explicit),names=new Map(),color=new Map();let next=0;
 const colors=['#315ac1','#287d77','#a36712','#8058a4','#467aab','#a05272','#62752c','#886142','#496277','#7974ad','#8a939f'];
 const folded=series.map(day=>{const m=new Map();for(const r of day[kind]){const g=selectGroup(r);m.set(g,(m.get(g)||0n)+value(r,metric));names.set(g,g==='Other'?'Other':labels(r));}return {period:day.period,parts:[...m],unvalued:day[kind].reduce((n,r)=>n+(r.unvalued||0),0)};});
 const max=folded.reduce((n,d)=>{const v=d.parts.reduce((a,[,v])=>a+v,0n);return v>n?v:n;},0n);
 if(!max){parent.append(node('p','No valued activity for this chart.'));return;}
 const wrapper=node('div',undefined,'stacked-chart');
 const tooltip=node('div',undefined,'stacked-tooltip');tooltip.hidden=true;tooltip.tabIndex=0;tooltip.id=`stacked-tooltip-${++tooltipSequence}`;tooltip.setAttribute('role','tooltip');
 let active=null,pinned=false,cursor=null,hoverDismissed=false;
 const hide=()=>{tooltip.hidden=true;active=null;pinned=false;};
 const position=anchor=>positionTooltip(tooltip,anchor,wrapper.querySelector('svg'),cursor);
 const show=(d,anchor,event=null)=>{
 cursor=event?{x:event.clientX,y:event.clientY}:null;active=anchor;
 const total=d.parts.reduce((n,[,v])=>n+v,0n),format=v=>metric==='usdAtomic'?summaryUsd(v,decimals):exactNumber(v);
 tooltip.replaceChildren(node('strong',dateLabel(d.period)),node('div',`Total ${metric==='usdAtomic'?'USD equivalent':'payments'}: ${format(total)}`,'tooltip-total'));
 const list=node('ul'),details=node('details'),exact=node('div');details.append(node('summary','Exact values'));
 exact.append(node('div',`Total: ${metric==='usdAtomic'?exactAmount(total,{decimals,symbol:'USD'}):exactNumber(total)}`));
 for(const [g,v] of rankedBarParts(d.parts)){
 const item=node('li'),swatch=node('span',undefined,'tooltip-swatch');swatch.style.backgroundColor=color.get(g);swatch.setAttribute('aria-hidden','true');
 item.append(swatch,node('span',names.get(g)),node('b',format(v),'tooltip-values'));list.append(item);
 exact.append(node('div',`${names.get(g)}: ${metric==='usdAtomic'?exactAmount(v,{decimals,symbol:'USD'}):exactNumber(v)}`));
 }
 details.append(exact);tooltip.append(list,details);
 if(d.unvalued&&metric==='usdAtomic')tooltip.append(node('small',`${exactNumber(d.unvalued)} unvalued payments excluded.`));
 details.addEventListener('toggle',()=>position(anchor));tooltip.hidden=false;position(anchor);
 };
 wrapper.addEventListener('pointerout',e=>{if(active&&cursor&&!pinned&&leavesTooltipHover(e,active,tooltip))hide();});
 wrapper.addEventListener('pointerleave',()=>{if(!pinned&&!wrapper.contains(document.activeElement))hide();});
 wrapper.addEventListener('focusout',event=>{if(!wrapper.contains(event.relatedTarget))hide();});
 wrapper.addEventListener('keydown',event=>{if(event.key==='Escape'){hoverDismissed=true;hide();event.stopPropagation();}});
 document.addEventListener('pointerdown',event=>{if(!wrapper.contains(event.target))hide();},{signal:tooltipEvents.signal});
 window.addEventListener('scroll',()=>{if(active&&!tooltip.hidden)position(active);},{capture:true,signal:tooltipEvents.signal});
 window.addEventListener('resize',()=>{if(active&&!tooltip.hidden)position(active);},{signal:tooltipEvents.signal});
 const pic=svg('svg',{role:'group','aria-label':title});const times=folded.map(d=>Date.parse(d.period)),span=times.at(-1)-times[0];
 const draw=(w=900)=>{
 hide();const height=Math.max(120,Math.min(260,innerHeight*.32)),bottom=height-30,plotH=height-50,left=76,right=w-36;
 pic.setAttribute('viewBox',`0 0 ${w} ${height}`);pic.replaceChildren();
 for(const [fraction,y] of [[0,bottom],[1,20]])pic.append(svg('text',{x:5,y},metric==='usdAtomic'?compactNumber(fraction?max:0n,decimals,{usd:true}):exactNumber(fraction?max:0n)));
 folded.forEach((d,i)=>{let y=bottom;const x=span?left+(times[i]-times[0])/span*(right-left):(left+right)/2,width=Math.min(28,(right-left)/Math.max(1,folded.length));for(const [g,v]of d.parts){if(!color.has(g))color.set(g,colors[next++%colors.length]);const h=Number(v*1000000n/max)/1000000*plotH;pic.append(svg('rect',{x,y:y-h,width,height:h,fill:color.get(g),'aria-hidden':'true'}));y-=h;}
 const hit=svg('rect',{x,y:Math.min(y,bottom-1),width,height:Math.max(1,bottom-y),fill:'transparent',tabindex:0,role:'button','aria-label':`${dateLabel(d.period)} · ${title} · show group values`,'aria-describedby':tooltip.id,'data-bar-period':d.period});
 hit.addEventListener('pointerenter',e=>{if(!pinned&&!hoverDismissed)show(d,hit,e);});hit.addEventListener('pointermove',e=>{if(!pinned&&(!hoverDismissed||e.movementX||e.movementY)){hoverDismissed=false;cursor={x:e.clientX,y:e.clientY};if(active!==hit)show(d,hit,e);else position(hit);}});hit.addEventListener('focus',()=>show(d,hit));hit.addEventListener('click',e=>{if(e.pointerType==='mouse'){pinned=false;show(d,hit,e);return;}if(pinned&&active===hit)hide();else{pinned=true;show(d,hit,e.detail?e:null);}});hit.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();hit.dispatchEvent(new Event('click'));}});pic.append(hit);
 });
 pic.append(svg('text',{x:left,y:height-8},periodLabel(folded[0].period,'day',{includeYear:!sameYear(folded.map(d=>d.period))})),svg('text',{x:w-8,y:height-8,'text-anchor':'end'},periodLabel(folded.at(-1).period,'day',{includeYear:!sameYear(folded.map(d=>d.period))})));
 };
 draw();wrapper.append(pic,tooltip);parent.append(wrapper);
 let previousWidth=0;const observer=new ResizeObserver(()=>{const w=wrapper.clientWidth;if(w>0&&w!==previousWidth){previousWidth=w;draw(w);}});observer.observe(wrapper);tooltipEvents.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
 window.addEventListener('resize',()=>{if(wrapper.clientWidth)draw(wrapper.clientWidth);},{signal:tooltipEvents.signal});
 const legend=node('p',undefined,'graph-legend');for(const [id,name]of names){const item=node('span',name);item.style.borderLeft=`10px solid ${color.get(id)}`;legend.append(item);}parent.append(legend,node('p','Top ten over the entire selected period + Other. Unknown identities remain separate. Daily chart; observed days only, gaps are unobserved.','subtle'));
}
function flowInspection(parent,decimals){
 const tip=node('div',undefined,'stacked-tooltip');tip.hidden=true;tip.tabIndex=0;tip.id=`flow-tooltip-${++tooltipSequence}`;tip.setAttribute('role','tooltip');parent.append(tip);
 let active=null,cursor=null,pinned=false,dismissed=false;
 const hide=()=>{tip.hidden=true;active=null;pinned=false;};
 const position=()=>{if(active)positionTooltip(tip,active,parent,cursor);};
 parent.addEventListener('pointerout',e=>{if(active&&cursor&&!pinned&&leavesTooltipHover(e,active,tip))hide();});
 parent.addEventListener('pointerleave',()=>{if(!pinned&&!parent.contains(document.activeElement))hide();});
 parent.addEventListener('focusout',e=>{if(!parent.contains(e.relatedTarget))hide();});
 parent.addEventListener('keydown',e=>{if(e.key==='Escape'){dismissed=true;hide();}});
 document.addEventListener('pointerdown',e=>{if(!parent.contains(e.target))hide();},{signal:tooltipEvents.signal});
 for(const event of ['scroll','resize'])window.addEventListener(event,position,{capture:true,signal:tooltipEvents.signal});
 return (mark,title,scope,row)=>{
 const show=e=>{active=mark;cursor=e?{x:e.clientX,y:e.clientY}:null;tip.replaceChildren(node('strong',title),node('small',scope),node('div',`USD equivalent: ${amount(row,decimals)}`,'tooltip-total'),node('div',`Payments: ${exactNumber(row.movements)}`));
 const details=node('details');details.append(node('summary','Exact values'),node('div',`USD equivalent: ${amount(row,decimals,true)}`),node('div',`Payments: ${exactNumber(row.movements)}`));tip.append(details);if(row.unvalued)tip.append(node('small',`${exactNumber(row.unvalued)} unvalued payments; excluded from USD.`));details.addEventListener('toggle',position);tip.hidden=false;position();};
 mark.setAttribute('role','button');mark.setAttribute('tabindex','0');mark.setAttribute('aria-label',`${title} · ${scope} · inspect flow`);mark.setAttribute('aria-describedby',tip.id);
 mark.addEventListener('pointerenter',e=>{if(!pinned&&!dismissed)show(e);});mark.addEventListener('pointermove',e=>{if(!pinned&&(!dismissed||e.movementX||e.movementY)){dismissed=false;if(active!==mark)show(e);else{cursor={x:e.clientX,y:e.clientY};position();}}});
 mark.addEventListener('focus',()=>show());mark.addEventListener('click',e=>{if(e.pointerType==='mouse'){pinned=false;show(e);return;}if(pinned&&active===mark)hide();else{pinned=true;show(e.detail?e:null);}});
 mark.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();mark.dispatchEvent(new Event('click'));}});
 };
}
export function renderGraph(target,data,selection,options={}){
 tooltipEvents?.abort();tooltipEvents=new AbortController();
 target.replaceChildren();const cell=graphCell(data,selection),graph=data.clientServer;
 if(!cell){target.append(node('h2','Apps & clients'),node('p',`${descriptions.clients} App-to-tool aggregates are unavailable in this snapshot.`,'subtle'));return;}
 const clients=graph.clients,servers=data.serviceAttribution.services,cmap=new Map(clients.map(c=>[c.id,c])),smap=new Map(servers.map(s=>[s.id,s]));
 const label=(kind,r)=>kind==='clients'?cmap.get(r.key[0]).label:kind==='servers'?smap.get(r.key[0]).label:`${cmap.get(r.key[0]).label} → ${smap.get(r.key[1]).label}`;
 const explicit=(kind)=>new Set((kind==='clients'?clients:servers).filter(x=>x.status!=='resolved').map(x=>JSON.stringify([x.id])));
 const horizon=document.getElementById('comparison-horizon')?.value||'7',cmp=cell.comparisons[horizon];
 target.append(node('p',`Memo-declared identities · unverified inference · historical validity unverified. Exact counts ${cell.exact?'for this published window':'unavailable for custom dates'}. Growth: ${cmp?.ready?`${dateLabel(cmp.currentFrom)}–${dateLabel(cmp.currentThrough)} vs ${dateLabel(cmp.previousFrom)}–${dateLabel(cmp.previousThrough)}; lookback may precede From`:'Unavailable: complete comparable periods are required'}.`,'subtle'));
 if(clients.some(c=>c.status==='randomized'))target.append(node('p','Likely randomized ID groups one-use unknown IDs at Taskmarket when a payer used at least two in this release. Payments stay in totals. App counts, fingerprint counts and client concentration exclude these IDs. No ID in the concentration chart includes these payments.','scope-warning'));
 target.append(node('p','Shares cover the filtered observed population, including unknowns—not the whole market. USD shares and largest payer share use valued payments. Subtitles compare the windows above. % is relative change and pp means percentage points. Search and pagination do not change denominators.','subtle'));
 const scoped=(source,kind)=>scopedGroups(source,kind,selection);
 for(const kind of ['clients','servers','edges']){
 const section=node('section',undefined,'panel graph-section');section.dataset.graph=kind;const heading=node('div',undefined,'panel-heading');heading.append(node('h2',titles[kind]));section.append(heading,node('p',descriptions[kind],'subtle'));
 state[kind]??={sort:'usdAtomic',search:'',page:0,expanded:null,metric:'usdAtomic'};const st=state[kind];
 const controls=node('div',undefined,'graph-controls'),search=node('input');search.type='search';search.placeholder='Find a name';search.setAttribute('aria-label',`Search ${titles[kind]}`);search.value=st.search;
 const sort=node('select');sort.setAttribute('aria-label',`Rank ${titles[kind]}`);for(const [v,t]of [['usdAtomic','USD equivalent'],['movements','Payments'],['transactions','Transactions'],['payers','Payer addresses']]){const o=node('option',t);o.value=v;o.disabled=!cell.exact&&['transactions','payers'].includes(v);sort.append(o);}if(!cell.exact&&['transactions','payers'].includes(st.sort))st.sort='usdAtomic';sort.value=st.sort;
 const redraw=()=>renderGraph(target,data,selection,options);search.addEventListener('change',()=>{st.search=search.value;st.page=0;redraw();target.querySelector(`[data-graph=${kind}] input`).focus();});sort.addEventListener('change',()=>{st.sort=sort.value;st.page=0;redraw();});controls.append(search,sort);section.append(controls);
 const population=scoped(cell,kind),den=totals(population),nowDen=totals(cmp?.ready?scoped(cmp.current,kind):[]),priorDen=totals(cmp?.ready?scoped(cmp.previous,kind):[]);const displayed=[...population];if(cmp?.ready){for(const prior of scoped(cmp.previous,kind)){if(!displayed.some(r=>key(r)===key(prior)))displayed.push({...zeros(),transactions:0,payers:0,clientFingerprints:0,key:prior.key});}}const rows=sortRows(displayed,st.sort).filter(r=>label(kind,r).toLowerCase().includes(st.search.toLowerCase()));
 if(kind!=='edges'){const total=population.reduce((n,r)=>n+r.movements,0),known=population.filter(r=>(kind==='clients'?cmap:smap).get(r.key[0]).status==='resolved').reduce((n,r)=>n+r.movements,0);section.append(node('p',`${exactNumber(known)} / ${exactNumber(total)} payments have named ${kind==='clients'?'apps':'tools'} (${total?(known/total*100).toFixed(1):'—'}%). ${kind==='clients'?'Missing app identity means the memo supplied no app ID. Unknown app means the ID has no registry match.':'Unknown service means the server ID has no catalog match or reviewed label. Shared gateways can represent several tools.'}`,'subtle'));}
 const scroll=node('div',undefined,'scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label',`${titles[kind]} table`);const table=node('table'),head=node('thead'),hr=node('tr');for(const text of [kind==='edges'?'Connection':kind==='clients'?'App / client':'Tool / service','USD equivalent','USD share','Payments','Payment share','Transactions','Payer addresses','Largest payer share',...(kind==='servers'?['Named apps / fingerprints']:[])]){const th=node('th',text);th.scope='col';hr.append(th);}head.append(hr);table.append(head);const body=node('tbody');
 st.page=Math.min(st.page,Math.max(0,Math.ceil(rows.length/10)-1));
 for(const r of rows.slice(st.page*10,st.page*10+10)){
 const tr=node('tr'),first=node('td'),button=node('button',`${st.expanded===key(r)?'▾':'▸'} ${label(kind,r)}`);button.type='button';button.setAttribute('aria-expanded',String(st.expanded===key(r)));button.addEventListener('click',()=>{st.expanded=st.expanded===key(r)?null:key(r);redraw();target.querySelector(`[data-graph=${kind}] button[data-key='${CSS.escape(key(r))}']`)?.focus();});button.dataset.key=key(r);first.append(button);tr.append(first);
 const current=cmp?.ready?(scoped(cmp.current,kind).find(x=>key(x)===key(r))||{...zeros(),transactions:0,payers:0}):null,previous=cmp?.ready?(scoped(cmp.previous,kind).find(x=>key(x)===key(r))||{...zeros(),transactions:0,payers:0}):null;
 const metricValues=[['usdAtomic',amount(r,graph.usdDecimals)],['movements',exactNumber(r.movements)],['transactions',exactNumber(r.transactions)]];
 for(const [field,primary] of metricValues){
  const isUsd=field==='usdAtomic';
  const delta=change(current,previous,field,cmp?.ready&&(!isUsd||(!current?.unvalued&&!previous?.unvalued)));
  const cell=metricCell(primary,delta);cell.dataset.metric=field;tr.append(cell);
  if(field==='transactions')continue;
  const currentValue=value(current||zeros(),field),previousValue=value(previous||zeros(),field);
  const shareDelta=shareChange(currentValue,nowDen[field],previousValue,priorDen[field],cmp?.ready&&(!isUsd||(!nowDen.unvalued&&!priorDen.unvalued)));
  const shareCell=metricCell(share(value(r,field),den[field]),shareDelta);shareCell.dataset.share=field;
  shareCell.title=`Selected share: ${value(r,field)} / ${den[field]}. Comparison share: ${share(currentValue,nowDen[field])} vs ${share(previousValue,priorDen[field])}.`;
  tr.append(shareCell);
 }
 tr.append(node('td',exactNumber(r.payers)));
 const concentrationCell=metricCell(pct(r.payerConcentration?.topOne),payerShareChange(current,previous,cmp?.ready));
 concentrationCell.dataset.metric='largestPayerShare';tr.append(concentrationCell);
 if(kind==='servers')tr.append(node('td',`${exactNumber(r.resolvedClients)} / ${exactNumber(r.clientFingerprints)}`));
 body.append(tr);
 if(st.expanded===key(r)){const detail=node('tr'),td=node('td');td.colSpan=hr.cells.length;const panel=node('section',undefined,'service-detail');panel.append(node('h3',`${label(kind,r)} · daily payment activity`),node('p',`Exact USD: ${amount(r,graph.usdDecimals,true)} · ${exactNumber(r.movements)} payments · ${r.unvalued} unvalued payments`));
 const filterButton=node('button',kind==='edges'?'Filter dashboard to this connection':kind==='clients'?'Filter dashboard to this app':'Filter dashboard to this tool');filterButton.type='button';filterButton.onclick=()=>{if(kind!=='servers')document.getElementById('client').value=r.key[0];if(kind!=='clients')document.getElementById('service').value=r.key[kind==='edges'?1:0];document.getElementById('client').dispatchEvent(new Event('change'));};panel.append(filterButton);
 if(kind==='servers' && options.token){
  const recipients=options.services?.find(group=>group.service===r.key[0]);
  panel.append(recipientDetails(recipients,selection,options.token,label(kind,r)));
 }
 if(options.privatePayers && kind!=='edges' && selection.from && selection.to && selection.from<=selection.to)
  panel.append(privatePayerDetails(selection,kind,r.key[0],graph.usdDecimals,label(kind,r)));
 if(kind==='edges'){const c=cell.clients.find(x=>x.key[0]===r.key[0]),s=cell.servers.find(x=>x.key[0]===r.key[1]);const share=(den)=>den&&BigInt(den.usdAtomic)?`${Number(BigInt(r.usdAtomic)*10000n/BigInt(den.usdAtomic))/100}%`:'Unavailable';panel.append(node('p',`Share of app USD: ${share(c)} · share of tool USD: ${share(s)} (selected token/date population, before service filter).`));}
 const distribution=node('div',undefined,'concentration-grid');
 concentration(distribution,r,graph.usdDecimals);
 if(kind==='servers')concentration(distribution,r,graph.usdDecimals,true);
 panel.append(distribution);
 const metric=node('select');metric.setAttribute('aria-label',`${label(kind,r)} chart metric`);for(const [v,t]of [['usdAtomic','USD equivalent'],['movements','Payments']]){const o=node('option',t);o.value=v;metric.append(o);}metric.value=st.metric;metric.onchange=()=>{st.metric=metric.value;redraw();};panel.append(metric);
 const chartKind=kind==='clients'?'servers':kind==='servers'?'clients':'edges';const scope=source=>source.edges.filter(e=>(!selection.service||selection.service==='all'||e.key[1]===selection.service)&&(!selection.client||selection.client==='all'||e.key[0]===selection.client)).filter(e=>kind==='clients'?e.key[0]===r.key[0]:kind==='servers'?e.key[1]===r.key[0]:key(e)===key(r)).map(e=>({...e,key:kind==='clients'?[e.key[1]]:kind==='servers'?[e.key[0]]:e.key}));
 const series=cell.series.map(d=>({period:d.period,[chartKind]:scope(d)}));mixChart(panel,series,chartKind,scope(cell),x=>label(chartKind,x),kind==='edges'?new Set():explicit(chartKind),st.metric,graph.usdDecimals,`${label(kind,r)} by ${chartKind}`);
 const client=kind==='servers'?null:cmap.get(r.key[0]),server=kind==='clients'?null:smap.get(r.key[kind==='edges'?1:0]);
 panel.append(identityDetails(kind,client,server,graph,data.serviceAttribution.catalog),
     comparisonDetails(cmp,current,previous,graph.usdDecimals));
 td.append(panel);detail.append(td);body.append(detail);}
 }
 table.append(body);scroll.append(table);section.append(scroll);if(!rows.length)section.append(node('p','No observed matches. This does not establish zero activity.'));
 const pager=node('div',undefined,'table-pagination');for(const [text,delta]of [['Previous',-1],['Next',1]]){const b=node('button',text);b.type='button';b.disabled=delta<0?st.page===0:(st.page+1)*10>=rows.length;b.onclick=()=>{st.page+=delta;redraw();};pager.append(b);}pager.append(node('span',`${rows.length} rows · page ${st.page+1}`));section.append(pager);
 if(kind!=='edges'){const details=node('details');details.append(node('summary',`${titles[kind]} over time · top 10 + Other`));mixChart(details,cell.series.map(d=>({...d,[kind]:scoped(d,kind)})),kind,population,r=>label(kind,r),explicit(kind),'usdAtomic',graph.usdDecimals,`${titles[kind]} USD over time`);section.append(details);}target.append(section);
 }
 const flow=node('section',undefined,'panel');flow.id='payment-flow';flow.append(node('h2','App → tool payment flow'),node('p','Memo client → server relationships, not traced request execution. Top ten on each side + Other; unknowns remain explicit.','subtle'));
 const select=node('select');select.setAttribute('aria-label','Flow metric');for(const [v,t]of [['usdAtomic','USD equivalent'],['movements','Payments']]){const o=node('option',t);o.value=v;select.append(o);}state.flow??='usdAtomic';select.value=state.flow;select.onchange=()=>{state.flow=select.value;renderGraph(target,data,selection,options);};flow.append(select);
 const edges=scoped(cell,'edges');if(!edges.length){flow.append(node('p','No observed flow in this selection; missing observations do not establish zero activity.'));target.append(flow);return;}const links=foldFlow(edges,clients,servers,state.flow);const total=links.reduce((n,e)=>n+BigInt(e.value),0n);
 flow.append(node('p',`Link width: ${state.flow==='usdAtomic'?'USD equivalent':'payment count'} · ${dateLabel(selection.from)}–${dateLabel(selection.to)} · selected token/app/tool filters. Hover, focus or tap an app, connection or tool for both metrics.`,'subtle'));
 const inspect=flowInspection(flow,graph.usdDecimals);
 const names=(id,side)=>id==='Other'?`Other ${side==='client'?'apps':'tools'}`:(side==='client'?cmap:smap).get(JSON.parse(id)[0]).label;
 const left=[...new Set(links.map(e=>e.key[0]))],right=[...new Set(links.map(e=>e.key[1]))];const height=Math.max(420,Math.max(left.length,right.length)*40),pic=svg('svg',{viewBox:`0 0 1000 ${height}`,role:'group','aria-label':'App to tool payment flow'});
 const positions=(items,side)=>{let y=20;const m=new Map();for(const id of items){const weight=links.filter(e=>e.key[side]===id).reduce((n,e)=>n+BigInt(e.value),0n);const h=total?Number(weight*1000000n/total)/1000000*(height-40-Math.max(left.length,right.length)*20):0;m.set(id,{y,h,offset:0});y+=h+20;}return m;};const l=positions(left,0),rr=positions(right,1);
 for(const e of links){const a=l.get(e.key[0]),b=rr.get(e.key[1]);const h=total?Number(BigInt(e.value)*1000000n/total)/1000000*(height-40-Math.max(left.length,right.length)*20):0;const y1=a.y+a.offset+h/2,y2=b.y+b.offset+h/2;a.offset+=h;b.offset+=h;const name=`${names(e.key[0],'client')} → ${names(e.key[1],'server')}: ${state.flow==='usdAtomic'?exactAmount(e.value,{decimals:graph.usdDecimals,symbol:'USD'}):e.value+' payments'}`;const path=svg('path',{d:`M205 ${y1} C450 ${y1},550 ${y2},795 ${y2}`,fill:'none',stroke:'#315ac1','stroke-opacity':.25,'stroke-width':Math.max(.1,h),tabindex:0,'aria-label':name,'data-flow-value':e.value});inspect(path,`${names(e.key[0],'client')} → ${names(e.key[1],'server')}`,'App → tool connection',e);pic.append(path);}
 for(const [items,x,side]of [[l,195,'client'],[rr,795,'server']])for(const [id,p]of items){const group=svg('g',{}),rect=svg('rect',{x,y:p.y,width:10,height:Math.max(1,p.h),fill:'#315ac1'});group.append(rect,svg('text',{x:side==='client'?5:810,y:p.y+12},names(id,side).length>25?names(id,side).slice(0,24)+'…':names(id,side)));const sum=totals(links.filter(e=>e.key[side==='client'?0:1]===id));inspect(group,names(id,side),side==='client'?'App total · all shown outgoing connections':'Tool total · all shown incoming connections',sum);pic.append(group);} flow.append(pic,node('p',`Total shown: ${state.flow==='usdAtomic'?exactAmount(total,{decimals:graph.usdDecimals,symbol:'USD'}):exactNumber(total)+' payments'}. USD excludes unvalued movements.`));
 const details=node('details');details.append(node('summary','Exact flow values (accessible table)'));const table=node('table');for(const e of links){const tr=node('tr');tr.append(node('td',names(e.key[0],'client')),node('td',names(e.key[1],'server')),node('td',state.flow==='usdAtomic'?exactAmount(e.value,{decimals:graph.usdDecimals,symbol:'USD'}):e.value));table.append(tr);}details.append(table);flow.append(details);target.append(flow);
}

export function scopedGroups(source,kind,{client='all',service='all'}) {
 const cf=client&&client!=='all',sf=service&&service!=='all';
 const edges=source.edges.filter(e=>(!cf||e.key[0]===client)&&(!sf||e.key[1]===service));
 if(kind==='edges')return edges;
 if(kind==='clients')return sf?edges.map(e=>({...e,key:[e.key[0]]})):source.clients.filter(r=>!cf||r.key[0]===client);
 return cf?edges.map(e=>({...e,key:[e.key[1]]})):source.servers.filter(r=>!sf||r.key[0]===service);
}
export function selectedApp(data,selection){
 if(!selection.client||selection.client==='all')return null;
 const g=graphCell(data,selection);if(!g)return null;
 const pick=source=>scopedGroups(source,'clients',selection)[0]||{...zeros(),transactions:g.exact?0:null,payers:g.exact?0:null};
 const map=r=>({amountAtomic:r.amountAtomic,movements:r.movements,transactions:r.transactions,payerAddresses:r.payers,recipientAddresses:null,valuedMovements:r.movements-r.unvalued,unvaluedMovements:r.unvalued});
 const day=g.series.map(d=>({period:d.period,...map(pick(d))})).filter(d=>d.movements>0);
 const group=cadence=>{const m=new Map();for(const d of day){const date=new Date(d.period+'T00:00:00Z');if(cadence==='week')date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);else date.setUTCDate(1);const k=date.toISOString().slice(0,10);if(!m.has(k))m.set(k,[]);m.get(k).push(d);}return [...m].map(([period,rs])=>({period,amountAtomic:String(rs.reduce((n,r)=>n+BigInt(r.amountAtomic),0n)),movements:rs.reduce((n,r)=>n+r.movements,0),valuedMovements:rs.reduce((n,r)=>n+r.valuedMovements,0),unvaluedMovements:rs.reduce((n,r)=>n+r.unvaluedMovements,0),transactions:rs.length===1?rs[0].transactions:null,payerAddresses:rs.length===1?rs[0].payerAddresses:null,recipientAddresses:null}));};
 return {...map(pick(g)),series:{day,week:group('week'),month:group('month'),minute:null,hour:null}};
}

// Use the published service series intraday and filtered graph edges for calendar buckets.
export function activityParts(rows, graph, catalog, kind, selection, cadence, metric) {
  const periods=new Map();
  if(graph && !['minute','hour'].includes(cadence)) {
    for(const day of graph.series) {
      const date=new Date(day.period+'T00:00:00Z');
      if(cadence==='week') date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
      if(cadence==='month') date.setUTCDate(1);
      const period=date.toISOString().slice(0,10);
      if(!periods.has(period)) periods.set(period,[]);
      periods.get(period).push(...scopedGroups(day,kind,selection));
    }
  } else {
    for(const row of rows) {
      const groups=row.serviceBreakdown || [{...row,service:selection.service}];
      periods.set(row.period,groups.map(g=>({...g,key:[g.service]})));
    }
  }
  const labels=new Map(catalog.map(c=>[key({key:[c.id]}),c]));
  const explicit=new Set([...labels].filter(([,c])=>c.status!=='resolved').map(([id])=>id));
  const excluded=r=>metric==='amountAtomic' && selection.token==='all' &&
    (r.unvalued??r.unvaluedMovements)===r.movements;
  const totals=new Map();
  for(const groups of periods.values()) for(const r of groups) {
    if(excluded(r)) continue;
    totals.set(key(r),(totals.get(key(r))??0n)+value(r,metric));
  }
  const rank=rankedBarParts([...totals]);
  const keep=new Set(rank.filter(([id])=>!explicit.has(id)).slice(0,10).map(([id])=>id));
  const series=new Map();
  const palette=['#315ac1','#287d77','#a36712','#8058a4','#467aab','#a05272','#62752c','#886142','#496277','#7974ad','#526079','#ad4938','#00869a','#694370','#768593'];
  for(const [id] of rank) {
    const group=keep.has(id)||explicit.has(id)?id:'Other';
    if(!series.has(group)) series.set(group,{name:group==='Other'?group:labels.get(id).label,color:palette[series.size%palette.length]});
  }
  const buckets=rows.map(row=>{
    const parts=new Map();
    for(const r of periods.get(row.period)||[]) {
      if(excluded(r)) continue;
      const id=series.has(key(r))?key(r):'Other';
      parts.set(id,(parts.get(id)??0n)+value(r,metric));
    }
    return {...row,parts};
  });
  return {series,rows:buckets};
}
