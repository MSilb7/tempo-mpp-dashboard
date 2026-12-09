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
  const width=Math.max(300,target.clientWidth),height=245,left=66,right=24,top=20,bottom=42;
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
function selected(data) {
  const from=$('from').value,to=$('to').value,token=$('token').value;
  const exact=data.windows.find(w=>w.start===from && w.end===to);
  if(exact) return {cell:exact.cells.find(c=>c.token===token),exact:true};
  const invalid=!from||!to||from>to;
  const source=data.windows.find(w=>w.id==='all') || data.windows[0];
  const days=invalid?[]:source.cells.find(c=>c.token===token).series.day.filter(r=>r.period>=from && r.period<=to);
  const group=cadence=>{
    const groups=new Map();
    for(const row of days) {
      let date=row.period;
      if(cadence==='month') date=date.slice(0,7)+'-01';
      if(cadence==='week') {const d=new Date(date+'T00:00:00Z');date=shiftDay(date,-(d.getUTCDay()+6)%7);}
      if(!groups.has(date)) groups.set(date,{period:date,amountAtomic:'0',movements:0,transactions:null,payerAddresses:null,recipientAddresses:null});
      const g=groups.get(date);g.amountAtomic=String(BigInt(g.amountAtomic)+BigInt(row.amountAtomic));g.movements+=row.movements;
    }
    return [...groups.values()].sort((a,b)=>a.period.localeCompare(b.period));
  };
  return {exact:false,invalid,cell:{amountAtomic:days.reduce((n,r)=>n+BigInt(r.amountAtomic),0n).toString(),movements:days.reduce((n,r)=>n+r.movements,0),transactions:null,payerAddresses:null,recipientAddresses:null,series:{day:group('day'),week:group('week'),month:group('month')}}};
}

function render(data) {
  const token=data.tokens.find(t=>t.id===$('token').value);
  const {cell,exact,invalid}=selected(data);
  for(const id of ['chart-metric','sort-by']) {
    for(const option of $(id).options) option.disabled=!exact && ['transactions','payerAddresses'].includes(option.value);
    if($(id).selectedOptions[0].disabled) $(id).value='amountAtomic';
  }
  $('amount').textContent=invalid?'—':amount(cell.amountAtomic,token);
  for(const [id,key] of [['payment-count','movements'],['tx-count','transactions'],['payer-count','payerAddresses'],['recipient-count','recipientAddresses']]) {
    $(id).textContent=invalid?'—':cell[key]===null?'Unavailable':cell[key];
    $(id).classList.toggle('count-unavailable',cell[key]===null);
  }
  $('status').textContent=invalid?(!$('from').value||!$('to').value?'Choose both a start and end date.':'The start date is after the end date.'):
    cell.movements?'':'No observed payments in this selection; this does not establish zero chain activity.';
  $('selection-label').textContent=`${token.symbol || 'Unreviewed token'} · ${$('from').value || 'Start date'} – ${$('to').value || 'End date'} (inclusive UTC)`;
  $('filter-summary').textContent=`· ${token.symbol || token.id} · ${$('from').value} – ${$('to').value}`;
  $('date-note').textContent=invalid?'':exact?'Exact precomputed window. Presets end at the last observed date, not today.':'Custom range: observed volume and movements only. Distinct counts unavailable without an exact precomputed window; daily distincts are never summed.';
  const days=cell.series.day.length;
  $('comparison-note').textContent=days===1?'One observed day; no trend or growth comparison.':'Growth comparison unavailable: incomplete, selected observations.';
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
  if(data.schemaVersion!==1 || data.release!=='public-chain-aggregates-v1' || typeof data.synthetic!=='boolean') throw new Error('Unsupported public snapshot.');
  $('mode').textContent=data.synthetic?'Synthetic aggregate test':'Real data · frozen snapshot';
  const c=data.coverage;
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
  for(const id of ['token','cadence','chart-metric','sort-by']) $(id).addEventListener('change',()=>render(data));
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
