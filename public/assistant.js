import { goods, units, depots, sites, name, blocked, roads } from './network.js';
import { apply, eta, remaining, itinerary, order, status } from './engine.js';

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
  if (/what if|simulate|bridge fails/.test(q)) {
    if (blocked(s, roads[9])) return 'Musi Bridge is already closed. Check Routes for current paths.';
    const copy = structuredClone(s);
    apply(copy, {
      type: 'road',
      id: 9
    });
    const changed = active.filter(v => v.path.join() !== copy.fleet.find(t => t.id === v.id).path.join());
    return 'Preview only. Closing Musi Bridge affects ' + changed.length + ' active routes.\n' + changed.map(v => {
      const next = copy.fleet.find(t => t.id === v.id);
      return v.id + ' · ' + eta(s, v) + ' min → ' + (eta(copy, next) ?? 'unknown') + ' min. ' + itinerary(copy, next);
    }).join('\n');
  }
  const site = sites.find(id => q.includes(name(id).split(' ')[0].toLowerCase()));
  if (site) return s.orders.filter(o => o.site === site).map(o => o.id + ' · ' + status(o) + ' · ' + o.done + '/' + o.qty + ' ' + units[o.item] + ' delivered. ' + o.reason).join('\n') || 'No requests at this site.';
  switch (intent(q)) {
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
      return s.orders.filter(o => remaining(o) || o.priority === 'Critical' && o.done < o.qty || active.some(v => v.job === o.id && v.hold)).map(o => o.id + ' · ' + name(o.site) + ' · ' + o.priority + ' · ' + status(o) + ' · ' + remaining(o) + ' unassigned. ' + o.reason).join('\n') || 'No critical, held or unassigned demand.';
    case 'summary':
      return brief(s);
    default:
      return 'I can check stock, routes, weather, urgent requests or a vehicle ID. Try “What if Musi Bridge closes?” I cannot change dispatches from chat.';
  }
}
