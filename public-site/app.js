import {renderGraph,selectedApp,graphCell,activityParts,rankedBarParts} from './client-server.mjs';
import {compactNumber,axisTicks,periodLabel,sameYear,exactNumber,exactAmount,dateLabel,timestampLabel,shareLabel,summaryUsd,positionTooltip,leavesTooltipHover} from './chart-format.mjs';
const $ = id => document.getElementById(id);
const privatePayers=document.body.hasAttribute('data-private-payers');
const amount = exactAmount;
const isUsd = token => (token.id==='all' && !token.legacySingle) || token.usdPeg==='1';
const displayToken = token => isUsd(token)?{...token,symbol:'USD'}:token;
const displayAmount = (value,token) => amount(value,displayToken(token));
const valuationUnavailable = (row,token) => token.legacyUnavailable || (token.id==='all' && row.unvaluedMovements>0 && !row.valuedMovements);
const summaryAmount = (row,token) => valuationUnavailable(row,token)?'USD unavailable':isUsd(token)?summaryUsd(row.amountAtomic,token.decimals)+(token.id==='all' && row.unvaluedMovements>0?' (partial)':''):displayAmount(row.amountAtomic,token);
const rowAmount = (row,token) => valuationUnavailable(row,token)?'USD unavailable':displayAmount(row.amountAtomic,token)+(token.id==='all' && row.unvaluedMovements>0?' (partial)':'');
const periodTime = period => Date.parse(period.length===10?period+'T00:00:00Z':period);
const friendly = dateLabel;
const metricNames = {amountAtomic:'Token volume',movements:'Movements',transactions:'Transactions',payerAddresses:'Payer addresses'};
function option(id, value, label) {
  const el = document.createElement('option'); el.value = value; el.textContent = label; $(id).append(el);
}
function svgNode(tag, attrs={}, text='') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,String(value));
  el.textContent = text; return el;
}
const chartEvents=new WeakMap();
const activeChartEvents=new Set();
let chartTooltipId=0;
const localYear=new Intl.DateTimeFormat('en-US',{year:'numeric'});
const localClock=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'shortOffset'});
const intraday=()=>['minute','hour'].includes($('cadence').value);
const useLocal=()=>$('chart-zone').value==='local';
const localTime=()=>intraday() && useLocal();
const coverageTime=stamp=>useLocal()?localClock.format(Date.parse(stamp)):timestampLabel(stamp);
function timeLabel(period,cadence) {
  return localTime()?localClock.format(periodTime(period)):periodLabel(period,cadence);
}
let drawActivity=()=>{};
function chart(rows, token, target=$('activity-chart'), metric=$('chart-metric').value, chartTitle='Observed activity',series=null) {
  rows=rows || [];
  if(token.id==='all' && metric==='amountAtomic') rows=rows.filter(row=>!valuationUnavailable(row,token));
  const previous=chartEvents.get(target);previous?.abort();activeChartEvents.delete(previous);
  const events=new AbortController();chartEvents.set(target,events);activeChartEvents.add(events);
  target.replaceChildren();
  if (!rows.length) { const p=document.createElement('p');p.className='chart-empty';p.textContent='No observed payments in this selection.';target.append(p);return; }
  const value=r=>BigInt(r[metric]);
  const format=n=>metric==='amountAtomic'?displayAmount(n,token):`${exactNumber(n)} ${metricNames[metric].toLowerCase()}`;
  const dense=rows.length>500;
  const lines=dense || (target===$('activity-chart') && $('chart-type').value==='lines');
  const peak=r=>series && lines?[...r.parts.values()].reduce((a,b)=>a>b?a:b,0n):value(r);
  const ticks=axisTicks(rows.reduce((n,r)=>peak(r)>n?peak(r):n,1n),{amount:metric==='amountAtomic'});
  const max=ticks.at(-1),cadence=$('cadence').value,includeYear=localTime()?rows.some(r=>localYear.format(periodTime(r.period))!==rows[0].period.slice(0,4)):!sameYear(rows.map(r=>r.period));
  // Compact axes are display-only; exact token values remain in titles and tables.
  const times=rows.map(r=>periodTime(r.period));
  const span=times.at(-1)-times[0];
  const step={minute:60000,hour:3600000,day:86400000,week:604800000,month:2592000000}[cadence];
  const width=Math.max(300,Math.min(target.clientWidth,220+span/step*94)),height=Math.max(120,Math.min(245,innerHeight*.32)),left=90,right=24,top=20,bottom=42;
  const plotH=height-top-bottom,plotW=width-left-right;
  const svg=svgNode('svg',{viewBox:`0 0 ${width} ${height}`,role:'group','aria-label':`${chartTitle}: ${metricNames[metric]}`});
  svg.style.maxWidth=width+'px';
  for(const tick of ticks) {
    const y=top+plotH*(1-Number(tick*1000000n/max)/1000000);
    svg.append(svgNode('line',{x1:left,x2:width-right,y1:y,y2:y,class:'grid'}));
    const full=compactNumber(tick,metric==='amountAtomic'?token.decimals:0,{usd:metric==='amountAtomic' && isUsd(token)});
    const label=svgNode('text',{x:left-10,y:y+4,'text-anchor':'end'},full);
    label.setAttribute('aria-label',format(tick));
    svg.append(label);
  }
  // Preserve real calendar spacing without filling unobserved buckets with zero.
  const positions=times.map(t=>span?left+22+(t-times[0])/span*(plotW-44):left+plotW/2);
  const gap=positions.length>1?positions.slice(1).reduce((min,p,i)=>Math.min(min,p-positions[i]),Infinity):64;
  const barW=Math.max(1,Math.min(44,gap*.68));
  const yAt=v=>top+plotH-Number(v*1000000n/max)/1000000*plotH;
  if(lines) {
    const next=times.map(t=>{
      if(cadence!=='month')return t+step;
      const d=new Date(t);d.setUTCMonth(d.getUTCMonth()+1);return d.getTime();
    });
    for(const [id,{color,name}] of series || [[null,{color:'var(--blue)',name:chartTitle}]]) {
      const path=[],dots=[];
      let previous=-1;
      rows.forEach((row,i)=>{
        const v=series?row.parts.get(id):value(row);
        if(v===undefined)return;
        const point=positions[i].toFixed(3)+','+yAt(v).toFixed(3);
        path.push((times[i]===next[previous]?'L':'M')+point);
        dots.push('M'+point+'v0.01');
        previous=i;
      });
      svg.append(svgNode('path',{d:path.join(' '),fill:'none',stroke:color,'stroke-width':2,
        'aria-label':series?name:exactNumber(rows.length)+' observed buckets; exact values in the paginated table'}));
      svg.append(svgNode('path',{d:dots.join(' '),fill:'none',stroke:color,'stroke-width':dense?2:5,'stroke-linecap':'round','data-observed-points':dots.length,'aria-hidden':true}));
    }
  }
  const tip=document.createElement('div');tip.className='stacked-tooltip';tip.hidden=true;tip.tabIndex=0;tip.id=`activity-tooltip-${++chartTooltipId}`;tip.setAttribute('role','tooltip');
  let active=null,pinned=false,cursor=null,hoverDismissed=false;
  const hide=()=>{tip.hidden=true;active=null;pinned=false;};
  const show=(row,anchor,event=null)=>{
    cursor=event?{x:event.clientX,y:event.clientY}:null;active=anchor;tip.replaceChildren();
    const heading=document.createElement('strong');heading.textContent=timeLabel(row.period,cadence);
    const total=document.createElement('div');total.className='tooltip-total';total.textContent=`${metric==='amountAtomic'?(isUsd(token)?'USD equivalent':'Token volume'):metricNames[metric]}: ${metric==='amountAtomic'?summaryAmount(row,token):exactNumber(value(row))}`;
    const details=document.createElement('details'),summary=document.createElement('summary'),exact=document.createElement('div');summary.textContent='Exact value';exact.textContent=format(value(row));details.append(summary,exact);tip.append(heading,total,details);
    if(metric==='amountAtomic'&&token.id==='all'&&row.unvaluedMovements){const note=document.createElement('small');note.textContent=`${exactNumber(row.unvaluedMovements)} unvalued movements excluded.`;tip.append(note);}
    if(series) {
      const list=element('ul');
      summary.textContent='Exact values';
      for(const [id,v] of rankedBarParts(row.parts)) {
        const {color,name}=series.get(id);
        const swatch=element('span','','tooltip-swatch'),item=element('li');
        swatch.style.backgroundColor=color;
        item.append(swatch,element('span',name),element('b',metric==='movements'?exactNumber(v):isUsd(token)?summaryUsd(v,token.decimals):format(v),'tooltip-values'));
        list.append(item);
        exact.append(element('div',name+' '+format(v)));
      }
      tip.insertBefore(list,details);
    }
    details.addEventListener('toggle',()=>positionTooltip(tip,anchor,svg,cursor));tip.hidden=false;positionTooltip(tip,anchor,svg,cursor);
  };
  target.addEventListener('pointerout',e=>{if(active&&cursor&&!pinned&&leavesTooltipHover(e,active,tip))hide();},{signal:events.signal});
  target.addEventListener('pointerleave',()=>{if(!pinned&&!target.contains(document.activeElement))hide();},{signal:events.signal});
  target.addEventListener('focusout',e=>{if(!target.contains(e.relatedTarget))hide();},{signal:events.signal});
  target.addEventListener('keydown',e=>{if(e.key==='Escape'){hoverDismissed=true;hide();}},{signal:events.signal});
  document.addEventListener('pointerdown',e=>{if(!target.contains(e.target))hide();},{signal:events.signal});
  for(const event of ['scroll','resize'])window.addEventListener(event,()=>{if(active&&!tip.hidden)positionTooltip(tip,active,svg,cursor);},{capture:true,signal:events.signal});
  // Use regular clock ticks for crowded intraday plots, keeping every mark.
  const slots=Math.max(2,Math.min(10,Math.floor(plotW/94)));
  const interval=[1,2,5,10,15,30,60,120,180,360,720,1440,2880,10080,43200]
    .find(minutes=>minutes*60000>=span/slots);
  let lastLabelX=-Infinity;
  rows.forEach((row,i)=>{
    const h=Number(value(row)*1000000n/max)/1000000*plotH,x=positions[i];
    if(series && !lines) {
      let base=0n;
      for(const [id,{color}] of series) {
        const v=row.parts.get(id);
        if(!v)continue;
        svg.append(svgNode('rect',{x:x-barW/2,y:yAt(base+v),width:barW,height:yAt(base)-yAt(base+v),fill:color,'aria-hidden':true}));
        base+=v;
      }
    }
    if(!dense) {
      const valueLabel=format(value(row))+(metric==='amountAtomic' && token.id==='all' && row.unvaluedMovements>0?' (partial)':'');
      const rect=svgNode('rect',{x:x-barW/2,y:top+plotH-h,width:barW,height:h,rx:2,class:'bar',tabindex:0,'data-period':row.period,'aria-label':`${row.period}: ${valueLabel}`});
      if(series || lines) {
        const w=lines?Math.min(64,gap):barW;
        for(const [k,v] of Object.entries({class:'inspect',x:x-w/2,width:w,y:top,height:plotH}))rect.setAttribute(k,v);
      }
      rect.setAttribute('role','button');rect.setAttribute('aria-describedby',tip.id);
      rect.addEventListener('pointerenter',e=>{if(!pinned&&!hoverDismissed)show(row,rect,e);});rect.addEventListener('pointermove',e=>{if(!pinned&&(!hoverDismissed||e.movementX||e.movementY)){hoverDismissed=false;cursor={x:e.clientX,y:e.clientY};if(active!==rect)show(row,rect,e);else positionTooltip(tip,rect,svg,cursor);}});rect.addEventListener('focus',()=>show(row,rect));
      rect.addEventListener('click',e=>{if(e.pointerType==='mouse'){pinned=false;show(row,rect,e);return;}if(pinned&&active===rect)hide();else{pinned=true;show(row,rect,e.detail?e:null);}});
      rect.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();rect.dispatchEvent(new Event('click'));}});svg.append(rect);
    }
    if(i && intraday() && rows.length>slots && interval &&
      Math.floor(times[i]/(interval*60000))===Math.floor(times[i-1]/(interval*60000)))return;
    const full=localTime()?timeLabel(row.period,cadence):periodLabel(row.period,cadence,{includeYear});
    const label=localTime()&&!includeYear?full.replace(/, [0-9]{4},/,','):full;
    const split=intraday()?label.lastIndexOf(', ')+2:0;
    const labelWidth=Math.max(split,label.length-split)*6.6;
    const labelX=Math.min(width-right-labelWidth/2,Math.max(left+labelWidth/2,x));
    const labelLeft=labelX-labelWidth/2;
    if(labelLeft>=lastLabelX+16 && labelLeft+labelWidth<=width-right) {
      const text=svgNode('text',{x:labelX,y:height-(split?24:14),'text-anchor':'middle','data-axis':'date'});
      if(split)text.append(svgNode('tspan',{},label.slice(0,split)),svgNode('tspan',{x:labelX,dy:14},label.slice(split)));
      else text.textContent=label;
      svg.append(text);
      lastLabelX=labelLeft+labelWidth;
    }
  });
  if(dense && series) {
    let index=0;
    const surface=svgNode('rect',{x:left,y:top,width:plotW,height:plotH,class:'inspect',tabindex:0,role:'slider',
      'aria-label':'Observed period','aria-valuemin':1,'aria-valuemax':rows.length,'aria-describedby':tip.id});
    const inspect=(i,event)=>{
      index=Math.max(0,Math.min(rows.length-1,i));
      surface.setAttribute('aria-valuenow',index+1);
      surface.setAttribute('aria-valuetext',timeLabel(rows[index].period,cadence));
      show(rows[index],surface,event);
    };
    surface.setAttribute('aria-valuenow',1);
    surface.addEventListener('focus',()=>inspect(index));
    surface.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();
      inspect(({ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:rows.length-1})[e.key]);
    });
    const pointer=e=>{
      const x=(e.clientX-svg.getBoundingClientRect().left)*width/svg.getBoundingClientRect().width;
      let lo=0,hi=positions.length-1;
      while(lo<hi) {
        const mid=Math.floor((lo+hi)/2);
        if(x>(positions[mid]+positions[mid+1])/2)lo=mid+1;
        else hi=mid;
      }
      if(Math.abs(positions[lo]-x)>Math.max(2,step*plotW/span/2))hide();
      else if(lo!==index||tip.hidden||!cursor)inspect(lo,e);
    };
    surface.addEventListener('pointermove',e=>{if(!pinned)pointer(e);});
    surface.addEventListener('click',e=>{
      if(pinned){hide();return;}
      pointer(e);
      pinned=!tip.hidden && e.pointerType!=='mouse';
    });
    svg.append(surface);
  }
  target.append(svg,tip);
  if(series) {
    const legend=element('div','','graph-legend');
    for(const {name,color} of series.values()) {
      const item=element('span',name);
      item.style.borderLeft='8px solid '+color;
      legend.append(item);
    }
    target.append(legend);
  }
}

