// Generate the scheduled Worker from the same decoder, verifier, and aggregate allowlist.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const source=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
function part(file,begin,end){
  const text=source(file),a=text.indexOf(begin),b=end?text.indexOf(end,a+1):text.length;
  if(a<0||b<=a)throw Error('Missing shared implementation in '+file);
  return text.slice(a,b);
}
export function build(policy,start){
  if(!Number.isSafeInteger(start)||start%3600000||start<1)throw Error('Expected UTC hour');
  const shared=[
    source('lib/tempo.mjs'),part('lib/ingest.mjs','export function validateSelection','// Only these methods'),
    part('lib/ingest.mjs','export async function ingest'),
    part('lib/memo-discover.mjs','const q =','export function createMemoRpc'),
    part('lib/memo-discover.mjs','export async function discoverMemoWindow','const stable ='),
    part('lib/free-rpc.mjs','export const endpoint','export function freeRpc'),
    source('deploy/graph-contract.mjs'),
    'function validate(data){'+part('deploy/cloudflare-static.mjs','const fail =','const publicBytes =')+
      part('deploy/cloudflare-static.mjs','const broad =','const manifest =')+'validateGraph(data);}',
    source('edge/history.mjs'),source('edge/project.mjs'),source('edge/hourly.mjs')
  ].join('\n').replace(/^import .*;$/gm,'');
  return shared.replace(/^export /gm,'')+'\nconst policy='+JSON.stringify(policy)+';\nexport default {async scheduled(event,env,ctx){event.noRetry?.();await tick(env.ARCHIVE,policy,validate,'+start+');}};\n';
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const policy=JSON.parse(readFileSync(process.argv[2]));
  process.stdout.write(build(policy,Date.parse(process.argv[3])));
}
