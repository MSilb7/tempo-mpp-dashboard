// The only dynamic route is the accepted public aggregate. Request paths never become storage keys.
const headers={
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
  'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
  'Referrer-Policy':'no-referrer',"Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"
};
export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url);
    if(url.pathname!=='/public-data.json')return env.ASSETS.fetch(request);
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers});
    const cacheKey=new Request(url.origin+'/public-data.json');
    const cache=globalThis.caches?.default;
    let response=await cache?.match(cacheKey);
    if(!response){
      const pointer=await env.ARCHIVE.get('current.json');
      const key=pointer&&(await pointer.json()).key;
      if(!/^releases\/[0-9a-f]{64}\.gz$/.test(key))return new Response(null,{status:503,headers});
      const obj=await env.ARCHIVE.get(key);
      if(!obj)return new Response(null,{status:503,headers});
      response=new Response(obj.body.pipeThrough(new DecompressionStream('gzip')),
        {headers:{...headers,'Cache-Control':'public,max-age=60'}});
      if(cache)ctx.waitUntil(cache.put(cacheKey,response.clone()));
    }
    return new Response(request.method==='HEAD'?null:response.body,{headers});
  }
};
