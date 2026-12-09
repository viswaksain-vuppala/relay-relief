import { depots, sites, goods, levels, units, stock, fleet, roads, name, route, duration, blocked, other, equipment, kg, sectors } from './network.js';
export const clock = t => (t >= 840 ? 'D' + (1 + Math.floor((t + 600) / 1440)) + ' ' : '') + [Math.floor((600 + t) / 60) % 24, (600 + t) % 60].map(x => String(x).padStart(2, '0')).join(':');
export const remaining = o => o.qty - o.sent - o.done;
export const status = o => o.done === o.qty ? 'Delivered' : o.sent ? remaining(o) ? 'Partial' : 'Assigned' : 'Waiting';
export const order = (s, v) => s.orders.find(o => o.id === v.job);
export const target = (s, v) => v.loaded ? order(s, v).site : v.pickup;
function log(s, agent, title, detail) {
  s.events.unshift({
    at: s.time,
    agent,
    title,
    detail
  });
  if (s.events.length > 200) s.events.pop();
}
function valid(ok) {
  if (!ok) throw Error('Invalid exercise input. Check the values and try again.');
}
const integer = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
export const policies = ['Relay', 'Nearest', 'FIFO', 'Deadline'];
function request(s, site, item, qty, priority, dueIn = 30, cold = false) {
  valid(integer(dueIn, 1, 1440) && typeof cold === 'boolean' && (!cold || item === 'Medical'));
  valid(sites.includes(site) && goods.includes(item) && levels.includes(priority) && integer(qty, 1, 9999) && s.orders.length < 150);
  const id = 'RQ-' + (101 + s.orders.length);
  s.orders.push({
    id,
    site,
    item,
    qty,
    priority,
    at: s.time,
    due: s.time + dueIn, cold, onTime: 0, decisions: [],
    sent: 0,
    done: 0,
    reason: ''
  });
  log(s, 'Triage', priority + ' request received', id + ' · ' + name(site) + ' needs ' + qty + ' ' + units[item] + '.');
  return id;
}

