import { nodes, depots, sites, roads, blocked, other, route } from './network.js';
import { order } from './engine.js';
import { icon } from './icons.js';

// Original schematic city atlas. Repeated street blocks are drawn once in SVG
// definitions, so the map stays available without tiles, geolocation or keys.
const line = (pts, color, width, extra = '') => '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-linejoin="round" stroke-linecap="round" ' + extra + '/>';
const label = (x, y, t, c = 'district') => '<text x="' + x + '" y="' + y + '" class="' + c + '">' + t + '</text>';
const water = 'M-20 309 Q100 262 171 290 T312 300 Q360 286 434 310 T544 302 Q612 273 666 301 T799 270 T950 270';
const parks = ['M32 64 106 38 145 68 101 105 32 93Z', 'M184 217 214 203 229 229 200 260 178 251Z', 'M275 23 325 8 346 51 308 75 277 56Z', 'M516 182 548 180 571 208 523 217Z', 'M669 30 736 18 721 70 696 82 661 60Z', 'M811 126 913 103 925 194 854 188Z', 'M76 371 155 342 183 399 155 451 60 438Z', 'M691 377 718 363 756 394 735 443 684 419Z', 'M288 369 335 383 313 426 261 410Z'];
const highways = ['M-20 45 92 117 141 146 218 162 245 173 305 194 353 227 422 241 497 224 554 240 611 251 669 235 722 253 770 230 943 215', 'M28 460 108 401 227 343 273 297 293 243 259 211 245 173 213 106 229 -10', 'M458 455 486 373 478 327 475 290 456 253 422 241 451 198 469 146 487 123 523 111 541 72 516 -20', 'M590 -20 589 97 599 141 621 174 631 204 611 251 623 295 649 339 667 455', 'M-10 189 118 227 153 301 227 343 305 331 371 346 420 363 486 373 553 367 597 345 649 339 711 338 750 312 801 308 920 343', 'M134 -30 182 38 308 127 337 91 417 82 541 72 668 100 734 142 845 78 941 63', 'M773 -10 734 142 749 187 770 230 811 267 801 308 850 456'];
const terrain = '<defs>' + [18, -27, 43, -8, 65].map((a, i) => `<pattern id="p${i}" width="76" height="62" patternUnits="userSpaceOnUse" patternTransform="rotate(${a})"><rect width="76" height="62" fill="#e8e8e0"/><path d="M0 0H76V62H0Z M0 22H49V0 M22 0V62 M0 42H76 M56 42V62 M38 42V62 M61 0V42" fill="none" stroke="#fafaf7" stroke-width="2.6"/><path d="M4 5h13v12H4z M27 26h28v11H27z M4 46h12v10H4z M65 5h7v30h-7z" fill="#dedfd8"/></pattern>`).join('') + '<pattern id="haz" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="9" height="9" fill="#ff9479" opacity=".38"/><path d="M0 0V9" stroke="#ed593d" stroke-width="3" opacity=".52"/></pattern></defs>' + '<rect x="-200" y="-100" width="1300" height="700" fill="url(#p0)"/>' + ['M-50 192 188 81 296 242 151 461H-50Z', 'M224 -20H520L424 247 350 228 302 183Z', 'M365 456 423 241 584 96 700 267 661 460Z', 'M627 171 778 -30H968V300L760 220Z'].map((d, i) => '<path d="' + d + '" fill="url(#p' + (i + 1) + ')"/>').join('') + parks.map(d => '<path d="' + d + '" fill="#c5ddbe" stroke="#b7d4b3"/>').join('') + '<path d="M374 94Q391 82 414 98L431 133 414 164 399 191 378 174 365 136 349 125Z" fill="#97cce3" stroke="#78b7d3" stroke-width="2"/><path d="' + water + '" stroke="#9acee6" stroke-width="14" fill="none"/>' + ['#cccac0', '#fffef9'].map((c, i) => highways.map(d => '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (i ? 6 : 9) + '"/>').join('') + roads.map(r => line(r.points, c, i ? 5 : 7)).join('')).join('') + [[112, 114, 'BANJARA HILLS'], [282, 111, 'PUNJAGUTTA'], [564, 38, 'SECUNDERABAD'], [762, 110, 'TARNAKA'], [840, 351, 'UPPAL'], [236, 391, 'MEHDIPATNAM'], [538, 410, 'AFZALGUNJ'], [675, 379, 'MALAKPET'], [828, 209, 'AMBERPET'], [554, 206, 'MUSHEERABAD'], [100, 226, 'MASAB TANK'], [318, 274, 'LAKDIKAPUL'], [683, 221, 'VIDYA NAGAR']].map(x => label(...x)).join('') + label(464, 217, 'Hyderabad', 'city') + label(394, 131, 'Hussain', 'lake') + label(394, 145, 'Sagar', 'lake') + label(332, 305, 'Musi River', 'lake');
function point(pts, f) {
  let lengths = pts.slice(1).map(([x, y], i) => Math.hypot(x - pts[i][0], y - pts[i][1]));
  let d = f * lengths.reduce((a, b) => a + b, 0);
  for (const [i, len] of lengths.entries()) {
    if (d <= len) return pts[i].map((n, j) => n + (pts[i + 1][j] - n) * d / len);
    d -= len;
  }
  return pts.at(-1);
}
function marker([x, y], type, color, action, id, title) {
  return `<g transform="translate(${x} ${y})" class="marker" tabindex="0" role="button" aria-label="${title}" data-act="${action}" data-id="${id}"><title>${title}</title>${type === 'truck' ? '<circle r="15" fill="' + color + '" stroke="white" stroke-width="3"/>' : '<rect x="-17" y="-17" width="34" height="34" rx="9" fill="' + color + '" stroke="white" stroke-width="3"/>'}<g transform="translate(-10 -10)" color="white">${icon(type, 20)}</g></g>`;
}
export function map(s, zoom = 1, center = [450, 220], hazards = true) {
  const closed = roads.filter(r => blocked(s, r));
  const zones = hazards ? closed.map(r => {
    const [x, y] = point(r.points, .5);
    return `<path transform="translate(${x} ${y})" d="M-63 -11 -43 -35 -6 -40 14 -29 49 -31 67 -3 48 27 12 35 -22 26 -53 34 -70 9Z" fill="url(#haz)" stroke="#da5037" stroke-width="2" stroke-dasharray="6 4"/>`;
  }).join('') : '';
  let paths = '',
    trucks = '';
  for (const v of s.fleet.filter(v => v.job)) {
    const tail = v.loaded ? [] : route(s, v.pickup, order(s, v).site, v)?.path ?? [];
    for (const id of [...v.path, ...tail]) {
      const p = roads[id].points;
      paths += line(p, 'white', 9) + line(p, '#1866dc', 5);
    }
    const r = roads[v.back ? v.returnEdge : v.path[0]];
    let pos = nodes[v.node];
    if (r) {
      const pts = r.a === v.node ? r.points : [...r.points].reverse();
      pos = point(pts, v.back ? v.back / v.returnLeg : v.elapsed ? v.elapsed / v.leg : 0);
    }
    trucks += marker(pos, 'truck', v.hold ? '#ad381a' : '#1664da', 'vehicle', v.id, v.id + ' · ' + nodes[order(s, v).site][2]);
  }
  const w = 900 / zoom,
    h = 440 / zoom;
  return `<svg class="atlas" role="group" aria-label="Exercise map. Select a hub, site or vehicle for details." viewBox="${center[0] - w / 2} ${center[1] - h / 2} ${w} ${h}" preserveAspectRatio="xMidYMid meet">${terrain}${zones}${paths}${closed.map(r => line(r.points, '#cd3928', 4, 'stroke-dasharray="7 6"') + marker(point(r.points, .5), 'alert', '#be3622', 'roads', r.id, r.label + ' closed')).join('')}${depots.map(id => marker(nodes[id], 'depot', '#087d64', 'stock', id, nodes[id][2])).join('')}${sites.map(id => marker(nodes[id], 'tent', '#df5122', 'site', id, nodes[id][2])).join('')}${trucks}</svg>`;
}

export function overlay(a,b) {
  const draw = (ids, color, width, dash='') => ids.map(i => line(roads[i].points,color,width,dash)).join('');
  return '<svg class="routeMap" role="img" aria-label="Current route in solid blue. Preview in dashed orange. Shared roads show both colours." viewBox="0 0 900 440">' +
    terrain.replace(/id="/g,'id="preview-').replace(/url\(#/g,'url(#preview-') + draw(a,'#135cc1',10) + draw(b,'#a33d0a',5,'stroke-dasharray="11 7"') +
    '<text x="482" y="342" font-size="15" fill="#172339">Musi Bridge</text></svg>';
}
