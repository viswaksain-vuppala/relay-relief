import {equipment, kg, name, roads, sectors, sector, exclusion, units, depots, goods} from './network.js';
import {clock, eta, remaining, order} from './engine.js';
import {compare, crossing, stress} from './planning.js';
import {overlay} from './map.js';
import {brief} from './assistant.js';

async function post(task,data) {
  const response=await fetch('/api/relay',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({task,data}),signal:AbortSignal.timeout(11000),redirect:'error'});
  const result=await response.json();
  if (!response.ok) throw Error(result.error || 'Service unavailable');
  return result;
}
export async function consult(task,data) {
  try {
    const result=await post(task,data);
    if (result.source==='gemini' && result.draft) return result;
    const reasons={'not-configured':'No server key configured.',quota:'Free quota unavailable.',unverified:'The draft did not pass checks.'};
    return {source:'local',message:reasons[result.reason] || 'Gemini is unavailable.'};
  } catch { return {source:'local',message:'Gemini is unavailable.'}; }
}
const minute=n=>n===null?'No route':n+' min';
const field=(label,id,value,min,max)=>'<label>'+label+'<input type="number" name="'+id+'" required min="'+min+'" max="'+max+'" value="'+value+'" '+(id==='rain'?'step="0.1"':'')+'></label>';
const note='<small>Use fictional data only. Gemini requests send the displayed exercise inputs to Google when configured. Local calculations work without a key.</small>';
const el=id=>document.getElementById(id);
export function panels({state,journal,replace,commit,runPlan,show,btn,table,esc,notify}) {
  const button=(action,label,id='',primary=false)=>btn(action,label,'',primary?'primary':'outline',id);
  let scenario, comparison, revision, code, backup;
  function compareRoute(id) {
    const s=state(), v=s.fleet.find(v=>v.id===id);
    if (!v?.job) return;
    const {original:a,alternative:b,closed,rain}=crossing(s,id);
    const paths=t=>t.edges.map(i=>roads[i].label).join(' / ') || 'No onward road';
    const diff=a.minutes===null || b.minutes===null?'':(b.minutes>a.minutes?'+':'')+(b.minutes-a.minutes)+' min';
    show(id+' · Musi Bridge comparison',
      '<p>'+name(order(s,v).site)+' · '+v.qty+' '+units[order(s,v).item]+'. This preview leaves the exercise unchanged.</p>'+
      overlay(a.edges,b.edges)+
      table(['Plan','Bridge','Remaining','Return time','Change'],[
        ['Blue · current',closed?'Closed':'Open',minute(a.minutes),minute(a.returning),'—'],
        ['Orange dashed · preview',closed?'Reopened':'Closed',minute(b.minutes),minute(b.returning),diff||'—']
      ])+'<p><b>Current</b> · '+paths(a)+'</p><p><b>Preview</b> · '+paths(b)+'</p>'+
      '<p>The planner excludes closed roads and roads beyond this vehicle’s exercise limits. It includes pickup and any return to a checkpoint.'+
      (rain!==s.rain?' Reopening also sets rain to '+rain+' mm/h.':'')+'</p>'+
      button('trace','Inspect decision',v.job),true);
  }
  function trace(id) {
    const s=state(),o=s.orders.find(o=>o.id===id);
    if (!o) return;
    const vehicles=s.fleet.filter(v=>v.job===id);
    const free=depots.filter(p=>!o.cold || p==='north').reduce((n,p)=>n+s.stock[p][goods.indexOf(o.item)],0);
    const stages=[
      ['Triage',o.priority+' · '+name(o.site)+' · due '+clock(o.due)+' IST'],
      ['Weather',s.rain+' mm/h · '+sectors.map(z=>z+' '+s.zones[z].flood+' cm, '+s.zones[z].wind+' km/h').join(' / ')],
      ['Supply',o.sent+' assigned · '+remaining(o)+' unassigned · '+free+' compatible units free · '+Math.max(0,remaining(o)-free)+' short'],
      ['Routing',vehicles.map(v=>v.id+' · '+minute(eta(s,v))+' '+button('compareRoute','Compare routes',v.id)).join(' ') || 'No active trip'],
      ['Dispatch',o.reason || (o.sent?'Stock reserved for assigned trips.':'No pending allocation.')],
      ['Fleet',o.done+' of '+o.qty+' received · '+o.onTime+' received by deadline']
    ];
    show(id+' · Decision history','<p>Local rules and graph search · '+o.qty+' '+units[o.item]+(o.cold?' · refrigerated':'')+'</p>'+
      '<ol class="steps">'+stages.map(([title,detail])=>'<li><strong>'+title+'</strong><div>'+detail+'</div></li>').join('')+'</ol>'+
      (o.reason?'<p>'+esc((o.exclusions||[]).join('. '))+'</p>':'')+
      o.decisions.map(d=>'<h3>'+clock(d.at)+' · '+d.vehicle+' selected under '+d.policy+'</h3><p>'+name(d.depot)+' · '+d.qty+' units · '+d.pickup+' min to pickup + '+d.delivery+' min to delivery.</p>'+
        table(['Other feasible vehicle','Depot','Units','ETA'],d.alternatives.map(a=>[a.vehicle,name(a.depot),a.qty,minute(a.minutes)]),'No other feasible vehicle and depot pair.')+
        (d.rejected.length?'<p>Excluded · '+esc(d.rejected.join('. '))+'</p>':'')).join(''),true);
  }
  function zones(selected='River') {
    const s=state(),z=s.zones[selected];
    show('Regional conditions','<p>Set fictional flood depth and wind by zone. Each vehicle has its own limits. City rainfall is handled separately.</p>'+
      table(['Zone','Flood','Wind','Roads','Edit'],sectors.map(k=>[k,s.zones[k].flood+' cm',s.zones[k].wind+' km/h',roads.filter(r=>sector(r)===k).length,button('zones','Edit '+k,k)]))+
      '<form data-form="zone"><h3>'+selected+' zone</h3><input type="hidden" name="zone" value="'+selected+'">'+
      field('Flood depth (cm)','flood',z.flood,0,150)+field('Wind (km/h)','wind',z.wind,0,250)+
      '<button class="primary">Update zone and replan</button></form>'+
      table(['Vehicle','Type','Payload','Max flood','Max wind','Excluded roads'],s.fleet.map(v=>{
        const x=equipment(v.id);
        return [v.id,x.kind,x.payload+' kg',x.flood+' cm',x.wind+' km/h',roads.filter(r=>exclusion(s,r,v)).length];
      }))+'<p>Only Secunderabad stores refrigerated medical kits. Unit weights in kg · '+Object.entries(kg).map(([k,n])=>k+' '+n).join(' / ')+'. All limits are exercise assumptions.</p>',true);
  }
  function lab(input=stress) {
    scenario={...input};
    show('Scenario lab','<p>Compare four dispatch rules on copies of this shift. Existing assignments stay in place. The clinic requests urgent medical kits. Tarnaka shelter requests blankets due in 45 minutes. Set either quantity to zero to omit it.</p>'+
      '<details><summary>Describe a scenario with Gemini</summary><form data-form="describe"><label>Exercise question<input required maxlength="300" name="text" placeholder="Close Musi Bridge, rain 15 mm/h, add 200 kits and 100 blankets"></label>'+note+'<button class="outline">Fill scenario</button></form></details>'+
      '<p id="scenarioStatus" role="status"></p><form data-form="lab"><label class="check"><input type="checkbox" name="bridge" '+(input.bridge?'checked':'')+'> Close Musi Bridge</label>'+
      '<div class="inputs">'+field('Rain (mm/h)','rain',input.rain,0,80)+field('Extra medical kits','qty',input.qty,0,9999)+field('Clinic deadline (minutes)','dueIn',input.dueIn,1,1440)+field('Extra shelter blankets','blankets',input.blankets||0,0,9999)+'</div>'+
      '<button class="primary">Compare strategies</button></form><div id="results" aria-live="polite"></div>',true);
    calculate(input);
  }
  function calculate(input) {
    const box=el('results');
    try {
      comparison=compare(state(),input);
      scenario={...input};
      const {rows,horizon,until}=comparison;
      const tied=rows.filter(r=>r.critical===rows[0].critical && r.onTime===rows[0].onTime && r.due===rows[0].due);
      box.innerHTML='<h3>Next '+horizon+' minutes · through '+until+' IST</h3>'+
        table(['Strategy','Arrive on time','Critical misses','All misses','Still due'],rows.map(r=>[r.policy,r.onTime,r.critical,r.missed,r.due]))+
        '<p>Arrivals and outstanding demand count units. Misses count requests due by the end of the preview, including earlier misses.</p>'+
        '<p><b>'+(tied.length>1?'Tied · '+tied.map(r=>r.policy).join(', '):'Best in this run · '+rows[0].policy)+'</b>. Ranked by fewest critical misses, then most on-time units, then least outstanding demand.</p>'+
        '<details><summary>How the strategies differ</summary><p>Relay prioritises urgency then travel minutes per unit. Nearest prioritises urgency then shortest total travel. FIFO serves the oldest request first. Deadline uses the earliest deadline within each priority. All respect stock, equipment and road limits.</p></details>'+
        '<div class="actions">'+button('review','Ask Gemini to review')+button('choose','Use '+rows[0].policy+' for future orders',rows[0].policy)+button('runPlan','Apply scenario with '+rows[0].policy,rows[0].policy,true)+'</div>'+note+
        '<p id="verdict" role="status">Local simulation. Choosing a policy changes future allocations only. Apply scenario also commits the displayed weather and requests. The clock stays paused.</p>';
    } catch { box.textContent='This preview exceeds the exercise limits. Reduce extra demand or start a fresh exercise.'; }
  }

  async function review() {
    const box=el('verdict');
    box.textContent='Checking the simulated outcomes with Gemini…';
    const result=await consult('strategy',{rows:comparison.rows});
    if (!box.isConnected) return;
    box.textContent=result.draft?result.model+' · '+result.draft.reason:result.message+' Local ranking remains available above.';
    if (result.draft && comparison.rows.some(r=>r.policy===result.draft.policy)) {
      box.insertAdjacentHTML('afterend',button('runPlan','Apply reviewed scenario · '+esc(result.draft.policy),result.draft.policy));
    }
  }
  async function summary() {
    const s=state();
    const facts=brief(s)+' '+s.orders.filter(o=>o.done<o.qty).slice(0,6).map(o=>o.id+' '+o.priority+' '+name(o.site)+' needs '+(o.qty-o.done)+' '+units[o.item]+' by '+clock(o.due)).join('. ');
    show('Shift briefing','<h3>Verified exercise figures</h3><p>'+esc(facts)+'</p><p id="draft" role="status">Requesting a Gemini draft…</p>');
    const box=el('draft'), result=await consult('brief',{facts});
    box.textContent=result.draft?result.model+' · Draft for review · '+result.draft.note:result.message+' Use the verified figures above.';
  }
  function rooms() {
    show('Shared exercise','<p>Local by default. Optional Firestore rooms share a versioned copy of the exercise. Publish and pull manually. A conflicting update is rejected so two operators cannot overwrite the same stock revision.</p>'+
      '<p id="roomStatus" role="status">Checking availability…</p><div id="roomTools"></div>'+
      (backup?button('restore','Restore previous local copy'):''));
    const box=el('roomStatus'),tools=el('roomTools');
    fetch('/api/relay',{signal:AbortSignal.timeout(5000)}).then(r=>r.json()).then(info=>{
      box.textContent=info.rooms?'Available. Anyone with a room code can read and update that exercise. Keep the code private.':'Shared storage is off on this deployment. Your exercise stays in this browser.';
      if (info.rooms) tools.innerHTML=button('createRoom','Create room from this exercise')+
        '<form data-form="pull"><label>Private room code<input autocomplete="off" required pattern="[a-f0-9]{48}" name="code" value="'+(code||'')+'"></label><p>Pull replaces the local exercise. You can restore the previous local copy until you reload.</p><button class="outline">Pull shared copy</button></form>'+
        (revision?button('publish','Publish local changes'):'');
    }).catch(()=>box.textContent='Shared storage unavailable. Local planning still works.');
  }
  async function sync(op,requestedCode=code) {
    const box=el('roomStatus');
    const snapshot=structuredClone(journal());
    box.textContent='Checking shared revision…';
    try {
      const result=await post('room',{op,code:requestedCode,revision,actions:op==='pull'?undefined:snapshot});
      if (!box.isConnected) return;
      if (op==='pull') {
        if (JSON.stringify(snapshot)!==JSON.stringify(journal())) throw Error('Local conditions changed. Pull again.');
        backup=snapshot;
        replace(result.actions);
      }
      code=result.code;
      revision=result.revision;
      rooms();
      notify('Room synced. Keep its code private.');
    } catch (err) { box.textContent=err.message; }
  }
  return {
    actions:{compareRoute,trace,zones:id=>zones(id||'River'),lab:()=>lab(),review,summary,rooms,
      runPlan:policy=>runPlan(policy,scenario),
      choose:policy=>commit({type:'policy',policy},policy+' selected for future orders.'),
      createRoom:()=>sync('create'),publish:()=>sync('publish'),restore:()=>{
        if (backup) { replace(backup); backup=null; revision=code=undefined; rooms(); }
      }},
    async form(type,a) {
      if (type==='zone') return commit({type,zone:a.zone,wind:Number(a.wind),flood:Number(a.flood)},'Zone applied. Routes checked.');
      if (type==='pull') return sync('pull',a.code);
      if (type==='lab') return calculate({bridge:a.bridge==='on',rain:Number(a.rain),qty:Number(a.qty),blankets:Number(a.blankets),dueIn:Number(a.dueIn)});
      if (type==='describe') {
        const box=el('scenarioStatus');
        box.textContent='Reading scenario…';
        const result=await consult('scenario',{text:a.text,rain:state().rain});
        if (!box.isConnected) return;
        if (result.draft) {
          lab(result.draft);
          el('scenarioStatus').textContent=result.model+' draft. Check the inputs before choosing a strategy.';
        } else box.textContent=result.message+' Set the three inputs below to run the same comparison locally.';
      }
    }
  };
}
