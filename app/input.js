'use strict';
const keyMap = {
  Backspace: 8, Tab: 9, Enter: 13, ShiftLeft: 160, ShiftRight: 161, ControlLeft: 162, ControlRight: 163,
  AltLeft: 164, AltRight: 165, Pause: 19, CapsLock: 20, Escape: 27, Space: 32, PageUp: 33, PageDown: 34,
  End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, PrintScreen: 44,
  Insert: 45, Delete: 46, MetaLeft: 91, MetaRight: 92, ContextMenu: 93, NumLock: 144, ScrollLock: 145,
  Semicolon: 186, Equal: 187, Comma: 188, Minus: 189, Period: 190, Slash: 191, Backquote: 192,
  BracketLeft: 219, Backslash: 220, BracketRight: 221, Quote: 222, NumpadMultiply: 106,
  NumpadAdd: 107, NumpadSubtract: 109, NumpadDecimal: 110, NumpadDivide: 111, NumpadEnter: 13
};
for (let i = 0; i < 26; i++) keyMap['Key' + String.fromCharCode(65 + i)] = 65 + i;
for (let i = 0; i < 10; i++) { keyMap['Digit' + i] = 48 + i; keyMap['Numpad' + i] = 96 + i; }
for (let i = 1; i <= 24; i++) keyMap['F' + i] = 111 + i;
const extended = new Set(['ControlRight', 'AltRight', 'MetaLeft', 'MetaRight', 'ContextMenu', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'NumpadDivide', 'NumpadEnter']);
function keyboardPacket(code, down) {
  const vk = keyMap[code];
  if (vk === undefined) return null;
  const b = Buffer.alloc(40); b.writeUInt32LE(1, 0); b.writeUInt16LE(vk, 8);
  b.writeUInt32LE((down ? 0 : 2) | (extended.has(code) ? 1 : 0), 12); return b;
}
function mousePacket(flags, x = 0, y = 0, data = 0) {
  const b = Buffer.alloc(40); b.writeInt32LE(x, 8); b.writeInt32LE(y, 12); b.writeInt32LE(data, 16); b.writeUInt32LE(flags, 20); return b;
}
function createInput() {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('This build needs 64-bit Windows.');
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const send = user32.func('uint32_t __stdcall SendInput(uint32_t count, const void *inputs, int size)');
  const asyncKey = user32.func('int16_t __stdcall GetAsyncKeyState(int key)');
  const lockWorkstation = user32.func('int __stdcall LockWorkStation()');
  const foreground = user32.func('uintptr_t __stdcall GetForegroundWindow()');
  const keys = new Set(), buttons = new Set();
  const buttonFlags = [[2, 4], [32, 64], [8, 16]];
  const emit = b => { if (b && send(1, b, 40) !== 1) throw new Error('Windows blocked remote input. Elevated or secure windows cannot be controlled by this app.'); };
  const release = () => {
    for (const code of keys) { try { emit(keyboardPacket(code, false)); } catch {} }
    for (const button of buttons) { try { emit(mousePacket(buttonFlags[button][1])); } catch {} }
    keys.clear(); buttons.clear();
  };
  return {
    release,
    isForeground:handle=>BigInt(foreground())===handle.readBigUInt64LE(0),
    lock:()=>{if(!lockWorkstation())throw Error('Windows could not lock the host.');},
    isDown: vk => (asyncKey(vk) & 0x8000) !== 0,
    apply(m) {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'release') return release();
      if (m.type === 'move' && Number.isFinite(m.x) && Number.isFinite(m.y)) {
        emit(mousePacket(0x8001, Math.round(Math.max(0, Math.min(1, m.x)) * 65535), Math.round(Math.max(0, Math.min(1, m.y)) * 65535)));
      } else if (m.type === 'button' && Number.isInteger(m.button) && buttonFlags[m.button] && typeof m.down === 'boolean') {
        emit(mousePacket(buttonFlags[m.button][m.down ? 0 : 1]));
        if (m.down) buttons.add(m.button); else buttons.delete(m.button);
      } else if (m.type === 'key' && typeof m.code === 'string' && typeof m.down === 'boolean') {
        const b = keyboardPacket(m.code, m.down); if (!b) return;
        emit(b); if (m.down) keys.add(m.code); else keys.delete(m.code);
      } else if (m.type === 'wheel' && Number.isFinite(m.delta)) {
        emit(mousePacket(0x0800, 0, 0, Math.round(Math.max(-1200, Math.min(1200, m.delta)))));
      } else if (m.type === 'text' && typeof m.text === 'string' && m.text.length <= 128) {
        for (let i = 0; i < m.text.length; i++) {
          const b = Buffer.alloc(40); b.writeUInt32LE(1, 0); b.writeUInt16LE(m.text.charCodeAt(i), 10);
          b.writeUInt32LE(4, 12); emit(b); b.writeUInt32LE(6, 12); emit(b);
        }
      }
    }
  };
}
module.exports = { createInput, keyboardPacket, mousePacket, keyMap };
