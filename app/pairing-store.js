'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {makeCode,parseCode} = require('./security');
const LIFETIME = 31 * 24 * 60 * 60 * 1000;
class PairingStore {
  constructor(file, encryption, now = Date.now) { this.file=file;this.encryption=encryption;this.now=now;this.queue=Promise.resolve(); }
  serialized(action) { const next=this.queue.then(action);this.queue=next.catch(()=>{});return next; }
  get() { return this.serialized(async()=>{
    const now=this.now();let record;
    try {
      const ciphertext=await fs.readFile(this.file);
      record=JSON.parse(await this.encryption.decrypt(ciphertext));
      parseCode(record.code);
      if(record.version!==1 || !Number.isSafeInteger(record.createdAt) || record.expiresAt-record.createdAt!==LIFETIME || !Number.isSafeInteger(record.lastUsed))throw Error('Invalid saved pairing record.');
      if(now<record.lastUsed-60000 || now<record.createdAt)throw Error('The Windows clock moved backwards. Correct its date and time before sharing.');
    } catch(error) {
      if(error.code!=='ENOENT')throw Error('Cannot read the saved pairing code: '+error.message);
    }
    if(!record || now>=record.expiresAt)record={version:1,code:makeCode(),createdAt:now,expiresAt:now+LIFETIME,lastUsed:now};
    record.lastUsed=Math.max(record.lastUsed,now);
    const encrypted=await this.encryption.encrypt(JSON.stringify(record));
    await fs.mkdir(path.dirname(this.file),{recursive:true});
    const temporary=this.file+'.tmp';
    await fs.writeFile(temporary,encrypted,{mode:0o600});
    await fs.rename(temporary,this.file);
    return {...record};
  }); }
  revoke() { return this.serialized(()=>fs.rm(this.file,{force:true})); }
}
module.exports={PairingStore,LIFETIME};
