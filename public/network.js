// All geometry is schematic. Minutes and rainfall thresholds are exercise inputs.
export const goods = ['Water', 'Food', 'Medical', 'Blankets'];
export const units = {
  Water: 'water packs',
  Food: 'meal kits',
  Medical: 'medical kits',
  Blankets: 'blankets'
};
export const levels = ['Critical', 'High', 'Standard'];
export const nodes = {
  west: [141, 146, 'Banjara depot', 'Banjara Hills'],
  north: [541, 72, 'Secunderabad hub', 'Secunderabad'],
  east: [801, 308, 'Uppal depot', 'Uppal'],
  camp: [227, 343, 'Mehdipatnam camp', 'Mehdipatnam'],
  clinic: [486, 373, 'Afzalgunj clinic', 'Afzal Gunj'],
  hall: [734, 142, 'Tarnaka shelter', 'Tarnaka'],
  school: [649, 339, 'Malakpet school', 'Malakpet'],
  w: [245, 173, 'Panjagutta'],
  n: [469, 146, 'Tank Bund'],
  e: [621, 174, 'Musheerabad'],
  c: [422, 241, 'Abids'],
  b: [475, 290, 'Musi north bank'],
  s: [371, 346, 'High crossing'],
  k: [611, 251, 'Kachiguda'],
  d: [770, 230, 'Amberpet'],
  l: [293, 243, 'Lakdikapul']
};
export const depots = ['west', 'north', 'east'],
  sites = ['clinic', 'camp', 'hall', 'school'];
export const name = id => nodes[id][2];
export const stock = {
  west: [300, 180, 30, 100],
  north: [180, 240, 160, 60],
  east: [240, 120, 40, 90]
};
export const fleet = [['R-01', 'north', 100], ['R-02', 'west', 140], ['R-03', 'east', 120], ['R-04', 'north', 80], ['R-05', 'west', 90], ['R-06', 'east', 80]];
// Each reversible edge has a travel time, a closure threshold and optional bends.
export const roads = [['west', 'w', 5, 99, [[197, 146], [218, 162]]], ['w', 'l', 4, 99, [[259, 211]]], ['l', 'camp', 6, 99, [[273, 297], [227, 315]]], ['w', 'n', 11, 99, [[308, 127], [337, 91], [417, 82]]], ['north', 'n', 5, 99, [[523, 111], [487, 123]]], ['north', 'e', 6, 99, [[589, 97], [599, 141]]], ['n', 'c', 6, 99, [[451, 198]]], ['c', 'l', 6, 99, [[351, 227]]], ['c', 'b', 3, 99, [[456, 253]]], ['b', 'clinic', 5, 12, [[478, 327]]], ['c', 's', 8, 99, [[390, 274], [388, 316]]], ['s', 'clinic', 6, 99, [[420, 363]]], ['camp', 's', 9, 99, [[305, 331]]], ['clinic', 'school', 8, 99, [[553, 367], [597, 345]]], ['e', 'hall', 6, 99, [[671, 149]]], ['hall', 'd', 5, 99, [[749, 187]]], ['e', 'k', 5, 99, [[631, 204]]], ['k', 'd', 7, 99, [[669, 235], [722, 253]]], ['k', 'school', 6, 6, [[623, 295]]], ['k', 'b', 7, 99, [[552, 261]]], ['d', 'east', 5, 99, [[811, 267]]], ['east', 'school', 7, 99, [[750, 312], [711, 338]]], ['c', 'k', 10, 99, [[497, 224], [554, 240]]], ['n', 'e', 8, 99, [[532, 168]]], ['west', 'camp', 12, 99, [[118, 227], [153, 301]]]].map(([a, b, time, limit, bends], i) => ({
  id: i,
  a,
  b,
  time,
  limit,
  points: [nodes[a].slice(0, 2), ...bends, nodes[b].slice(0, 2)],
  label: i === 9 ? 'Musi Bridge' : i === 18 ? 'Kachiguda crossing' : name(a) + ' – ' + name(b)
}));
// Fictional exercise limits, never field guidance. Regional readings are manual.
export const sectors = ['West', 'River', 'East'];
export function sector(r) {
  const x = (nodes[r.a][0] + nodes[r.b][0]) / 2;
  return x < 340 ? 'West' : x > 580 ? 'East' : 'River';
}
export const profiles = {
  'R-01': ['Refrigerated van', 260, 20, 65, true],
  'R-02': ['Heavy truck', 450, 35, 75, false],
  'R-03': ['Box truck', 320, 30, 65, false],
  'R-04': ['Refrigerated van', 200, 20, 65, true],
  'R-05': ['High-clearance truck', 310, 55, 85, false],
  'R-06': ['Light van', 150, 15, 55, false]
};
export const kg = { Water: 3, Food: 1, Medical: 2, Blankets: 1 };
export function equipment(id) {
  const [kind, payload, flood, wind, cold] = profiles[id];
  return {kind, payload, flood, wind, cold};
}
export function exclusion(s, r, vehicle) {
  if (s.closed.includes(r.id)) return 'manual closure';
  if (s.rain >= r.limit) return 'rain closure';
  if (!vehicle) return '';
  const z = s.zones?.[sector(r)];
  if (!z) return '';
  const limit = equipment(vehicle.id);
  if (z.flood > limit.flood) return sector(r) + ' flood exceeds ' + limit.flood + ' cm';
  if (z.wind > limit.wind) return sector(r) + ' wind exceeds ' + limit.wind + ' km/h';
  return '';
}
export const blocked = (s, r, vehicle) => Boolean(exclusion(s, r, vehicle));
export const duration = (s, r) => Math.ceil(r.time * (s.rain >= 12 ? 1.35 : s.rain >= 6 ? 1.12 : 1));
export const other = (r, id) => r.a === id ? r.b : r.a;
const adjacency = Object.fromEntries(Object.keys(nodes).map(id => [id, roads.filter(r => r.a === id || r.b === id)]));

// Dijkstra on the open network. Unreachable is distinct from already there.
export function route(s, from, to, vehicle) {
  const best = new Map([[from, {
      minutes: 0,
      path: []
    }]]),
    visited = new Set();
  while (true) {
    let here,
      cost = Infinity;
    for (const [id, value] of best) if (!visited.has(id) && value.minutes < cost) {
      here = id;
      cost = value.minutes;
    }
    if (!here) return null;
    if (here === to) return best.get(here);
    visited.add(here);
    for (const r of adjacency[here]) {
      if (blocked(s, r, vehicle)) continue;
      const next = other(r, here),
        minutes = cost + duration(s, r);
      if (minutes < (best.get(next)?.minutes ?? Infinity)) best.set(next, {
        minutes,
        path: [...best.get(here).path, r.id]
      });
    }
  }
}
