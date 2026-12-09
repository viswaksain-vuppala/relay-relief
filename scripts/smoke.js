// Run against a local server or public HTTPS origin. No cookies or credentials.
import assert from 'node:assert/strict';
const base = new URL(process.argv[2] || 'http://127.0.0.1:8080');
assert.ok(base.protocol === 'https:' || base.hostname === '127.0.0.1');
for (const [path, type] of Object.entries({
  '/': 'text/html',
  '/mark.svg': 'image/svg+xml',
  '/style.css': 'text/css',
  ...Object.fromEntries(['app', 'engine', 'network', 'map', 'icons', 'assistant', 'intake', 'weather', 'planning', 'panels'].map(x => ['/' + x + '.js', 'javascript']))
})) {
  const r = await fetch(new URL(path, base), {
    redirect: 'error',
    signal: AbortSignal.timeout(12000)
  });
  assert.equal(r.status, 200, path);
  assert.ok(r.headers.get('content-type')?.includes(type), path);
  assert.match(r.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  const text = await r.text();
  assert.ok(text.length > 80);
  if (path === '/') assert.match(text, /Relay · Relief operations/);
  console.log('OK', path);
}
const health = await fetch(new URL('/api/relay',base),{redirect:'error',signal:AbortSignal.timeout(12000)});
assert.equal(health.status,200);
assert.equal((await health.json()).ok,true);
for (const path of ['/backend/gemini.js','/server.js', '/.env', '/package.json']) {
  const r = await fetch(new URL(path, base), {
    redirect: 'manual',
    signal: AbortSignal.timeout(12000)
  });
  assert.equal(r.status, 404, path);
}
