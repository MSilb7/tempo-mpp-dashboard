// Display-only rules. Never round stored values, totals or exact detail labels.
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const magnitude=n=>n<0n?-n:n;
export function compactNumber(value, decimals=0, {usd=false}={}) {
  const n=BigInt(value), a=magnitude(n), scale=10n**BigInt(decimals ?? 0);
  const units=[[12,'T'],[9,'B'],[6,'M'],[3,'K']];
  if(a>=scale*10n**18n) {
    const exponent=a.toString().length-1-(decimals ?? 0);
    const divisor=10n**BigInt(a.toString().length-3);
    const significant=(a+divisor/2n)/divisor;
    const mantissa=significant===1000n?'1':`${significant/100n}.${(significant%100n).toString().padStart(2,'0')}`.replace(/\.?0+$/,'');
    return `${n<0n?'−':''}${usd?'$':''}${mantissa}e${exponent+(significant===1000n?1:0)}`;
  }
  let power=0,suffix='';
  for(const [p,s] of units) if(a>=scale*10n**BigInt(p)) {power=p;suffix=s;break;}
  let places=suffix?1:2;
  // Preserve meaningful sub-cent activity; use scientific notation for tiny axes.
  if(a && a<scale) {
    const exponent=a.toString().length-1-(decimals ?? 0);
    if(exponent < -4) {
      const digits=a.toString(), lead=digits[0]+(digits.length>1?'.'+digits.slice(1,3).replace(/0+$/,''):'');
      return `${n<0n?'−':''}${usd?'$':''}${lead.replace(/\.$/,'')}e${exponent}`;
    }
    places=2-exponent;
  }
  let divisor=scale*10n**BigInt(power), factor=10n**BigInt(places);
  let rounded=(a*factor+divisor/2n)/divisor;
  // A rounded 1000K should become 1M, not an ambiguous boundary label.
  if(rounded>=1000n*factor && power<12) {
    power+=3;suffix=units.find(([p])=>p===power)[1];places=1;factor=10n;
    divisor=scale*10n**BigInt(power);rounded=(a*factor+divisor/2n)/divisor;
  }
  const fraction=(rounded%factor).toString().padStart(places,'0').replace(/0+$/,'');
  return `${n<0n && rounded?'−':''}${usd?'$':''}${rounded/factor}${fraction?'.'+fraction:''}${suffix}`;
}
export function axisTicks(maximum, {amount=false}={}) {
  const max=BigInt(maximum)>0n?BigInt(maximum):1n;
  if(!amount) {const top=((max+3n)/4n)*4n;return [0n,top/4n,top/2n,top*3n/4n,top];}
  const rough=(max+4n)/5n;
  const base=10n**BigInt(rough.toString().length-1);
  const step=[1n,2n,5n,10n].map(n=>n*base).find(n=>n>=rough);
  const top=((max+step-1n)/step)*step;
  return Array.from({length:Number(top/step)+1},(_,i)=>BigInt(i)*step);
}
export function periodLabel(value, cadence='day', {includeYear=true}={}) {
  const match=/^(\d{4})-(\d{2})(?:-(\d{2}))?(?:T(\d{2}):(\d{2}):\d{2}Z)?$/.exec(value);
  if(!match) return value;
  const [,year,month,day,hour,minute]=match;
  const name=MONTHS[Number(month)-1];
  if(!name) return value;
  if(cadence==='month' || !day) return `${name} ${year}`;
  const date=`${name} ${Number(day)}${includeYear?', '+year:''}`;
  if(cadence==='minute' || cadence==='hour') return `${date}, ${hour || '00'}:${cadence==='hour'?'00':minute || '00'} UTC`;
  return cadence==='week'?`Week of ${date}`:date;
}
export function sameYear(periods) {return new Set(periods.map(p=>p.slice(0,4))).size===1;}

// Exact non-chart labels: group integer digits without Number coercion or rounding.
export function exactNumber(value, decimals=0) {
  if(value===null || value===undefined) return 'Unavailable';
  if(typeof value==='number' && !Number.isSafeInteger(value)) throw new RangeError('Expected a safe integer or exact integer string');
  if(!Number.isInteger(decimals) || decimals<0 || decimals>255) throw new RangeError('Invalid decimal scale');
  const n=BigInt(value), a=magnitude(n), scale=10n**BigInt(decimals);
  const integer=(a/scale).toString().replace(/\B(?=(\d{3})+(?!\d))/g,',');
  const fraction=(a%scale).toString().padStart(decimals,'0').replace(/0+$/,'');
  return `${n<0n?'−':''}${integer}${fraction?'.'+fraction:''}`;
}
export function exactAmount(value,token) {
  if(value===null || value===undefined) return 'Unavailable';
  return token.decimals==null?`${exactNumber(value)} atomic units`:
    `${exactNumber(value,token.decimals)} ${token.symbol || 'tokens'}`;
}
export function shareLabel(part,total) {
  const n=BigInt(part), d=BigInt(total);
  if(d<=0n) return 'Unavailable';
  const tenths=(n*1000n+d/2n)/d;
  if(n>0n && tenths===0n) return '<0.1%';
  return `${exactNumber(tenths/10n)}.${tenths%10n}%`;
}
export function dateLabel(value) {return value?periodLabel(value,'day'):'Unavailable';}
export function timestampLabel(value) {
  if(!value) return 'Unavailable';
  if(/^\d{4}-\d{2}-\d{2}$/.test(value)) return dateLabel(value);
  // Retain source sub-second precision; all stored timestamps are UTC.
  const m=/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2}(?:\.\d+)?)(?:Z|\+00:00)$/.exec(value);
  return m?`${dateLabel(m[1])}, ${m[2]} UTC`:value;
}

// Summary USD amounts; full atomic-derived precision belongs in accessible details.
export function summaryUsd(value, decimals=0) {
  if(value===null || value===undefined) return 'Unavailable';
  const n=BigInt(value),a=magnitude(n),scale=10n**BigInt(decimals);
  const sign=n<0n?'−':'';
  if(a && a*100n<scale) return `${sign}<$0.01`;
  const cents=(a*100n+scale/2n)/scale;
  if(cents>=100000n) return compactNumber(n,decimals,{usd:true});
  return `${sign}$${cents/100n}.${(cents%100n).toString().padStart(2,'0')}`;
}


// A hover can move directly between a mark and its tooltip to inspect exact values.
export function leavesTooltipHover(event, mark, tooltip) {
  const inside = target => target instanceof Node && (mark.contains(target) || tooltip.contains(target));
  return inside(event.target) && !inside(event.relatedTarget);
}

// Pointer inspection originates at the cursor; keyboard inspection uses the bar.
export function positionTooltip(tooltip, anchor, plot, cursor=null) {
  const point=anchor.getBoundingClientRect(), tip=tooltip.getBoundingClientRect();
  const x0=cursor?.x ?? point.left+point.width/2, y0=cursor?.y ?? point.top+point.height/2;
  let x=x0+12,y=y0+12;
  if(x+tip.width>innerWidth-8)x=x0-tip.width-12;
  if(y+tip.height>innerHeight-8)y=y0-tip.height-12;
  tooltip.style.left=`${Math.max(8,Math.min(x,innerWidth-tip.width-8))}px`;
  tooltip.style.top=`${Math.max(8,Math.min(y,innerHeight-tip.height-8))}px`;
}
