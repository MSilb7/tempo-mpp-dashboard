import {readFileSync} from 'node:fs';
const source=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const project=source('project.mjs');
const end=project.indexOf('const iso=');
if(end<0)throw Error('Missing classification boundary');
const worker=source('cohorts.mjs').replace(/^import .*$/gm,'');
console.log([source('history.mjs'),project.slice(0,end),
  'const registry='+source('../data/token-registry.json')+';',worker].join('\n'));
