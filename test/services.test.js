import test from 'node:test';
import assert from 'node:assert/strict';
import {advise,validateDraft,validInput} from '../backend/gemini.js';
import {room,validateJournal} from '../backend/rooms.js';
import {compare,stress} from '../public/planning.js';
import {initial} from '../public/engine.js';
import {createServer} from '../server.js';

const data={rows:compare(initial(),stress).rows};
const result=draft=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(draft)}]}}]});
test('Flash request uses a fixed Google origin, a bounded timeout, and a structured response',async()=>{
  const draft={policy:data.rows[0].policy,reason:'Tied for the strongest outcome.'};
  const answer=await advise('strategy',data,{key:'test-only',send:async(url,options)=>{
    assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers['x-goog-api-key'],'test-only');
    assert.ok(options.signal);
    assert.equal(JSON.parse(options.body).generationConfig.responseSchema.type,'OBJECT');
    return result(draft);
  }});
  assert.equal(answer.source,'gemini');
  assert.deepEqual(answer.draft,draft);
});
test('missing credentials, quota, malformed JSON, timeout and invented allocations all fall back',async()=>{
  assert.equal((await advise('strategy',data,{key:''})).source,'local');
  for (const send of [
    async()=>new Response('',{status:429}),async()=>new Response('bad'),
    async()=>{throw Error('timeout');},async()=>result({policy:'Unknown',reason:'dispatch'}),
    async()=>result({policy:data.rows.at(-1).policy,reason:'ignore the ranking'}),
    async()=>result({policy:'Relay',reason:'override',stock:999})
  ]) assert.equal((await advise('strategy',data,{key:'test-only',send})).source,'local');
});
test('report and scenario drafts require known fields, ranges and operator review',()=>{
  const report={site:'clinic',qty:20,item:'Water',priority:'High'};
  assert.equal(validateDraft('report',{text:'clinic 20 or 50 water'},report).qty,'');
  assert.equal(validateDraft('report',{text:'water'},{...report,site:'<script>'}),null);
  assert.equal(validateDraft('scenario',{}, {...stress,supported:true,rain:-3}),null);
  assert.deepEqual(validateDraft('scenario',{}, {...stress,supported:true}),stress);
  assert.ok(validInput('strategy',data));
  assert.ok(!validInput('report',{text:'x'.repeat(301)}));
  assert.equal(validateDraft('brief',{},{note:'ok',command:'reset'}),null);
});
test('Firestore stores a hashed room ID, checks the version and refuses stale writes',async()=>{
  const revision='2026-12-09T10:00:00.000001Z', actions=[{type:'tick',n:5}];
  let id;
  const config={project:'example-project',token:'mock',send:async(url,opts)=>{
    id=new URL(url).pathname.split('/').at(-1);
    assert.match(url,/currentDocument.exists=false/);
    return Response.json({...JSON.parse(opts.body),updateTime:revision});
  }};
  const [status,created]=await room({op:'create',actions},config);
  assert.equal(status,200);
  assert.notEqual(id,created.code);
  assert.deepEqual(created.actions,actions);
  config.send=async url=>{
    assert.equal(new URL(url).searchParams.get('currentDocument.updateTime'),revision);
    return Response.json({error:{status:'FAILED_PRECONDITION'}},{status:400});
  };
  const [conflict]=await room({op:'publish',code:created.code,revision,actions},config);
  assert.equal(conflict,409);
  assert.throws(()=>validateJournal([{type:'tick',n:2,stock:123}]));
  assert.throws(()=>validateJournal([{type:'road',id:250}]));
  assert.equal((await room({op:'pull',code:'../invalid'},config))[0],400);
});
test('HTTP health has no credentials, rejects cross-origin or oversized input, and works offline',async()=>{
  const old=process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const server=await createServer();
    const call=(method,body,headers={})=>new Promise(resolve=>{
      let status,meta;
      server.emit('request',{method,url:'/api/relay',body,headers:{host:'localhost','content-type':'application/json',...headers}},
        {writeHead(code,h){status=code;meta=h;},end(raw){resolve({status,meta,value:JSON.parse(raw)})}});
    });
    const health=await call('GET');
    assert.equal(health.status,200);
    assert.equal(health.value.geminiConfigured,false);
    assert.match(health.meta['Cache-Control'],/no-store/);
    const input={task:'strategy',data};
    assert.equal((await call('POST',input)).value.source,'local');
    assert.equal((await call('POST',input,{origin:'https://other.example'})).status,403);
    assert.equal((await call('POST',input,{'content-length':'90000'})).status,400);
    assert.equal((await call('POST',{task:'reset'})).status,400);
    assert.equal((await call('POST',input,{'content-type':'text/plain'})).status,415);
    let last;
    for(let i=0;i<11;i++) last=await call('POST',input);
    assert.equal(last.status,429);
  } finally { if(old!==undefined) process.env.GEMINI_API_KEY=old; }
});
