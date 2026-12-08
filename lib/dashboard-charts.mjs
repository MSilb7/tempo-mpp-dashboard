import {formatAmount} from './dashboard-model.mjs';
const NS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs={},text='') {
  const node=document.createElementNS(NS,tag);
  for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,String(v));
  if(text) node.textContent=text;
  return node;
}
export function activityChart(target,rows,metric,token) {
  target.replaceChildren();
  if(!rows.length) {const p=document.createElement('p');p.className='chart-empty';p.textContent='No observed activity in this selection.';target.append(p);return;}
  const value=r=>metric==='amount'?r.amount:BigInt(metric==='payments'?r.payments:r.payers.size);
  const label=r=>metric==='amount'?formatAmount(r.amount,token):`${value(r)} ${metric==='payments'?'movements':'payer addresses'}`;
  const observedMax=rows.reduce((n,r)=>value(r)>n?value(r):n,1n);
  // Four equal grid intervals must have exact integer-unit labels, including
  // sparse count charts (e.g. three movements must not yield ticks 0,0,1,2,3).
  const max=((observedMax+3n)/4n)*4n;
  const width=Math.max(300,target.clientWidth),height=245,left=60,right=20,top=20,bottom=42,plotH=height-top-bottom,plotW=width-left-right;
  const svg=svgNode('svg',{viewBox:`0 0 ${width} ${height}`,role:'img','aria-label':`Activity by period: ${metric==='amount'?'token volume':metric}`});
  for(let i=0;i<=4;i++) {
    const y=top+plotH*(1-i/4),tick=max*BigInt(i)/4n;
    svg.append(svgNode('line',{x1:left,x2:width-right,y1:y,y2:y,class:'grid'}));
    const text=metric==='amount'?(token.decimals==null?String(tick):formatAmount(tick,token).replace(' '+token.symbol,'')):String(tick);
    svg.append(svgNode('text',{x:left-10,y:y+4,'text-anchor':'end'},text.length>12?text.slice(0,10)+'…':text));
  }
  const step=plotW/rows.length,barW=Math.max(1,Math.min(44,step*.68));
  rows.forEach((r,i)=>{
    const h=Number(value(r)*1000000n/max)/1000000*plotH;
    const x=left+step*(i+.5),y=top+plotH-h;
    const bar=svgNode('rect',{x:x-barW/2,y,width:barW,height:h,rx:2,class:'bar',tabindex:0,
      'data-period':r.date,'aria-label':`${r.date}: ${label(r)}`});
    bar.append(svgNode('title',{},`${r.date}: ${label(r)}`));svg.append(bar);
    if(i%Math.max(1,Math.ceil(rows.length/(width<450?4:8)))===0 || i===rows.length-1)
      svg.append(svgNode('text',{x,y:height-14,'text-anchor':'middle'},r.date.length===7?r.date:r.date.slice(5)));
  });
  target.append(svg);
}
export function fundingChart(target,groups,total,token,name) {
  target.replaceChildren();
  for(const g of groups) {
    const kind=g.origin==='paid_inferred'?'inferred':g.origin==='free_credit'?'free':g.origin==='paid_reported'?(g.evidence==='user-reported'?'user':'operator'):'unknown';
    const row=document.createElement('div');row.className='funding-item';row.dataset.kind=kind;
    const heading=document.createElement('span');heading.textContent=name(g.origin);
    const evidence=document.createElement('small');evidence.textContent=`${g.evidence} • ${g.confidence}`;heading.append(evidence);
    const amount=document.createElement('span');amount.className='value';amount.textContent=formatAmount(g.amount,token);
    const meter=document.createElement('meter');meter.max=1000;meter.value=total?Number(g.amount*1000n/total):0;
    meter.setAttribute('aria-label',`${name(g.origin)}, ${g.evidence}, ${g.confidence}: ${formatAmount(g.amount,token)}`);
    row.append(heading,amount,meter);target.append(row);
  }
  if(!groups.length) {const p=document.createElement('p');p.className='subtle';p.textContent='No funding allocations in this selection.';target.append(p);}
}
