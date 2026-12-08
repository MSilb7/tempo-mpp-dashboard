import {select, period} from './dashboard-model.mjs';
export const shiftDay=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function overview(data,filters) {
  const current=select(data,filters);
  const tools=new Map();
  for(const p of current.payments) {
    if(!tools.has(p.tool)) tools.set(p.tool,{tool:p.tool,amount:0n,payments:0,payers:new Set()});
    const t=tools.get(p.tool); t.amount+=BigInt(p.amount);t.payments++;t.payers.add(p.payer);
  }
  const complete=data.synthetic===true && data.scenario?.id==='overview-eight-weeks-v1' && data.scenario.completeSyntheticSpan===true;
  const valid=filters.from && filters.to && filters.from<=filters.to;
  let previous=null,previousFrom=null,previousTo=null;
  if(valid) {
    const days=Math.round((Date.parse(filters.to)-Date.parse(filters.from))/86400000)+1;
    previousFrom=shiftDay(filters.from,-days);previousTo=shiftDay(filters.from,-1);
    if(complete && previousFrom>=data.coverage.start && filters.to<=data.coverage.end)
      previous=select(data,{...filters,from:previousFrom,to:previousTo});
  }
  // Only the explicitly invented, complete scenario can fill empty calendar buckets.
  if(complete && valid && filters.from>=data.coverage.start && filters.to<=data.coverage.end) {
    const rows=new Map(current.timeline.map(r=>[r.date,r]));
    for(let d=filters.from;d<=filters.to;d=shiftDay(d,1)) {
      const key=period(d,filters.cadence);
      if(!rows.has(key)) rows.set(key,{date:key,amount:0n,payments:0,payers:new Set()});
    }
    current.timeline=[...rows.values()].sort((a,b)=>a.date.localeCompare(b.date));
  }
  return {...current,tools:[...tools.values()],previous,previousFrom,previousTo,
    comparisonAvailable:previous!==null,completeSyntheticSpan:complete};
}
export function percentChange(current,previous) {
  if(previous===null || BigInt(previous)===0n) return null;
  const difference=BigInt(current)-BigInt(previous);
  const tenths=difference*1000n/BigInt(previous);
  const magnitude=tenths<0n?-tenths:tenths;
  return `${difference<0n?'−':'+'}${magnitude/10n}.${magnitude%10n}%`;
}
