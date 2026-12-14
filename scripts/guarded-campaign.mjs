// Explicit local opt-in. No implicit migration, authority reset or cloud lease.
import {readFile,lstat,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {initializeCampaignAuthority,runGuardedCampaign} from '../lib/campaign-authority.mjs';
import {campaignSearch} from '../lib/memo-campaign.mjs';
import {createMemoRpc,privateAcquisitionDirectory} from '../lib/memo-discover.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
try {
  const [command,configPath,authorityArg,campaignArg,flag,...extra]=process.argv.slice(2);
  if(!configPath || !authorityArg ||
    (extra.length && !(command==='run' && extra.length===2 && extra[0]==='--search-scope')) ||
    !(command==='init' && !campaignArg && !flag || command==='run' && campaignArg && flag==='--new-batch'))
    throw new Error('Usage: guarded-campaign.mjs init config.json .local/authority | run config.json .local/authority .local/campaign --new-batch [--search-scope broad|targeted]');
  const config=JSON.parse(await readFile(configPath,'utf8'));
  const expectedScope = command === 'run' ? extra[1] ?? 'broad' : undefined;
  const search = campaignSearch(config, expectedScope);
  // Validate the output boundary without creating the new authority itself.
  const authority=resolve(authorityArg);
  const relative=authority.slice(resolve(root,'.local').length+1);
  if(!authority.startsWith(resolve(root,'.local')+'/') || !relative || relative.split('/').includes('..')) throw new Error('Authority must be inside ignored .local');
  const base=resolve(root,'.local');
  try {if((await lstat(base)).isSymbolicLink()) throw new Error('Local root cannot be a symlink');}
  catch(e) {if(e.code!=='ENOENT') throw e;}
  await mkdir(base,{recursive:true,mode:0o700});
  if(dirname(authority)!==base) await privateAcquisitionDirectory(root,dirname(authority));
  if(command==='init') console.log(JSON.stringify(await initializeCampaignAuthority(config,authority)));
  else {
    const home=await privateAcquisitionDirectory(root,campaignArg);
    const state=await runGuardedCampaign(config,home,authority,createMemoRpc(config.endpoint),{newBatch:true,expectedScope});
    console.log(JSON.stringify({...search,status:state.status,counters:state.counters,snapshots:state.snapshots.length,servingValid:state.servingValid,chainCompletenessVerified:false}));
  }
} catch {console.error('Guarded campaign stopped; inspect local scope, continuity and ownership before retry.');process.exitCode=1;}
