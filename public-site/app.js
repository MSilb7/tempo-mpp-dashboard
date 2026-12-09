const $ = id => document.getElementById(id);
function amount(value, token) {
  const n = BigInt(value);
  if (token.decimals == null) return `${n} atomic units`;
  const scale = 10n ** BigInt(token.decimals);
  const fraction = (n % scale).toString().padStart(token.decimals, '0').replace(/0+$/, '');
  return `${n / scale}${fraction ? '.' + fraction : ''} ${token.symbol || 'tokens'}`;
}
const friendly = value => new Date(value+'T00:00:00Z').toLocaleDateString('en-US', {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const metricNames = {amountAtomic:'Token volume',movements:'Movements',transactions:'Transactions',payerAddresses:'Payer addresses'};
function option(id, value, label) {
  const el = document.createElement('option'); el.value = value; el.textContent = label; $(id).append(el);
}
function svgNode(tag, attrs={}, text='') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,String(value));
  el.textContent = text; return el;
}
function chart(rows, token) {
  const target=$('activity-chart'); target.replaceChildren();
  if (!rows.length) { const p=document.createElement('p');p.className='chart-empty';p.textContent='No observed payments in this selection.';target.append(p);return; }
  const metric=$('chart-metric').value;
  const value=r=>BigInt(r[metric]);
  const format=n=>metric==='amountAtomic'?amount(n,token):`${n} ${metricNames[metric].toLowerCase()}`;
  const max=((rows.reduce((n,r)=>value(r)>n?value(r):n,1n)+3n)/4n)*4n;
  // Reserve room for the existing ten-character tick labels plus the label gap.
  // Exact token values remain unchanged in ticks, bar titles and period tables.
  const width=Math.max(300,target.clientWidth),height=245,left=90,right=24,top=20,bottom=42;
  const plotH=height-top-bottom,plotW=width-left-right;
  const svg=svgNode('svg',{viewBox:`0 0 ${width} ${height}`,role:'img','aria-label':`Observed activity: ${metricNames[metric]}`});
  for(let i=0;i<=4;i++) {
    const y=top+plotH*(1-i/4),tick=max*BigInt(i)/4n;
    svg.append(svgNode('line',{x1:left,x2:width-right,y1:y,y2:y,class:'grid'}));
    const full=metric==='amountAtomic'?amount(tick,token).split(' ')[0]:String(tick);
    const label=svgNode('text',{x:left-10,y:y+4,'text-anchor':'end'},full.length>10?full.slice(0,8)+'…':full);
    label.setAttribute('aria-label',format(tick));
    if(full.length>10) label.append(svgNode('title',{},format(tick)));
    svg.append(label);
  }
  // Preserve real calendar spacing without filling unobserved buckets with zero.
  const times=rows.map(r=>Date.parse(r.period+'T00:00:00Z'));
  const span=times.at(-1)-times[0];
  const positions=times.map(t=>span?left+22+(t-times[0])/span*(plotW-44):left+plotW/2);
  const gap=positions.length>1?Math.min(...positions.slice(1).map((p,i)=>p-positions[i])):64;
  const barW=Math.max(1,Math.min(44,gap*.68));
  let lastLabelX=-Infinity;
  rows.forEach((row,i)=>{
    const h=Number(value(row)*1000000n/max)/1000000*plotH,x=positions[i];
    const rect=svgNode('rect',{x:x-barW/2,y:top+plotH-h,width:barW,height:h,rx:2,class:'bar',tabindex:0,'data-period':row.period,'aria-label':`${row.period}: ${format(value(row))}`});
    rect.append(svgNode('title',{},`${row.period}: ${format(value(row))}`));svg.append(rect);
    if(x-lastLabelX>=70) {svg.append(svgNode('text',{x,y:height-14,'text-anchor':'middle'},row.period.slice(5)));lastLabelX=x;}
  });
  target.append(svg);
}

