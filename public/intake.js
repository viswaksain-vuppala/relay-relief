import { sites, name, goods } from './network.js';

// Extract only supported fields. Ambiguous or missing facts are left blank
// for a coordinator. A field report never changes inventory by itself.
const aliases = {
  clinic: ['afzalgunj', 'afzal gunj', 'clinic', 'అఫ్జల్‌గంజ్'],
  camp: ['mehdipatnam', 'camp', 'మెహదీపట్నం'],
  hall: ['tarnaka', 'shelter', 'తార్నాక'],
  school: ['malakpet', 'school', 'మలక్‌పేట్'],
  Water: ['water', 'drinking packs', 'నీరు', 'నీళ్లు'],
  Food: ['meals', 'meal', 'food', 'rations', 'ఆహారం'],
  Medical: ['medical', 'medicine', 'medicines', 'first aid', 'మందులు'],
  Blankets: ['blanket', 'blankets', 'దుప్పట్లు']
};
function match(text, keys) {
  const found = keys.filter(k => aliases[k].some(a => /^[a-z ]+$/.test(a) ? (' ' + text + ' ').includes(' ' + a + ' ') : text.includes(a)));
  return found.length === 1 ? found[0] : '';
}
export function parseReport(raw) {
  if (typeof raw !== 'string' || raw.length > 300) throw Error('Use up to 300 characters.');
  const text = raw.toLowerCase().replace(/[^\p{L}\p{M}\d]+/gu, ' ').trim();
  const numbers = raw.match(/[+-]?\d+(?:[.,]\d+)*/g) || [];
  const qty = numbers.length === 1 && /^[1-9]\d{0,3}$/.test(numbers[0]) ? Number(numbers[0]) : '';
  const priority = /critical|life threatening|immediate|అత్యవసరం/.test(text) ? 'Critical' : /urgent|high|asap|వెంటనే/.test(text) ? 'High' : /standard|routine|normal/.test(text) ? 'Standard' : '';
  return {
    site: match(text, sites),
    item: match(text, goods),
    qty,
    priority
  };
}
export const example = 'Urgent, Mehdipatnam camp needs 180 water packs.';