// Supply and fleet agents propose feasible pickup + delivery pairs. Dispatch
// reserves one proposal at a time so another vehicle cannot claim the same stock.
export function bids(s, o, rejected = []) {
  const offers = [];
  for (const p of depots) {
    const available = s.stock[p][goods.indexOf(o.item)];
    if (!available || (o.cold && p !== 'north')) {
      rejected.push(name(p) + (!available ? ' has no free stock' : ' lacks refrigerated storage'));
      continue;
    }
    for (const v of s.fleet.filter(v => !v.job && v.online)) {
      const spec = equipment(v.id);
      if (o.cold && !spec.cold) {
        rejected.push(v.id + ' lacks refrigeration');
        continue;
      }
      const pickup = route(s, v.node, p, v);
      const drop = route(s, p, o.site, v);
      if (!pickup || !drop) {
        rejected.push(v.id + ' cannot reach ' + name(!pickup ? p : o.site) + ' via ' + name(p));
        continue;
      }
      const qty = Math.min(remaining(o), available, v.cap, Math.floor(spec.payload / kg[o.item]));
      const minutes = pickup.minutes + drop.minutes;
      if (qty) offers.push({
        p,
        v,
        qty,
        minutes,
        pickupMinutes: pickup.minutes, deliveryMinutes: drop.minutes,
        score: s.policy === 'Nearest' ? minutes : minutes / qty
      });
    }
  }
  return offers.sort((a, b) => a.score - b.score || a.minutes - b.minutes || a.v.id.localeCompare(b.v.id));
}
function dispatch(s) {
  const pending = s.orders.filter(remaining).sort((a, b) => {
    if (s.policy === 'FIFO') return a.at - b.at;
    const priority = levels.indexOf(a.priority) - levels.indexOf(b.priority);
    return priority || (s.policy === 'Deadline' ? a.due - b.due : 0) || a.at - b.at;
  });
  for (const o of pending) {
    while (remaining(o)) {
      const rejected = [];
      const offers = bids(s, o, rejected);
      o.exclusions = [...new Set(rejected)];
      if (!offers.length) {
        const total = depots.reduce((sum, p) => sum + s.stock[p][goods.indexOf(o.item)], 0);
        const reason = !total ? 'No unreserved stock. Restock a depot.' : !s.fleet.some(v => v.online && !v.job) ? 'Waiting for an available vehicle.' : o.cold ? 'Check refrigerated stock at Secunderabad, compatible vans and routes.' : 'No compatible pickup and delivery path. Check zones and closures.';
        if (reason !== o.reason) log(s, 'Dispatch', o.id + ' needs attention', remaining(o) + ' ' + units[o.item] + ' outstanding. ' + reason);
        o.reason = reason;
        break;
      }
      const {
        p,
        v,
        qty,
        minutes
      } = offers[0];
      s.stock[p][goods.indexOf(o.item)] -= qty;
      o.sent += qty;
      o.reason = '';
      Object.assign(v, {
        job: o.id,
        pickup: p,
        loaded: v.node === p,
        qty,
        path: [],
        elapsed: 0,
        back: 0,
        hold: false
      });
      const alt = offers[1];
      o.decisions.unshift({at:s.time, policy:s.policy, vehicle:v.id, depot:p, qty, minutes,
        pickup:offers[0].pickupMinutes, delivery:offers[0].deliveryMinutes,
        rejected:o.exclusions, alternatives:offers.slice(1,4).map(b => ({
          vehicle:b.v.id, depot:b.p, qty:b.qty, minutes:b.minutes
        }))});
      o.decisions.length = Math.min(o.decisions.length, 12);
      log(s, 'Supply', qty + ' ' + units[o.item] + ' reserved', name(p) + ' allocated stock to ' + o.id + '. ' + s.stock[p][goods.indexOf(o.item)] + ' remain here.');
      plan(s, v, true);
      log(s, 'Dispatch', v.id + ' assigned to ' + name(o.site), o.id + ' · ' + qty + ' ' + units[o.item] + ' via ' + name(p) + '. ' + s.policy + ' policy across ' + offers.length + ' feasible options. ETA ' + minutes + ' min.' + (alt ? ' Next option ' + alt.v.id + ' via ' + name(alt.p) + ' carries ' + alt.qty + ' in ' + alt.minutes + ' min.' : ''));
    }
  }
}
export function eta(s, v) {
  if (!v.job || v.hold) return null;
  const tail = v.loaded ? {
    minutes: 0
  } : route(s, v.pickup, order(s, v).site, v);
  if (!tail) return null;
  return v.back + v.path.reduce((t, id, i) => t + (i === 0 && v.elapsed ? v.leg : duration(s, roads[id])), 0) - v.elapsed + tail.minutes;
}
function plan(s, v, initial = false) {
  const old = v.path.join(','),
    held = v.hold,
    previous = v.path[0];
  // A truck already on an open segment finishes it. On closure simulate a
  // retreat to the last checkpoint, charging the elapsed minutes in reverse.
  if (v.elapsed && blocked(s, roads[previous], v)) {
    v.back = v.elapsed;
    v.returnEdge = previous;
    v.returnLeg = v.leg;
    v.elapsed = 0;
  }
  const start = v.elapsed ? other(roads[previous], v.node) : v.node;
  const leg = route(s, start, target(s, v), v);
  v.path = [...(v.elapsed ? [previous] : []), ...(leg?.path ?? [])];
  v.hold = !leg;
  if (v.hold && !held) log(s, 'Routing', v.id + ' on hold', 'No open path to ' + name(target(s, v)) + '. Cargo stays reserved. Retry automatically when conditions change.');else if (!v.hold && (initial || held || old !== v.path.join(','))) {
    log(s, 'Routing', v.id + (initial ? ' route planned' : held ? ' route restored' : ' rerouted'), (v.back ? 'Returning to ' + name(v.node) + '. ' : '') + itinerary(s, v) + ' · ' + (eta(s, v) ?? 'Unknown') + ' min to delivery.');
  }
}
export function itinerary(s, v) {
  let id = v.node;
  return [name(id), ...v.path.map(i => name(id = other(roads[i], id)))].join(' → ');
}
function move(s, v) {
  if (v.back) {
    v.back--;
    return;
  }
  if (!v.path.length) return;
  const edge = roads[v.path[0]];
  if (blocked(s, edge, v)) throw Error('Closed segment');
  if (!v.elapsed) v.leg = duration(s, edge);
  if (++v.elapsed < v.leg) return;
  v.node = other(edge, v.node);
  v.path.shift();
  v.elapsed = 0;
  if (v.node !== target(s, v)) return;
  const o = order(s, v);
  if (!v.loaded) {
    v.loaded = true;
    log(s, 'Fleet', v.id + ' collected supplies', v.qty + ' ' + units[o.item] + ' loaded at ' + name(v.node) + '.');
    plan(s, v, true);
    return;
  }
  o.sent -= v.qty;
  o.done += v.qty;
  if (s.time <= o.due) o.onTime += v.qty;
  log(s, 'Fleet', o.id + ' delivery confirmed', v.id + ' delivered ' + v.qty + ' ' + units[o.item] + ' to ' + name(v.node) + '. ' + o.done + ' of ' + o.qty + ' received.');
  Object.assign(v, {
    job: null,
    qty: 0,
    loaded: false,
    hold: false,
    path: [],
    pickup: null
  });
  return true;
}
export function apply(s, a) {
  switch (a.type) {
    case 'tick':
      valid(integer(a.n, 1, 120) && s.time + a.n <= 10080);
      for (let i = 0; i < a.n; i++) {
        s.time++;
        // Only a completed drop can free capacity during an ordinary clock tick.
        let released = false;
        for (const v of s.fleet) if (v.job && move(s, v)) released = true;
        if (released) dispatch(s);
      }
      return;
    case 'request':
      request(s, a.site, a.item, a.qty, a.priority, a.dueIn, a.cold);
      break;
    case 'surge':
      valid(integer(a.kits,0,9999) && integer(a.blankets,0,9999) && integer(a.dueIn,1,1440));
      valid(s.orders.length + Number(a.kits>0) + Number(a.blankets>0) <= 150);
      // Queue simultaneous reports before allocating either one.
      if (a.blankets) request(s,'hall','Blankets',a.blankets,'Standard',45);
      if (a.kits) request(s,'clinic','Medical',a.kits,'Critical',a.dueIn);
      break;
    case 'policy':
      valid(policies.includes(a.policy));
      s.policy = a.policy;
      log(s, 'Dispatch', 'Allocation policy changed', a.policy + ' applies to future allocations. Existing cargo stays reserved.');
      break;
    case 'zone':
      valid(sectors.includes(a.zone) && integer(a.flood, 0, 150) && integer(a.wind, 0, 250));
      s.zones[a.zone] = {flood:a.flood, wind:a.wind};
      log(s, 'Weather', a.zone + ' zone updated', a.flood + ' cm flood depth and ' + a.wind + ' km/h wind. Rechecking every active vehicle.');
      break;
    case 'restock':
      valid(depots.includes(a.site) && goods.includes(a.item) && integer(a.qty, 1, 9999));
      s.stock[a.site][goods.indexOf(a.item)] += a.qty;
      log(s, 'Supply', 'Stock received', name(a.site) + ' added ' + a.qty + ' ' + units[a.item] + '.');
      break;
    case 'road':
      valid(integer(a.id, 0, roads.length - 1));
      s.closed = s.closed.includes(a.id) ? s.closed.filter(i => i !== a.id) : [...s.closed, a.id];
      log(s, 'Weather', roads[a.id].label + (s.closed.includes(a.id) ? ' closed' : ' manual closure lifted'), blocked(s, roads[a.id]) ? 'Segment excluded from all new routes.' : 'Segment available for routing.');
      break;
    case 'rain':
      valid(Number.isFinite(a.value) && a.value >= 0 && a.value <= 80);
      s.rain = a.value;
      log(s, 'Weather', 'Rainfall updated', s.rain + ' mm/h in the exercise. ' + roads.filter(r => blocked(s, r)).length + ' roads excluded. Travel times recalculated.');
      break;
    case 'fleet':
      {
        const v = s.fleet.find(v => v.id === a.id);
        valid(v && !v.job);
        v.online = !v.online;
        log(s, 'Fleet', v.id + (v.online ? ' available' : ' off duty'), name(v.node));
        break;
      }
    default:
      throw Error('Unknown action');
  }
  if (['road', 'rain', 'zone'].includes(a.type)) for (const v of s.fleet) if (v.job) plan(s, v);
  dispatch(s);
}
export function initial() {
  const s = {
    time: 0,
    stock: structuredClone(stock),
    fleet: fleet.map(([id, node, cap]) => ({
      id,
      node,
      cap,
      online: true,
      job: null,
      path: [],
      elapsed: 0,
      back: 0
    })),
    orders: [],
    events: [],
    closed: [],
    policy: 'Relay', zones: Object.fromEntries(sectors.map(z => [z, {flood:0, wind:0}])),
    rain: 8
  };
  apply(s, {
    type: 'rain',
    value: 8
  });
  for (const [site, item, qty, priority] of [['clinic', 'Medical', 80, 'Critical'], ['camp', 'Water', 120, 'High'], ['hall', 'Food', 90, 'High'], ['school', 'Blankets', 60, 'Standard']]) apply(s, {
    type: 'request',
    site,
    item,
    qty,
    priority
  });
  apply(s, {
    type: 'tick',
    n: 5
  });
  log(s, 'Weather', 'Flood warning at Kachiguda', 'Rainfall is 8 mm/h. The low crossing is closed. Monitoring Musi Bridge.');
  return s;
}
export function replay(actions) {
  valid(Array.isArray(actions) && actions.length <= 2500);
  const s = initial();
  for (const a of actions) apply(s, a);
  return s;
}
