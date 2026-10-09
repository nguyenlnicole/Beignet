'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {keyboardPacket, mousePacket} = require('../app/input');
test('Win64 input packets encode modifier releases, extended keys and negative wheel values', () => {
  let packet = keyboardPacket('ControlRight', false);
  assert.equal(packet.length, 40); assert.equal(packet.readUInt32LE(0), 1);
  assert.equal(packet.readUInt16LE(8), 163); assert.equal(packet.readUInt32LE(12), 3);
  assert.equal(keyboardPacket('KeyA',true).readUInt16LE(8), 65);
  assert.equal(keyboardPacket('unknown',true), null);
  packet = mousePacket(0x8001,65535,32768);
  assert.equal(packet.readUInt32LE(0), 0); assert.equal(packet.readInt32LE(8), 65535); assert.equal(packet.readUInt32LE(20), 0x8001);
  assert.equal(mousePacket(0x800,0,0,-120).readInt32LE(16), -120);
});
