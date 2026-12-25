import fs from 'fs';import path from 'path';import {fileURLToPath} from 'url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public/images');
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(p.endsWith('.jpg.b64')){const out=p.slice(0,-4);fs.writeFileSync(out,Buffer.from(fs.readFileSync(p,'utf8').trim(),'base64'));console.log('decoded',path.relative(root,out))}}}
if(fs.existsSync(root))walk(root);
