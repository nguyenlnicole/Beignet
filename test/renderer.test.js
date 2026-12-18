'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function harness(){
  const elements=new Map();function element(id){if(!elements.has(id))elements.set(id,{id,value:'',checked:false,hidden:false,style:{},classList:{toggle(){},add(){},remove(){}},setAttribute(){},addEventListener(){},focus(){},play:async()=>{},setPointerCapture(){}});return elements.get(id);}
  element('server').value='ws://localhost:8080/signal';element('ice').value='[]';element('quality').value='balanced';element('audio').checked=true;element('clipboard').checked=true;
  let handler,captures=0;const requests=[],signals=[],connections=[];
  const video={kind:'video',readyState:'live',getSettings:()=>({cursor:'never'}),stop(){this.stopped=true;}},audio={kind:'audio',readyState:'live',stop(){this.stopped=true;}};
  const stream={getVideoTracks:()=>[video],getAudioTracks:()=>[audio],getTracks:()=>[video,audio]};
  class Peer{
    constructor(){this.tracks=[];this.channels=[];this.connectionState='new';connections.push(this);}
    addTrack(track){this.tracks.push(track);return {getParameters:()=>({encodings:[{}]}),setParameters:async()=>{}};}
    createDataChannel(label){const c={label,readyState:'connecting',close(){this.readyState='closed';}};this.channels.push(c);return c;}
    async createOffer(){return {type:'offer',sdp:'fake-offer'};}async createAnswer(){return {type:'answer',sdp:'fake-answer'};}
    async setLocalDescription(d){this.localDescription=d;}async setRemoteDescription(d){this.remoteDescription=d;}async addIceCandidate(){}close(){this.closed=true;}
  }
  const context=vm.createContext({document:{getElementById:element,body:{classList:{add(){},remove(){}}}},navigator:{mediaDevices:{getDisplayMedia:async r=>{captures++;requests.push(r);return stream;}}},RTCPeerConnection:Peer,MediaStream:class{constructor(){this.tracks=[];}addTrack(t){this.tracks.push(t);}},TextEncoder,Date,JSON,Error,Promise,console,
    setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},cancelAnimationFrame(){},requestAnimationFrame:()=>1,localStorage:{getItem:()=>'',setItem(){}},
    window:{addEventListener(){},confirm:()=>false,desk:{events:fn=>{handler=fn;},start:async()=>({code:'CL1.test',iceServers:[],expiresAt:Date.now()+10000}),signal:async(token,data)=>signals.push({token,data}),connected:async()=>true,stop:async()=>{},peerFailed:async()=>{},window(){},copy:async()=>{},revoke:async()=>{}}}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../app/clipboard-sync.js'),'utf8'),context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../app/renderer.js'),'utf8'),context);
  element('server').value='ws://localhost:8080/signal';
  return {context,element,connections,signals,requests,video,audio,captures:()=>captures,start:()=>element('form').onsubmit({preventDefault(){}}),event:async e=>{handler(e);await vm.runInContext('eventQueue',context);}};
}
test('Host renderer keeps one capture across reconnects, includes audio, and ignores stale signals',async()=>{
  const h=harness();h.element('hostTab').onclick();await h.start();assert.equal(h.captures(),1);assert.equal(h.requests[0].audio.echoCancellation,false);
  await h.event({type:'ready',payload:{token:'first'}});assert.equal(h.connections[0].tracks.length,2);assert.deepEqual(h.connections[0].channels.map(c=>c.label),['control','pointer','clipboard']);
  await h.event({type:'reset-peer'});assert.equal(h.connections[0].closed,true);assert.equal(h.video.stopped,undefined);
  await h.event({type:'waiting',payload:'Ready'});await h.event({type:'ready',payload:{token:'second'}});
  assert.equal(h.captures(),1);assert.equal(h.connections[1].tracks.length,2);
  await h.event({type:'signal',payload:{token:'first',data:{description:{type:'answer',sdp:'stale'}}}});assert.equal(h.connections[1].remoteDescription,undefined);
  await h.event({type:'ended',payload:'Stopped'});assert.equal(h.video.stopped,true);assert.equal(h.audio.stopped,true);
});

test('Viewer waits for video and keeps audio and video in one stream',async()=>{
 const h=harness();h.element('viewerTab').onclick();await h.start();
 await h.event({type:'ready',payload:{token:'p'}});
 const c=h.connections[0],v=h.element('video');c.connectionState='connected';
 c.ondatachannel({channel:{label:'control',readyState:'open'}});
 assert.match(h.element('sessionLabel').textContent,/first screen/);
 c.ontrack({track:h.video});const media=v.srcObject;c.ontrack({track:h.audio});
 assert.equal(v.srcObject,media);assert.equal(media.tracks.length,2);
 v.onplaying();assert.equal(h.element('setup').hidden,false);
 v.videoWidth=1280;v.videoHeight=720;v.onplaying();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.element('setup').hidden,true);assert.equal(h.element('desktop').hidden,false);
});