const shiftDay=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const hasServices = data => Boolean(data.serviceAttribution) && [2,3,4,5,6].includes(data.schemaVersion);
const serviceStatus = {resolved:'Resolved service',shared_gateway:'Shared gateway',generic:'Generic literal',unknown:'Unknown'};
const emptyCounts = exact => ({amountAtomic:'0',movements:0,transactions:exact?0:null,payerAddresses:exact?0:null,recipientAddresses:exact?0:null,valuedMovements:0,unvaluedMovements:0});
function sumServices(rows) {
  const groups=new Map();
  for(const row of rows) for(const source of row.serviceBreakdown || []) {
    if(!groups.has(source.service)) groups.set(source.service,{service:source.service,...emptyCounts(false)});
    const g=groups.get(source.service);
    if(source.destinations) {
      g.destinations ??= [];
      for(const d of source.destinations) {
        let target=g.destinations.find(r=>r.chainId===d.chainId && r.address===d.address);
        if(!target) {target={chainId:d.chainId,address:d.address,...emptyCounts(false),recipientAddresses:1};g.destinations.push(target);}
        target.amountAtomic=String(BigInt(target.amountAtomic)+BigInt(d.amountAtomic));
        for(const k of ['movements','valuedMovements','unvaluedMovements']) target[k]+=d[k];
      }
      g.recipientAddresses=g.destinations.length;
    }
    g.amountAtomic=String(BigInt(g.amountAtomic)+BigInt(source.amountAtomic));g.movements+=source.movements;g.valuedMovements+=source.valuedMovements || 0;g.unvaluedMovements+=source.unvaluedMovements || 0;
  }
  return [...groups.values()].sort((a,b)=>a.service.localeCompare(b.service));
}
function withLegacyAll(data) {
  if(data.tokens.some(t=>t.id==='all')) return data;
  const single=data.tokens.length===1;
  const token=single?{...data.tokens[0],id:'all',legacySingle:true}:{id:'all',symbol:'USD',decimals:0,legacyUnavailable:true};
  data.tokens.unshift(token);
  for(const window of data.windows) {
    if(single) {window.cells.unshift({...window.cells[0],token:'all'});continue;}
    const sum=rows=>({...emptyCounts(false),movements:rows.reduce((n,r)=>n+r.movements,0),unvaluedMovements:rows.reduce((n,r)=>n+r.movements,0),
      ...(hasServices(data)?{serviceBreakdown:sumServices(rows).map(g=>({...g,amountAtomic:'0'}))}:{})});
    const series={};
    for(const cadence of ['day','week','month']) {
      const grouped=new Map();
      for(const cell of window.cells) for(const row of cell.series[cadence]) {
        if(!grouped.has(row.period)) grouped.set(row.period,[]);grouped.get(row.period).push(row);
      }
      series[cadence]=[...grouped.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([period,rows])=>({period,...sum(rows)}));
    }
    window.cells.unshift({token:'all',...sum(window.cells),series});
  }
  return data;
}
function intradayRows(data,source,token,cadence,from,to) {
  const primary=source.series[cadence];
  if(Array.isArray(primary)) return primary.filter(row=>row.period.slice(0,10)>=from && row.period.slice(0,10)<=to);
  const days=source.series.day.filter(row=>row.period>=from && row.period<=to);
  const groups=days.map(row=>data.windows.find(w=>w.start===row.period && w.end===row.period)?.cells.find(c=>c.token===token)?.series[cadence]);
  return groups.every(Array.isArray)?groups.flat():null;
}
function selected(data) {
  const from=$('from').value,to=$('to').value,token=$('token').value;
  const exact=data.windows.find(w=>w.start===from && w.end===to);
  const invalid=!from||!to||from>to;
  let cell;
  if(exact) cell=exact.cells.find(c=>c.token===token);
  else {
    const source=data.windows.find(w=>w.id==='all') || data.windows[0];
    const sourceCell=source.cells.find(c=>c.token===token);
    const days=invalid?[]:sourceCell.series.day.filter(r=>r.period>=from && r.period<=to);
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
        valuedMovements:items.reduce((n,r)=>n+(r.valuedMovements || 0),0),unvaluedMovements:items.reduce((n,r)=>n+(r.unvaluedMovements || 0),0),
        ...(hasServices(data)?{serviceBreakdown:sumServices(items)}:{})}));
    };
    cell={...emptyCounts(false),amountAtomic:days.reduce((n,r)=>n+BigInt(r.amountAtomic),0n).toString(),movements:days.reduce((n,r)=>n+r.movements,0),
      valuedMovements:days.reduce((n,r)=>n+(r.valuedMovements || 0),0),unvaluedMovements:days.reduce((n,r)=>n+(r.unvaluedMovements || 0),0),
      ...(hasServices(data)?{serviceBreakdown:sumServices(days)}:{}),series:{day:group('day'),week:group('week'),month:group('month'),
        minute:invalid?[]:intradayRows(data,sourceCell,token,'minute',from,to),hour:invalid?[]:intradayRows(data,sourceCell,token,'hour',from,to)}};
  }
  const coverageCell=cell;
  if(hasServices(data) && $('service').value!=='all') {
    const id=$('service').value;
    const metrics=row=>row.serviceBreakdown.find(g=>g.service===id) || emptyCounts(Boolean(exact));
    cell={...metrics(cell),series:Object.fromEntries(Object.entries(cell.series).map(([cadence,rows])=>[cadence,
      rows?.map(row=>({period:row.period,...metrics(row)})).filter(row=>row.movements>0) ?? null]))};
  }
  cell=selectedApp(data,{from,to,token,client:$('client').value,service:$('service').value}) || cell;
  return {cell,coverageCell,exact:Boolean(exact) && !data.tokens.find(t=>t.id===token).legacyUnavailable,invalid};
}
let expandedService=null,destinationPage=0,destinationSort='amountAtomic',destinationSignature='',detailMetric='amountAtomic';
let drawServiceChart=()=>{};
function element(tag,text,className) {
  const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;
}
function exactDetail(row,token) {
  const detail=element('details',undefined,'exact-value');
  detail.append(element('summary','Exact value'),element('span',rowAmount(row,token)));return detail;
}
function serviceDetail(data,cell,row,service,token,exact) {
  const section=element('section',undefined,'service-detail');section.id=`detail-${row.service}`;
  section.setAttribute('aria-label',`${service.label} details`);
  section.append(element('h3',`${service.label} · activity and destinations`));
  section.append(element('p',`${dateLabel($('from').value)} – ${dateLabel($('to').value)} UTC · ${$('token').selectedOptions[0].textContent}`,'subtle'));
  section.append(element('p',`Exact volume: ${rowAmount(row,token)} · ${exactNumber(row.movements)} movements · ${exactNumber(exact?row.transactions:null)} transactions · ${exactNumber(exact?row.payerAddresses:null)} payer addresses`,'detail-totals'));
  const filter=element('button','Filter dashboard to this service','service-filter-action');filter.type='button';
  filter.addEventListener('click',()=>{$('service').value=row.service;render(data);document.querySelector('.service-filter-action')?.focus({preventScroll:true});});section.append(filter);
  const heading=element('div',undefined,'panel-heading');heading.append(element('h4',`${service.label} activity over time`));
  const label=element('label','Chart metric ','compact'),select=element('select');select.setAttribute('aria-label','Service chart metric');
  for(const [key,name] of Object.entries(metricNames)) {
    const option=element('option',key==='amountAtomic'?(isUsd(token)?'USD equivalent':'Token volume'):name);option.value=key;
    option.disabled=!exact && ['transactions','payerAddresses'].includes(key);select.append(option);
  }
  if(!exact && ['transactions','payerAddresses'].includes(detailMetric))detailMetric='amountAtomic';select.value=detailMetric;
  label.append(select);heading.append(label);section.append(heading);
  const plot=element('div',undefined,'chart service-chart');section.append(plot);
  const periods=cell.series[$('cadence').value]?.flatMap(p=>p.serviceBreakdown.filter(g=>g.service===row.service).map(g=>({period:p.period,...g})));
  drawServiceChart=()=>{
    if(periods===null || periods===undefined)plot.textContent='This cadence is unavailable in the selected snapshot.';
    else if(detailMetric==='amountAtomic' && valuationUnavailable(row,token))plot.textContent='USD volume unavailable. Choose a count metric.';
    else chart(periods,token,plot,detailMetric,`${service.label} activity`);
  };
  select.addEventListener('change',()=>{detailMetric=select.value;drawServiceChart();});
  section.append(element('p',`${$('cadence').selectedOptions[0].textContent} · observed buckets only; gaps are unobserved. Full period values are available after filtering the dashboard to this service.`,'subtle'));
  if(!row.destinations) {
    section.append(element('p','Recipient-level aggregates are unavailable in this older snapshot. An approved destination export is required; address counts alone cannot reveal concentration.','destination-unavailable'));
    return section;
  }
  const destinations=row.destinations,rankedByVolume=[...destinations].sort((a,b)=>BigInt(a.amountAtomic)>BigInt(b.amountAtomic)?-1:BigInt(a.amountAtomic)<BigInt(b.amountAtomic)?1:0);
  const sum=rankedByVolume.slice(0,5).reduce((n,d)=>n+BigInt(d.amountAtomic),0n);
  const denominator=BigInt(row.amountAtomic),basis=token.id==='all' && row.unvaluedMovements?'valued USD subtotal':isUsd(token)?'USD volume':'token volume';
  const concentration=element('div',undefined,'destination-concentration');
  for(const [title,value] of [['Recipient addresses',exactNumber(destinations.length)],['Largest recipient',`${shareLabel(rankedByVolume[0]?.amountAtomic || '0',denominator)} of ${basis}`],['Top 5 recipients',`${shareLabel(sum,denominator)} of ${basis}`]]) {
    const item=element('div');item.append(element('span',title),element('strong',value));concentration.append(item);
  }
  section.append(concentration);
  section.append(element('p','Concentration describes recipients in this selected sample, not the number of services or users. One address may be a shared gateway; one service may use several addresses. Rank unknown recipients to prioritize public-source mapping research.','subtle'));
  if(!exact)section.append(element('p','Custom dates combine observed daily amounts and movements. Transaction and payer distinct counts remain unavailable; daily distincts are not summed.','subtle'));
  const signature=JSON.stringify([row.service,token.id,$('from').value,$('to').value]);
  if(signature!==destinationSignature){destinationPage=0;destinationSignature=signature;}
  const sortLabel=element('label','Rank destinations by ','compact'),sort=element('select');sort.setAttribute('aria-label','Rank destinations by');
  for(const [key,name] of [['amountAtomic',`${isUsd(token)?'USD equivalent':'Token volume'} (highest)`],['transactions','Transactions (highest)'],['movements','Movements (highest)']]) {
    const option=element('option',name);option.value=key;option.disabled=key==='transactions'&&!exact || key==='amountAtomic'&&valuationUnavailable(row,token);sort.append(option);
  }
  if(!exact&&destinationSort==='transactions' || valuationUnavailable(row,token)&&destinationSort==='amountAtomic')destinationSort='movements';sort.value=destinationSort;
  sort.addEventListener('change',()=>{destinationSort=sort.value;destinationPage=0;render(data);document.querySelector('[aria-label="Rank destinations by"]')?.focus({preventScroll:true});});sortLabel.append(sort);section.append(sortLabel);
  const ranked=[...destinations].sort((a,b)=>BigInt(a[destinationSort])===BigInt(b[destinationSort])?(a.chainId+':'+a.address).localeCompare(b.chainId+':'+b.address):BigInt(a[destinationSort])>BigInt(b[destinationSort])?-1:1);
  const pages=Math.max(1,Math.ceil(ranked.length/5));destinationPage=Math.min(destinationPage,pages-1);
  const scroll=element('div',undefined,'scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label',`${service.label} recipient table`);
  const table=element('table',undefined,'destination-table');table.setAttribute('aria-label',`${service.label} destinations`);
  const head=element('tr');
  for(const name of ['Priority','Recipient / chain','Exact volume','Share of '+basis,'Movements','Transactions','Payer addresses']) {const th=element('th',name);th.scope='col';head.append(th);}
  const thead=element('thead');thead.append(head);table.append(thead);const body=element('tbody');
  ranked.slice(destinationPage*5,destinationPage*5+5).forEach((d,i)=>{
    const tr=element('tr');tr.dataset.address=d.address;
    for(const value of [String(destinationPage*5+i+1),`${d.address}\nChain ${d.chainId}`,rowAmount(d,token),valuationUnavailable(d,token)?'Unavailable':shareLabel(d.amountAtomic,denominator),exactNumber(d.movements),exactNumber(exact?d.transactions:null),exactNumber(exact?d.payerAddresses:null)])tr.append(element('td',value));
    body.append(tr);
  });table.append(body);scroll.append(table);section.append(scroll);
  const pager=element('div',undefined,'table-pagination');
  const previous=element('button','Previous destinations'),next=element('button','Next destinations');previous.type=next.type='button';previous.disabled=destinationPage===0;next.disabled=destinationPage>=pages-1;
  const changePage=(delta)=>{destinationPage+=delta;render(data);document.querySelector('.destination-table')?.closest('.scroll').focus({preventScroll:true});};
  previous.addEventListener('click',()=>changePage(-1));next.addEventListener('click',()=>changePage(1));
  pager.append(previous,element('span',`${exactNumber(ranked.length)} recipients · Page ${destinationPage+1} of ${pages}`),next);section.append(pager);
  return section;
}

