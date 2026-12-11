// Inherited descriptor keeps the Python supervisor's OS lock alive if it dies.
// This is a cooperating-writer capability, not protection against hostile code.
import {readFile,lstat,stat} from 'node:fs/promises';
import {fstatSync} from 'node:fs';
import {resolve,join} from 'node:path';
export async function checkPipelineOwner(directory) {
 const home=resolve(directory),marker=join(home,'.pipeline.json');let binding;
 try {if((await lstat(marker)).isSymbolicLink())throw new Error('Invalid pipeline binding');binding=JSON.parse(await readFile(marker,'utf8'));}
 catch(e){if(e.code==='ENOENT')return;throw e;}
 if(binding.coordinator!==process.env.TEMPO_PIPELINE_HOME)throw new Error('Bound store requires pipeline owner');
 const held=fstatSync(Number(process.env.TEMPO_PIPELINE_FD)),current=await stat(join(binding.coordinator,'writer.lock'));
 const owner=JSON.parse(await readFile(join(binding.coordinator,'owner.json'),'utf8'));
 const spec=JSON.parse(await readFile(join(binding.coordinator,'pipeline.json'),'utf8'));
 if(owner.operation==='restore')throw new Error('Restore owner cannot dispatch acquisition');
 if(!held.isFile()||held.dev!==current.dev||held.ino!==current.ino||owner.token!==process.env.TEMPO_PIPELINE_TOKEN||binding.id!==spec.id||!Object.values(spec.stores).includes(home))throw new Error('Pipeline ownership lost');
}
