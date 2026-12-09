import { apply, eta, policies, remaining, clock, order } from './engine.js';
import { blocked, roads, route, units, name } from './network.js';

export const stress = {bridge:true, rain:15, qty:200, blankets:100, dueIn:40};
export function changeSet(s, scenario) {
  const {bridge, rain, qty, dueIn, blankets=0} = scenario;
  const changes = [];
  if (bridge && !s.closed.includes(9)) changes.push({type:'road', id:9});
  if (rain !== s.rain) changes.push({type:'rain', value:rain});
  if (qty || blankets) changes.push({type:'surge', kits:qty, blankets, dueIn});
  return changes;
}

// Replay the same events on independent ledgers. Only count receipts in the window.
export function compare(s, scenario) {
  const horizon = Math.min(60, 10080 - s.time);
  const changes = changeSet(s, scenario);
  const before = s.orders.reduce((n,o) => n + o.onTime, 0);
  const rows = policies.map(policy => {
    const copy = structuredClone(s);
    apply(copy, {type:'policy', policy});
    for (const a of changes) apply(copy, a);
    if (horizon) apply(copy, {type:'tick', n:horizon});
    const missed = copy.orders.filter(o => o.due <= copy.time && o.onTime < o.qty);
    return {
      policy, onTime:copy.orders.reduce((n,o) => n + o.onTime, 0) - before,
      critical:missed.filter(o => o.priority === 'Critical').length,
      missed:missed.length,
      due:copy.orders.reduce((n,o) => n + o.qty - o.done, 0)
    };
  });
  rows.sort((a,b) => a.critical-b.critical || b.onTime-a.onTime || a.due-b.due);
  return {rows, changes, horizon, until:clock(s.time+horizon)};
}

export function atRisk(s, o) {
  if (o.done === o.qty) return false;
  return remaining(o) > 0 || s.fleet.some(v => v.job === o.id &&
    (eta(s,v) === null || s.time + eta(s,v) > o.due));
}
function trip(s, v) {
  const tail = v.loaded ? [] : route(s, v.pickup, order(s,v).site, v)?.path ?? [];
  return {minutes:eta(s,v), edges:[...v.path,...tail], returning:v.back, held:v.hold};
}
export function crossing(s, id) {
  const copy = structuredClone(s);
  const closed = blocked(s, roads[9]);
  if (closed && copy.rain >= roads[9].limit) apply(copy,{type:'rain',value:8});
  if (copy.closed.includes(9) === closed) apply(copy,{type:'road',id:9});
  const original = trip(s,s.fleet.find(v => v.id === id));
  const alternative = trip(copy,copy.fleet.find(v => v.id === id));
  return {original, alternative, closed, rain:copy.rain};
}
export function attention(s) {
  const urgent = s.orders.find(o => o.priority === 'Critical' && atRisk(s,o)) || s.orders.find(o => atRisk(s,o));
  if (urgent) return {
    title:name(urgent.site) + ' needs attention', action:'trace', id:urgent.id, label:'Review request',
    detail:urgent.reason || 'A delivery may miss its ' + clock(urgent.due) + ' deadline. Review its assignment.'
  };
  const v = s.fleet.find(v => v.job && v.path.includes(9));
  if (v) {
    const {original,alternative} = crossing(s,v.id);
    return {title:'What if Musi Bridge closes?',action:'compareRoute',id:v.id,label:'Compare routes',
      detail:v.qty + ' ' + units[order(s,v).item] + ' for ' + name(order(s,v).site) + ' · ' +
        original.minutes + ' min now · ' + (alternative.minutes === null ? 'no route after closure' : alternative.minutes + ' min after closure')};
  }
  return {title:'No outstanding request is flagged',detail:'Explore a bridge closure, heavier rain and new clinic demand together.',
    action:'lab',id:'',label:'Test a scenario'};
}