const percentage=shareLabel;
function renderServices(data,cell,token,exact,invalid) {
  drawServiceChart=()=>{};
  if(!hasServices(data)) return;
  const attribution=data.serviceAttribution, byId=new Map(attribution.services.map(s=>[s.id,s]));
  const rows=invalid?[]:cell.serviceBreakdown;
  const totals=Object.fromEntries(Object.keys(serviceStatus).map(status=>[status,{amount:0n,movements:0n,valuedMovements:0,unvaluedMovements:0}]));
  for(const row of rows) {
    const group=totals[byId.get(row.service).status];group.amount+=BigInt(row.amountAtomic);group.movements+=BigInt(row.movements);group.valuedMovements+=row.valuedMovements || 0;group.unvaluedMovements+=row.unvaluedMovements || 0;
  }
  const totalAmount=invalid?0n:BigInt(cell.amountAtomic),totalMovements=invalid?0n:BigInt(cell.movements);
  $('service-coverage').replaceChildren();
  for(const [status,name] of Object.entries(serviceStatus)) {
    if(status==='generic' && !attribution.services.some(s=>s.status==='generic')) continue;
    const g=totals[status], item=document.createElement('div');item.className='service-coverage-item';item.dataset.status=status;
    const title=document.createElement('strong');title.textContent=name;
    const noObservations=data.coverage.acquisition && totalMovements===0n;
    const counts=document.createElement('span');counts.textContent=noObservations?'No observations · movement coverage unavailable':`${exactNumber(g.movements)} ${g.movements===1n?'movement':'movements'} · ${percentage(g.movements,totalMovements)} of movements`;
    const volume=document.createElement('span');
    const groupMetrics={...g,amountAtomic:String(g.amount)};
    volume.textContent=noObservations?'No observations · volume coverage unavailable':valuationUnavailable(groupMetrics,token)?'USD unavailable':`${summaryAmount(groupMetrics,token)} · ${percentage(g.amount,totalAmount)} of ${cell.unvaluedMovements && token.id==='all'?'valued USD subtotal':'volume'}`;
    item.append(title,counts,volume);
    if(!invalid && !noObservations && totalMovements>0n && isUsd(token) && !valuationUnavailable(groupMetrics,token)) item.append(exactDetail(groupMetrics,token));
    $('service-coverage').append(item);
  }
  const observed=Date.parse(attribution.catalog.observedAt),age=Date.now()-observed;
  const stale=age>attribution.catalog.maxAgeDays*86400000 || age<0;
  $('catalog-freshness').textContent=`Catalog observed ${timestampLabel(attribution.catalog.observedAt)} · ${stale?'Stale or invalid catalog timestamp — refresh required':'Within '+attribution.catalog.maxAgeDays+'-day freshness limit'}`;
  $('catalog-freshness').classList.toggle('stale',stale);
  $('catalog-version').textContent=`Catalog snapshot ${attribution.catalog.snapshotSha256.slice(0,12)} · ${attribution.method}`;
  const sort=$('service-sort').value;
  const sorted=[...rows].sort((a,b)=>BigInt(a[sort])===BigInt(b[sort])?byId.get(a.service).label.localeCompare(byId.get(b.service).label):BigInt(a[sort])>BigInt(b[sort])?-1:1);
  $('service-rows').replaceChildren();
  for(const row of sorted) {
    const service=byId.get(row.service),tr=document.createElement('tr');tr.dataset.service=row.service;
    tr.classList.toggle('service-selected',$('service').value===row.service);
    const first=document.createElement('td'),button=document.createElement('button');button.type='button';button.textContent=(expandedService===row.service?'▾ ':'▸ ')+service.label;
    button.setAttribute('aria-label',`Explore service: ${service.label}`);button.setAttribute('aria-expanded',String(expandedService===row.service));if(expandedService===row.service)button.setAttribute('aria-controls',`detail-${row.service}`);
    const toggle=()=>{expandedService=expandedService===row.service?null:row.service;destinationPage=0;render(data);document.querySelector(`[data-service="${row.service}"] button`)?.focus({preventScroll:true});};
    button.addEventListener('click',toggle);tr.addEventListener('click',event=>{if(!event.target.closest('button, a, details'))toggle();});
    first.append(button);tr.append(first);
    for(const value of [serviceStatus[service.status],summaryAmount(row,token),row.movements,exact?row.transactions:null,exact?row.payerAddresses:null]) {
      const td=document.createElement('td');td.textContent=typeof value==='number' || value===null?exactNumber(value):value;tr.append(td);
    }
    $('service-rows').append(tr);
    if(expandedService===row.service) {
      const detailRow=document.createElement('tr');detailRow.className='service-detail-row';
      const td=document.createElement('td');td.colSpan=6;
      td.append(serviceDetail(data,cell,row,service,token,exact));detailRow.append(td);$('service-rows').append(detailRow);
    }
  }
  $('service-empty').hidden=rows.length>0;
  $('service-empty').textContent=invalid?'Choose a valid date range to inspect attribution.':'No observed payments in these dates; attribution coverage is unavailable.';
}

