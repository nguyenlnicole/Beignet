'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {ExitGesture} = require('../app/gesture');
test('Two separate Ctrl+Esc presses exit; held keys never count twice', () => {
  const g = new ExitGesture();
  assert.equal(g.press(0), false);
  assert.equal(g.press(100), false);
  assert.equal(g.press(300), false);
  g.release(); assert.equal(g.press(500), true);
});
test('Slow presses and focus reset do not trigger an exit', () => {
  const g = new ExitGesture();
  g.press(0); g.release(); assert.equal(g.press(1500), false);
  g.reset(); assert.equal(g.press(1600), false);
  g.release(); assert.equal(g.press(1700), true);
});
