'use strict';
// Run on your trusted administration computer/server. Never bundle the master token in the app.
const {validateIce} = require('../app/security');
(async () => {
  const id = process.env.CF_TURN_KEY_ID, token = process.env.CF_TURN_API_TOKEN;
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || !token) throw new Error('Set CF_TURN_KEY_ID and CF_TURN_API_TOKEN in this process environment first.');
  const response = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(id) + '/credentials/generate-ice-servers', {
    method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({ttl:86400}),signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error('TURN credential request failed (HTTP ' + response.status + ').');
  const body = await response.json();
  console.log(JSON.stringify(validateIce(body.iceServers),null,2));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
