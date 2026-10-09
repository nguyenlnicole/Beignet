'use strict';
const crypto = require('node:crypto');
function makeCode() { return 'CL1.' + crypto.randomBytes(32).toString('base64url'); }
function parseCode(code) {
  if (typeof code !== 'string' || !/^CL1\.[A-Za-z0-9_-]{43}$/.test(code.trim())) throw new Error('Paste the complete CL1 pairing code.');
  const key = Buffer.from(code.trim().slice(4), 'base64url');
  if (key.length !== 32 || key.toString('base64url') !== code.trim().slice(4)) throw new Error('Invalid pairing code.');
  return key;
}
function roomId(key) { return crypto.createHash('sha256').update('clearlink-room-v1').update(key).digest('hex'); }
function seal(key, role, message) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('clearlink-v1/' + role));
  const body = Buffer.concat([cipher.update(JSON.stringify(message), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}
function open(key, senderRole, packet, seen) {
  if (typeof packet !== 'string' || packet.length > 250000) throw new Error('Invalid signal.');
  const raw = Buffer.from(packet, 'base64');
  if (raw.length < 29) throw new Error('Invalid signal.');
  const nonce = raw.subarray(0, 12).toString('hex');
  if (seen.has(nonce) || seen.size >= 10000) throw new Error('Repeated signal or session limit.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  decipher.setAAD(Buffer.from('clearlink-v1/' + senderRole));
  decipher.setAuthTag(raw.subarray(12, 28));
  const message = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
  seen.add(nonce);
  return message;
}
function validateServer(value) {
  const url = new URL(value);
  if (url.username || url.password || url.hash) throw new Error('Use a signaling URL without credentials or a fragment.');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'wss:' && !(local && url.protocol === 'ws:')) throw new Error('Internet signaling requires wss://. Only localhost may use ws://.');
  return url.href;
}
function validateIce(value) {
  const servers = typeof value === 'string' ? JSON.parse(value || '[]') : value;
  if (!Array.isArray(servers) || servers.length > 12) throw new Error('ICE settings must be a JSON array with at most 12 servers.');
  return servers.map(s => {
    if (!s || typeof s !== 'object') throw new Error('Invalid ICE server.');
    const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
    if (!urls.length || urls.length > 8 || urls.some(u => typeof u !== 'string' || u.length > 2048 || !/^(stun|stuns|turn|turns):[^\s]+$/.test(u))) throw new Error('Use valid STUN/TURN URLs.');
    if (s.username != null && typeof s.username !== 'string' || s.credential != null && typeof s.credential !== 'string') throw new Error('TURN credentials must be strings.');
    return { urls, ...(s.username != null ? { username: s.username } : {}), ...(s.credential != null ? { credential: s.credential } : {}) };
  });
}
module.exports = { makeCode, parseCode, roomId, seal, open, validateServer, validateIce };
