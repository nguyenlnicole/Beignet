'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const {createSignalServer}=require('../server'),{SessionClient}=require('../app/session-client'),{makeCode,parseCode}=require('../app/security');
async function server(t){const s=createSignalServer({port:0});await once(s.server,'listening');t.after(()=>s.close());return s;}
function next(client,event){return once(client,event).then(args=>args[0]);}
test('Host stays online through repeated viewer reconnects using one code, with fresh authenticated sessions', {timeout:15000},async t=>{
  const s=await server(t),key=parseCode(makeCode()),url='ws://127.0.0.1:'+s.server.address().port+'/signal';
  const host=new SessionClient({url,role:'host',key});t.after(()=>host.close());await host.start();let priorToken;
  for(let i=0;i<5;i++){
    const viewer=new SessionClient({url,role:'viewer',key});t.after(()=>viewer.close());
    const hostReady=next(host,'ready'),viewerReady=next(viewer,'ready');await viewer.start();const [h,v]=await Promise.all([hostReady,viewerReady]);
    assert.notEqual(h.token,priorToken);if(priorToken)assert.equal(host.signal(priorToken,{stale:true}),false);priorToken=h.token;
    const got=next(viewer,'signal');host.signal(h.token,{test:i});assert.deepEqual((await got).data,{test:i});
    const waiting=next(host,'waiting');viewer.close();await waiting;assert.equal(host.stopped,false);assert.equal(s.rooms.size,1);
  }
});
test('Host automatically rejoins after its signaling socket is interrupted',{timeout:10000},async t=>{
  const s=await server(t),host=new SessionClient({url:'ws://127.0.0.1:'+s.server.address().port+'/signal',role:'host',key:parseCode(makeCode()),retryBase:20});
  t.after(()=>host.close());await host.start();const old=host.ws;
  const rejoined=new Promise(resolve=>host.on('waiting',message=>{if(message.startsWith('Waiting for'))resolve();}));
  old.terminate();await rejoined;assert.notEqual(host.ws,old);assert.equal(s.rooms.size,1);
});
test('Active hosting stops at credential expiry',{timeout:5000},async t=>{
  const s=await server(t);let now=100;
  const host=new SessionClient({url:'ws://127.0.0.1:'+s.server.address().port+'/signal',role:'host',key:parseCode(makeCode()),now:()=>now,expiresAt:200});
  t.after(()=>host.close());await host.start();const ended=next(host,'ended');now=200;assert.match(await ended,/expired/);assert.equal(host.stopped,true);
});
