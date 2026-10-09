'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createHostIndicator } = require('../app/host-indicator');
function fixture() {
  const windows = []; const handlers = {}; let menu, stops = 0, indicator;
  class Window extends EventEmitter {
    constructor(options) { super(); this.options = options; this.webContents = new EventEmitter(); this.webContents.setWindowOpenHandler = () => {}; windows.push(this); }
    removeMenu() {}
    async loadFile() {}
    isDestroyed() { return !!this.destroyed; }
    destroy() { this.destroyed = true; this.emit('closed'); }
    showInactive() { this.shown = true; }
  }
  indicator = createHostIndicator({ BrowserWindow: Window,
    ipcMain: { handle(name, fn) { handlers[name] = fn; } },
    screen: { getPrimaryDisplay: () => ({ workArea: { x: -1920, y: 0, width: 1920, height: 1080 } }) },
    Menu: { buildFromTemplate(items) { menu = items; return { popup() {} }; } },
    onDisconnect() { stops++; indicator.hide(); }
  });
  return { indicator, windows, handlers, get menu() { return menu; }, get stops() { return stops; } };
}
test('Host logo context menu disconnects; normal cleanup does not end a new session', async () => {
  const f = fixture();
  assert.equal(await f.indicator.show(), true);
  const w = f.windows[0];
  assert.equal(w.shown, true);
  assert.equal(w.options.transparent, true);
  assert.equal(w.options.webPreferences.sandbox, true);
  w.webContents.mainFrame = {};
  assert.throws(() => f.handlers['indicator-menu']({sender: {}, senderFrame: {}}), /Untrusted/);
  assert.throws(() => f.handlers['indicator-menu']({sender: w.webContents, senderFrame: {}}), /Untrusted/);
  f.handlers['indicator-menu']({sender: w.webContents, senderFrame: w.webContents.mainFrame});
  assert.equal(f.menu[2].label, 'Disconnect');
  f.menu[2].click();
  assert.equal(f.stops, 1);
  await f.indicator.show();
  f.menu[2].click(); // A menu from the previous session has no authority.
  assert.equal(f.stops, 1);
  f.indicator.hide();
  assert.equal(f.stops, 1);
});
test('Losing the host indicator disconnects instead of leaving hidden control running', async () => {
  for (const event of ['closed', 'unresponsive', 'render-process-gone']) {
    const f = fixture(); await f.indicator.show();
    const w = f.windows[0];
    (event === 'render-process-gone' ? w.webContents : w).emit(event);
    assert.equal(f.stops, 1);
    assert.equal(w.destroyed, true);
  }
});
