import {compactNumber,axisTicks,periodLabel,sameYear,exactNumber} from '../public-site/chart-format.mjs';
import {formatAmount} from './dashboard-model.mjs';
const NS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs={},text='') {
  const node=document.createElementNS(NS,tag);
  for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,String(v));
  if(text) node.textContent=text;
  return node;
}
export function activityChart(target,rows,metric,token,cadence='day') {
  target.replaceChildren();
  if(!rows.length) {const p=document.createElement('p');p.className='chart-empty';p.textContent='No observed activity in this selection.';target.append(p);return;}
  const value=r=>metric==='amount'?r.amount:BigInt(metric==='payments'?r.payments:r.payers.size);
  const label=r=>metric==='amount'?formatAmount(r.amount,token):`${exactNumber(value(r))} ${metric==='payments'?'movements':'payer addresses'}`;
  const observedMax=rows.reduce((n,r)=>value(r)>n?value(r):n,1n);
  const ticks=axisTicks(observedMax,{amount:metric==='amount'}),max=ticks.at(-1);
  const includeYear=!sameYear(rows.map(r=>r.date));
  const width=Math.max(300,target.clientWidth),height=245,left=90,right=20,top=20,bottom=42,plotH=height-top-bottom,plotW=width-left-right;
  const svg=svgNode('svg',{viewBox:`0 0 ${width} ${height}`,role:'img','aria-label':`Activity by period: ${metric==='amount'?'token volume':metric}`});
  for(const tick of ticks) {
    const y=top+plotH*(1-Number(tick*1000000n/max)/1000000);
    svg.append(svgNode('line',{x1:left,x2:width-right,y1:y,y2:y,class:'grid'}));
    const text=compactNumber(tick,metric==='amount'?token.decimals:0,{usd:metric==='amount' && token.symbol==='USD'});
    svg.append(svgNode('text',{x:left-10,y:y+4,'text-anchor':'end'},text));
  }
  const step=plotW/rows.length,barW=Math.max(1,Math.min(44,step*.68));
  let lastLabelRight=-Infinity;
  rows.forEach((r,i)=>{
    const h=Number(value(r)*1000000n/max)/1000000*plotH;
    const x=left+step*(i+.5),y=top+plotH-h;
    const bar=svgNode('rect',{x:x-barW/2,y,width:barW,height:h,rx:2,class:'bar',tabindex:0,
      'data-period':r.date,'aria-label':`${r.date}: ${label(r)}`});
    bar.append(svgNode('title',{},`${r.date}: ${label(r)}`));svg.append(bar);
    const date=periodLabel(r.date,cadence,{includeYear}),labelWidth=date.length*6.5;
    const labelX=Math.min(width-right-labelWidth/2,Math.max(left+labelWidth/2,x)),anchor='middle';
    const labelLeft=labelX-labelWidth/2;
    if(labelLeft>=lastLabelRight+16 && labelLeft+labelWidth<=width-right) {
      svg.append(svgNode('text',{x:labelX,y:height-14,'text-anchor':anchor,'data-axis':'date'},date));
      lastLabelRight=labelLeft+labelWidth;
    }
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
