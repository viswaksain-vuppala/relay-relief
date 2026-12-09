import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, initial, replay, remaining, eta, status, clock } from '../public/engine.js';
import { roads, nodes, depots, goods, stock, blocked, route, duration } from '../public/network.js';
import { ask, intent, outlook } from '../public/assistant.js';
import { map } from '../public/map.js';
const tick = (s, n) => apply(s, {
  type: 'tick',
  n
});
const close = (s, id) => apply(s, {
  type: 'road',
  id
});
const rain = (s, value) => apply(s, {
  type: 'rain',
  value
});
const request = (s, qty, priority = 'High') => apply(s, {
  type: 'request',
  site: 'clinic',
  item: 'Medical',
  qty,
  priority
});
const restock = (s, qty) => apply(s, {
  type: 'restock',
  site: 'north',
  item: 'Medical',
  qty
});
function conserve(s, added = 0) {
  for (const o of s.orders) {
    assert.ok(remaining(o) >= 0 && o.done >= 0);
    assert.equal(o.sent, s.fleet.filter(v => v.job === o.id).reduce((n, v) => n + v.qty, 0));
  }
  goods.forEach((item, i) => {
    const supply = depots.reduce((n, p) => n + stock[p][i], 0) + (item === 'Medical' ? added : 0);
    const left = depots.reduce((n, p) => n + s.stock[p][i], 0);
    const allocated = s.orders.filter(o => o.item === item).reduce((n, o) => n + o.sent + o.done, 0);
    assert.equal(left + allocated, supply);
    for (const p of depots) assert.ok(s.stock[p][i] >= 0);
  });
  for (const v of s.fleet) {
    if (v.job) assert.ok(v.qty > 0 && v.qty <= v.cap);
    assert.ok(v.path.every(id => !blocked(s, roads[id])));
  }
}
test('four initial dispatches use distinct trucks and reserve stock once', () => {
  const s = initial();
  assert.equal(s.fleet.filter(v => v.job).length, 4);
  assert.equal(s.stock.north[2], 80);
  conserve(s);
});
test('preview is side-effect free and matches the actual detour', () => {
  const s = initial(),
    copy = structuredClone(s);
  assert.match(ask(s, 'What if Musi Bridge closes?'), /18 min → 24 min/);
  assert.deepEqual(s, copy);
  close(s, 9);
  assert.equal(eta(s, s.fleet[0]), 24);
  assert.ok(!s.fleet[0].path.includes(9));
  tick(s, 23);
  assert.equal(s.orders[0].done, 0);
  tick(s, 1);
  assert.equal(s.orders[0].done, 80);
  conserve(s);
});
test('rain closures and manual closures are independent', () => {
  const s = initial();
  rain(s, 12);
  assert.ok(blocked(s, roads[9]));
  close(s, 9);
  rain(s, 0);
  assert.ok(blocked(s, roads[9]));
  close(s, 9);
  assert.ok(!blocked(s, roads[9]));
  assert.ok(!blocked(s, roads[18]));
});
test('mid-segment closure charges retreat time and preserves cargo', () => {
  const s = initial(),
    v = s.fleet[0];
  close(s, 4);
  assert.equal(v.back, 5);
  const expected = eta(s, v);
  tick(s, 4);
  assert.equal(v.node, 'north');
  assert.equal(v.back, 1);
  tick(s, expected - 4);
  assert.equal(s.orders[0].done, 80);
  conserve(s);
});
test('isolated clinic holds cargo then resumes on reopening', () => {
  const s = initial(),
    v = s.fleet[0];
  for (const id of [9, 11, 13]) close(s, id);
  assert.equal(route(s, 'north', 'clinic'), null);
  assert.equal(eta(s, v), null);
  tick(s, 50);
  assert.ok(v.hold);
  assert.equal(s.orders[0].done, 0);
  close(s, 11);
  assert.ok(!v.hold);
  tick(s, 80);
  assert.equal(status(s.orders[0]), 'Delivered');
  conserve(s);
});
test('stock shortage splits across depots and clears after restocking', () => {
  const s = initial();
  request(s, 500, 'Critical');
  const o = s.orders.at(-1);
  assert.equal(status(o), 'Partial');
  tick(s, 120);
  assert.equal(o.done, 150);
  assert.match(o.reason, /stock/);
  restock(s, 350);
  tick(s, 120);
  tick(s, 120);
  assert.equal(o.done, 500);
  conserve(s, 350);
});
test('critical demand takes the next free capacity before older standard demand', () => {
  const s = initial();
  tick(s, 50);
  for (const v of s.fleet) apply(s, {
    type: 'fleet',
    id: v.id
  });
  request(s, 20, 'Standard');
  request(s, 20, 'Critical');
  apply(s, {
    type: 'fleet',
    id: 'R-01'
  });
  assert.equal(s.fleet[0].job, s.orders.at(-1).id);
  assert.equal(s.orders.at(-2).sent, 0);
  assert.throws(() => apply(s, {
    type: 'fleet',
    id: 'R-01'
  }));
});
test('replay is deterministic, including multi-day clock and handover', () => {
  const a = [{
    type: 'rain',
    value: 15
  }, {
    type: 'tick',
    n: 40
  }, {
    type: 'road',
    id: 2
  }];
  assert.deepEqual(replay(a), replay(JSON.parse(JSON.stringify(a))));
  assert.equal(clock(840), 'D2 00:00');
  assert.match(ask(replay(a), 'summary'), /350 of 350/);
});
test('reject malformed or unbounded input, invalid site IDs and prototype keys', () => {
  for (const qty of [0, -1, 1.5, 10000, NaN, '1', Infinity]) assert.throws(() => request(initial(), qty));
  for (const a of [{
    type: 'road',
    id: -1
  }, {
    type: 'tick',
    n: 121
  }, {
    type: 'rain',
    value: NaN
  }, {
    type: 'restock',
    site: '__proto__',
    item: 'Water',
    qty: 1
  }, {
    type: 'request',
    site: '<script>',
    qty: 1,
    item: 'Water',
    priority: 'High'
  }, {
    type: 'exec'
  }]) assert.throws(() => replay([a]));
  assert.throws(() => replay(new Array(2501)));
});
test('intent classifier, ID lookup and unknown input use grounded answers', () => {
  const s = initial();
  for (const [q, id] of [['available stock', 'stock'], ['which requests are urgent', 'urgent'], ['which roads are closed', 'roads'], ['where are the trucks', 'fleet'], ['rain forecast', 'weather']]) assert.equal(intent(q), id);
  assert.match(ask(s, 'Track R-01'), /80 medical kits/);
  assert.match(ask(s, 'RQ-101'), /Afzalgunj/);
  assert.match(ask(s, 'unrecognised xyz'), /I can check/);
});
test('all pairs agree with independent Floyd-Warshall under three weather levels', () => {
  const s = initial(),
    ids = Object.keys(nodes);
  for (const mm of [0, 8, 15]) {
    rain(s, mm);
    const d = ids.map(a => ids.map(b => a === b ? 0 : Infinity));
    for (const r of roads.filter(r => !blocked(s, r))) {
      const i = ids.indexOf(r.a),
        j = ids.indexOf(r.b);
      d[i][j] = d[j][i] = duration(s, r);
    }
    for (const k in ids) for (const i in ids) for (const j in ids) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
    for (const i in ids) for (const j in ids) assert.equal(route(s, ids[i], ids[j])?.minutes ?? Infinity, d[i][j]);
  }
});
test('map includes all active vehicles and changes after closure', () => {
  const s = initial(),
    before = map(s);
  assert.equal(before.match(/data-act="vehicle"/g).length, 4);
  close(s, 9);
  assert.notEqual(map(s), before);
  assert.match(map(s), /Musi Bridge closed/);
});
test('400 repeatable disruptions conserve supplies and never assign a blocked path', () => {
  let seed = 547,
    added = 0;
  const rand = n => {
    seed = seed * 16807 % 2147483647;
    return seed % n;
  };
  const s = initial();
  for (let i = 0; i < 400; i++) {
    switch (rand(6)) {
      case 0:
        close(s, rand(roads.length));
        break;
      case 1:
        rain(s, rand(17));
        break;
      case 2:
        request(s, 1 + rand(120));
        break;
      case 3:
        restock(s, 30);
        added += 30;
        break;
      default:
        tick(s, 1 + rand(10));
    }
    conserve(s, added);
  }
});
import { parseReport, example } from '../public/intake.js';
test('English and Telugu reports extract supported facts for human review', () => {
  assert.deepEqual(parseReport(example), {
    site: 'camp',
    item: 'Water',
    qty: 180,
    priority: 'High'
  });
  assert.deepEqual(parseReport('తార్నాక 40 దుప్పట్లు వెంటనే'), {
    site: 'hall',
    item: 'Blankets',
    qty: 40,
    priority: 'High'
  });
});
test('ambiguous reports and invalid quantities require clarification', () => {
  assert.deepEqual(parseReport('camp or clinic, 7 water and 3 meals'), {
    site: '',
    item: '',
    qty: '',
    priority: ''
  });
  for (const text of ['-2 kits', '2.5 meals', '10000 blankets']) assert.equal(parseReport(text).qty, '');
  assert.throws(() => parseReport('x'.repeat(301)));
});

