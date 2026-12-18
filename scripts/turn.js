'use strict';
const {validateIce}=require('../app/security');
async function issue(id,secret,request=fetch){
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
module.exports=issue;
if(require.main===module)issue(process.env.TURN_KEY_ID,process.env.TURN_KEY_SECRET).then(list=>process.stdout.write(JSON.stringify(list))).catch(()=>{console.error('Could not obtain temporary TURN settings.');process.exitCode=1});
