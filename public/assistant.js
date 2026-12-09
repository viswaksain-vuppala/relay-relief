import { goods, units, depots, sites, levels, name, blocked, roads } from './network.js';
import { apply, eta, remaining, itinerary, order, status, clock } from './engine.js';

// Small supervised multinomial Naive Bayes intent model. The model chooses
// a read-only query. All quantities and predictions come from the planner.
const corpus = {
  weather: 'weather rain rainfall storm flood conditions forecast heavy showers millimetres',
  roads: 'roads closure blocked closed unsafe crossings hazards blocked roads open bridges',
  impact: 'what if close musi bridge simulate impact detour reroute bridge fails',
  stock: 'stock inventory remaining supplies depot available food water medical blankets shortage supply',
  fleet: 'fleet trucks vehicles locations location available truck drivers capacity idle position',
  urgent: 'priority critical urgent help waiting pending unmet needs shortage requests attention delayed stuck',
  route: 'delivery deliveries routes route eta arrival arrive when where going destination cargo shipment tracking',
  summary: 'summary brief situation overview progress status report update happening operations shift handover'
};
const tokens = t => t.toLowerCase().match(/[a-z]+/g) ?? [];
const classes = Object.entries(corpus).map(([id, t]) => [id, tokens(t)]);
const vocabulary = new Set(classes.flatMap(([, words]) => words));
export function intent(text) {
  const words = tokens(text).filter(w => vocabulary.has(w));
  if (!words.length) return null;
  return classes.map(([id, training]) => [id, words.reduce((p, w) => p + Math.log((1 + training.filter(t => t === w).length) / (training.length + vocabulary.size)), 0)]).sort((a, b) => b[1] - a[1])[0][0];
}
export function brief(s) {
  const sum = f => s.orders.reduce((n, o) => n + f(o), 0);
  return sum(o => o.done) + ' of ' + sum(o => o.qty) + ' units delivered. ' + sum(o => o.sent) + ' assigned and ' + sum(remaining) + ' unassigned. ' + s.fleet.filter(v => v.hold).length + ' vehicles on hold. ' + roads.filter(r => blocked(s, r)).length + ' roads closed.';
}
// Project deliveries with the same dispatcher and clock used by the live exercise.
export const outlookCases = Object.freeze({
  current: 'Current conditions',
  bridge: 'Musi Bridge closed',
  rain: 'Heavy rain · 15 mm/h'
});

function changeConditions(copy, scenario) {
  if (!Object.hasOwn(outlookCases, scenario)) throw Error('Unknown outlook scenario');
  if (scenario === 'rain' && copy.rain !== 15) apply(copy, {type: 'rain', value: 15});
  if (scenario === 'bridge' && !blocked(copy, roads[9])) apply(copy, {type: 'road', id: 9});
}

export function outlook(s, scenario = 'current') {
  const copy = structuredClone(s);
  changeConditions(copy, scenario);
  const minutes = Math.min(20, 10080 - s.time);
  if (minutes) apply(copy, {type: 'tick', n: minutes});
  const requests = copy.orders.map((o, index) => ({
    id: o.id, site: o.site, item: o.item,
    arriving: o.done - s.orders[index].done,
    outstanding: o.qty - o.done,
    unassigned: remaining(o)
  }));
  return {
    minutes, until: clock(copy.time), requests,
    arriving: requests.reduce((total, row) => total + row.arriving, 0),
    outstanding: requests.reduce((total, row) => total + row.outstanding, 0),
    unassigned: requests.reduce((total, row) => total + row.unassigned, 0)
  };
}

function forecastText(s, scenario) {
  const projection = outlook(s, scenario);
  const rows = projection.requests.filter(row => row.arriving || row.outstanding);
  return outlookCases[scenario] + ' through ' + projection.until + ' IST. ' +
    projection.arriving + ' units expected to arrive, ' + projection.outstanding + ' still due.' +
    rows.map(row => '\n' + row.id + ' · ' + name(row.site) + ' · ' + row.arriving + ' ' +
      units[row.item] + ' arriving, ' + row.unassigned + ' unassigned.').join('');
}