test('20-minute outlook reproduces actual receipts under each scenario and leaves the ledger intact', () => {
  const s = initial();
  const original = structuredClone(s);
  for (const scenario of ['current', 'bridge', 'rain']) {
    const comparison = outlook(s, scenario);
    const actual = structuredClone(s);
    if (scenario === 'bridge') close(actual, 9);
    if (scenario === 'rain') rain(actual, 15);
    tick(actual, 20);
    assert.deepEqual(comparison.requests.map(row => row.arriving), actual.orders.map(o => o.done));
    assert.equal(comparison.unassigned, actual.orders.reduce((total, o) => total + remaining(o), 0));
    assert.equal(comparison.until, clock(actual.time));
  }
  assert.equal(outlook(s).arriving, 350);
  assert.equal(outlook(s, 'bridge').arriving, 270);
  assert.deepEqual(s, original);
  assert.throws(() => outlook(s, 'unknown'));
});

test('outlook respects existing closures, partial receipts and the end of the exercise', () => {
  const s = initial();
  close(s, 9);
  tick(s, 5);
  request(s, 500);
  assert.deepEqual(outlook(s, 'bridge'), outlook(s));
  const result = outlook(s);
  assert.ok(result.unassigned > 0);
  assert.equal(result.requests.find(o => o.id === 'RQ-104').arriving, 0);
  while (s.time < 10080) tick(s, Math.min(120, 10080 - s.time));
  assert.equal(outlook(s).minutes, 0);
  assert.equal(outlook(s).arriving, 0);
});

