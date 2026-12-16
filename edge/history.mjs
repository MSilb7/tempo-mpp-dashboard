// Private index rows retain block bounds. The public reader projects only additive counts.
export function checkHistory(rows, boundary, historical){
  let prior;
  for(const row of rows){
    if(!Array.isArray(row)||row.length!==9)throw Error('History schema');
    const [at,lo,hi,windows,count,payments,txs,unpriced,usd]=row;
    if(!row.slice(0,8).every(n=>Number.isSafeInteger(n)&&n>=0)||
      at<1768593600000||at%3600000||at+3600000>Date.now()||
      (at<boundary)!==historical||lo<1||hi<lo||!windows||txs>count||txs>payments||
      unpriced>payments||typeof usd!=='string'||!/^(0|[1-9][0-9]{0,49})$/.test(usd)||
      (prior&&(at<=prior[0]||lo<=prior[2]||at===prior[0]+3600000&&lo!==prior[2]+1)))
      throw Error('History continuity or totals');
    prior=row;
  }
}

export function historyRow(hour,policy){
  let usd=0n,unpriced=0;
  const txs=new Set();
  for(const p of hour.rows){
    txs.add(p.tx);
    const token=policy.tokens[p.token];
    if(token?.usdPeg==='1')usd+=BigInt(p.amount)*10n**BigInt(6-token.decimals);
    else unpriced++;
  }
  return [hour.at,hour.lo,hour.hi,hour.windows,hour.count,hour.rows.length,txs.size,unpriced,String(usd)];
}

export function historyDays(rows){
  const days=new Map();
  for(const [at,,,windows,count,n,t,u,usd] of rows){
    const date=new Date(at).toISOString().slice(0,10);
    const d=days.get(date)??[date,0,0,0,0,0,0,'0'];
    d[1]++;d[2]+=windows;d[3]+=count;d[4]+=n;d[5]+=t;d[6]+=u;d[7]=String(BigInt(d[7])+BigInt(usd));
    days.set(date,d);
  }
  return [...days.values()];
}
