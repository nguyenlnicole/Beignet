'use strict';
const http = require('node:http');
const { WebSocketServer, WebSocket } = require('ws');
'use strict';
const {validateIce}=require('../app/security');
async function issueRelay(id,secret,request=fetch){
  if(!/^[a-zA-Z0-9_-]+$/.test(id)||!secret) throw Error('Missing TURN key ID or secret');
  const res=await request('https://rtc.live.cloudflare.com/v1/turn/keys/'+id+'/credentials/generate-ice-servers',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
    body:JSON.stringify({ttl:14400})
  });
  if(!res.ok) throw Error('TURN provider returned HTTP '+res.status);
  const list=validateIce((await res.json()).iceServers);
  if(!list.some(s=>s.username&&s.credential&&s.urls.some(u=>/^turns?:/.test(u)))) throw Error('Missing authenticated relay');
  return list;
}

function createSignalServer({ host = '127.0.0.1', port = 8080, maxConnections = 200 } = {}) {
  const rooms = new Map();

  let cached, pending, nextTry=0;
  async function relay(req,res) {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/json');
    const auth=req.headers.authorization||'';
    if(req.method!=='POST'||require('node:crypto').createHash('sha256').update(auth).digest('hex')!=='ab0e7f8a4c97c5d23ddafd83850360d9c4c62f4a806982b2b3b060c7a4edc548'){
      res.writeHead(403);res.end('{}');return;
    }
    try{
      if(!cached||cached.until<Date.now()){
        if(!pending){
          if(Date.now()<nextTry)throw Error();
          nextTry=Date.now()+30000;
          pending=issueRelay(process.env.TURN_KEY_ID,process.env.TURN_KEY_SECRET)
            .then(list=>{cached={until:Date.now()+600000,list};}).finally(()=>{pending=null;});
        }
        await pending;
      }
      res.end(JSON.stringify(cached.list));
    }catch{res.writeHead(503);res.end('{}');}
  }
  const server = http.createServer((req, res) => {
    if(req.url==='/relay')return relay(req,res);
    res.writeHead(req.url === '/health' ? 200 : 404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    res.end(req.url === '/health' ? 'BeignetRCD signaling OK\n' : 'Not found\n');
  });
  const wss = new WebSocketServer({ server, path: '/signal', maxPayload: 256 * 1024, perMessageDeflate: false });
  const send = (ws, data) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 512 * 1024) { ws.close(1013, 'Peer too slow'); return; }
    ws.send(JSON.stringify(data));
  };
  wss.on('connection', ws => {
    if (wss.clients.size > maxConnections) return ws.close(1013, 'Server busy');
    ws.alive = true; ws.count = 0; ws.window = Date.now();
    ws.on('pong', () => { ws.alive = true; });
    const joinTimer = setTimeout(() => ws.close(1008, 'Join timeout'), 10000);
    ws.on('error', () => {});
    ws.on('message', (data, binary) => {
      try {
        if (binary) throw new Error('Text only');
        if (Date.now() - ws.window > 1000) { ws.window = Date.now(); ws.count = 0; }
        if (++ws.count > 80 || ws.bufferedAmount > 512 * 1024) throw new Error('Rate limit');
        const msg = JSON.parse(data);
        if (!ws.room) {
          if (msg.type !== 'join' || msg.version !== 2 || typeof msg.room !== 'string' || !/^[a-f0-9]{64}$/.test(msg.room) || !['host', 'viewer'].includes(msg.role)) throw new Error('Invalid join or incompatible app version');
          let room = rooms.get(msg.room);
          if (!room && msg.role === 'viewer') { send(ws, { type: 'error', message: 'Host not found. Start sharing first and check the code and server.' }); return ws.close(); }
          if (!room) { room = {}; rooms.set(msg.room, room); }
          if (room[msg.role]) { send(ws, { type: 'error', code:msg.role==='host'?'HOST_BUSY':'VIEWER_BUSY', message: 'That session already has a ' + msg.role + '.' }); return ws.close(); }
          ws.room = msg.room; ws.role = msg.role; room[msg.role] = ws;
          clearTimeout(joinTimer);
          send(ws, { type: 'joined' });
          if (room.host && room.viewer) { send(room.host, { type: 'ready' }); send(room.viewer, { type: 'ready' }); }
        } else if (msg.type === 'drop' && ws.role === 'host') {
          const room = rooms.get(ws.room), viewer = room?.viewer;
          if (viewer) { delete room.viewer; send(viewer,{type:'left'}); viewer.close(1000,'Session ended'); }
          send(ws,{type:'left'});
        } else if (msg.type === 'signal' && typeof msg.payload === 'string' && msg.payload.length <= 250000) {
          const room = rooms.get(ws.room);
          if(!room || room[ws.role]!==ws)return ws.close(1008,'Inactive session');
          send(room && room[ws.role === 'host' ? 'viewer' : 'host'], { type: 'signal', payload: msg.payload });
        } else throw new Error('Invalid message');
      } catch { ws.close(1008, 'Invalid message'); }
    });
    ws.on('close', () => {
      clearTimeout(joinTimer);
      const room = rooms.get(ws.room);
      if (room && room[ws.role] === ws) {
        if (ws.role === 'viewer') { delete room.viewer; send(room.host,{type:'left'}); }
        else { rooms.delete(ws.room); if(room.viewer){send(room.viewer,{type:'left'});room.viewer.close(1000,'Host disconnected');} }
      }
    });
  });
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
  }, 15000);
  heartbeat.unref();
  server.listen(port, host);
  return { server, rooms, close: () => new Promise(resolve => { clearInterval(heartbeat); for (const ws of wss.clients) ws.terminate(); wss.close(() => server.close(resolve)); }) };
}
if (require.main === module) {
  const instance = createSignalServer({ host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 8080) });
  instance.server.on('listening', () => console.log('BeignetRCD signaling listening on port ' + instance.server.address().port));
  instance.server.on('error', e => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { createSignalServer };