const shiftDay=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const hasServices = data => data.schemaVersion===2;
const serviceStatus = {resolved:'Resolved service',shared_gateway:'Shared gateway',unknown:'Unknown'};
const emptyCounts = exact => ({amountAtomic:'0',movements:0,transactions:exact?0:null,payerAddresses:exact?0:null,recipientAddresses:exact?0:null});
function sumServices(rows) {
  const groups=new Map();
  for(const row of rows) for(const source of row.serviceBreakdown || []) {
    if(!groups.has(source.service)) groups.set(source.service,{service:source.service,...emptyCounts(false)});
    const g=groups.get(source.service);g.amountAtomic=String(BigInt(g.amountAtomic)+BigInt(source.amountAtomic));g.movements+=source.movements;
  }
  return [...groups.values()].sort((a,b)=>a.service.localeCompare(b.service));
}
function selected(data) {
  const from=$('from').value,to=$('to').value,token=$('token').value;
  const exact=data.windows.find(w=>w.start===from && w.end===to);
  const invalid=!from||!to||from>to;
  let cell;
  if(exact) cell=exact.cells.find(c=>c.token===token);
  else {
    const source=data.windows.find(w=>w.id==='all') || data.windows[0];
    const days=invalid?[]:source.cells.find(c=>c.token===token).series.day.filter(r=>r.period>=from && r.period<=to);
    const group=cadence=>{
      const groups=new Map();
      for(const row of days) {
        let date=row.period;
        if(cadence==='month') date=date.slice(0,7)+'-01';
        if(cadence==='week') {const d=new Date(date+'T00:00:00Z');date=shiftDay(date,-(d.getUTCDay()+6)%7);}
        if(!groups.has(date)) groups.set(date,[]);
        groups.get(date).push(row);
      }
      return [...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([period,items])=>({period,...emptyCounts(false),
        amountAtomic:items.reduce((n,r)=>n+BigInt(r.amountAtomic),0n).toString(),movements:items.reduce((n,r)=>n+r.movements,0),
        ...(hasServices(data)?{serviceBreakdown:sumServices(items)}:{})}));
    };
    cell={...emptyCounts(false),amountAtomic:days.reduce((n,r)=>n+BigInt(r.amountAtomic),0n).toString(),movements:days.reduce((n,r)=>n+r.movements,0),
      ...(hasServices(data)?{serviceBreakdown:sumServices(days)}:{}),series:{day:group('day'),week:group('week'),month:group('month')}};
  }
  const coverageCell=cell;
  if(hasServices(data) && $('service').value!=='all') {
    const id=$('service').value;
    const metrics=row=>row.serviceBreakdown.find(g=>g.service===id) || emptyCounts(Boolean(exact));
    cell={...metrics(cell),series:Object.fromEntries(Object.entries(cell.series).map(([cadence,rows])=>[cadence,
      rows.map(row=>({period:row.period,...metrics(row)})).filter(row=>row.movements>0)]))};
  }
  return {cell,coverageCell,exact:Boolean(exact),invalid};
}
function percentage(part,total) {
  if(total===0n) return 'Unavailable';
  const tenths=(part*1000n+total/2n)/total;
  return `${tenths/10n}.${tenths%10n}%`;
}
function renderServices(data,cell,token,exact,invalid) {
  if(!hasServices(data)) return;
  const attribution=data.serviceAttribution, byId=new Map(attribution.services.map(s=>[s.id,s]));
  const rows=invalid?[]:cell.serviceBreakdown;
  const totals=Object.fromEntries(Object.keys(serviceStatus).map(status=>[status,{amount:0n,movements:0n}]));
  for(const row of rows) {
    const group=totals[byId.get(row.service).status];group.amount+=BigInt(row.amountAtomic);group.movements+=BigInt(row.movements);
  }
  const totalAmount=invalid?0n:BigInt(cell.amountAtomic),totalMovements=invalid?0n:BigInt(cell.movements);
  $('service-coverage').replaceChildren();
  for(const [status,name] of Object.entries(serviceStatus)) {
    const g=totals[status], item=document.createElement('div');item.className='service-coverage-item';item.dataset.status=status;
    const title=document.createElement('strong');title.textContent=name;
    const noObservations=data.coverage.acquisition && totalMovements===0n;
    const counts=document.createElement('span');counts.textContent=noObservations?'No observations · movement coverage unavailable':`${g.movements} ${g.movements===1n?'movement':'movements'} · ${percentage(g.movements,totalMovements)} of movements`;
    const volume=document.createElement('span');volume.textContent=noObservations?'No observations · volume coverage unavailable':`${amount(g.amount,token)} · ${percentage(g.amount,totalAmount)} of volume`;
    item.append(title,counts,volume);$('service-coverage').append(item);
  }
  const observed=Date.parse(attribution.catalog.observedAt),age=Date.now()-observed;
  const stale=age>attribution.catalog.maxAgeDays*86400000 || age<0;
  $('catalog-freshness').textContent=`Catalog observed ${attribution.catalog.observedAt} · ${stale?'Stale or invalid catalog timestamp — refresh required':'Within '+attribution.catalog.maxAgeDays+'-day freshness limit'}`;
  $('catalog-freshness').classList.toggle('stale',stale);
  $('catalog-version').textContent=`Catalog snapshot ${attribution.catalog.snapshotSha256.slice(0,12)} · public-catalog-memo-v1`;
  const sort=$('service-sort').value;
  const sorted=[...rows].sort((a,b)=>BigInt(a[sort])===BigInt(b[sort])?byId.get(a.service).label.localeCompare(byId.get(b.service).label):BigInt(a[sort])>BigInt(b[sort])?-1:1);
  $('service-rows').replaceChildren();
  for(const row of sorted) {
    const service=byId.get(row.service),tr=document.createElement('tr');tr.dataset.service=row.service;
    tr.classList.toggle('service-selected',$('service').value===row.service);
    const first=document.createElement('td'),button=document.createElement('button');button.type='button';button.textContent=service.label;
    button.setAttribute('aria-label',`Filter service: ${service.label}`);button.setAttribute('aria-pressed',String($('service').value===row.service));
    button.addEventListener('click',()=>{$('service').value=row.service;render(data);});first.append(button);tr.append(first);
    for(const value of [serviceStatus[service.status],amount(row.amountAtomic,token),row.movements,exact?row.transactions:null,exact?row.payerAddresses:null]) {
      const td=document.createElement('td');td.textContent=value===null?'Unavailable':value;tr.append(td);
    }
    $('service-rows').append(tr);
  }
  $('service-empty').hidden=rows.length>0;
  $('service-empty').textContent=invalid?'Choose a valid date range to inspect attribution.':'No observed payments in these dates; attribution coverage is unavailable.';
}

