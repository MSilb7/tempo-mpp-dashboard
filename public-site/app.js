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
function render(data) {
  const token=data.tokens.find(t=>t.id===$('token').value);
  const window=data.windows.find(w=>w.id===$('window').value);
  const cell=window.cells.find(c=>c.token===token.id);
  $('amount').textContent=amount(cell.amountAtomic,token);
  for(const [id,key] of [['payment-count','movements'],['tx-count','transactions'],['payer-count','payerAddresses'],['recipient-count','recipientAddresses']]) $(id).textContent=cell[key];
  $('status').textContent=cell.movements?'':'No observed payments in this selection; this does not establish zero chain activity.';
  $('selection-label').textContent=`${token.symbol || 'Unreviewed token'} · ${window.label}`;
  $('filter-summary').textContent=`· ${token.symbol || token.id}`;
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
      const td=document.createElement('td');td.textContent=value;tr.append(td);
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
  for(const id of ['token','window','cadence','chart-metric','sort-by']) $(id).addEventListener('change',()=>render(data));
  $('all-observed').addEventListener('click',()=>{$('window').value='all';render(data);});
  $('footer').textContent=`Public aggregate export generated ${data.generatedAt}. Frozen snapshot; no automatic refresh, telemetry or paid API calls from this page.`;
  document.querySelectorAll('a[href="#methodology"]').forEach(a=>a.addEventListener('click',()=>{$('methodology').open=true;}));
  const mobile=matchMedia('(max-width:800px)');
  const layout=()=>{$('filter-panel').open=!mobile.matches;};layout();mobile.addEventListener('change',layout);
  $('dashboard').hidden=false;render(data);
  new ResizeObserver(()=>chart(data.windows.find(w=>w.id===$('window').value).cells.find(c=>c.token===$('token').value).series[$('cadence').value],data.tokens.find(t=>t.id===$('token').value))).observe($('activity-chart'));
}
start().catch(()=>{$('dashboard').hidden=true;$('status').textContent='Aggregate snapshot unavailable or unsupported. Reload to try again.';});
