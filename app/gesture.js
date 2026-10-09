'use strict';
class ExitGesture {
  constructor(windowMs = 1100) { this.windowMs = windowMs; this.last = null; this.held = false; }
  press(now) {
    if (this.held) return false;
    this.held = true;
    if (this.last !== null && now - this.last <= this.windowMs && now >= this.last) { this.last = null; return true; }
    this.last = now;
    return false;
  }
  release() { this.held = false; }
  reset() { this.last = null; this.held = false; }
}
module.exports = { ExitGesture };
