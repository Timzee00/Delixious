import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function createNetlifyRedirectRules(apiOrigin) {
  let url;
  try {
    url = new URL(apiOrigin);
  } catch {
    throw new Error('DELIXIOUS_API_ORIGIN must be an HTTPS origin.');
  }

  if (url.protocol !== 'https:' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('DELIXIOUS_API_ORIGIN must be an HTTPS origin.');
  }

  return `/api/* ${url.origin}/api/:splat 200!\n/* /index.html 200\n`;
}

export function writeNetlifyRedirects(apiOrigin = process.env.DELIXIOUS_API_ORIGIN) {
  if (!apiOrigin) {
    throw new Error('DELIXIOUS_API_ORIGIN is required for Netlify builds.');
  }
  const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
  const redirectsPath = path.resolve(scriptDirectory, '../frontend/dist/_redirects');
  fs.mkdirSync(path.dirname(redirectsPath), { recursive: true });
  fs.writeFileSync(redirectsPath, createNetlifyRedirectRules(apiOrigin), 'utf8');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeNetlifyRedirects();
}
