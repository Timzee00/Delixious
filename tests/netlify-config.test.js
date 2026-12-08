import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getFrontendOrigin } from '../src/config/frontendOrigin.js';
import { createNetlifyRedirectRules } from '../scripts/write-netlify-redirects.mjs';

describe('Netlify frontend routing', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  it('processes the API proxy before the SPA fallback', () => {
    const toml = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');
    expect(toml).toContain('node ../scripts/write-netlify-redirects.mjs');
    expect(toml).not.toContain('delixious-backend.onrender.com');

    const redirects = createNetlifyRedirectRules('https://delixious-platform-staging.onrender.com');
    expect(redirects.indexOf('/api/*')).toBeLessThan(redirects.indexOf('/* /index.html'));
    expect(redirects).toContain('https://delixious-platform-staging.onrender.com/api/:splat 200!');
    expect(redirects).not.toContain('delixious-backend.onrender.com');
  });

  it('does not ship an earlier catch-all _redirects rule', () => {
    const redirects = path.join(root, 'frontend', 'public', '_redirects');
    expect(fs.existsSync(redirects)).toBe(false);
  });

  it('keeps staging on a separate Render service with test-only payments', () => {
    const renderConfig = fs.readFileSync(path.join(root, 'render.staging.yaml'), 'utf8');
    expect(renderConfig).toContain('name: delixious-platform-staging');
    expect(renderConfig).toContain('branch: staging');
    expect(renderConfig).toContain('autoDeployTrigger: off');
    expect(renderConfig).toContain('healthCheckPath: /health/ready');
    expect(renderConfig).toContain('PAYSTACK_EXPECTED_ENVIRONMENT');
    expect(renderConfig).toContain('value: test');
    expect(renderConfig).not.toContain('VITE_API_URL');
    expect(renderConfig).not.toContain('delixious-backend.onrender.com');
  });

  it('rejects non-HTTPS and non-origin API proxy targets', () => {
    expect(() => createNetlifyRedirectRules('http://api.example')).toThrow(/HTTPS origin/);
    expect(() => createNetlifyRedirectRules('https://api.example/path')).toThrow(/HTTPS origin/);
  });
});

describe('frontend origin configuration', () => {
  it('normalizes an HTTPS origin for production CORS and callbacks', () => {
    expect(getFrontendOrigin('https://delixious-staging.netlify.app/', 'production'))
      .toBe('https://delixious-staging.netlify.app');
  });

  it('fails closed on missing production origins, HTTP, or paths', () => {
    expect(() => getFrontendOrigin('', 'production')).toThrow(/required in production/);
    expect(() => getFrontendOrigin('http://staging.example', 'production')).toThrow(/HTTPS/);
    expect(() => getFrontendOrigin('https://staging.example/app', 'production')).toThrow(/only an HTTP\(S\) origin/);
  });
});