function bridgeImpact(s) {
  if (blocked(s, roads[9])) return 'Musi Bridge is already closed. Open Roads for current conditions.';
  const copy = structuredClone(s);
  changeConditions(copy, 'bridge');
  const changes = [];
  for (const vehicle of s.fleet.filter(v => v.job)) {
    const next = copy.fleet.find(v => v.id === vehicle.id);
    const before = eta(s, vehicle);
    const after = eta(copy, next);
    if (before === after && itinerary(s, vehicle) === itinerary(copy, next)) continue;
    const time = n => n === null ? 'ETA unavailable' : n + ' min';
    changes.push(vehicle.id + ' · ' + time(before) + ' → ' + time(after) + '. ' + itinerary(copy, next));
  }
  return ['Preview only. Closing Musi Bridge affects ' + changes.length + ' active routes.', ...changes].join('\n');
}
// Separate requests needing intervention from critical loads already moving.
function attentionReport(s) {
  const queue = [];
  for (const o of s.orders) {
    if (o.done === o.qty) continue;
    const unassigned = remaining(o);
    const trucks = s.fleet.filter(v => v.job === o.id);
    const delayed = trucks.filter(v => eta(s, v) === null);
    const needsAction = unassigned > 0 || delayed.length > 0;
    if (!needsAction && o.priority !== 'Critical') continue;

    const notes = [];
    if (delayed.length) {
      notes.push('Review Roads for ' + delayed.map(v => v.id).join(', ') +
        '. The assigned cargo has no delivery ETA.');
    }
    if (unassigned) {
      const compatible = o.cold ? ['north'] : depots;
      const available = compatible.reduce((sum, depot) => sum + s.stock[depot][goods.indexOf(o.item)], 0);
      const shortage = Math.max(0, unassigned - available);
      notes.push(unassigned + ' ' + units[o.item] + ' unassigned. ' + o.reason);
      if (shortage) {
        const supply = o.cold ? 'refrigerated ' + units[o.item] : units[o.item];
        const location = o.cold ? ' at ' + name('north') : '';
        const freeStock = o.cold ? 'Secunderabad currently has free' : 'the hubs currently have free';
        notes.push('This request alone needs ' + shortage + ' more ' + supply +
          ' than ' + freeStock + '. Open Resources → Restock' + location + '.');
      }
    }
    if (!needsAction) {
      const next = Math.min(...trucks.map(v => eta(s, v)));
      notes.push('Track the assigned load. Next arrival in ' + next + ' exercise minutes.');
    }
    queue.push({o, needsAction, notes});
  }
  queue.sort((a, b) => Number(b.needsAction) - Number(a.needsAction) ||
    levels.indexOf(a.o.priority) - levels.indexOf(b.o.priority) || a.o.at - b.o.at);
  if (!queue.length) return 'No critical, held or unassigned demand.';
  return queue.map(({o, needsAction, notes}, i) =>
    (i === 0 ? (needsAction ? 'Review first' : 'Monitor first') + ' · ' : '') +
    o.id + ' · ' + name(o.site) + ' · ' + o.priority + '. ' + notes.join(' ')
  ).join('\n');
}
export function ask(s, text) {
  const q = text.trim().toLowerCase(),
    id = q.match(/\b(rq|r)[ -]?(\d+)\b/);
  const active = s.fleet.filter(v => v.job);
  const describe = v => v.id + ' · ' + (v.job ? itinerary(s, v) + ' · ' + v.qty + ' ' + units[order(s, v).item] + ' · ' + (eta(s, v) === null ? 'No delivery ETA' : eta(s, v) + ' min to delivery') : name(v.node) + (v.online ? ' · available' : ' · off duty'));
  if (id) {
    const key = id[1].toUpperCase() + '-' + id[2].padStart(2, '0');
    const v = s.fleet.find(v => v.id === key),
      o = s.orders.find(o => o.id === key);
    if (v) return describe(v);
    if (o) return [name(o.site) + ' · ' + status(o) + ' · ' + o.done + '/' + o.qty + ' ' + units[o.item] + ' received. ' + o.reason, ...active.filter(v => v.job === key).map(describe)].join('\n');
    return 'No record for ' + key + '. Try R-01 or RQ-101.';
  }
  if (/what if|simulate|preview|bridge fails/.test(q)) {
    if (/\bmusi bridge\b/.test(q) && /clos|fail|shut|block/.test(q) && !/reopen|open|doesn.t|not|never/.test(q)) return bridgeImpact(s);
    if (/^(?:what if (?:heavy rain starts|rain(?:fall)? (?:reaches|is) 15\s*mm(?:\/h)?)|(?:simulate|preview) heavy rain)[?.!]*$/.test(q)) return forecastText(s, 'rain');
    return 'Which change should I model? Try “What if Musi Bridge closes?” or “What if heavy rain starts?”';
  }
  if (/next (?:20|twenty) min|delivery outlook/.test(q)) return forecastText(s, 'current');
  const site = sites.find(id => q.includes(name(id).split(' ')[0].toLowerCase()));
  if (site) return s.orders.filter(o => o.site === site).map(o => o.id + ' · ' + status(o) + ' · ' + o.done + '/' + o.qty + ' ' + units[o.item] + ' delivered. ' + o.reason).join('\n') || 'No requests at this site.';
  switch (intent(q)) {
    case 'impact':
      return 'For a closure preview, ask “What if Musi Bridge closes?”';
    case 'weather':
      return 'Exercise rainfall is ' + s.rain + ' mm/h. The Kachiguda crossing closes at 6 and Musi Bridge at 12 mm/h. These are fictional thresholds.';
    case 'roads':
      return roads.filter(r => blocked(s, r)).map(r => r.label + ' · ' + (s.closed.includes(r.id) ? 'manual closure' : 'rain threshold')).join('\n') || 'All modelled roads are open.';
    case 'stock':
      return depots.map(p => name(p) + ' · ' + goods.map((g, i) => s.stock[p][i] + ' ' + units[g]).join(', ')).join('\n');
    case 'fleet':
      return s.fleet.map(describe).join('\n');
    case 'route':
      return active.map(describe).join('\n') || 'No active deliveries.';
    case 'urgent':
      return attentionReport(s);
    case 'summary':
      return brief(s);
    default:
      return 'I can check stock, routes, weather, urgent requests or a vehicle ID. Try “What if Musi Bridge closes?” I cannot change dispatches from chat.';
  }
}
