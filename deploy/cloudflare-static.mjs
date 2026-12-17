import {validateGraph} from './graph-contract.mjs';
// Connector-friendly direct-upload implementation. No credentials are persisted
// or returned; API authentication stays with the caller's connected account.
export async function deployStatic(request, fetcher, accountId, script, bundle) {
  if (!/^[a-z0-9-]+$/.test(script)) throw new Error('Invalid site name');
  const expected = ['/index.html', '/app.js', '/style.css', '/404.html', '/robots.txt', '/public-data.json'];
  if(Object.hasOwn(bundle.files,'/client-server.mjs')) expected.push('/client-server.mjs');
  // The seventh static module is optional only for legacy release rollback.
  if(Object.hasOwn(bundle.files,'/chart-format.mjs')) expected.push('/chart-format.mjs');
  if (JSON.stringify(Object.keys(bundle.files).sort()) !== JSON.stringify(expected.sort())) throw new Error('Unexpected asset paths');
  // Check every nested object before starting an upload. The exporter is the
  // source of truth; this independent guard prevents accidental schema leakage.
  const fail = () => { throw new Error('Only the public aggregate contract may be deployed'); };
  const require = condition => { if (!condition) fail(); };
  const keys = (value, names) => require(value !== null && typeof value === 'object' &&
    !Array.isArray(value) && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...names].sort()));
  const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const time = value => typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
  let modern = false;
  const counts = ['movements','transactions','payerAddresses','recipientAddresses'];
  let metrics = ['amountAtomic', ...counts];
  const totals = row => {
    require(typeof row.amountAtomic === 'string' && /^(0|[1-9]\d*)$/.test(row.amountAtomic));
    for (const key of counts) require(Number.isSafeInteger(row[key]) && row[key] >= 0);
    if(modern) {
      require(Number.isSafeInteger(row.valuedMovements) && row.valuedMovements>=0 &&
        Number.isSafeInteger(row.unvaluedMovements) && row.unvaluedMovements>=0 &&
        row.valuedMovements+row.unvaluedMovements===row.movements);
    }
  };
  const publicBytes = Uint8Array.from(atob(bundle.files['/public-data.json'].base64), c => c.charCodeAt(0));
  require(publicBytes.byteLength<=20*1024*1024);
  const data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(publicBytes));
  const broad = data.schemaVersion===6 && data.release==='public-broad-usage-v6';
  const graph = broad || data.schemaVersion===5 && data.release==='public-client-server-v5';
  const destinations = graph || data.schemaVersion===4 && data.release==='public-destination-aggregates-v4';
  modern = destinations || data.schemaVersion === 3 && data.release === 'public-usage-aggregates-v3';
  if(destinations) require(Object.hasOwn(data,'serviceAttribution'));
  if(modern) metrics.push('valuedMovements','unvaluedMovements');
  const attributed = (data.schemaVersion === 2 && data.release === 'public-service-aggregates-v2') || (modern && Object.hasOwn(data,'serviceAttribution'));
  keys(data, ['schemaVersion','release','synthetic','generatedAt','coverage','tokens','windows', ...(attributed?['serviceAttribution']:[]), ...(modern?['valuation']:[]),...(graph?['clientServer']:[])]);
  require((modern || attributed || data.release === 'public-chain-aggregates-v1' && data.schemaVersion === 1) &&
    typeof data.synthetic === 'boolean' && time(data.generatedAt));
  if(modern) {
    keys(data.valuation,['method','currency','marketPrice']);
    require(data.valuation.method==='reviewed-token-peg-v1' && data.valuation.currency==='USD' && data.valuation.marketPrice===false);
  }
  const services = new Set();
  if (attributed) {
    const a = data.serviceAttribution;
    keys(a, ['schemaVersion','method','evidence','confidence','historicalValidity','catalog','services']);
    require(a.schemaVersion===1 && ['public-catalog-memo-v1','public-catalog-memo-v2'].includes(a.method) && a.evidence==='model-inferred' &&
      a.confidence==='unverified-memo' && a.historicalValidity==='unverified');
    keys(a.catalog, ['source','observedAt','snapshotSha256','maxAgeDays']);
    require(a.catalog.source==='https://mpp.dev/api/services' && time(a.catalog.observedAt) &&
      /^[0-9a-f]{64}$/.test(a.catalog.snapshotSha256) && a.catalog.maxAgeDays===7);
    const age=Date.parse(data.generatedAt)-Date.parse(a.catalog.observedAt);
    require(age>=0 && age<=7*86400000);
    const currentAge=Date.now()-Date.parse(a.catalog.observedAt);
    require(currentAge>=0 && currentAge<=7*86400000);
    require(Array.isArray(a.services) && a.services.length>0 && a.services.length<=5000);
    for(const service of a.services) {
      keys(service,['id','label','status']);
      require(/^service-[1-9][0-9]*$/.test(service.id) && !services.has(service.id));
      require(typeof service.label==='string' && service.label.length>0 && service.label.length<=300 &&
        !/[<>\u0000-\u001f\u007f]/.test(service.label));
      require(['resolved','shared_gateway','generic','unknown'].includes(service.status));
      if(service.status==='generic') require(['127.0.0.1','localhost:8000'].includes(service.label));
      if(service.status==='unknown') require(service.label==='Unknown service');
      if(service.status==='shared_gateway') require(service.label.startsWith('Shared gateway: '));
      services.add(service.id);
    }
  }
  const destinationKey = d => d.chainId+':'+d.address;
  const destinationConservation = (whole,parts) => {
    const identities=new Set(parts.flatMap(p=>p.destinations.map(destinationKey)));
    require(identities.size===whole.destinations.length && whole.destinations.every(d=>identities.has(destinationKey(d))));
    for(const d of whole.destinations) {
      const items=parts.flatMap(p=>p.destinations.filter(r=>destinationKey(r)===destinationKey(d)));
      require(items.reduce((n,r)=>n+BigInt(r.amountAtomic),0n)===BigInt(d.amountAtomic));
      for(const key of ['movements','valuedMovements','unvaluedMovements']) require(items.reduce((n,r)=>n+r[key],0)===d[key]);
      for(const key of ['transactions','payerAddresses']) require(items.every(r=>r[key]<=d[key]) && d[key]<=items.reduce((n,r)=>n+r[key],0));
    }
  };
  const breakdown = (row, includeDestinations=false) => {
    require(Array.isArray(row.serviceBreakdown));
    const seen=new Set();let volume=0n,movements=0,valued=0,unvalued=0;
    const distinctSums=Object.fromEntries(counts.slice(1).map(k=>[k,0]));
    for(const group of row.serviceBreakdown) {
      keys(group,['service',...metrics,...(includeDestinations?['destinations']:[])]);totals(group);
      if(includeDestinations) {
        require(Array.isArray(group.destinations) && group.destinations.length===group.recipientAddresses);
        const identities=new Set();
        for(const d of group.destinations) {
          keys(d,['chainId','address',...metrics]);totals(d);
          require(typeof d.chainId==='string' && /^[1-9][0-9]{0,19}$/.test(d.chainId) && typeof d.address==='string' && /^0x[0-9a-f]{40}$/.test(d.address));
          require(!identities.has(destinationKey(d)));identities.add(destinationKey(d));
          require(d.recipientAddresses===1 && d.movements>0 && d.movements<=group.movements);
          for(const k of ['transactions','payerAddresses']) require(d[k]>0 && d[k]<=d.movements && d[k]<=group[k]);
        }
        require(group.destinations.reduce((n,d)=>n+BigInt(d.amountAtomic),0n)===BigInt(group.amountAtomic));
        for(const k of ['movements','valuedMovements','unvaluedMovements']) require(group.destinations.reduce((n,d)=>n+d[k],0)===group[k]);
        for(const k of ['transactions','payerAddresses']) require(group[k]<=group.destinations.reduce((n,d)=>n+d[k],0));
      }
      require(services.has(group.service) && !seen.has(group.service));seen.add(group.service);
      require(group.movements>0);
      for(const key of counts.slice(1)) {
        require(group[key]>0 && group[key]<=group.movements && group[key]<=row[key]);
        distinctSums[key]+=group[key];
      }
      volume+=BigInt(group.amountAtomic);movements+=group.movements;
      if(modern){valued+=group.valuedMovements;unvalued+=group.unvaluedMovements;}
    }
    if(includeDestinations) require(new Set(row.serviceBreakdown.flatMap(g=>g.destinations.map(destinationKey))).size===row.recipientAddresses);
    require(volume===BigInt(row.amountAtomic) && movements===row.movements);
    if(modern) require(valued===row.valuedMovements && unvalued===row.unvaluedMovements);
    for(const key of counts.slice(1)) require(row[key]<=distinctSums[key]);
  };
  const acquisition = attributed && Object.hasOwn(data.coverage, 'acquisition') ? data.coverage.acquisition : null;
  keys(data.coverage, ['start','end','completeForDays','acquiredFrom','acquiredThrough', ...(acquisition?['acquisition']:[])]);
  const acquisitionDays = new Map();
  if (broad) require(acquisition?.schemaVersion===3 && acquisition.method==='broad-hourly-v1');
  if (acquisition) {
    const validateAcquisition=a=>{
    const composed=a.schemaVersion===2;
    const dayMap=new Map();
    keys(a,['schemaVersion','method','manifestSha256','updatedAt','sourceKind','tokenCount','fingerprintCount',
      'scope','selection','completeForDays','chainCompletenessVerified','candidateCountIsLowerBound','requestedDays','totals',...(composed?['campaigns']:[])]);
    require((broad || (a.schemaVersion===1 && a.method==='bounded-memo-campaign-v1') || (composed && a.method==='bounded-memo-composition-v1')) && /^[0-9a-f]{64}$/.test(a.manifestSha256) &&
      time(a.updatedAt) && Date.parse(a.updatedAt)<=Date.parse(data.generatedAt) && Date.parse(a.updatedAt)<=Date.now() &&
      a.sourceKind==='anonymous-public-rpc' && (broad ?
      a.scope==='native-mpp-v1-all-fingerprints' && a.selection==='All native Tempo MPP v1 tokens and all fingerprints' :
      a.scope==='memo-selected-receipts' &&
      a.selection==='MPP v1 server OR client fingerprint match; unauthenticated declarations, not project membership') &&
      a.completeForDays===false && a.chainCompletenessVerified===false && a.candidateCountIsLowerBound===true);
    if (broad) require(a.fingerprintCount===0 && a.tokenCount===data.tokens.length-1);
    else for(const k of ['tokenCount','fingerprintCount']) require(Number.isSafeInteger(a[k]) && a[k]>0 && a[k]<=20);
    const fields=['windowsRequested','windowsQueried','windowsComplete','candidatesDiscovered','receiptsVerified','receiptsPending'];
    const sums=Object.fromEntries(fields.map(k=>[k,0]));
    require(Array.isArray(a.requestedDays) && a.requestedDays.length>0 && a.requestedDays.length<=31);
    for(const [i,d] of a.requestedDays.entries()) {
      keys(d,['date',...fields,'status',...(broad?['fromUtc','untilUtc']:[])]);require(day(d.date) && (i===0 || a.requestedDays[i-1].date<d.date));
      for(const k of fields) { require(Number.isSafeInteger(d[k]) && d[k]>=0);sums[k]+=d[k]; }
      require(d.windowsRequested>0 && d.windowsComplete<=d.windowsQueried && d.windowsQueried<=d.windowsRequested &&
        d.receiptsVerified<=d.candidatesDiscovered && d.receiptsPending===d.candidatesDiscovered-d.receiptsVerified);
      require(d.windowsQueried>0 || d.candidatesDiscovered===0);
      if(!composed) require(d.receiptsPending>=d.windowsQueried-d.windowsComplete);
      if(d.windowsComplete===d.windowsQueried) require(d.receiptsPending===0);
      if(d.windowsComplete===d.windowsRequested) require(d.receiptsPending===0);
      const status=d.windowsComplete===d.windowsRequested?'complete':d.windowsQueried===0?'pending':'partial';
      if (broad) {
        const begin=Date.parse(d.fromUtc), end=Date.parse(d.untilUtc), midnight=Date.parse(d.date);
        require(status==='complete' && time(d.fromUtc) && time(d.untilUtc) &&
          [d.fromUtc,d.untilUtc].every(t=>t.endsWith(':00:00Z')) &&
          begin>=midnight && begin<end && end<=midnight+86400000 && end<=Date.parse(a.updatedAt) &&
          (i===0 || a.requestedDays[i-1].untilUtc===d.fromUtc) &&
          d.status===(end-begin===86400000?'complete':'provisional'));
      } else require(d.status===status);
      dayMap.set(d.date,d);
    }
    keys(a.totals,fields);
    for(const k of fields) require(Number.isSafeInteger(a.totals[k]) && a.totals[k]===sums[k]);
    if(composed){
      require(Array.isArray(a.campaigns) && a.campaigns.length>=1 && a.campaigns.length<=8);
      require(new Set(a.campaigns.map(c=>c.manifestSha256)).size===a.campaigns.length);
      for(const c of a.campaigns){require(c.schemaVersion===1);validateAcquisition(c);}
      require(Date.parse(a.updatedAt)===Math.max(...a.campaigns.map(c=>Date.parse(c.updatedAt))));
      for(const k of ['tokenCount','fingerprintCount'])require(a[k]>=Math.max(...a.campaigns.map(c=>c[k])) && a[k]<=a.campaigns.reduce((n,c)=>n+c[k],0));
      const dates=new Set(a.campaigns.flatMap(c=>c.requestedDays.map(d=>d.date)));require(dates.size===dayMap.size && [...dates].every(d=>dayMap.has(d)));
      for(const d of a.requestedDays){
        const parts=a.campaigns.flatMap(c=>c.requestedDays.filter(r=>r.date===d.date));
        for(const k of fields.slice(0,3))require(d[k]===parts.reduce((n,r)=>n+r[k],0));
        for(const k of ['candidatesDiscovered','receiptsVerified'])require(d[k]>=Math.max(...parts.map(r=>r[k])) && d[k]<=parts.reduce((n,r)=>n+r[k],0));
      }
    }
    return dayMap;
    };
    for(const [day,row]of validateAcquisition(acquisition))acquisitionDays.set(day,row);
    require(acquisitionDays.has(data.coverage.start) && acquisitionDays.has(data.coverage.end));
  }
  require(day(data.coverage.start) && day(data.coverage.end) && data.coverage.completeForDays === false);
  for (const key of ['acquiredFrom','acquiredThrough']) {
    require(data.coverage[key] === null || time(data.coverage[key]));
    if(attributed && data.coverage[key]!==null) require(Date.parse(data.coverage[key])<=Date.now() && Date.parse(data.coverage[key])<=Date.parse(data.generatedAt));
  }
  if(attributed && data.coverage.acquiredFrom!==null && data.coverage.acquiredThrough!==null)
    require(Date.parse(data.coverage.acquiredFrom)<=Date.parse(data.coverage.acquiredThrough));
  require(Array.isArray(data.tokens) && data.tokens.length > 0);
  if(acquisition) require(data.tokens.length-(modern?1:0)<=acquisition.tokenCount);
  const tokenIds = new Set();
  for (const token of data.tokens) {
    keys(token, ['id','symbol','decimals', ...(modern?['usdPeg','usdBasis']:[])]);
    require(typeof token.id === 'string' && (modern && token.id==='all' || /^token-[1-9]\d*$/.test(token.id)) && !tokenIds.has(token.id));
    require(token.symbol === null || (typeof token.symbol === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(token.symbol)));
    require(token.decimals === null || (Number.isInteger(token.decimals) && token.decimals >= 0 && token.decimals <= 255));
    if(modern) {
      require(token.usdPeg===null || token.usdPeg==='1');
      require(token.usdPeg===null?token.usdBasis===null:['stablecoin-peg','credit-face-value'].includes(token.usdBasis));
      if(token.usdPeg==='1') require(token.decimals!==null);
      if(token.id==='all') require(token.symbol==='USD' && token.decimals!==null && token.usdPeg===null);
    }
    tokenIds.add(token.id);
  }
  require(Array.isArray(data.windows) && data.windows.length > 0 && data.windows.length <= 1500);
  if(modern) {
    require(data.tokens.length>1 && data.tokens[0].id==='all');
    require(data.tokens[0].decimals===Math.max(...data.tokens.filter(t=>t.usdPeg==='1').map(t=>t.decimals), ...(data.tokens.some(t=>t.usdPeg==='1')?[]:[6])));
  }
  let seriesRows=0;
  const windowIds = new Set();
  for (const window of data.windows) {
    keys(window, ['id','start','end','label','cells']);
    require(day(window.start) && day(window.end) && window.start <= window.end && !windowIds.has(window.id));
    const cadence = ['day','week','month'].find(c => window.id === `${c}:${window.start}`);
    require(window.id === 'all' || cadence);
    require(window.label === (window.id === 'all' ? 'All observed dates' :
      `${cadence[0].toUpperCase()}${cadence.slice(1)}: ${window.start} through ${window.end}`));
    windowIds.add(window.id);
    require(Array.isArray(window.cells) && window.cells.length === tokenIds.size);
    const cellTokens = new Set();
    for (const cell of window.cells) {
      keys(cell, ['token', ...metrics, 'series', ...(attributed?['serviceBreakdown']:[])]); totals(cell);
      if(attributed) breakdown(cell,destinations);
      require(tokenIds.has(cell.token) && !cellTokens.has(cell.token)); cellTokens.add(cell.token);
      keys(cell.series, [...(modern?['minute','hour']:[]),'day','week','month']);
      for (const [cadence,rows] of Object.entries(cell.series)) {
        const intraday=['minute','hour'].includes(cadence);
        const span=(Date.parse(window.end)-Date.parse(window.start))/86400000+1;
        if(modern && intraday && rows===null) continue;
        require(Array.isArray(rows));
        if(intraday) require(span<(cadence==='minute'?31:366));
        seriesRows+=rows.length;require(seriesRows<=150000);
        for (const row of rows) {
          keys(row, ['period', ...metrics, ...(attributed?['serviceBreakdown']:[])]);
          require(intraday ? typeof row.period==='string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/.test(row.period) &&
            time(row.period) && new Date(row.period).toISOString().replace('.000Z','Z')===row.period && (cadence!=='hour' || row.period.slice(14,16)==='00') : day(row.period));
          totals(row);if(attributed) breakdown(row,destinations && cadence==='day');
          if (broad && intraday) {
            const coverage=acquisitionDays.get(row.period.slice(0,10));
            require(coverage && row.period>=coverage.fromUtc && row.period<coverage.untilUtc);
          }
          if(acquisition && cadence==='day') {
            require(acquisitionDays.has(row.period) && row.transactions<=acquisitionDays.get(row.period).receiptsVerified);
          }
        }
        if(attributed || modern) {
          for(let i=0;i<rows.length;i++) {
            const row=rows[i],start=new Date(intraday?row.period:row.period+'T00:00:00Z'),end=new Date(start);
            require(row.movements>0 && (i===0 || rows[i-1].period<row.period));
            if(cadence==='week') { require(start.getUTCDay()===1);end.setUTCDate(end.getUTCDate()+6); }
            if(cadence==='month') { require(start.getUTCDate()===1);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0); }
            require(row.period.slice(0,10)<=window.end && end.toISOString().slice(0,10)>=window.start);
          }
          const distinctBounds=(whole,parts)=>{
            for(const key of counts.slice(1)) {
              require(parts.every(p=>p[key]<=whole[key]));
              require(BigInt(whole[key])<=parts.reduce((n,p)=>n+BigInt(p[key]),0n));
            }
          };
          distinctBounds(cell,rows);
          require(rows.reduce((n,r)=>n+BigInt(r.amountAtomic),0n)===BigInt(cell.amountAtomic));
          require(rows.reduce((n,r)=>n+r.movements,0)===cell.movements);
          if(modern) for(const key of ['valuedMovements','unvaluedMovements']) require(rows.reduce((n,r)=>n+r[key],0)===cell[key]);
          for(const group of cell.serviceBreakdown || []) {
            const parts=rows.flatMap(r=>r.serviceBreakdown.filter(g=>g.service===group.service));
            distinctBounds(group,parts);
            if(destinations && cadence==='day') destinationConservation(group,parts);
            require(parts.reduce((n,g)=>n+BigInt(g.amountAtomic),0n)===BigInt(group.amountAtomic));
            require(parts.reduce((n,g)=>n+g.movements,0)===group.movements);
          }
          if(attributed) require(rows.every(r=>r.serviceBreakdown.every(g=>cell.serviceBreakdown.some(c=>c.service===g.service))));
        }
      }
    }
    if(modern) {
      const all=window.cells.find(c=>c.token==='all'),native=window.cells.filter(c=>c.token!=='all');
      const allDecimals=data.tokens[0].decimals;
      const checkUnion=(whole,parts)=>{
        require(whole.movements===parts.reduce((n,r)=>n+r.movements,0));
        for(const key of counts.slice(1)) require(parts.every(p=>p[key]<=whole[key]) && whole[key]<=parts.reduce((n,p)=>n+p[key],0));
        for(const key of ['valuedMovements','unvaluedMovements']) require(whole[key]===parts.reduce((n,p)=>n+p[key],0));
        const amount=parts.reduce((n,p)=>{
          const t=data.tokens.find(t=>t.id===p.token);
          require(t.usdPeg==='1'?p.unvaluedMovements===0:p.valuedMovements===0);
          return n+(t.usdPeg==='1'?BigInt(p.amountAtomic)*10n**BigInt(allDecimals-t.decimals):0n);
        },0n);
        require(BigInt(whole.amountAtomic)===amount);
      };
      const checkServices=(whole,parts)=>{
        if(!attributed) return;
        const identities=new Set(parts.flatMap(p=>p.serviceBreakdown.map(g=>g.service)));
        require(identities.size===whole.serviceBreakdown.length && whole.serviceBreakdown.every(g=>identities.has(g.service)));
        for(const group of whole.serviceBreakdown) {
          const matches=parts.flatMap(p=>p.serviceBreakdown.filter(g=>g.service===group.service).map(g=>({...g,token:p.token})));
          checkUnion(group,matches);
          if(destinations && group.destinations) {
            const identities=new Set(matches.flatMap(g=>g.destinations.map(destinationKey)));
            require(identities.size===group.destinations.length && group.destinations.every(d=>identities.has(destinationKey(d))));
            for(const d of group.destinations) checkUnion(d,matches.flatMap(g=>g.destinations.filter(r=>destinationKey(r)===destinationKey(d)).map(r=>({...r,token:g.token}))));
          }
        }
      };
      checkUnion(all,native);checkServices(all,native);
      for(const cadence of Object.keys(all.series)) {
        const allRows=all.series[cadence];
        if(allRows===null) {require(native.some(c=>c.series[cadence]===null));continue;}
        require(native.every(c=>c.series[cadence]!==null));
        const periods=new Set(native.flatMap(c=>c.series[cadence].map(r=>r.period)));
        require(periods.size===allRows.length && allRows.every(r=>periods.has(r.period)));
        for(const row of allRows) {
          const parts=native.flatMap(c=>c.series[cadence].filter(r=>r.period===row.period).map(r=>({...r,token:c.token})));
          checkUnion(row,parts);checkServices(row,parts);
        }
      }
    }
  }
  const manifest = Object.fromEntries(Object.entries(bundle.files).map(([path, file]) => [path, {hash:file.hash, size:file.size}]));
  if(graph) validateGraph(data);
  const session = await request({method:'POST', path:`/accounts/${accountId}/workers/scripts/${script}/assets-upload-session`, body:{manifest}});
  const upload = session.result;
  let completion = upload.buckets.length ? null : upload.jwt;
  for (const bucket of upload.buckets) {
    const form = new FormData();
    for (const hash of bucket) {
      const file = Object.values(bundle.files).find(f => f.hash === hash);
      if (!file) throw new Error('Unrecognized requested asset');
      form.append(hash, new Blob([file.base64], {type:file.type}), hash);
    }
    const response = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/assets/upload?base64=true`, {
      method:'POST', headers:{Authorization:`Bearer ${upload.jwt}`}, body:form,
    });
    if (!response.ok) throw new Error(`Asset upload failed (${response.status})`);
    const result = await response.json();
    if (!result.success) throw new Error('Asset upload rejected');
    if (result.result?.jwt) completion = result.result.jwt;
  }
  if (!completion) throw new Error('Incomplete asset upload');
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({
    compatibility_date:'2026-12-08',
    assets:{jwt:completion, config:{_headers:bundle.headers, html_handling:'auto-trailing-slash', not_found_handling:'404-page'}},
  })], {type:'application/json'}));
  const deployed = await request({method:'PUT', path:`/accounts/${accountId}/workers/scripts/${script}`, body:form});
  await request({method:'POST', path:`/accounts/${accountId}/workers/scripts/${script}/subdomain`, body:{enabled:true, previews_enabled:false}});
  return {success:deployed.success, script, hasAssets:deployed.result?.has_assets, deploymentId:deployed.result?.deployment_id};
}
