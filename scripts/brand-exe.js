'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Read PE resources without executing or loading the target executable.
function resources(file) {
  const b = fs.readFileSync(file), pe = b.readUInt32LE(60), opt = pe + 24;
  const dirs = opt + (b.readUInt16LE(opt) === 0x20b ? 112 : 96);
  const sections = pe + 24 + b.readUInt16LE(pe + 20), count = b.readUInt16LE(pe + 6);
  function offset(rva) {
    for(let i=0;i<count;i++) {
      const s=sections+i*40, va=b.readUInt32LE(s+12), size=Math.max(b.readUInt32LE(s+8),b.readUInt32LE(s+16));
      if(rva>=va && rva<va+size)return b.readUInt32LE(s+20)+rva-va;
    }
    throw new Error('Invalid resource address.');
  }
  const base=offset(b.readUInt32LE(dirs+16)), found=[];
  function walk(at, parents) {
    const n=b.readUInt16LE(at+12)+b.readUInt16LE(at+14);
    for(let i=0;i<n;i++) {
      const entry=at+16+i*8, raw=b.readUInt32LE(entry), next=b.readUInt32LE(entry+4);
      let name=raw;
      if(raw & 0x80000000) { const p=base+(raw&0x7fffffff); name=b.toString('utf16le',p+2,p+2+b.readUInt16LE(p)*2); }
      const ids=[...parents,name];
      if(next & 0x80000000)walk(base+(next&0x7fffffff),ids);
      else { const p=base+next, start=offset(b.readUInt32LE(p)); found.push({type:ids[0],name:ids[1],language:ids[2],data:b.subarray(start,start+b.readUInt32LE(p+4))}); }
    }
  }
  walk(base,[]); return found;
}
function versionInfo() {
  const pad = buffer => Buffer.concat([buffer,Buffer.alloc((4-buffer.length%4)%4)]);
  function block(key,value=Buffer.alloc(0),children=[],text=false) {
    const header=Buffer.alloc(6);header.writeUInt16LE(text?value.length/2:value.length,2);header.writeUInt16LE(text?1:0,4);
    const prefix=pad(Buffer.concat([header,Buffer.from(key+'\0','utf16le')]));
    const result=Buffer.concat([children.length?pad(Buffer.concat([prefix,value])):Buffer.concat([prefix,value]),...children.map(pad)]);
    result.writeUInt16LE(result.length,0);return result;
  }
  const version=require('../package.json').version;
  const [major,minor,patch]=version.split('.').map(Number);
  const values={CompanyName:'BeignetRCD',FileDescription:'BeignetRCD Remote Desktop',FileVersion:version+'.0',InternalName:'BeignetRCD',OriginalFilename:'BeignetRCD.exe',ProductName:'BeignetRCD',ProductVersion:version};
  const strings=Object.entries(values).map(([k,v])=>block(k,Buffer.from(v+'\0','utf16le'),[],true));
  const fixed=Buffer.alloc(52);
  [0xfeef04bd,0x10000,(major<<16)|minor,patch<<16,(major<<16)|minor,patch<<16,0x3f,0,0x40004,1,0,0,0].forEach((v,i)=>fixed.writeUInt32LE(v,i*4));
  const translation=Buffer.from([9,4,176,4]);
  return block('VS_VERSION_INFO',fixed,[block('StringFileInfo',undefined,[block('040904b0',undefined,strings,true)],true),block('VarFileInfo',undefined,[block('Translation',translation)],true)]);
}
function brand(executable, iconFile) {
  if(process.platform!=='win32')throw new Error('Windows is required to embed the executable icon.');
  const existing=resources(executable), ico=fs.readFileSync(iconFile), count=ico.readUInt16LE(4);
  if(ico.readUInt16LE(2)!==1 || count<1)throw new Error('Invalid ICO');
  const group=Buffer.alloc(6+14*count);ico.copy(group,0,0,6);
  const koffi=require('koffi'), kernel=koffi.load('kernel32.dll');
  const begin=kernel.func('void * __stdcall BeginUpdateResourceW(const char16_t *file, int remove)');
  // uintptr_t values implement MAKEINTRESOURCE without dereferencing small pointers.
  const update=kernel.func('int __stdcall UpdateResourceW(void *handle, uintptr_t type, uintptr_t name, uint16_t language, const void *data, uint32_t size)');
  const end=kernel.func('int __stdcall EndUpdateResourceW(void *handle, int discard)');
  const error=kernel.func('uint32_t __stdcall GetLastError()');
  const h=begin(path.resolve(executable),0);if(!h)throw new Error('BeginUpdateResource failed: '+error());
  let committed=false;
  function write(type,name,lang,data) {
    if(typeof name!=='number')throw new Error('Unexpected named resource.');
    if(!update(h,type,name,lang,data,data?.length||0))throw new Error('UpdateResource failed: '+error());
  }
  try {
    for(const r of existing.filter(r=>r.type===3))write(3,r.name,r.language,null);
    const groups=existing.filter(r=>r.type===14);
    const languages=[...new Set(groups.map(r=>r.language))];if(!languages.length)languages.push(1033);
    for(let i=0;i<count;i++) {
      const p=6+i*16, size=ico.readUInt32LE(p+8), at=ico.readUInt32LE(p+12);
      ico.copy(group,6+i*14,p,p+12);group.writeUInt16LE(i+1,6+i*14+12);
      for(const lang of languages)write(3,i+1,lang,ico.subarray(at,at+size));
    }
    if(!groups.length)groups.push({name:1,language:1033});
    for(const r of groups)write(14,r.name,r.language,group);
    const versions=existing.filter(r=>r.type===16);
    if(!versions.length)versions.push({name:1,language:1033});
    for(const r of versions)write(16,r.name,r.language,versionInfo());
    if(!end(h,0))throw new Error('EndUpdateResource failed: '+error());
    committed=true;
  } finally { if(!committed)end(h,1); }
  const verify=resources(executable);
  if(verify.filter(r=>r.type===14).some(r=>!r.data.equals(group)))throw new Error('Embedded icon verification failed.');
  for(let i=0;i<count;i++) {
    const p=6+i*16, original=ico.subarray(ico.readUInt32LE(p+12),ico.readUInt32LE(p+12)+ico.readUInt32LE(p+8));
    if(!verify.some(r=>r.type===3 && r.name===i+1 && r.data.equals(original)))throw new Error('Icon image verification failed.');
  }
  console.log('Verified BeignetRCD executable branding and '+count+' icon sizes.');
}
module.exports={brand,resources};
