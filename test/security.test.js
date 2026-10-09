'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeCode, parseCode, roomId, seal, open, validateServer, validateIce } = require('../app/security');
test('Pairing secret authenticates signals, detects tampering and rejects replays/reflections', () => {
  const key = parseCode(makeCode()), seen = new Set();
  assert.equal(roomId(key).length, 64);
  const message = {description:{type:'offer',sdp:'secret fingerprint'}};
  const packet = seal(key, 'host', message);
  assert.deepEqual(open(key, 'host', packet, seen), message);
  assert.throws(() => open(key, 'host', packet, seen));
  assert.throws(() => open(key, 'viewer', packet, new Set()));
  assert.throws(() => open(parseCode(makeCode()), 'host', packet, new Set()));
  const raw = Buffer.from(packet, 'base64'); raw[30] ^= 1;
  assert.throws(() => open(key, 'host', raw.toString('base64'), new Set()));
});
test('Rejects weak codes, insecure internet signaling and malformed ICE settings', () => {
  for (const code of ['', '123456', 'CL1.short']) assert.throws(() => parseCode(code));
  assert.equal(validateServer('ws://localhost:8080/signal'), 'ws://localhost:8080/signal');
  assert.equal(validateServer('wss://desk.example/signal'), 'wss://desk.example/signal');
  for (const url of ['ws://desk.example/signal','https://desk.example','wss://u:p@desk.example']) assert.throws(() => validateServer(url));
  assert.deepEqual(validateIce('[{"urls":"turn:relay.example:3478","username":"user","credential":"temporary"}]')[0].urls, ['turn:relay.example:3478']);
  for (const value of ['{}','[{"urls":"https://bad.example"}]','[{"urls":5}]']) assert.throws(() => validateIce(value));
});
