// Emit a read-only Cloudflare connector call. Aggregate unrelated buckets before returning.
const account=process.argv[2];
if(!/^[a-f0-9]{32}$/.test(account))throw Error('Expected account ID');
console.log(`async()=>{
 const project='tempo-usage-hourly-v1';
 const since=new Date(Date.now()-6*3600000).toISOString().slice(0,19)+'Z';
 const query='query {viewer {accounts(filter:{accountTag:"${account}"}) {r2StorageAdaptiveGroups(limit:1000,filter:{datetime_geq:"'+since+'"}) {dimensions {bucketName} max {payloadSize metadataSize objectCount}}}}}';
 const result=await cloudflare.request({method:'POST',path:'/graphql',body:{query}});
 const groups=result.data?.viewer?.accounts?.[0]?.r2StorageAdaptiveGroups;
 if(!groups?.length||groups.length===1000)throw Error('Storage sample unavailable or truncated');
 const total=groups.reduce((n,g)=>n+g.max.payloadSize+g.max.metadataSize,0);
 const own=groups.find(g=>g.dimensions.bucketName===project)?.max;
 if(!own)throw Error('Missing activity for archive bucket');
 const bytes=own.payloadSize+own.metadataSize;
 const raw=await cloudflare.request({method:'GET',path:'/accounts/${account}/r2/buckets/'+project+'/objects/control.json'});
 const state=typeof raw==='string'?JSON.parse(raw):raw;
 const room=Math.min(7000000000-bytes,9000000000-total,5000000000-state.spent);
 const lag=Math.round((Date.now()-state.publicEnd)/60000);
 if(!Number.isFinite(room)||!Number.isFinite(lag))throw Error('Missing checkpoint measurements');
 return {sampleSince:since,reportingBuckets:groups.length,accountPeakSum:total,projectBytes:bytes,liveReservation:state.spent,
    additionalLiveBytes:Math.max(0,room),reviewStorage:bytes>=4900000000||total>=8000000000||state.spent>=3500000000,
    stopGrowth:room<=12582912,minutesSinceCoverage:lag,late:lag>120,hold:Boolean(state.stop),
    lastRunFailed:Boolean(state.error),coolingDown:state.pace.resumeAt>Date.now(),busy:state.busy>Date.now(),
    nextHour:new Date(state.next).toISOString(),pendingReview:state.last?.review??null};
}`);
