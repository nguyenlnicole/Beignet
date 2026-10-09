'use strict';
const {EventEmitter}=require('node:events');
const {randomUUID}=require('node:crypto');
const {WebSocket}=require('ws');
const {roomId}=require('./security');
const {SessionCodec}=require('./session-codec');
class SessionClient extends EventEmitter {
  constructor({url,role,key,expiresAt=Infinity,now=Date.now,retryBase=1000}) {
    super();Object.assign(this,{url,role,key,expiresAt,now,retryBase});this.attempt=0;this.stopped=false;this.joined=false;this.peerToken=null;
  }
  start() {
    this.expiry=setInterval(()=>{if(this.now()>=this.expiresAt)this.finish('The 31-day pairing code expired. Start sharing to create a new code.');},1000);
    this.expiry.unref();
    return new Promise((resolve,reject)=>{this.resolve=resolve;this.reject=reject;this.connect();});
  }
  connect() {
    if(this.stopped)return;
    if(this.now()>=this.expiresAt)return this.finish('The pairing code has expired.');
    const ws=new WebSocket(this.url,{maxPayload:256*1024,handshakeTimeout:10000,perMessageDeflate:false});this.ws=ws;
    let joined=false;
    const timer=setTimeout(()=>ws.terminate(),12000);this.joinTimer=timer;
    ws.on('open',()=>ws.send(JSON.stringify({type:'join',role:this.role,room:roomId(this.key),version:2})));
    ws.on('error',()=>{});
    ws.on('message',data=>{
      if(this.stopped || this.ws!==ws)return;
      try {
        const m=JSON.parse(data);
        if(m.type==='joined') {
          clearTimeout(timer);joined=true;this.joined=true;this.attempt=0;
          if(this.resolve){this.resolve();this.resolve=null;this.reject=null;}
          this.emit('waiting','Waiting for your other computer.');
        } else if(m.type==='ready') {
          this.reset();this.peerToken=randomUUID();this.codec=new SessionCodec(this.key,this.role);
          const start=this.codec.start();if(start)this.sendRaw(start);
          this.authTimer=setTimeout(()=>this.dropPeer('The other computer could not authenticate.'),15000);
        } else if(m.type==='signal' && this.codec) {
          const result=this.codec.receive(m.payload);
          if(result.reply)this.sendRaw(result.reply);
          if(result.ready){clearTimeout(this.authTimer);this.emit('ready',{token:this.peerToken});}
          if(result.data)this.emit('signal',{token:this.peerToken,data:result.data});
        } else if(m.type==='left') {
          if(this.role==='host'){this.reset();this.emit('waiting','Viewer disconnected. Ready for the same pairing code.');}
          else this.finish('Host disconnected. You can reconnect with the same unexpired code.');
        } else if(m.type==='error') {
          if(this.role==='host' && this.joined && m.code==='HOST_BUSY')ws.close();
          else this.finish(String(m.message).slice(0,250));
        }
      } catch { this.dropPeer('Could not authenticate this connection.'); }
    });
    ws.on('close',()=>{
      clearTimeout(timer);if(this.stopped || this.ws!==ws)return;
      this.reset();
      if(this.role!=='host' || !this.joined)return this.finish('Signaling connection closed. Check the server and reconnect.');
      const delay=Math.min(30000,this.retryBase*2**Math.min(this.attempt++,5));
      this.emit('waiting','Connection service unavailable. Retrying automatically…');
      this.retry=setTimeout(()=>this.connect(),delay);
    });
  }
  reset() { clearTimeout(this.authTimer);this.codec=null;this.peerToken=null;this.emit('reset'); }
  sendRaw(payload) {
    if(this.now()>=this.expiresAt){this.finish('The pairing code expired.');return;}
    if(this.ws?.readyState!==WebSocket.OPEN)throw Error('Connection service unavailable.');
    this.ws.send(JSON.stringify({type:'signal',payload}));
  }
  signal(token,data) {
    if(token!==this.peerToken || !this.codec?.ready)return false;
    this.sendRaw(this.codec.encode(data));return true;
  }
  dropPeer(reason) {
    if(this.role==='host') {
      this.reset();
      if(this.ws?.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify({type:'drop'}));
      this.emit('waiting',reason+' Waiting for another connection.');
    } else this.finish(reason);
  }
  finish(reason) {
    if(this.stopped)return;
    if(this.reject){this.reject(new Error(reason));this.reject=null;this.resolve=null;}
    this.close();this.emit('ended',reason);
  }
  close() {
    this.stopped=true;clearTimeout(this.retry);clearTimeout(this.joinTimer);clearTimeout(this.authTimer);clearInterval(this.expiry);
    if(this.ws){this.ws.removeAllListeners();this.ws.on('error',()=>{});this.ws.terminate();}
  }
}
module.exports={SessionClient};
