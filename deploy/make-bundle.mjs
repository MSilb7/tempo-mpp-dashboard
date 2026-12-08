import {readFileSync} from 'node:fs';
import {resolve, join, extname} from 'node:path';
import {createHash} from 'node:crypto';

const directory = process.argv[2];
if (!directory) throw new Error('Usage: node deploy/make-bundle.mjs .local/public-releases/<release>');
const root = resolve(directory);
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8','.json':'application/json'};
const files = {};
for (const name of ['index.html','app.js','style.css','404.html','robots.txt','public-data.json']) {
  const bytes = readFileSync(join(root,name));
  const base64 = bytes.toString('base64');
  const extension = extname(name);
  files['/'+name] = {base64, size:bytes.length, type:types[extension],
    hash:createHash('sha256').update(base64+extension.slice(1)).digest('hex').slice(0,32)};
}
console.log(JSON.stringify({files,headers:readFileSync(join(root,'_headers'),'utf8')}));
