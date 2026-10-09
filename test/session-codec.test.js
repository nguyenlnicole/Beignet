'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {makeCode,parseCode}=require('../app/security'),{SessionCodec}=require('../app/session-codec');
function pair(key){const host=new SessionCodec(key,'host'),viewer=new SessionCodec(key,'viewer');const hello=host.start(),reply=viewer.receive(hello).reply,ack=host.receive(reply);assert.equal(ack.ready,true);assert.equal(viewer.receive(ack.reply).ready,true);return {host,viewer,hello,reply,ack:ack.reply};}
test('Repeated use of one code negotiates new keys; prior-session traffic and handshake replay are rejected',()=>{
  const key=parseCode(makeCode()),first=pair(key),second=pair(key);
  assert.notDeepEqual(first.host.sessionKey,second.host.sessionKey);
  const data=first.host.encode({sdp:'test'});assert.deepEqual(first.viewer.receive(data).data,{sdp:'test'});
  assert.throws(()=>first.viewer.receive(data));assert.throws(()=>second.viewer.receive(data));
  const freshHost=new SessionCodec(key,'host');assert.throws(()=>freshHost.receive(first.reply));
  const freshViewer=new SessionCodec(key,'viewer');freshViewer.receive(first.hello);assert.throws(()=>freshViewer.receive(first.ack));
});
test('Unpaired or wrong-key clients cannot send session data',()=>{
  const host=new SessionCodec(parseCode(makeCode()),'host'),viewer=new SessionCodec(parseCode(makeCode()),'viewer');
  assert.throws(()=>viewer.receive(host.start()));assert.throws(()=>host.encode({sdp:'test'}));
});
