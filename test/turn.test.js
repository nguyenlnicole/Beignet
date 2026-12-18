const test=require('node:test'),assert=require('node:assert/strict'),issue=require('../scripts/turn');
test('temporary relay configuration preserves fallback and excludes provider secret',async()=>{
const list=await issue('id','private',async(url,o)=>{
assert.equal(JSON.parse(o.body).ttl,14400);
assert.equal(o.headers.Authorization,'Bearer private');
return {ok:true,json:async()=>({iceServers:[{urls:'stun:example.org'},{urls:['turn:example.org:3478','turns:example.org:443'],username:'user',credential:'temporary'}]})};
});
assert.equal(list.length,2);assert.ok(!JSON.stringify(list).includes('private'));
});
test('provider failure or missing authenticated relay is rejected',async()=>{
await assert.rejects(issue('id','secret',async()=>({ok:false,status:403})));
await assert.rejects(issue('id','secret',async()=>({ok:true,json:async()=>({iceServers:[]})})));
});
