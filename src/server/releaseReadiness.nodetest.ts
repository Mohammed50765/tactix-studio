import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const packageJson = JSON.parse(read('package.json')) as {
  name: string;
  version: string;
  engines?: { node?: string };
};
const manifest = JSON.parse(read('public/manifest.json')) as {
  name: string;
  short_name: string;
  icons: Array<{ src: string; sizes: string; purpose?: string }>;
};
const appMetadata = JSON.parse(read('metadata.json')) as { name: string };
const html = read('index.html');
const staticHeaders = read('public/_headers');
const serverSource = read('server.ts');

test('release identity is consistently MAYDAN and package metadata is production-labelled', () => {
  assert.equal(packageJson.name, 'maydan-football-studio');
  assert.equal(packageJson.version, '1.0.0');
  assert.match(packageJson.engines?.node ?? '', />=22/);
  assert.match(manifest.name, /^MAYDAN/);
  assert.equal(manifest.short_name, 'MAYDAN');
  assert.match(appMetadata.name, /^MAYDAN/);
  assert.match(html, /<title>MAYDAN\b/);
  assert.match(html, /apple-mobile-web-app-title" content="MAYDAN"/);
  assert.doesNotMatch(html, /TACTIX Studio|react-example/i);
});

test('every installed PWA icon and Apple touch icon referenced by the app exists', () => {
  assert.ok(manifest.icons.length >= 3, 'PWA manifest should provide standard and maskable icons');
  for (const icon of manifest.icons) {
    assert.ok(existsSync(join(root, 'public', icon.src.replace(/^\//, ''))), `Missing PWA icon: ${icon.src}`);
  }
  assert.ok(existsSync(join(root, 'public/apple-touch-icon.png')));
  assert.match(html, /rel="apple-touch-icon" href="\/apple-touch-icon\.png"/);
});

test('static-hosting and Express security policies stay aligned', () => {
  const staticPolicy = staticHeaders.match(/^\s*Permissions-Policy:\s*(.+)$/im)?.[1]?.trim();
  const serverPolicy = serverSource.match(/setHeader\('Permissions-Policy',\s*'([^']+)'\)/)?.[1];
  assert.ok(staticPolicy, 'public/_headers must define Permissions-Policy');
  assert.ok(serverPolicy, 'Express server must define Permissions-Policy');
  assert.equal(staticPolicy, serverPolicy);
  const staticCoop = staticHeaders.match(/^\s*Cross-Origin-Opener-Policy:\s*(.+)$/im)?.[1]?.trim();
  const serverCoop = serverSource.match(/setHeader\('Cross-Origin-Opener-Policy',\s*'([^']+)'\)/)?.[1];
  assert.ok(staticCoop, 'public/_headers must define Cross-Origin-Opener-Policy');
  assert.equal(staticCoop, serverCoop);
  assert.match(serverSource, /app\.use\('\/api',\s*\(_req,\s*res\)\s*=>/);
  assert.match(serverSource, /API\/NOT_FOUND/);
  assert.match(staticHeaders, /X-Content-Type-Options:\s*nosniff/i);
  assert.match(staticHeaders, /Referrer-Policy:\s*strict-origin-when-cross-origin/i);
});
