'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {PairingStore,LIFETIME}=require('../app/pairing-store');
function encryption(){
  const key=crypto.randomBytes(32);
  return {encrypt:async text=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);const data=Buffer.concat([c.update(text),c.final()]);return Buffer.concat([iv,c.getAuthTag(),data]);},decrypt:async data=>{const d=crypto.createDecipheriv('aes-256-gcm',key,data.subarray(0,12));d.setAuthTag(data.subarray(12,28));return Buffer.concat([d.update(data.subarray(28)),d.final()]).toString();}};
}
test('31-day code survives restarts without extending expiry; exact expiry rotates and revocation invalidates',async t=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'beignet-pairing-'));t.after(()=>fs.rm(folder,{recursive:true,force:true}));
  const file=path.join(folder,'pairing.bin'),crypt=encryption();let time=1800000000000;
  let store=new PairingStore(file,crypt,()=>time);const first=await store.get();assert.equal(first.expiresAt-first.createdAt,31*86400000);
  assert.equal((await fs.readFile(file)).includes(Buffer.from(first.code)),false);
  time+=LIFETIME-1;store=new PairingStore(file,crypt,()=>time);const again=await store.get();assert.equal(again.code,first.code);assert.equal(again.expiresAt,first.expiresAt);
  time++;const expired=await store.get();assert.notEqual(expired.code,first.code);await store.revoke();assert.notEqual((await store.get()).code,expired.code);
});
test('Storage corruption and encryption failure fail closed; simultaneous requests keep one code',async t=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'beignet-pairing-'));t.after(()=>fs.rm(folder,{recursive:true,force:true}));
  const file=path.join(folder,'pairing.bin'),store=new PairingStore(file,encryption());
  const values=await Promise.all([store.get(),store.get(),store.get()]);assert.equal(new Set(values.map(v=>v.code)).size,1);
  await fs.writeFile(file,'invalid');await assert.rejects(()=>store.get(),/Cannot read/);
  const unavailable=new PairingStore(path.join(folder,'other.bin'),{encrypt:async()=>{throw Error('DPAPI unavailable');}});
  await assert.rejects(()=>unavailable.get(),/DPAPI unavailable/);await assert.rejects(()=>fs.access(path.join(folder,'other.bin')));
});
test('Clock rollback does not silently extend a saved credential',async t=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'beignet-pairing-'));t.after(()=>fs.rm(folder,{recursive:true,force:true}));let time=1800000000000;
  const store=new PairingStore(path.join(folder,'pairing.bin'),encryption(),()=>time);await store.get();time-=120000;await assert.rejects(()=>store.get(),/clock moved backwards/);
});
