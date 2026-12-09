import {createHash, randomBytes} from 'node:crypto';
import {replay} from '../public/engine.js';

// The room code is a bearer capability. Only its digest is stored in Firestore.
// Each write replaces one bounded action journal under an updateTime precondition.
// Replaying that journal derives stock and assignments together, never separately.
const fields = {
  surge:['kits','blankets','dueIn'], tick:['n'], request:['site','item','qty','priority','dueIn','cold'], restock:['site','item','qty'],
  road:['id'], rain:['value'], fleet:['id'], zone:['zone','wind','flood'], policy:['policy']
};
export function validateJournal(actions) {
  if (!Array.isArray(actions) || actions.length>500 ||
    !actions.every(a=>a && Object.hasOwn(fields,a.type) && typeof a.type==='string' &&
      Object.keys(a).every(k=>k==='type'||fields[a.type].includes(k))) ||
    actions.reduce((n,a)=>n+(a.type==='tick'?a.n:0),0)>1440) throw Error('Invalid journal');
  replay(actions);
}
export function roomConfigured() {
  return Boolean(process.env.K_SERVICE && /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(process.env.RELAY_FIRESTORE_PROJECT||''));
}
async function identity(send) {
  const r=await send('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',{
    headers:{'Metadata-Flavor':'Google'},signal:AbortSignal.timeout(2000),redirect:'error'
  });
  if (!r.ok) throw Error('Identity unavailable');
  return (await r.json()).access_token;
}
export async function room(input,{project=process.env.RELAY_FIRESTORE_PROJECT,send=fetch,token}={}) {
  const {op,revision,actions}=input;
  const code=op==='create'?randomBytes(24).toString('hex'):input.code;
  if (!['create','pull','publish'].includes(op) || typeof code!=='string' || !/^[a-f0-9]{48}$/.test(code))
    return [400,{error:'Check the room code.'}];
  if (op!=='pull') {
    try { validateJournal(actions); } catch { return [400,{error:'Use a valid exercise under 500 actions and one simulated day.'}]; }
  }
  if (op==='publish' && (typeof revision!=='string' || !/^[0-9TZ.:-]{20,35}$/.test(revision)))
    return [400,{error:'Pull the current revision first.'}];
  const id=createHash('sha256').update(code).digest('hex');
  const url='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/relayRooms/'+id;
  const auth=token || await identity(send);
  const options={headers:{Authorization:'Bearer '+auth,'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(4500)};
  const query=op==='create'?'?currentDocument.exists=false':op==='publish'?'?currentDocument.updateTime='+encodeURIComponent(revision):'';
  if (op!=='pull') Object.assign(options,{method:'PATCH',body:JSON.stringify({
    fields:{journal:{stringValue:JSON.stringify(actions)}}
  })});
  const r=await send(url+query,options);
  if (!r.ok) {
    const status=(await r.json().catch(()=>({}))).error?.status;
    if (r.status===409 || status==='FAILED_PRECONDITION') return [409,{error:'Another coordinator updated this room. Your local work is intact. Review it before pulling the latest version.'}];
    if (r.status===404) return [404,{error:'Room unavailable. Check its code.'}];
    throw Error('Room unavailable');
  }
  const doc=await r.json();
  const journal=JSON.parse(doc.fields.journal.stringValue);
  validateJournal(journal);
  return [200,{code,revision:doc.updateTime,actions:journal}];
}
