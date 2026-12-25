import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
// Binary images are committed as base64 text (connector is UTF-8 only) in
// assets-src/ and decoded into public/ at build time, so deploys never
// ship the .b64 duplicates.
const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '../assets-src');
const dest = path.resolve(here, '../public/images');
function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith('.b64')) {
      const out = path.join(dest, path.relative(src, p).slice(0, -4));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'base64'));
      console.log('decoded', path.relative(dest, out));
    }
  }
}
if (fs.existsSync(src)) walk(src);