function renderAcquisition(data,invalid) {
  const a=data.coverage.acquisition;
  if(!a) return;
  $('acquisition-panel').hidden=false;
  const t=a.totals;
  $('acquisition-summary').textContent=`${exactNumber(t.windowsComplete)}/${exactNumber(t.windowsRequested)} windows complete · ${exactNumber(t.receiptsVerified)}/${exactNumber(t.candidatesDiscovered)} discovered receipts verified`;
  $('acquisition-selection').textContent=a.schemaVersion===3?
    `${a.selection}. ${exactNumber(a.tokenCount)} tokens with observed payments. Unknown apps and services are included. Memo identities are unverified.`:`${a.requestedDays.length} requested UTC ${a.requestedDays.length===1?'day':'days'} · ${a.tokenCount} selected ${a.tokenCount===1?'token':'tokens'} · ${a.fingerprintCount} public ${a.fingerprintCount===1?'fingerprint':'fingerprints'}. ${a.selection}. Matching a client fingerprint does not establish the originating app.`;
  $('acquisition-note').textContent=(a.schemaVersion===2?`${a.campaigns.length} pinned campaigns combined. Receipt counts are deduplicated across campaigns; window counts are campaign work units and may overlap. `:'')+`Discovered candidates are a lower bound; unqueried windows may contain additional receipts. Pending receipts count known candidates only. Updated ${timestampLabel(a.updatedAt)}. Missing observations are not zero activity. Rows in the selected date range are highlighted; receipt counts are not payment or tool-call counts.`;
  $('acquisition-rows').replaceChildren();
  if(a.schemaVersion===2){const details=document.createElement('details');details.className='campaign-coverage';const summary=document.createElement('summary');summary.textContent='Coverage by source campaign';details.append(summary);for(const [i,c] of a.campaigns.entries()){const p=document.createElement('p');p.textContent=`Campaign ${i+1} · ${c.requestedDays.map(d=>dateLabel(d.date)).join(', ')} · ${exactNumber(c.totals.receiptsVerified)}/${exactNumber(c.totals.candidatesDiscovered)} receipts verified · ${exactNumber(c.totals.windowsComplete)}/${exactNumber(c.totals.windowsRequested)} windows complete · observed ${timestampLabel(c.updatedAt)} · manifest ${c.manifestSha256}`;details.append(p);}$('acquisition-panel').querySelector('.campaign-coverage')?.remove();$('acquisition-panel').append(details);}
  for(const day of a.requestedDays) {
    const tr=document.createElement('tr');tr.dataset.date=day.date;
    tr.classList.toggle('acquisition-selected',!invalid && day.date>=$('from').value && day.date<=$('to').value);
    const state=a.schemaVersion===3?
      `${day.status==='complete'?'Full UTC day':'Provisional'} · ${day.fromUtc.slice(11,16)}–${day.untilUtc.startsWith(day.date)?day.untilUtc.slice(11,16):'24:00'} UTC`:
      day.status==='complete'?'Selected windows complete':day.status==='partial'?'Partial':'Pending';
    for(const value of [dateLabel(day.date),state,`${exactNumber(day.windowsComplete)} / ${exactNumber(day.windowsRequested)}`,day.windowsQueried,
      day.windowsRequested-day.windowsComplete,`${exactNumber(day.receiptsVerified)} / ${exactNumber(day.candidatesDiscovered)}`,day.receiptsPending]) {
      const td=document.createElement('td');td.textContent=typeof value==='number'?exactNumber(value):value;tr.append(td);
    }
    $('acquisition-rows').append(tr);
  }
}

