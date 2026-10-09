'use strict';
const crypto=require('node:crypto');
const {seal,open}=require('./security');
const nonce=()=>crypto.randomBytes(32).toString('hex');
const valid=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
class SessionCodec {
  constructor(key,role) { this.key=key;this.role=role;this.seen=new Set();this.dataSeen=new Set();this.ready=false;this.hostNonce=role==='host'?nonce():null; }
  handshake(message) { return JSON.stringify({kind:'handshake',payload:seal(this.key,this.role,message)}); }
  start() { return this.role==='host'?this.handshake({type:'hello',hostNonce:this.hostNonce}):null; }
  derive() { this.sessionKey=Buffer.from(crypto.hkdfSync('sha256',this.key,Buffer.from(this.hostNonce+this.viewerNonce,'hex'),Buffer.from('BeignetRCD/session/v2'),32)); }
  receive(packet) {
    const envelope=JSON.parse(packet);
    const sender=this.role==='host'?'viewer':'host';
    if(envelope.kind==='data') {
      if(!this.ready)throw Error('Signal before authentication.');
      return {data:open(this.sessionKey,sender,envelope.payload,this.dataSeen)};
    }
    if(envelope.kind!=='handshake' || this.ready)throw Error('Unexpected handshake.');
    const m=open(this.key,sender,envelope.payload,this.seen);
    if(this.role==='viewer' && m.type==='hello' && !this.hostNonce && valid(m.hostNonce)) {
      this.hostNonce=m.hostNonce;this.viewerNonce=nonce();this.derive();
      return {reply:this.handshake({type:'reply',hostNonce:this.hostNonce,viewerNonce:this.viewerNonce})};
    }
    if(this.role==='host' && m.type==='reply' && m.hostNonce===this.hostNonce && valid(m.viewerNonce)) {
      this.viewerNonce=m.viewerNonce;this.derive();this.ready=true;
      return {reply:this.handshake({type:'ack',hostNonce:this.hostNonce,viewerNonce:this.viewerNonce}),ready:true};
    }
    if(this.role==='viewer' && m.type==='ack' && this.viewerNonce && m.hostNonce===this.hostNonce && m.viewerNonce===this.viewerNonce) { this.ready=true;return {ready:true}; }
    throw Error('The pairing handshake is stale or invalid.');
  }
  encode(data) { if(!this.ready)throw Error('Peer is not authenticated.');return JSON.stringify({kind:'data',payload:seal(this.sessionKey,this.role,data)}); }
}
module.exports={SessionCodec};
