import {advise,validInput,modelName} from '../backend/gemini.js';
import {room,roomConfigured} from '../backend/rooms.js';

const windows=new Map();
function allowed(ip) {
  const minute=Math.floor(Date.now()/60000);
  if (windows.size>1500) for (const [key,row] of windows) if (row.minute!==minute) windows.delete(key);
  for (const [key,limit] of [['all',60],['ip:'+ip,10]]) {
    let row=windows.get(key);
    if (!row || row.minute!==minute) windows.set(key,row={minute,count:0});
    if (++row.count>limit) return false;
  }
  return true;
}
async function read(req) {
  const max=65536;
  if (Number(req.headers['content-length'])>max) throw Error();
  if (req.body!==undefined) {
    const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
    if (Buffer.byteLength(raw)>max) throw Error();
    return JSON.parse(raw);
  }
  const parts=[];
  let bytes=0;
  for await (const part of req) {
    bytes+=part.length;
    if (bytes>max) throw Error();
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString());
}
export default async function handler(req,res) {
  const reply=(code,value)=>{
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});
    res.end(req.method==='HEAD'?undefined:JSON.stringify(value));
  };
  if (['GET','HEAD'].includes(req.method)) return reply(200,{ok:true,version:2,
    geminiConfigured:Boolean(process.env.GEMINI_API_KEY),model:modelName(),rooms:roomConfigured()});
  if (req.method!=='POST') return reply(405,{error:'Use POST.'});
  const h=req.headers;
  if (h['sec-fetch-site']==='cross-site' || (h.origin && !['https://'+h.host,'http://'+h.host].includes(h.origin)))
    return reply(403,{error:'Use this site.'});
  if (h['content-type']?.split(';')[0]!=='application/json') return reply(415,{error:'JSON required.'});
  const ip=process.env.VERCEL?h['x-real-ip']:req.socket?.remoteAddress;
  if (!allowed(ip)) return reply(429,{error:'Please wait a minute. Local planning remains available.'});
  let input;
  try { input=await read(req); } catch { return reply(400,{error:'Invalid or oversized input.'}); }
  try {
    if (input?.task==='room') {
      if (!roomConfigured()) return reply(503,{error:'Shared rooms are off. Continue locally.'});
      const [code,result]=await room(input.data);
      console.info(JSON.stringify({severity:'INFO',event:'room',status:code}));
      return reply(code,result);
    }
    if (typeof input?.task!=='string' || !validInput(input.task,input.data) || JSON.stringify(input.data).length>2400)
      return reply(400,{error:'Check the exercise inputs.'});
    const start=Date.now();
    const result=await advise(input.task,input.data);
    console.info(JSON.stringify({severity:'INFO',event:input.task,source:result.source,reason:result.reason,elapsedMs:Date.now()-start}));
    return reply(200,result);
  } catch { return reply(503,{error:'Service unavailable. Local planning remains available.'}); }
}