test('assistant handles specific disruptions and asks for clarification on unsupported ones', () => {
  const s = initial();
  assert.match(ask(s, 'Next 20 minutes'), /350 units expected/);
  assert.match(ask(s, 'What if heavy rain starts?'), /Heavy rain/);
  assert.match(ask(s, 'What if the warehouse closes?'), /Which change/);
  assert.match(ask(s, 'What if Musi Bridge reopens?'), /Which change/);
  assert.match(ask(s, 'What if rainfall reaches 115 mm/h?'), /Which change/);
});

test('urgent briefing ranks shortages before routine monitoring and updates after restocking', () => {
  const s = initial();
  const question = 'Which requests are urgent?';
  assert.match(ask(s, question), /^Monitor first · RQ-101.*18 exercise minutes/);
  request(s, 500, 'Critical');
  const before = structuredClone(s);
  assert.match(ask(s, question), /^Review first · RQ-105.*350 more medical kits/);
  assert.deepEqual(s, before);
  restock(s, 350);
  assert.doesNotMatch(ask(s, question), /350 more medical kits/);
  for (let i = 0; i < 4; i++) tick(s, 120);
  assert.equal(ask(s, question), 'No critical, held or unassigned demand.');
});

test('urgent briefing identifies a stranded vehicle and clears it after the road reopens', () => {
  const s = initial();
  for (const edge of [9, 11, 13]) close(s, edge);
  assert.match(ask(s, 'urgent'), /^Review first · RQ-101.*Review Roads for R-01/);
  close(s, 11);
  assert.match(ask(s, 'urgent'), /^Monitor first · RQ-101/);
});
