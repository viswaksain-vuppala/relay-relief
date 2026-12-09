import {panels,consult} from './panels.js';
import {attention,atRisk,compare} from './planning.js';
import {equipment} from './network.js';
import { goods, units, levels, depots, sites, roads, name, nodes, blocked } from './network.js';
import { apply, replay, remaining, clock, order, eta, itinerary, status } from './engine.js';
import { icon as I, agents } from './icons.js';
import { map } from './map.js';
import { ask, brief, outlook, outlookCases } from './assistant.js';
import { observe } from './weather.js';
import { parseReport, example } from './intake.js';
const $ = id => document.getElementById(id),
  modal = $('modal'),
  key = 'relay.exercise.1';
const esc = t => String(t).replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[c]);
const tabs = {
  operations: ['grid', 'Operations'],
  requests: ['list', 'Requests'],
  resources: ['box', 'Resources'],
  activity: ['pulse', 'Activity']
};
const page = () => Object.hasOwn(tabs, location.hash.slice(1)) ? location.hash.slice(1) : 'operations';
let actions = [],
  s,
  playing = false,
  zoom = 1,
  center = [450, 220],
  hazards = true,
  filter = 'All',
  source = null,
  weatherError = false,
  watch = false,
  follow = false,
  timer,
  chat = [];
