import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.js';
import { observe } from '../public/weather.js';
test('weather converts interval totals and rejects stale or malformed feeds', async () => {
  const now = 1800000000000;
  const feed = (overrides = {}) => async () => Response.json({
    current: {
      time: now / 1000,
      interval: 900,
      precipitation: 2,
      temperature_2m: 24,
      ...overrides
    }
  });
  assert.deepEqual(await observe(feed(), now), {
    time: now,
    value: 8,
    temp: 24
  });
  for (const bad of [{
    time: 0
  }, {
    precipitation: -1
  }, {
    interval: 0
  }, {
    temperature_2m: null
  }]) await assert.rejects(observe(feed(bad), now));
  await assert.rejects(observe(async () => new Response('', {
    status: 503
  }), now));
});
test('HTTP handler serves browser modules with MIME types, security headers and no private files', async () => {
  const server = await createServer();
  const get = (url, {
    method = 'GET'
  } = {}) => new Promise(resolve => {
    let status, headers;
    server.emit('request', {
      url,
      method
    }, {
      writeHead(code, values) {
        status = code;
        headers = values;
      },
      end(body) {
        resolve(new Response(body, {
          status,
          headers
        }));
      }
    });
  });
  const home = await get('/?demo=true');
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  const html = await home.text();
  for (const tag of ['<main', '<nav', '<dialog', 'aria-live', 'Skip to operations']) assert.ok(html.includes(tag));
  for (const path of ['app', 'map', 'network', 'engine', 'icons', 'assistant', 'weather']) {
    const r = await get('/' + path + '.js');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /javascript/);
  }
  for (const path of ['/style.css', '/mark.svg']) assert.equal((await get(path, {
    method: 'HEAD'
  })).status, 200);
  for (const path of ['/server.js', '/.env', '/.git/config', '/package.json', '/%2e%2e%2fserver.js', '/missing']) assert.equal((await get(path)).status, 404);
  assert.equal((await get('/', {
    method: 'POST'
  })).status, 405);
});
