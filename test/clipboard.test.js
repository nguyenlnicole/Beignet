'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ClipboardSync}=require('../app/clipboard-sync'),{validClipboard}=require('../app/clipboard-policy');
test('Clipboard propagates changes in both directions without repeated echoes',async()=>{
  let a='laptop text',b='host text',toA=[],toB=[];
  const viewer=new ClipboardSync({initiator:true,read:async()=>a,write:async t=>{a=t;return true;},send:t=>toB.push(t)});
  const host=new ClipboardSync({read:async()=>b,write:async t=>{b=t;return true;},send:t=>toA.push(t)});
  await host.poll();await viewer.poll();await host.receive(toB.shift());assert.equal(b,a);
  await host.poll();assert.equal(toA.length,0);
  b='copied on host';await host.poll();await viewer.receive(toA.shift());await viewer.poll();assert.equal(a,b);assert.equal(toB.length,0);
  viewer.stop();a='after disconnect';await viewer.poll();assert.equal(toB.length,0);
});
test('Clipboard limits use UTF-8 bytes; disabled/stale sessions do not write',async()=>{
  assert.equal(validClipboard('x'.repeat(32768)),true);assert.equal(validClipboard('x'.repeat(32769)),false);assert.equal(validClipboard('😀'.repeat(8193)),false);
  let writes=0;const sync=new ClipboardSync({read:async()=>'',write:async()=>{writes++;return true;},send:()=>{}});
  await sync.receive('x'.repeat(32769));assert.equal(writes,0);sync.stop();await sync.receive('secret');assert.equal(writes,0);
});
