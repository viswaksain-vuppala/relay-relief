import { sites, name, goods } from './network.js';

// Extract only supported fields. Ambiguous or missing facts are left blank
// for a coordinator. A field report never changes inventory by itself.
const aliases = {
  clinic: ['अफजलगंज','क्लिनिक','afzalgunj', 'afzal gunj', 'clinic', 'అఫ్జల్‌గంజ్'],
  camp: ['मेहदीपट्टनम','mehdipatnam', 'camp', 'మెహదీపట్నం'],
  hall: ['तारनाका','tarnaka', 'shelter', 'తార్నాక'],
  school: ['मलकपेट','malakpet', 'school', 'మలక్‌పేట్'],
  Water: ['पानी','water', 'drinking packs', 'నీరు', 'నీళ్లు'],
  Food: ['भोजन','खाना','meals', 'meal', 'food', 'rations', 'ఆహారం'],
  Medical: ['दवा','चिकित्सा','medical', 'medicine', 'medicines', 'first aid', 'మందులు'],
  Blankets: ['कंबल','blanket', 'blankets', 'దుప్పట్లు']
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
  const priority = /तुरंत|critical|life threatening|immediate|అత్యవసరం/.test(text) ? 'Critical' : /जरूरी|urgent|high|asap|వెంటనే/.test(text) ? 'High' : /standard|routine|normal/.test(text) ? 'Standard' : '';
  return {
    site: match(text, sites),
    item: match(text, goods),
    qty,
    priority
  };
}
export const example = 'Urgent, Mehdipatnam camp needs 180 water packs.';
