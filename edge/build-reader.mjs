import {readFileSync} from 'node:fs';
const source=name=>readFileSync(new URL(name,import.meta.url),'utf8');
process.stdout.write((source('history.mjs')+source('reader.mjs')).replace(/^import .*;$/gm,'').replace(/^export function /gm,'function ').replace(/^export async function /gm,'async function '));