function renderAcquisition(data,invalid) {
  const a=data.coverage.acquisition;
  if(!a) return;
  $('acquisition-panel').hidden=false;
  const t=a.totals;
  $('acquisition-summary').textContent=`${t.windowsComplete}/${t.windowsRequested} windows complete · ${t.receiptsVerified}/${t.candidatesDiscovered} discovered receipts verified`;
  $('acquisition-selection').textContent=`${a.requestedDays.length} requested UTC ${a.requestedDays.length===1?'day':'days'} · ${a.tokenCount} selected ${a.tokenCount===1?'token':'tokens'} · ${a.fingerprintCount} public ${a.fingerprintCount===1?'fingerprint':'fingerprints'}. ${a.selection}. Matching a client fingerprint does not establish the originating app.`;
  $('acquisition-note').textContent=`Discovered candidates are a lower bound; unqueried windows may contain additional receipts. Pending receipts count known candidates only. Updated ${a.updatedAt}. Missing observations are not zero activity. Rows in the selected date range are highlighted; receipt counts are not payment or tool-call counts.`;
  $('acquisition-rows').replaceChildren();
  for(const day of a.requestedDays) {
    const tr=document.createElement('tr');tr.dataset.date=day.date;
    tr.classList.toggle('acquisition-selected',!invalid && day.date>=$('from').value && day.date<=$('to').value);
    const state=day.status==='complete'?'Selected windows complete':day.status==='partial'?'Partial':'Pending';
    for(const value of [day.date,state,`${day.windowsComplete} / ${day.windowsRequested}`,day.windowsQueried,
      day.windowsRequested-day.windowsComplete,`${day.receiptsVerified} / ${day.candidatesDiscovered}`,day.receiptsPending]) {
      const td=document.createElement('td');td.textContent=value;tr.append(td);
    }
    $('acquisition-rows').append(tr);
  }
}