let tablePage=0,tableSignature='';
const pageSize=100;
function render(data) {
  for(const events of activeChartEvents)events.abort();activeChartEvents.clear();
  const token=data.tokens.find(t=>t.id===$('token').value);
  const {cell,coverageCell,exact,invalid}=selected(data);
  renderAcquisition(data,invalid);
  const noObservations=Boolean(data.coverage.acquisition) && cell.movements===0;
  const group=$('chart-group'),type=$('chart-type');
  const selection={from:$('from').value,to:$('to').value,token:token.id,client:$('client').value,service:$('service').value};
  const graph=graphCell(data,selection);
  for(const id of ['chart-metric','sort-by']) {
    for(const option of $(id).options) option.disabled=(!exact || (cell.series[$('cadence').value]||[]).some(r=>r[option.value]===null)) && ['transactions','payerAddresses'].includes(option.value);
    if($(id).selectedOptions[0].disabled) $(id).value='amountAtomic';
  }
  $('amount').textContent=invalid?'—':noObservations?'No observations':summaryAmount(cell,token);
  $('amount-exact').replaceChildren();
  if(!invalid && !noObservations && isUsd(token) && !valuationUnavailable(cell,token)) $('amount-exact').append(exactDetail(cell,token));
  const unknown=cell.unvaluedMovements || 0;
  $('valuation-note').textContent=token.legacyUnavailable?'Combined USD unavailable in this legacy export; choose a token for native amounts.':
    isUsd(token)&&!token.legacySingle?`USD equivalent at $1 per reviewed USD-pegged token${token.usdBasis==='credit-face-value' || token.id==='all' && data.tokens.some(t=>t.usdBasis==='credit-face-value')?' or USD-denominated credit face value':''}; not market price or revenue.${unknown?' Partial value: '+exactNumber(unknown)+' unvalued movements excluded.':''}`:'Native token amount; USD valuation unavailable.';
  $('amount-native').textContent=token.id!=='all' && token.usdPeg==='1'?amount(cell.amountAtomic,token):'';
  const volumeName=isUsd(token)&&!token.legacySingle?'USD equivalent':'Token volume';
  $('chart-metric').querySelector('[value=amountAtomic]').textContent=volumeName;
  $('sort-by').querySelector('[value=amountAtomic]').textContent=volumeName+' (highest)';
  $('service-sort').querySelector('[value=amountAtomic]').textContent=volumeName+' (highest)';
  for(const el of document.querySelectorAll('[data-volume-heading]')) el.textContent=volumeName;
  $('amount').classList.toggle('count-unavailable',noObservations);
  for(const [id,key] of [['payment-count','movements'],['tx-count','transactions'],['payer-count','payerAddresses'],['recipient-count','recipientAddresses']]) {
    $(id).textContent=invalid?'—':noObservations?'No observations':exactNumber(cell[key]);
    $(id).classList.toggle('count-unavailable',cell[key]===null || noObservations);
  }
  $('status').textContent=invalid?(!$('from').value||!$('to').value?'Choose both a start and end date.':'The start date is after the end date.'):
    cell.movements?'':noObservations?'No verified payment observations in this selection; missing observations do not establish zero activity.':'No observed payments in this selection; this does not establish zero chain activity.';
  $('selection-label').textContent=`${token.id==='all'?'All tokens':token.symbol || 'Unreviewed token'} · ${$('from').value?dateLabel($('from').value):'Start date'} – ${$('to').value?dateLabel($('to').value):'End date'} (inclusive UTC)`;
  const clientLabel=$('client').value!=='all'?$('client').selectedOptions[0]?.textContent:null;
  const serviceLabel=hasServices(data)?$('service').selectedOptions[0].textContent:null;
  if(clientLabel) $('selection-label').textContent+=` · ${clientLabel}`;
  if(serviceLabel) $('selection-label').textContent+=` · ${serviceLabel}`;
  $('filter-summary').textContent=`· ${token.id==='all'?'All tokens':token.symbol || token.id} · ${dateLabel($('from').value)} – ${dateLabel($('to').value)}${serviceLabel?' · '+serviceLabel:''}`;
  $('date-note').textContent=invalid?'':exact?'Exact precomputed window. Presets end at the last observed date, not today.':'Custom range: observed volume and movements. Transaction and payer distinct counts require an exact precomputed window; daily distincts are never summed. Recipient counts remain available inside destination-enabled service details.';
  if(clientLabel)$('date-note').textContent+=' App-filtered recipient distincts and multi-day chart bucket distincts are unavailable; daily chart counts remain exact for published windows.';
  const span=(periodTime($('to').value)-periodTime($('from').value))/86400000+1;
  for(const [cadence,limit] of [['minute',31],['hour',366]]) {
    const choice=$('cadence').querySelector(`[value=${cadence}]`);
    choice.disabled=invalid || span>=limit || !Array.isArray(cell.series[cadence]);
    choice.hidden=choice.disabled;
  }
  if($('cadence').selectedOptions[0].disabled) $('cadence').value='day';
  $('cadence-note').textContent=[3,4,5,6].includes(data.schemaVersion)?'UTC buckets. Minute: under 31 days; hour: under 366 days. Options require retained event timestamps.':'Intraday grouping unavailable in this legacy snapshot; retained event timestamps are required.';
  if(useLocal()) {
    $('cadence-note').textContent='Local time · '+localClock.resolvedOptions().timeZone+'. Date filters, calendar periods and acquisition records use UTC.';
    $('filter-summary').textContent+=' · Local time';
  }
  for(const unit of ['minute','hour']) {
    const option=$('cadence').querySelector(`[value=${unit}]`);
    option.textContent=unit[0].toUpperCase()+unit.slice(1)+(useLocal()?' (local)':' (UTC)');
  }
  const days=cell.series.day.length;
  $('comparison-note').textContent=data.coverage.acquisition?'Growth comparison unavailable: uneven or incomplete acquisition coverage; observed totals are a selected subset.':days===1?'One observed day; no trend or growth comparison.':'Growth comparison unavailable: incomplete, selected observations.';
  const comparison=graph?.comparisons[$('comparison-horizon').value];
  if(comparison?.ready)$('comparison-note').textContent=`App/tool table growth: ${dateLabel(comparison.currentFrom)} – ${dateLabel(comparison.currentThrough)} versus ${dateLabel(comparison.previousFrom)} – ${dateLabel(comparison.previousThrough)} (synthetic complete scenario).`;
  const rows=cell.series[$('cadence').value];
  const distinct=['transactions','payerAddresses'].includes($('chart-metric').value);
  group.options[1].disabled=!graph || intraday() || distinct;
  group.options[2].disabled=!hasServices(data) || distinct;
  if(group.selectedOptions[0].disabled)group.value='total';
  const grouped=group.value!=='total';
  type.options[0].textContent=grouped?'Stacked bars':'Bars';
  type.options[0].disabled=rows.length>500;
  if(type.options[0].disabled)type.value='lines';
  $('period-heading').textContent=localTime()?'Period starts (local)':'Period starts (UTC)';
  $('chart-subtitle').textContent=`${$('chart-metric').value==='amountAtomic'?volumeName:metricNames[$('chart-metric').value]} · ${days} observed ${days===1?'day':'days'} in selection${token.id==='all' && unknown && $('chart-metric').value==='amountAtomic'?' · Partial USD valuation; unvalued buckets omitted':''}`;
  const note=distinct?'Distinct counts require Total.':intraday()&&graph?'App breakdown starts at daily intervals.':$('chart-zone').value==='local'?'Local time applies to hours and minutes.':'';
  if(note)$('chart-subtitle').textContent+=' · '+note;
  if(grouped)$('chart-subtitle').textContent+=' · Top 10 + Other · Unverified memo identities';
  if(localTime())$('chart-subtitle').textContent+=' · '+localClock.resolvedOptions().timeZone;
  renderServices(data,coverageCell,token,exact,invalid);
  drawServiceChart();
  renderGraph($('client-server-analysis'),data,selection,{token,services:coverageCell.serviceBreakdown,privatePayers});
  const metric=$('chart-metric').value;
  const breakdown=grouped?activityParts(rows,graph,group.value==='clients'?data.clientServer.clients:data.serviceAttribution.services,group.value,selection,$('cadence').value,metric):null;
  drawActivity=()=>{
    if(valuationUnavailable(cell,token) && metric==='amountAtomic') $('activity-chart').textContent='USD volume unavailable for this selection. Choose a count metric or a token with reviewed valuation.';
    else chart(breakdown?.rows || rows,token,$('activity-chart'),metric,'Observed activity',breakdown?.series);
  };
  drawActivity();
  const sort=$('sort-by').value;
  const sorted=[...rows].sort((a,b)=>sort==='period'?a.period.localeCompare(b.period):
    BigInt(a[sort])===BigInt(b[sort])?a.period.localeCompare(b.period):BigInt(a[sort])>BigInt(b[sort])?-1:1);
  const signature=JSON.stringify([$('token').value,$('service').value,$('from').value,$('to').value,$('cadence').value,sort]);
  if(signature!==tableSignature) {tablePage=0;tableSignature=signature;}
  const pages=Math.max(1,Math.ceil(sorted.length/pageSize));tablePage=Math.min(tablePage,pages-1);
  $('period-page').textContent=`${exactNumber(sorted.length)} observed buckets${sorted.length?' · Page '+exactNumber(tablePage+1)+' of '+exactNumber(pages):''}`;
  $('period-prev').disabled=tablePage===0;$('period-next').disabled=tablePage>=pages-1;
  $('period-pagination').hidden=sorted.length<=pageSize;
  $('aggregate-rows').replaceChildren();
  for(const row of sorted.slice(tablePage*pageSize,(tablePage+1)*pageSize)) {
    const tr=document.createElement('tr');
    for(const [i,value] of [timeLabel(row.period,$('cadence').value),summaryAmount(row,token),row.movements,row.transactions,row.payerAddresses,row.recipientAddresses].entries()) {
      const td=document.createElement('td');td.textContent=typeof value==='number' || value===null?exactNumber(value):value;
      if(i===1 && isUsd(token) && !valuationUnavailable(row,token)) td.append(exactDetail(row,token));tr.append(td);
    }
    $('aggregate-rows').append(tr);
  }
}
async function start() {
  const response=await fetch('/public-data.json',{cache:'no-store'});
  if(!response.ok) throw new Error('Aggregate snapshot unavailable.');
  const data=await response.json();
  const broad=data.schemaVersion===6 && data.release==='public-broad-usage-v6';
  const supported=broad || (data.schemaVersion===5 && data.release==='public-client-server-v5') || (data.schemaVersion===1 && data.release==='public-chain-aggregates-v1') || (data.schemaVersion===2 && data.release==='public-service-aggregates-v2') || (data.schemaVersion===3 && data.release==='public-usage-aggregates-v3') || (data.schemaVersion===4 && data.release==='public-destination-aggregates-v4');
  if(!supported || typeof data.synthetic!=='boolean') throw new Error('Unsupported public snapshot.');
  withLegacyAll(data);
  // Older releases only contain calendar dates, with no clock to convert.
  $('chart-zone').closest('label').hidden=data.schemaVersion<3;
  if(hasServices(data)) {
    const a=data.serviceAttribution;
    if(a.schemaVersion!==1 || !['public-catalog-memo-v1','public-catalog-memo-v2'].includes(a.method) || a.evidence!=='model-inferred' || a.confidence!=='unverified-memo' || a.historicalValidity!=='unverified' || !Array.isArray(a.services)) throw new Error('Unsupported service attribution.');
    $('service-filter').hidden=false;$('service-panel').hidden=false;$('attribution-unavailable').hidden=true;
    option('service','all','All services');
    for(const service of a.services) option('service',service.id,`${service.label} · ${serviceStatus[service.status]}`);
  }
  option('client','all','All apps');
  if(data.clientServer){const destinations=document.createElement('details');destinations.className='panel';const summary=document.createElement('summary');summary.textContent='Settlement destination research · before app/tool filters';destinations.append(summary);$('service-panel').before(destinations);destinations.append($('service-panel'));destinations.addEventListener('toggle',()=>{if(destinations.open)drawServiceChart();});$('comparison-controls').hidden=false;$('client-filter').hidden=false;for(const c of data.clientServer.clients)option('client',c.id,c.label);}
  $('mode').textContent=privatePayers?'Private local view':data.synthetic?'Synthetic aggregate test':'Real data · frozen snapshot';
  const c=data.coverage;
  if(broad && (c.acquisition?.schemaVersion!==3 || c.acquisition.method!=='broad-hourly-v1' ||
      c.acquisition.scope!=='native-mpp-v1-all-fingerprints' || !c.acquisition.requestedDays.length))
    throw new Error('Missing broad coverage');
  if(c.acquisition && (![2,3,4,5,6].includes(data.schemaVersion) || !(broad || (c.acquisition.schemaVersion===1 && c.acquisition.method==='bounded-memo-campaign-v1') || (c.acquisition.schemaVersion===2 && c.acquisition.method==='bounded-memo-composition-v1')) || c.acquisition.completeForDays!==false || c.acquisition.chainCompletenessVerified!==false || c.acquisition.candidateCountIsLowerBound!==true)) throw new Error('Unsupported acquisition coverage.');
  $('coverage-summary').textContent=`${friendly(c.start)}${c.end===c.start?'':' – '+friendly(c.end)} · Selected MPP sample · Incomplete coverage · Not live`;
  if (broad) {
    const days=c.acquisition.requestedDays;
    const end=days.at(-1).untilUtc;
    const update=()=>{
      const stale=Date.now()-Date.parse(end)>2*3600000;
      $('mode').textContent=data.synthetic?'Synthetic aggregate test':stale?'Refresh overdue':'Hourly snapshot';
      $('mode').classList.toggle('stale',stale);
      $('coverage-summary').textContent=`${days.some(d=>d.status==='provisional')?'Provisional':'Observed'} · ${coverageTime(days[0].fromUtc)} – ${coverageTime(end)} · All native MPP v1`;
    };
    update();
    $('chart-zone').addEventListener('change',update);
    setInterval(update,60000);
    if (Date.parse(end)-Date.parse(days[0].fromUtc)<=48*3600000) $('cadence').value='hour';
  }
  $('coverage').textContent=`Observed dates: ${dateLabel(c.start)} through ${dateLabel(c.end)}. Acquired ${c.acquiredFrom?timestampLabel(c.acquiredFrom):'at an unknown time'} through ${c.acquiredThrough?timestampLabel(c.acquiredThrough):'an unknown time'}. Export time is not acquisition freshness.`;
  for(const t of data.tokens) option('token',t.id,t.id==='all'?'All tokens':`${t.symbol || 'Unreviewed token'} · ${t.id}`);
  $('token').value='all';
  for(const w of data.windows) option('window',w.id,w.id==='all'?'All observed dates':`${dateLabel(w.start)}${w.end===w.start?'':' – '+dateLabel(w.end)}`);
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
  for(const id of ['token','cadence','chart-group','chart-type','chart-zone','chart-metric','sort-by','service','service-sort','comparison-horizon','client']) $(id).addEventListener('change',()=>render(data));
  $('period-prev').addEventListener('click',()=>{tablePage--;render(data);});
  $('period-next').addEventListener('click',()=>{tablePage++;render(data);});
  $('all-observed').addEventListener('click',()=>{$('window').value=all.id;$('from').value=all.start;$('to').value=all.end;render(data);});
  const downloadFields=['token metadata','time-series volumes','movement, transaction and distinct-address counts','coverage metadata'];
  if(data.valuation) downloadFields.push('nominal USD values');
  if(data.serviceAttribution) downloadFields.push('service attribution');
  if(data.schemaVersion>=4) downloadFields.push('settlement destination aggregates');
  if(data.clientServer) downloadFields.push('app and tool breakdowns');
  $('download-fields').textContent=`JSON fields include ${new Intl.ListFormat('en').format(downloadFields)}. The file covers the full published sample regardless of dashboard filters.`;
  if(privatePayers)$('download-fields').textContent+=' The download excludes the private payer rankings shown in this local view.';
  $('footer').textContent=broad?
    `Aggregate generated ${timestampLabel(data.generatedAt)}. Coverage ends at the displayed time, exclusive. Reload to check for a newer release.`:`Public aggregate export generated ${timestampLabel(data.generatedAt)}. Frozen snapshot; no automatic refresh, telemetry or paid API calls from this page.`;
  document.querySelectorAll('a[href="#methodology"]').forEach(a=>a.addEventListener('click',()=>{$('methodology').open=true;}));
  const mobile=matchMedia('(max-width:800px)');
  const layout=()=>{$('filter-panel').open=!mobile.matches;};layout();mobile.addEventListener('change',layout);

  function showTab(tab) {
    for(const id of ['overview','history','growth','funding']) $(id+'-panel').hidden=id!==tab;
    document.querySelectorAll('[data-tab]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tab===tab)));
    $('view-title').textContent={overview:'Overview',history:'Payment history',growth:'Growth & retention',funding:'Funding'}[tab];
    for(const el of [$('filter-panel'),document.querySelector('.selection-bar'),$('acquisition-panel'),document.querySelector('.coverage-line'),$('status')]){
      if(tab==='history'){if(!el.hidden){el.hidden=true;el.dataset.historyHidden='yes';}}
      else if(el.dataset.historyHidden){el.hidden=false;delete el.dataset.historyHidden;}
    }
    if(tab==='history')showHistory();
    else render(data);
    if(window.scrollY>0) $('view-title').scrollIntoView({block:'start',behavior:'instant'});
  }
  document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{
    if(button.dataset.tab==='history'||location.hash==='#history')
      history.replaceState(null,'',button.dataset.tab==='history'?'#history':location.pathname+location.search);
    showTab(button.dataset.tab);
  }));
  document.querySelector('.brand').addEventListener('click',()=>showTab('overview'));
  $('dashboard').hidden=false;render(data);
  document.querySelector('[data-tab="history"]').disabled=false;
  if(location.hash==='#history')showTab('history');
  window.addEventListener('hashchange',()=>{
    if(location.hash==='#history')showTab('history');
    else if(location.hash==='#overview')showTab('overview');
  });
  $('download-data').hidden=false;
  new ResizeObserver(()=>{
    drawServiceChart();
    drawActivity();
  }).observe($('activity-chart'));
  new ResizeObserver(entries=>{document.documentElement.style.setProperty('--nav-height',entries[0].target.getBoundingClientRect().height+'px');}).observe(document.querySelector('.sidebar'));
}
let historyRequest=0;
async function showHistory(){
  const ticket=++historyRequest;
  const status=$('history-status'),from=$('history-from'),to=$('history-to');
  $('history-results').hidden=$('history-metrics').hidden=true;
  status.textContent='Loading verified history…';
  const fetchData=async path=>{
    const res=await fetch(path,{cache:'no-store'});
    if(!res.ok)throw Error('History unavailable');
    const data=await res.json();
    if(data.version!==1)throw Error('Unknown release');
    return data;
  };
  try{
    const {days,end}=await fetchData('/history.json');
    if(ticket!==historyRequest)return;
    const first=days[0][0],last=days.at(-1)[0];
    for(const el of [from,to]){el.min=first;el.max=last;}
    const reset=()=>{from.value=first;to.value=last;};
    reset();
    const aggregate=(name,rows)=>[name,...[1,2,3,4,5,6].map(i=>rows.reduce((n,r)=>n+r[i],0)),
      String(rows.reduce((n,r)=>n+BigInt(r[7]),0n))];
    const usd=r=>r[4]&&r[4]===r[6]?'Unavailable':'$'+exactNumber(r[7],6)+(r[6]?' (partial)':'');
    const renderRows=()=>{
      const selected=days.filter(d=>d[0]>=from.value&&d[0]<=to.value);
      const valid=from.value&&to.value&&from.value<=to.value&&from.validity.valid&&to.validity.valid;
      $('history-results').hidden=$('history-metrics').hidden=!valid||!selected.length;
      if(!valid||!selected.length){
        status.textContent=valid?'No verified hours in this range.':'Choose a valid range within observed dates.';
        return;
      }
      const total=aggregate('',selected),full=24+(Date.parse(to.value)-Date.parse(from.value))/3600000;
      status.textContent=(total[1]<full?'Provisional · ':'')+dateLabel(from.value)+' – '+dateLabel(to.value)+
        ' · Latest archive boundary '+timestampLabel(new Date(end).toISOString())+' · '+exactNumber(total[3])+' receipts verified';
      $('history-count').textContent=exactNumber(total[4]);
      $('history-unpriced').textContent=exactNumber(total[6])+' unpriced';
      $('history-value').textContent=total[4]===total[6]&&total[4]?'Unavailable':summaryUsd(total[7],6);
      $('history-exact').textContent=usd(total);
      $('history-txs').textContent=exactNumber(total[5]);
      $('history-hours').textContent=exactNumber(total[1])+' / '+exactNumber(full);
      $('history-missing').textContent=exactNumber(full-total[1])+' hours outside coverage';
      const monthly=$('history-group').value==='month';
      const rows=monthly?Object.entries(Object.groupBy(selected,r=>r[0].slice(0,7))).map(([m,g])=>aggregate(m,g)):selected;
      const peak=Math.max(1,...rows.map(r=>r[4]));
      const body=$('history-rows');
      body.replaceChildren();
      function fill(tr,r,max){
        const count=tr.insertCell();
        const meter=document.createElement('meter');
        meter.min=0;meter.max=max;meter.value=r[4];meter.setAttribute('aria-hidden','true');
        count.append(meter,document.createTextNode(exactNumber(r[4])));
        for(const v of [usd(r),exactNumber(r[5]),exactNumber(r[6]),exactNumber(r[3]),exactNumber(r[1])])
          tr.insertCell().textContent=v;
      }
      for(const r of [...rows].reverse()){
        const tr=body.insertRow(),label=tr.insertCell(),button=document.createElement('button');
        label.className='text-cell';button.type='button';
        button.textContent=monthly?r[0]:dateLabel(r[0]);
        button.setAttribute('aria-expanded','false');label.append(button);
        fill(tr,r,peak);
        if(!monthly&&r[1]<24)label.append(' · Partial');
        button.onclick=async()=>{
          if(monthly){
            const group=selected.filter(d=>d[0].startsWith(r[0]));
            from.value=group[0][0];to.value=group.at(-1)[0];$('history-group').value='day';renderRows();return;
          }
          if(button.getAttribute('aria-expanded')==='true'){
            while(tr.nextElementSibling?.classList.contains('history-hour'))tr.nextElementSibling.remove();
            button.setAttribute('aria-expanded','false');return;
          }
          button.disabled=true;
          try{
            const detail=await fetchData('/history/'+r[0].slice(0,7)+'.json');
            const hrs=detail.hours.filter(h=>new Date(h[0]).toISOString().slice(0,10)===r[0]).map(([at,...v])=>[at,1,...v]);
            if(JSON.stringify(aggregate(r[0],hrs))!==JSON.stringify(r))throw Error('Release changed');
            if(!tr.isConnected)return;
            button.setAttribute('aria-expanded','true');
            for(let i=0;i<24;i++){
              const hour=body.insertRow(tr.sectionRowIndex+1),stamp=String(i).padStart(2,'0')+':00';
              hour.className='history-hour';hour.insertCell().textContent=stamp+' UTC';
              const h=hrs.find(v=>new Date(v[0]).getUTCHours()===i);
              if(h)fill(hour,h,Math.max(1,...hrs.map(v=>v[4])));
              else{const td=hour.insertCell();td.colSpan=6;td.textContent='Outside coverage';}
            }
          }catch{status.textContent='Hourly detail unavailable or updated. Reopen History to refresh.';}
          finally{button.disabled=false;}
        };
      }
    };
    $('history-reset').onclick=()=>{reset();renderRows();};
    from.onchange=to.onchange=$('history-group').onchange=renderRows;
    renderRows();
  }catch{if(ticket===historyRequest)status.textContent='Historical coverage unavailable. The latest snapshot is available in Overview.';}
}

start().catch(()=>{$('dashboard').hidden=true;$('status').textContent='Aggregate snapshot unavailable or unsupported. Reload to try again.';});