try {
  actions = JSON.parse(localStorage.getItem(key) || '[]');
  s = replay(actions);
} catch {
  actions = [];
  s = replay([]);
  $('toast').textContent = 'Saved exercise unavailable. Started a fresh local session.';
}
const btn = (action, label, ico = '', cls = '', id = '', aria = '') => `<button type="button" data-act="${action}" data-id="${esc(id)}" class="${cls}" ${aria ? 'aria-label="' + esc(aria) + '" title="' + esc(aria) + '"' : ''}>${ico ? I(ico) : ''}${label}</button>`;
const badge = (label, tone = 'gray') => '<span class="badge ' + tone + '">' + label + '</span>';
const tile = (ico, tone) => '<span class="tile ' + tone + '">' + I(ico, 21) + '</span>';
const options = (list, selected, format = x => x) => list.map(x => '<option value="' + x + '" ' + (x === selected ? 'selected' : '') + '>' + format(x) + '</option>').join('');
const field = (label, html) => '<label>' + label + html + '</label>';
const select = (label, id, list, value, format) => field('<span id="field-' + id + '">' + label + '</span>', '<select aria-labelledby="field-' + id + '" name="' + id + '">' + options(list, value, format) + '</select>');
const qty = field('Quantity (units)', '<input name="qty" type="number" required min="1" max="9999" step="1" value="50">');
const submit = label => '<button class="primary" type="submit">' + label + I('arrow') + '</button>';
const active = () => s.fleet.filter(v => v.job);
const tone = p => ({
  Critical: 'red',
  High: 'amber',
  Standard: 'gray',
  Delivered: 'green',
  Waiting: 'amber',
  Assigned: 'blue',
  Partial: 'violet'
})[p];
const maps = id => '<a class="link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(nodes[id][3] + ', Hyderabad, Telangana, India') + '">View neighbourhood in Google Maps ' + I('external', 15) + '</a>';
let toastTimer;
function notify(t) {
  $('toast').textContent = t;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').textContent = '', 5400);
}
function commit(a, message = '') {
  try {
    if (actions.length >= 2500) throw Error('Exercise history full. Export and reset to continue.');
    apply(s, a);
    actions.push(a);
    try {
      localStorage.setItem(key, JSON.stringify(actions));
    } catch {
      message += ' Browser storage unavailable. Keep this tab open.';
    }
    if (modal.open) modal.close();
    render();
    if (message) notify(message);
  } catch (e) {
    playing = false;
    notify(e.message);
    if (modal.open) modal.querySelector('[role=alert]').textContent = e.message;
  }
}
function show(title, body, wide = false) {
  modal.className = wide ? 'wide' : '';
  modal.innerHTML = '<div class="dialogHead"><h2 id="dialog-title">' + title + '</h2>' + btn('close', '', 'x', 'icon', '', 'Close dialog') + '</div><div class="body">' + body + '<p role="alert"></p></div>';
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function restoreJournal(next) {
  const restored=replay(next);
  localStorage.setItem(key,JSON.stringify(next));
  playing=follow=false;
  actions=next;
  s=restored;
  chat=[];
  render();
}
function runPlan(policy,scenario) {
  try {
    const {changes,rows}=compare(s,scenario);
    const chosen=rows.find(r=>r.policy===policy);
    if (!chosen || ['critical','onTime','due'].some(k=>chosen[k]!==rows[0][k])) throw Error('Conditions changed. Compare again.');
    restoreJournal([...actions,{type:'policy',policy},...changes]);
    modal.close();
    notify('Scenario applied. Review the requests or advance the clock.');
  } catch (error) { modal.querySelector('[role=alert]').textContent=error.message; }
}
const extra=panels({state:()=>s,journal:()=>actions,replace:restoreJournal,commit,runPlan,show,btn,table,esc,notify});
let aiStatus='Local dispatch';
function banner() {
  const a=attention(s);
  return '<section class="signal" aria-label="Operational priority"><div><strong>'+esc(a.title)+'</strong><p>'+esc(a.detail)+'</p></div><div class="actions">'+
    btn(a.action,a.label,'route','outline',a.id)+btn('lab','Scenario lab','pulse','dark')+'</div></section>';
}
function stats() {
  const orders = s.orders.filter(o => o.done < o.qty),
    critical = orders.filter(o => o.priority === 'Critical').length;
  const available = s.fleet.filter(v => v.online && !v.job).length,
    closed = roads.filter(r => blocked(s, r)).length;
  const sum = f => s.orders.reduce((n, o) => n + f(o), 0);
  const metric = (ico, color, label, value, note) => `<div class="metric">${tile(ico, color)}<div><span>${label}</span><strong>${value}</strong><small>${note}</small></div></div>`;
  const risk=orders.filter(o=>atRisk(s,o));
  const total=sum(o=>o.qty), done=sum(o=>o.done);
  return '<section class="metrics" aria-label="Exercise totals">' +
    metric('list','violet','Open critical requests',critical,orders.length+' open across all priorities')+
    metric('truck','blue','Vehicles assigned',active().length+'<em> / '+s.fleet.length+'</em>',available+' available')+
    metric('box','green','Demand delivered',Math.round(100*done/Math.max(1,total))+'%',done+' of '+total+' units received')+
    metric('alert','amber','Requests at risk',risk.length,closed+' road closures · '+s.policy+' policy')+'</section>';
}
function events(limit = 200) {
  return '<ol class="feed">' + s.events.filter(e => limit < 200 || filter === 'All' || e.agent === filter).slice(0, limit).map(e => `<li>${tile(...agents[e.agent])}<div><div class="meta"><b>${e.agent} agent</b><time>${clock(e.at)}</time></div><strong>${esc(e.title)}</strong><p>${esc(e.detail)}</p></div></li>`).join('') + '</ol>';
}
function table(headers, rows, empty) {
  return rows.length ? '<div class="scroll" tabindex="0" role="region" aria-label="' + headers[0] + ' table"><table><thead><tr>' + headers.map(h => '<th scope="col">' + h + '</th>').join('') + '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="empty">' + empty + '</p>';
}
function vehicleStatus(v) {
  if (!v.job) return v.online ? badge('Available', 'green') : badge('Off duty');
  return v.back ? badge('Returning', 'amber') : v.hold ? badge('On hold', 'red') : v.loaded ? badge('In transit', 'blue') : badge('To pickup', 'violet');
}
function deliveries() {
  return '<section class="panel"><div class="head"><h2>Active deliveries <small>' + active().length + '</small></h2><a href="#requests">All requests ' + I('arrow', 16) + '</a></div>' + table(['Vehicle', 'Destination', 'Cargo', 'Priority', 'Status', 'ETA'], active().map(v => {
    const o = order(s, v);
    return [btn('vehicle', v.id, 'truck', 'link', v.id), name(o.site), v.qty + ' ' + units[o.item], badge(o.priority, tone(o.priority)), vehicleStatus(v), eta(s, v) === null ? 'Pending' : eta(s, v) + ' min'];
  }), 'No vehicles assigned. Add a request or check waiting requests for shortages.') + '</section>';
}
function controls() {
  return '<div class="controls"><span class="time">' + I('clock') + clock(s.time) + ' <small>IST · exercise</small></span>' + btn('play', playing ? 'Pause' : 'Run', playing ? 'pause' : 'play', 'compact') + btn('tick', '+5 min', 'skip', 'compact') + btn('scenario', 'Scenario', 'settings', 'compact') + '</div>';
}
function operations() {
  return banner() + stats() + `<div class="dashboard"><section class="panel geo"><div class="head"><h2>Operations map</h2><div class="actions">${btn('zones','Weather zones','','outline')}${btn('weather', s.rain + ' mm/h', 'rain', 'weather', '', 'Exercise rainfall ' + s.rain + ' mm/h. Open weather monitor')}</div></div>
  <div class="map"><div id="atlas">${map(s, zoom, center, hazards)}</div><div class="zoom">${btn('in', '', 'plus', 'icon', '', 'Zoom in') + btn('out', '', 'minus', 'icon', '', 'Zoom out') + btn('fit', '', 'focus', 'icon', '', 'Fit network')}</div>
  ${btn('layers', '', 'layers', 'icon layers', '', hazards ? 'Hide hazard shading' : 'Show hazard shading')}
  <span class="schematic">Illustrative map</span></div>
  <div class="legend"><span><i class="depot">${I('depot', 14)}</i>Supply hub</span><span><i class="site">${I('tent', 14)}</i>Relief site</span><span><i class="vehicle">${I('truck', 14)}</i>Vehicle</span><span><i class="line"></i>Route</span><span><i class="hatch"></i>Closure</span>${btn('roads', 'Roads', 'route', 'link')}</div>
  <div class="strip">${controls()}</div></section>
  <section class="panel activity"><div class="head"><h2>Agent activity</h2><span class="online">6 roles</span></div><div class="engineNote"><span id="aiMode">${esc(aiStatus)}</span>${btn('trace','Trace request','route','link',(s.orders.find(o=>o.priority==='Critical' && o.done<o.qty)||s.orders[0]).id)}</div><div class="stream" tabindex="0" role="region" aria-label="Recent decisions">${events(10)}</div><a class="all" href="#activity">View activity log ${I('arrow', 17)}</a></section></div>` + outlookPanel() + deliveries();
}
function outlookPanel() {
  const arriving = active().map(v => ({v, minutes: eta(s, v)}))
    .filter(trip => trip.minutes !== null).sort((a, b) => a.minutes - b.minutes)[0];
  const headline = arriving ? name(order(s, arriving.v).site) + ' in ' + arriving.minutes + ' min' : 'No scheduled arrival';
  const detail = arriving ? arriving.v.id + ' · ' + arriving.v.qty + ' ' + units[order(s, arriving.v).item] : 'Check waiting requests and road conditions.';
  return '<section class="panel outlook"><div>' + tile('clock', 'blue') +
    '<div><small>Next projected arrival</small><h2>' + headline + '</h2><p>' + detail + '</p></div></div>' +
    btn('outlook', 'Compare delivery outlooks', 'route', 'outline') + '</section>';
}

function showOutlook(scenario = 'current') {
  const prediction = outlook(s, scenario);
  const baseline = scenario === 'current' ? prediction : outlook(s);
  const delta = prediction.arriving - baseline.arriving;
  const total = (label, value) => '<div><strong>' + value + '</strong><span>' + label + '</span></div>';
  const rows = prediction.requests.filter(row => row.arriving || row.outstanding);
  const comparison = scenario === 'current' ? 'Choose a disruption to compare with the current plan.' :
    delta === 0 ? 'The same number of units arrive within this window as under current conditions.' :
    Math.abs(delta) + (delta < 0 ? ' fewer' : ' more') + ' units arrive within this window than under current conditions.';
  show('Delivery outlook', '<p>Project the next ' + prediction.minutes + ' exercise minutes, through <b>' +
    prediction.until + ' IST</b>. Existing stock, requests and vehicles carry forward. Your exercise clock stays at ' +
    clock(s.time) + '.</p>' + field('<span id="case-label">Compare conditions</span>',
    '<select id="outlook-case" aria-labelledby="case-label">' + options(Object.keys(outlookCases), scenario, id => outlookCases[id]) +
    '</select>') + '<div class="projection" role="group" aria-label="Projected totals">' + total('Arriving', prediction.arriving) +
    total('Still due', prediction.outstanding) + total('Unassigned', prediction.unassigned) + '</div><p role="status">' + comparison +
    '</p>' + table(['Request', 'Destination', 'Supply', 'Arriving', 'Still due'], rows.map(row => [row.id,
      name(row.site), units[row.item], row.arriving, row.outstanding]), 'All requests have already been delivered.') +
    '<p class="note">Still due includes assigned cargo in transit and units awaiting allocation.</p>', true);
}

function requests() {
  return '<section class="panel"><div class="head"><h2>Relief requests</h2>' + controls() + '</div>' + table(['Request', 'Relief site', 'Priority', 'Deadline (IST)', 'Supplies', 'Received', 'Unassigned', 'Status'], s.orders.slice().reverse().map(o => [btn('order', o.id, '', 'link', o.id), name(o.site), badge(o.priority, tone(o.priority)), clock(o.due)+(atRisk(s,o)?' · At risk':o.done===o.qty && o.onTime<o.qty?' · Late':''), o.qty + ' ' + units[o.item], o.done + ' / ' + o.qty, remaining(o), badge(status(o), tone(status(o)))]), 'No requests.') + '</section>' + deliveries();
}
function resources() {
  return '<section class="panel"><div class="head"><h2>Available inventory</h2>'+btn('rooms','Shared exercise','', 'outline')+btn('zones','Vehicle limits','', 'outline') + btn('stock', 'Restock', 'plus', 'outline') + '</div>' + table(['Supply hub', ...goods.map(g => units[g]), 'Action'], depots.map(p => [name(p), ...s.stock[p], btn('stock', 'Manage', 'box', 'link', p)])) + '<p class="note">Reserved cargo is excluded from available stock. New stock triggers automatic dispatch.</p></section>' + '<section class="panel"><div class="head"><h2>Vehicle fleet</h2>' + controls() + '</div>' + table(['Vehicle', 'Last checkpoint', 'Capacity', 'Status', 'Action'], s.fleet.map(v => [btn('vehicle', v.id, 'truck', 'link', v.id), name(v.node), equipment(v.id).kind+' · '+equipment(v.id).payload+' kg / '+v.cap+' slots', vehicleStatus(v), v.job ? btn('vehicle', 'Track', 'route', 'link', v.id) : btn('fleet', v.online ? 'Take off duty' : 'Return to duty', '', 'outline', v.id)])) + '</section>' + '<section class="panel"><div class="head"><h2>Network conditions</h2>' + btn('weather', 'Weather', 'rain', 'outline') + btn('roads', 'Manage roads', 'route', 'outline') + '</div></section>';
}
function activity() {
  return '<section class="panel"><div class="head"><h2>Decision log</h2><select aria-label="Filter by agent" id="filter">' + options(['All', ...Object.keys(agents)], filter) + '</select>' + btn('export', 'Export CSV', 'download', 'outline') + '</div><p class="note">Latest 200 decisions in exercise time. Select an agent to inspect its actions.</p>' + events() + '</section>';
}
function render() {
  const focus = document.activeElement,
    scroll = document.querySelector('.stream')?.scrollTop || 0;
  const p = page();
  $('nav').innerHTML = Object.entries(tabs).map(([id, [ico, t]]) => '<a href="#' + id + '" ' + (id === p ? 'aria-current="page"' : '') + '>' + I(ico) + t + '</a>').join('');
  $('help').innerHTML = I('help', 21);
  $('main').innerHTML = `<div class="heading"><div><div class="eyebrow">${I('pin', 14)} HYDERABAD, INDIA <span> / </span> FLOOD RESPONSE</div><h1>${p === 'operations' ? 'Operations overview' : tabs[p][1]}</h1></div><div class="actions">${btn('ask', 'Ask Relay', 'spark', 'outline') + btn('request', 'New request', 'plus', 'primary')}</div></div>` + {
    operations,
    requests,
    resources,
    activity
  }[p]();
  const stream = document.querySelector('.stream');
  if (stream) stream.scrollTop = scroll;
  if (!modal.open && focus?.dataset?.act && focus.tagName === 'BUTTON') {
    [...document.querySelectorAll('main button')].find(b => b.dataset.act === focus.dataset.act && b.dataset.id === focus.dataset.id)?.focus({
      preventScroll: true
    });
  }
}
function form(type, id) {
  if (type === 'request') show('New relief request', '<p>Agents will reserve stock and assign vehicles immediately in this exercise.</p><details><summary>Fill from a field report · English, Telugu or Hindi</summary><form data-form="parse">' + field('One site and one supply per report. Omit personal details.', '<input name="report" required maxlength="300" placeholder="' + example + '">') + submit('Extract locally') + btn('parseAI','Extract with Gemini','spark','outline')+'<small>Gemini sends this fictional report to Google when configured. Leave out personal details. Review every field.</small>' + '</form><p>Example · ' + example + '</p></details><p id="review" role="status"></p><form data-form="request">' + select('Relief site', 'site', sites, id || 'clinic', name) + select('Supply', 'item', goods, 'Water', g => units[g]) + qty + select('Priority', 'priority', levels, 'High') + field('Delivery deadline (minutes from now)', '<input name="dueIn" type="number" required min="1" max="1440" value="30">') + '<label class="check"><input type="checkbox" name="cold"> Refrigerated medical kits only</label>' + submit('Create and dispatch') + '</form>');else show('Restock a supply hub', '<form data-form="stock">' + select('Supply hub', 'site', depots, id || 'west', name) + select('Supply', 'item', goods, 'Water', g => units[g]) + qty + submit('Receive stock') + '</form><h3>Regional context</h3>' + depots.map(p => '<p>' + name(p) + ' · ' + maps(p) + '</p>').join(''));
}
function details(v) {
  const o = order(s, v);
  show('Vehicle ' + v.id, vehicleStatus(v) + '<p>'+equipment(v.id).kind+' · '+equipment(v.id).payload+' kg maximum</p>' + (v.job ? btn('compareRoute','Compare routes','route','outline',v.id) : '') + '<p>Last checkpoint · ' + name(v.node) + '<br>Capacity · ' + v.cap + ' units</p>' + (o ? '<h3>' + name(o.site) + '</h3><p>' + v.qty + ' ' + units[o.item] + ' from ' + name(v.pickup) + ' · ' + (eta(s, v) === null ? 'ETA unavailable' : eta(s, v) + ' min remaining') + '</p><h3>' + (v.loaded ? 'Delivery route' : 'Pickup route') + '</h3><p>' + (v.back ? 'Returning to the previous checkpoint in ' + v.back + ' min. ' : '') + itinerary(s, v) + (v.hold ? ' · No onward path. Cargo remains reserved.' : '') + '</p>' + btn('order', 'View ' + o.id, 'list', 'outline', o.id) : '<p>No active assignment.</p>'));
}
function orderDetail(o) {
  show(o.id + ' · ' + name(o.site), badge(o.priority, tone(o.priority)) + ' ' + badge(status(o), tone(status(o))) + '<p>Due '+clock(o.due)+' IST · '+o.onTime+' received on time</p>'+btn('trace','Trace agent decisions','route','outline',o.id) + '<p>' + o.qty + ' ' + units[o.item] + ' requested at ' + clock(o.at) + '.</p><p>' + o.done + ' received · ' + o.sent + ' assigned · ' + remaining(o) + ' unassigned</p><p>' + o.reason + '</p>' + active().filter(v => v.job === o.id).map(v => btn('vehicle', v.id, 'truck', 'outline', v.id)).join(' ') + '<h3>Decision history</h3>' + s.events.filter(e => e.detail.includes(o.id) || e.title.includes(o.id)).slice(0, 10).map(e => '<p>' + clock(e.at) + ' · ' + esc(e.title) + '<br>' + esc(e.detail) + '</p>').join('') + maps(o.site));
}
function roadList() {
  show('Road conditions', '<p>Manual closures override rainfall. Reopening a road removes its manual block only. All roads and thresholds are fictional.</p>' + roads.slice().sort((a, b) => Number(blocked(s, b)) - Number(blocked(s, a))).map(r => '<div class="road"><div><b>' + r.label + '</b><small>' + (s.rain >= r.limit ? 'Rain closure' : s.closed.includes(r.id) ? 'Manually closed' : 'Open') + '</small></div>' + btn('road', s.closed.includes(r.id) ? 'Lift closure' : 'Close road', '', 'outline', r.id) + '</div>').join(''));
}
function scenario() {
  show('Change the scenario', '<p>Test how the agents respond. Changes apply only to this browser.</p><h3>Musi Bridge</h3><p>' + esc(ask(s, 'What if Musi Bridge closes?')) + '</p>' + btn('road', s.closed.includes(9) ? 'Lift manual closure' : 'Close Musi Bridge', 'alert', 'primary', 9) + '<h3>Rainfall</h3><p>At 6 mm/h the low crossing closes. At 12 mm/h Musi Bridge also closes and travel slows.</p><div class="actions">' + [0, 8, 15].map(n => btn('rain', n + ' mm/h', 'rain', 'outline', n)).join('') + '</div><hr><div class="actions">' + btn('roads', 'All roads', 'route', 'outline') + btn('weather', 'Weather monitor', 'rain', 'outline') + btn('reset', 'Reset', 'reset', 'outline') + '</div>');
}
function weather() {
  const fresh = source && Date.now() - source.time < 3600000;
  show('Weather monitor', '<p>Exercise rainfall · <b>' + s.rain + ' mm/h</b></p><form data-form="rain">' + field('Set simulated rainfall (mm/h)', '<input name="value" type="number" min="0" max="80" step="0.1" required value="' + s.rain + '">') + submit('Update conditions') + '</form><hr><h3>Hyderabad weather</h3><p>Optional city weather from <a class="link" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>. Refreshes every 10 minutes while monitoring in this tab. Applying a reading changes the exercise only. Actual road conditions are unknown.</p>' + (weatherError ? '<p>Weather unavailable. Exercise conditions are unchanged.</p>' : '') + (fresh ? '<p>' + source.temp + ' °C · ' + source.value + ' mm/h equivalent · ' + new Date(source.time).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata'
  }) + ' IST</p>' : watch && !weatherError ? '<p>Checking for a current reading…</p>' : '') + '<div class="actions">' + btn('watch', watch ? 'Stop monitoring' : 'Monitor city weather', 'rain', 'outline') + (watch && fresh && source.value <= 80 ? btn('sample', 'Apply once', 'check', 'primary') : '') + (watch && (fresh || follow) ? btn('follow', follow ? 'Stop automatic updates' : 'Auto-apply readings', 'pulse', 'outline') : '') + '</div><p>' + (follow ? 'Automatic updates are on. If a reading fails, the last exercise conditions stay in effect.' : 'Automatic updates are off.') + '</p>');
  modal.dataset.weather = 'yes';
}
async function refresh() {
  try {
    source = await observe();
    weatherError = false;
  } catch {
    weatherError = true;
    source = null;
  }
  if (watch && follow && source && source.value <= 80 && source.value !== s.rain) {
    // A background refresh must never dismiss a form being filled in.
    if (actions.length < 2500) {
      const action = {
        type: 'rain',
        value: source.value
      };
      apply(s, action);
      actions.push(action);
      try {
        localStorage.setItem(key, JSON.stringify(actions));
      } catch {
        notify('Weather updated in memory only.');
      }
      notify('City rainfall applied. Routes checked.');
      render();
    }
  }
  if (watch && weatherError) notify('City weather unavailable. Last exercise conditions retained.');
  if (watch && modal.open && modal.dataset.weather === 'yes' && !modal.querySelector('input:focus')) weather();
}
function assistant() {
  show('Ask Relay', '<p>Ask about this exercise. The local assistant reads current data and can preview a closure. It cannot issue dispatch commands.</p><div class="suggest">' + ['What if Musi Bridge closes?', 'Which requests are urgent?', 'Available stock', 'Next 20 minutes', 'Track R-01', 'Situation summary'].map(q => btn('prompt', q, '', 'outline', q)).join('') + '</div><div id="chat" role="log">' + chat.map(([q, a]) => '<p><b>' + esc(q) + '</b></p><p class="answer">' + esc(a) + '</p>').join('') + '</div><form data-form="ask">' + field('Question', '<input name="question" required maxlength="180" placeholder="Which roads are closed?" autocomplete="off">') + submit('Ask Relay') + '</form><hr><h3>Gemini Flash briefing</h3><p>Send fictional shift totals and open request details to Google for a draft. Local figures remain available without a server key.</p>' + btn('summary','Prepare Flash briefing','spark','outline') + '<h3>On-device handover</h3><p>On supported Chrome devices, Gemini Nano can draft a shift note locally from the current totals. Verify the draft against the figures. A factual summary works on every device.</p>' + btn('gemini', 'Prepare handover', 'spark', 'outline') + '<p id="handover" role="status"></p>');
  modal.querySelector('input').focus({
    preventScroll: true
  });
  if (chat.length) $('chat').lastElementChild.scrollIntoView({
    block: 'nearest'
  });
}
async function handover() {
  const el = $('handover'),
    facts = brief(s),
    model = globalThis.LanguageModel;
  el.textContent = facts + ' Checking on-device Gemini availability…';
  let session;
  try {
    if (!model || (await model.availability()) !== 'available') throw Error();
    session = await model.create();
    const result = await session.prompt('Write one short English shift handover for a fictional relief exercise using only these facts. Preserve the numbers. Do not give field instructions. ' + facts);
    el.textContent = 'Verified totals · ' + facts + '\n\nGemini Nano draft · ' + result;
  } catch {
    el.textContent = 'Local handover · ' + facts + '\n\nOn-device Gemini is unavailable here. This summary uses the exercise totals directly.';
  } finally {
    session?.destroy();
  }
}
function answer(q) {
  if (!q.trim()) return;
  chat.push([q, ask(s, q)]);
  chat = chat.slice(-8);
  assistant();
}
function download() {
  const rows = [['Exercise time', 'Agent', 'Decision', 'Evidence'], ...s.events.map(e => [clock(e.at), e.agent, e.title, e.detail])];
  const csv = rows.map(r => r.map(x => '"' + x.replaceAll('"', '""') + '"').join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', csv], {
    type: 'text/csv;charset=utf-8'
  }));
  a.download = 'relay-decisions.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function guide() {
  show('Run a flood exercise', '<p>Relay coordinates fictional relief deliveries across Hyderabad. Each browser has its own exercise. No real orders, vehicles or emergency services are connected.</p><ol class="guide"><li>Open <b>Ask Relay</b> and preview the Musi Bridge closure.</li><li>Choose <b>Scenario → Close Musi Bridge</b>. Inspect R-01 and the routing decision.</li><li>Add a critical request for 500 medical kits. Check the shortage, then restock a hub.</li><li>Press <b>Run</b> for one exercise minute every three seconds, or advance five minutes. Opening a dialog pauses the clock temporarily.</li><li>Export the decision log from Activity for review in Google Sheets.</li></ol><p>Agents prioritise urgent requests, reserve stock, compare travel time per unit and retry waiting work. A road can be excluded by rain or manual closure. The map is schematic. Use Resources and Requests for keyboard access to every location and vehicle.</p><p>Zoom with the map buttons and drag to pan. Exercise history stays in this browser until reset.</p>' + btn('scenario', 'Try a scenario', 'settings', 'primary'));
}
function fillDraft(fields,message) {
  const form=modal.querySelector('[data-form=request]');
  for (const key of ['site','item','qty','priority']) {
    const control=form.elements.namedItem(key);
    control.required=true;
    control.value=fields[key]??'';
  }
  $('review').textContent=message+' Review all fields. Fill blanks and confirm any cooling requirement.';
  modal.querySelector('details').open=false;
  form.elements.namedItem('site').focus();
}
const handlers = {
  ...extra.actions,
  parseAI:async()=>{
    const input=modal.querySelector('[name=report]');
    if (!input.reportValidity()) return;
    const text=input.value;
    $('review').textContent='Reading report…';
    const result=await consult('report',{text});
    if (!input.isConnected || !modal.open || input.value!==text) return;
    fillDraft(result.draft||parseReport(text),result.draft?result.model+' draft.':result.message+' Local extraction used.');
  },
  close: () => modal.close(),
  help: guide,
  ask: assistant,
  prompt: answer,
  gemini: handover,
  request: id => form('request', id),
  stock: id => form('stock', id),
  vehicle: id => details(s.fleet.find(v => v.id === id)),
  order: id => orderDetail(s.orders.find(o => o.id === id)),
  site: id => show(name(id), '<p>Exercise relief site</p>' + s.orders.filter(o => o.site === id).map(o => '<p>' + btn('order', o.id + ' · ' + o.qty + ' ' + units[o.item], 'list', 'link', o.id) + '</p>').join('') + btn('request', 'New request', 'plus', 'primary', id) + '<p>' + maps(id) + '</p>'),
  outlook: () => showOutlook(),
  scenario,
  roads: roadList,
  weather,
  export: download,
  road: id => commit({
    type: 'road',
    id: Number(id)
  }, 'Road conditions updated. Routes checked.'),
  rain: id => commit({
    type: 'rain',
    value: Number(id)
  }, 'Rainfall updated. Routes checked.'),
  fleet: id => commit({
    type: 'fleet',
    id
  }, 'Fleet availability updated.'),
  tick: () => commit({
    type: 'tick',
    n: 5
  }, 'Advanced five exercise minutes.'),
  play: () => {
    playing = !playing;
    render();
  },
  watch: () => {
    watch = !watch;
    follow = false;
    clearInterval(timer);
    source = null;
    weatherError = false;
    weather();
    if (watch) {
      refresh();
      timer = setInterval(refresh, 600000);
    }
  },
  follow: () => {
    follow = !follow;
    if (follow && source && source.value <= 80 && Date.now() - source.time < 3600000) handlers.sample();else weather();
  },
  sample: () => {
    if (source && Date.now() - source.time < 3600000) commit({
      type: 'rain',
      value: source.value
    }, 'City reading copied into the exercise.');else refresh();
  },
  in: () => {
    zoom = Math.min(3, zoom + .5);
    render();
  },
  out: () => {
    zoom = Math.max(1, zoom - .5);
    if (zoom === 1) center = [450, 220];
    render();
  },
  fit: () => {
    zoom = 1;
    center = [450, 220];
    render();
  },
  layers: () => {
    hazards = !hazards;
    render();
  },
  reset: () => show('Reset this exercise?', '<p>This clears local requests, changes and decision history. Export the log first if you need it.</p><div class="actions">' + btn('close', 'Cancel', '', 'outline') + btn('confirm', 'Reset exercise', 'reset', 'primary') + '</div>'),
  confirm: () => {
    playing = false;
    watch = false;
    follow = false;
    clearInterval(timer);
    source = null;
    actions = [];
    chat = [];
    s = replay([]);
    filter = 'All';
    hazards = true;
    try {
      localStorage.removeItem(key);
    } catch {
      notify('Could not clear browser storage.');
    }
    modal.close();
    handlers.fit();
    location.hash = 'operations';
  }
};
let drag = null,
  moved = false;
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.atlas') || zoom === 1) return;
  const svg = e.target.closest('.atlas');
  drag = {
    x: e.clientX,
    y: e.clientY,
    center,
    scale: 900 / zoom / svg.getBoundingClientRect().width
  };
  moved = false;
});
document.addEventListener('pointermove', e => {
  if (!drag || !$('atlas')) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) < 4) return;
  moved = true;
  center = drag.center.map((c, i) => {
    const size = i ? 440 : 900,
      pad = size / (2 * zoom);
    return Math.max(pad, Math.min(size - pad, c - [dx, dy][i] * drag.scale));
  });
  $('atlas').querySelector('svg').setAttribute('viewBox', [center[0] - 450 / zoom, center[1] - 220 / zoom, 900 / zoom, 440 / zoom].join(' '));
});
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => {
  drag = null;
  setTimeout(() => moved = false, 0);
});
document.addEventListener('keydown',e=>{
  if (!['Enter',' '].includes(e.key) || !e.target.matches('.marker[data-act]')) return;
  e.preventDefault();
  handlers[e.target.dataset.act]?.(e.target.dataset.id);
});
document.addEventListener('input',e=>{
  if (e.target.closest('[data-form=lab]')) $('results').textContent='Inputs changed. Compare strategies again.';
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b || moved || !Object.hasOwn(handlers, b.dataset.act)) return;
  delete modal.dataset.weather;
  handlers[b.dataset.act](b.dataset.id || '');
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target.dataset.form,
    a = Object.fromEntries(new FormData(e.target));
  if (f === 'ask') return answer(a.question);
  if (f === 'parse') return fillDraft(parseReport(a.report),'Local extraction.');
  if (['zone','lab','describe','pull'].includes(f)) return extra.form(f,a);
  if (f === 'request') {
    a.dueIn=Number(a.dueIn);
    a.cold=a.cold==='on';
  }
  if (f === 'rain') return handlers.rain(a.value);
  commit({
    ...a,
    qty: Number(a.qty),
    type: f === 'stock' ? 'restock' : 'request'
  }, f === 'stock' ? 'Stock received. Waiting requests checked.' : 'Request recorded. See Requests for allocations and shortages.');
});
document.addEventListener('change', e => {
  if (e.target.id === 'outlook-case') {
    showOutlook(e.target.value);
    $('outlook-case').focus();
  }
  if (e.target.id === 'filter') {
    filter = e.target.value;
    render();
    $('filter').focus();
  }
});
window.addEventListener('hashchange', () => {
  if (modal.open) modal.close();
  render();
  $('main').focus();
  window.scrollTo(0, 0);
});
setInterval(() => {
  if (playing && !modal.open) commit({
    type: 'tick',
    n: 1
  });
}, 3000);
render();

fetch('/api/relay',{signal:AbortSignal.timeout(4500)}).then(r=>r.json()).then(info=>{
  aiStatus=info.geminiConfigured?'Local dispatch · Gemini configured':'Local dispatch · Flash offline';
  if ($('aiMode')) $('aiMode').textContent=aiStatus;
}).catch(()=>{ /* A static copy can always run the local exercise. */ });
