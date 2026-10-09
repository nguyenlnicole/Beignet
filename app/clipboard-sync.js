'use strict';
// The controller is shared by browser code and Node regression tests.
class ClipboardSync {
  constructor({read,write,send,initiator=false,isActive=()=>true}){Object.assign(this,{read,write,send,initiator,isActive});this.stopped=false;this.initial=true;this.last=null;this.queue=Promise.resolve();}
  valid(text){return typeof text==='string'&&new TextEncoder().encode(text).length<=32768;}
  run(action){this.queue=this.queue.then(async()=>{if(!this.stopped&&this.isActive())await action();}).catch(()=>{});return this.queue;}
  poll(){return this.run(async()=>{
    const text=await this.read();if(this.stopped||!this.isActive()||!this.valid(text))return;
    if(this.initial){this.initial=false;this.last=text;if(this.initiator)this.send(text);}
    else if(text!==this.last){this.last=text;this.send(text);}
  });}
  receive(text){return this.run(async()=>{
    if(!this.valid(text))return;
    const applied=await this.write(text);if(applied){this.last=text;this.initial=false;}
  });}
  stop(){this.stopped=true;}
}
if(typeof module!=='undefined')module.exports={ClipboardSync};else globalThis.ClipboardSync=ClipboardSync;
