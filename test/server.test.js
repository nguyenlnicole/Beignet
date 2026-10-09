'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { WebSocket } = require('ws');
const { createSignalServer } = require('../server');
const { makeCode, parseCode, roomId, seal, open } = require('../app/security');
function client(url) {
  const ws = new WebSocket(url), queue = [], waiters = [];
  ws.on('message', data => { const value = JSON.parse(data); if (waiters.length) waiters.shift()(value); else queue.push(value); });
  return { ws, next: () => queue.length ? Promise.resolve(queue.shift()) : new Promise(resolve => waiters.push(resolve)) };
}
test('Server pairs two peers, relays opaque ciphertext, rejects takeover, cleans up both peers', {timeout:10000}, async t => {
  const s = createSignalServer({port:0}); await once(s.server,'listening'); t.after(() => s.close());
  const url = 'ws://127.0.0.1:' + s.server.address().port + '/signal';
  const key = parseCode(makeCode()), room = roomId(key);
  const host = client(url); await once(host.ws,'open');
  host.ws.send(JSON.stringify({type:'join',version:2,role:'host',room})); assert.equal((await host.next()).type,'joined');
  const viewer = client(url); await once(viewer.ws,'open');
  viewer.ws.send(JSON.stringify({type:'join',version:2,role:'viewer',room}));
  assert.equal((await viewer.next()).type,'joined'); assert.equal((await viewer.next()).type,'ready'); assert.equal((await host.next()).type,'ready');
  const third = client(url); await once(third.ws,'open'); third.ws.send(JSON.stringify({type:'join',version:2,role:'viewer',room})); assert.equal((await third.next()).type,'error');
  const payload = seal(key,'host',{description:{type:'offer',sdp:'test'}});
  host.ws.send(JSON.stringify({type:'signal',payload}));
  const relayed = await viewer.next(); assert.equal(relayed.payload,payload);
  assert.equal(open(key,'host',relayed.payload,new Set()).description.sdp,'test');
  viewer.ws.close(); assert.equal((await host.next()).type,'left'); assert.equal(s.rooms.size,1);
  const serverClosed=once(s.rooms.get(room).host,'close'),closed=once(host.ws,'close'); host.ws.close(); await Promise.all([closed,serverClosed]);
  assert.equal(s.rooms.size,0);
});
test('Unknown host and malformed join fail closed', {timeout:10000}, async t => {
  const s = createSignalServer({port:0}); await once(s.server,'listening'); t.after(() => s.close());
  const url = 'ws://127.0.0.1:' + s.server.address().port + '/signal';
  const viewer = client(url); await once(viewer.ws,'open'); viewer.ws.send(JSON.stringify({type:'join',version:2,role:'viewer',room:'a'.repeat(64)}));
  assert.equal((await viewer.next()).type,'error');
  const malformed = client(url); await once(malformed.ws,'open'); const closed = once(malformed.ws,'close'); malformed.ws.send('{bad');
  assert.equal((await closed)[0],1008);
});