function render(data) {
  const token=data.tokens.find(t=>t.id===$('token').value);
  const {cell,coverageCell,exact,invalid}=selected(data);
  renderServices(data,coverageCell,token,exact,invalid);
  renderAcquisition(data,invalid);
  const noObservations=Boolean(data.coverage.acquisition) && cell.movements===0;
  for(const id of ['chart-metric','sort-by']) {
    for(const option of $(id).options) option.disabled=!exact && ['transactions','payerAddresses'].includes(option.value);
    if($(id).selectedOptions[0].disabled) $(id).value='amountAtomic';
  }
  $('amount').textContent=invalid?'—':noObservations?'No observations':amount(cell.amountAtomic,token);
  $('amount').classList.toggle('count-unavailable',noObservations);
  for(const [id,key] of [['payment-count','movements'],['tx-count','transactions'],['payer-count','payerAddresses'],['recipient-count','recipientAddresses']]) {
    $(id).textContent=invalid?'—':noObservations?'No observations':cell[key]===null?'Unavailable':cell[key];
    $(id).classList.toggle('count-unavailable',cell[key]===null || noObservations);
  }
  $('status').textContent=invalid?(!$('from').value||!$('to').value?'Choose both a start and end date.':'The start date is after the end date.'):
    cell.movements?'':noObservations?'No verified payment observations in this selection; missing observations do not establish zero activity.':'No observed payments in this selection; this does not establish zero chain activity.';
  $('selection-label').textContent=`${token.symbol || 'Unreviewed token'} · ${$('from').value || 'Start date'} – ${$('to').value || 'End date'} (inclusive UTC)`;
  const serviceLabel=hasServices(data)?$('service').selectedOptions[0].textContent:null;
  if(serviceLabel) $('selection-label').textContent+=` · ${serviceLabel}`;
  $('filter-summary').textContent=`· ${token.symbol || token.id} · ${$('from').value} – ${$('to').value}${serviceLabel?' · '+serviceLabel:''}`;
  $('date-note').textContent=invalid?'':exact?'Exact precomputed window. Presets end at the last observed date, not today.':'Custom range: observed volume and movements only. Distinct counts unavailable without an exact precomputed window; daily distincts are never summed.';
  const days=cell.series.day.length;
  $('comparison-note').textContent=data.coverage.acquisition?'Growth comparison unavailable: uneven or incomplete acquisition coverage; observed totals are a selected subset.':days===1?'One observed day; no trend or growth comparison.':'Growth comparison unavailable: incomplete, selected observations.';
  $('chart-subtitle').textContent=`${metricNames[$('chart-metric').value]} · ${days} observed ${days===1?'day':'days'} in selection`;
  const rows=cell.series[$('cadence').value];
  chart(rows,token);
  const sort=$('sort-by').value;
  const sorted=[...rows].sort((a,b)=>sort==='period'?a.period.localeCompare(b.period):
    BigInt(a[sort])===BigInt(b[sort])?a.period.localeCompare(b.period):BigInt(a[sort])>BigInt(b[sort])?-1:1);
  $('aggregate-rows').replaceChildren();
  for(const row of sorted) {
    const tr=document.createElement('tr');
    for(const value of [row.period,amount(row.amountAtomic,token),row.movements,row.transactions,row.payerAddresses,row.recipientAddresses]) {
      const td=document.createElement('td');td.textContent=value===null?'Unavailable':value;tr.append(td);
    }
    $('aggregate-rows').append(tr);
  }
}
async function start() {
  const response=await fetch('/public-data.json',{cache:'no-store'});
  if(!response.ok) throw new Error('Aggregate snapshot unavailable.');
  const data=await response.json();
  const supported=(data.schemaVersion===1 && data.release==='public-chain-aggregates-v1') || (data.schemaVersion===2 && data.release==='public-service-aggregates-v2');
  if(!supported || typeof data.synthetic!=='boolean') throw new Error('Unsupported public snapshot.');
  if(hasServices(data)) {
    const a=data.serviceAttribution;
    if(a.schemaVersion!==1 || a.method!=='public-catalog-memo-v1' || a.evidence!=='model-inferred' || a.confidence!=='unverified-memo' || a.historicalValidity!=='unverified' || !Array.isArray(a.services)) throw new Error('Unsupported service attribution.');
    $('service-filter').hidden=false;$('service-panel').hidden=false;$('attribution-unavailable').hidden=true;
    option('service','all','All services');
    for(const service of a.services) option('service',service.id,`${service.label} · ${serviceStatus[service.status]}`);
  }
  $('mode').textContent=data.synthetic?'Synthetic aggregate test':'Real data · frozen snapshot';
  const c=data.coverage;
  if(c.acquisition && (data.schemaVersion!==2 || c.acquisition.schemaVersion!==1 || c.acquisition.method!=='bounded-memo-campaign-v1' || c.acquisition.completeForDays!==false || c.acquisition.chainCompletenessVerified!==false || c.acquisition.candidateCountIsLowerBound!==true)) throw new Error('Unsupported acquisition coverage.');
  $('coverage-summary').textContent=`${friendly(c.start)}${c.end===c.start?'':' – '+friendly(c.end)} · Selected MPP sample · Incomplete coverage · Not live`;
  $('coverage').textContent=`Observed dates: ${c.start} through ${c.end}. Acquired ${c.acquiredFrom || 'at an unknown time'} through ${c.acquiredThrough || 'an unknown time'}. Export time is not acquisition freshness.`;
  for(const t of data.tokens) option('token',t.id,`${t.symbol || 'Unreviewed token'} · ${t.id}`);
  for(const w of data.windows) option('window',w.id,w.label);
  option('window','last7','Last 7 days');option('window','last28','Last 4 weeks');option('window','last90','Last 90 days');option('window','custom','Custom dates');
  const all=data.windows.find(w=>w.id==='all') || data.windows[0];
  $('window').value=all.id;$('from').value=all.start;$('to').value=all.end;
  $('window').addEventListener('change',()=>{
    const value=$('window').value;
    if(value==='custom') {$('from').focus();return;}
    const preset=data.windows.find(w=>w.id===value);
    $('from').value=preset?preset.start:shiftDay(c.end,1-Number(value.slice(4)));
    $('to').value=preset?preset.end:c.end;render(data);
  });
  for(const id of ['from','to']) $(id).addEventListener('change',()=>{
    const exact=data.windows.find(w=>w.start===$('from').value && w.end===$('to').value);
    $('window').value=exact?exact.id:'custom';render(data);
  });
  for(const id of ['token','cadence','chart-metric','sort-by','service','service-sort']) $(id).addEventListener('change',()=>render(data));
  $('all-observed').addEventListener('click',()=>{$('window').value=all.id;$('from').value=all.start;$('to').value=all.end;render(data);});
  $('footer').textContent=`Public aggregate export generated ${data.generatedAt}. Frozen snapshot; no automatic refresh, telemetry or paid API calls from this page.`;
  document.querySelectorAll('a[href="#methodology"]').forEach(a=>a.addEventListener('click',()=>{$('methodology').open=true;}));
  const mobile=matchMedia('(max-width:800px)');
  const layout=()=>{$('filter-panel').open=!mobile.matches;};layout();mobile.addEventListener('change',layout);

  function showTab(tab) {
    for(const id of ['overview','growth','funding']) $(id+'-panel').hidden=id!==tab;
    document.querySelectorAll('[data-tab]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tab===tab)));
    $('view-title').textContent={overview:'Overview',growth:'Growth & retention',funding:'Funding'}[tab];
    render(data);
  }
  document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>showTab(button.dataset.tab)));
  document.querySelector('.brand').addEventListener('click',()=>showTab('overview'));
  $('dashboard').hidden=false;render(data);
  new ResizeObserver(()=>chart(selected(data).cell.series[$('cadence').value],data.tokens.find(t=>t.id===$('token').value))).observe($('activity-chart'));
}
start().catch(()=>{$('dashboard').hidden=true;$('status').textContent='Aggregate snapshot unavailable or unsupported. Reload to try again.';});
