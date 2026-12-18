'use strict';
const $=id=>document.getElementById(id);
let role='host',active=false,starting=false,pc,stream,controls,moves,peerToken=null,connectionConfig;
let pendingIce=[],pendingEvents=[],eventQueue=Promise.resolve(),heartbeat,deadline,disconnectTimer,connected=false,moveFrame=0,latestMove,sessionGeneration=0;
let clipChannel,clipSync,clipTimer,peerClipboard=false;
const profiles={balanced:{width:1920,height:1080,fps:60,bitrate:8000000},responsive:{width:1280,height:720,fps:30,bitrate:3000000},sharp:{width:2560,height:1440,fps:60,bitrate:16000000}};
const status=(message,error=false)=>{$('status').textContent=message;$('status').classList.toggle('error',error);};
try{$('server').value='wss://beignetrcd-signal.onrender.com/signal';}catch{}
function choose(value){
  if(active||starting)return;role=value;
  for(const name of ['host','viewer']){$(name+'Tab').classList.toggle('selected',role===name);$(name+'Tab').setAttribute('aria-selected',String(role===name));}
  $('joinCode').hidden=role!=='viewer';$('code').required=role==='viewer';
  $('start').innerHTML=role==='host'?'Start sharing <span>?</span>':'Connect <span>?</span>';
}
$('hostTab').onclick=()=>choose('host');$('viewerTab').onclick=()=>choose('viewer');
$('minimize').onclick=()=>window.desk.window('minimize');choose('viewer');$('close').onclick=()=>window.desk.window('close');
$('stop').onclick=()=>window.desk.stop();$('copy').onclick=async()=>{await window.desk.copy();status('Pairing code copied.');};
$('revoke').onclick=()=>window.desk.revoke().catch(error=>status(error.message,true));
const current=(token,connection)=>active&&peerToken===token&&pc===connection;
function peerFailed(error,token=peerToken){if(token&&token===peerToken)window.desk.peerFailed(token,error?.message||String(error));}
function send(message,channel=controls){
  if(channel?.readyState==='open'&&channel.bufferedAmount<65536)channel.send(JSON.stringify(message));
  else if(channel===controls&&channel?.readyState==='open')peerFailed('The control connection is too slow.');
}
function resetPeer(){
  clipSync?.stop();clipSync=null;clearInterval(clipTimer);clipChannel=null;peerClipboard=false;
  peerToken=null;connected=false;clearInterval(heartbeat);clearTimeout(deadline);clearTimeout(disconnectTimer);
  cancelAnimationFrame(moveFrame);moveFrame=0;latestMove=null;
  const old=pc;pc=null;if(old){old.onconnectionstatechange=null;old.close();}
  controls=null;moves=null;pendingIce=[];$('video').srcObject=null;
}
function cleanup(message){
  sessionGeneration++;active=false;starting=false;resetPeer();
  if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}
  pendingEvents=[];$('desktop').hidden=true;$('setup').hidden=false;document.body.classList.remove('viewing');
  $('session').hidden=true;$('form').hidden=false;$('start').disabled=false;$('generatedCode').value='';
  status(message||'Disconnected. The pairing code remains valid until its expiry.');
}
async function fail(error){await window.desk.stop();cleanup(error?.message||String(error));status(error?.message||String(error),true);}
async function establish(token,connection){
  if(!current(token,connection)||connected||connection.connectionState!=='connected'||controls?.readyState!=='open')return;
  if(role==='viewer'&&!connection.hasPicture){
    $('sessionLabel').textContent='Waiting for the first screen image';
    status('The control channel is open. Waiting for video from the sharing computer.');
    if(!connection.frameTimeout) {
      clearTimeout(deadline);
      deadline=connection.frameTimeout=setTimeout(()=>{
        if(current(token,connection)&&!connection.hasPicture)peerFailed('No desktop video arrived within 8 seconds. Restart sharing with system audio off.',token);
      },8000);
    }
    return;
  }
  connected=true;clearTimeout(deadline);
  const accepted=await window.desk.connected(token);if(!current(token,connection))return; if(!accepted){connected=false;peerFailed('Could not open the session window.',token);return;}
  beginClipboard(token,connection);
  if(role==='viewer'){$('setup').hidden=true;$('desktop').hidden=false;document.body.classList.add('viewing');$('video').focus();heartbeat=setInterval(()=>send({type:'ping'}),500);}
  else{$('sessionLabel').textContent='Connected � sharing your primary display';status('Stop session pauses access. Revoke code permanently cancels this pairing code.');}
}
function beginClipboard(token,connection){
  if(clipSync||!connected||!current(token,connection)||!connectionConfig.clipboard||!peerClipboard||clipChannel?.readyState!=='open')return;
  const channel=clipChannel;
  clipSync=new ClipboardSync({read:()=>window.desk.readClipboard(token),write:text=>window.desk.writeClipboard(token,text),send:text=>send({type:'text',text},channel),initiator:role==='viewer',isActive:()=>current(token,connection)&&channel.readyState==='open'});
  clipSync.poll();clipTimer=setInterval(()=>clipSync?.poll(),500);
}
function wireChannel(channel,token,connection){
  if(!current(token,connection)){channel.close();return;}
  if(channel.label==='clipboard'){
    clipChannel=channel;
    const announce=()=>{send({type:'capability',enabled:connectionConfig.clipboard},channel);beginClipboard(token,connection);};
    channel.onopen=announce;
    channel.onmessage=event=>{
      if(!current(token,connection))return;
      try{
        if(typeof event.data!=='string'||event.data.length>200000)throw Error('Invalid clipboard message.');
        const m=JSON.parse(event.data);
        if(m.type==='capability'){peerClipboard=m.enabled===true;beginClipboard(token,connection);}
        else if(m.type==='text'&&peerClipboard&&connectionConfig.clipboard){beginClipboard(token,connection);clipSync?.receive(m.text);}
      }catch(error){peerFailed(error,token);}
    };
    if(channel.readyState==='open')announce();return;
  }
  if(channel.label==='control')controls=channel;else if(channel.label==='pointer')moves=channel;else{channel.close();return;}
  channel.onopen=()=>establish(token,connection).catch(error=>peerFailed(error,token));
  channel.onclose=()=>{if(current(token,connection)&&channel.label==='control')peerFailed('The control connection closed.',token);};
  channel.onmessage=event=>{
    if(role!=='host'||!current(token,connection))return;
    try{
      if(typeof event.data!=='string'||event.data.length>4096)throw Error('Invalid input message.');
      const message=JSON.parse(event.data);
      if(channel.label==='pointer'&&message.type!=='move')throw Error('Invalid pointer message.');
      window.desk.input(token,message);
    }catch(error){peerFailed(error,token);}
  };
  if(channel.readyState==='open')establish(token,connection).catch(error=>peerFailed(error,token));
}
async function createPeer(token){
  resetPeer();peerToken=token;
  const connection=new RTCPeerConnection({iceServers:connectionConfig.iceServers,iceTransportPolicy:connectionConfig.relayOnly?'relay':'all',bundlePolicy:'max-bundle'});pc=connection;
  connection.onicecandidate=event=>{if(event.candidate&&current(token,connection))window.desk.signal(token,{candidate:event.candidate.toJSON()}).catch(error=>peerFailed(error,token));};
  connection.onconnectionstatechange=()=>{
    if(!current(token,connection))return;
    if(connection.connectionState==='connected'){clearTimeout(disconnectTimer);establish(token,connection).catch(error=>peerFailed(error,token));}
    else if(connection.connectionState==='failed')peerFailed('The connection failed. Check TURN settings.',token);
    else if(connection.connectionState==='disconnected'){send({type:'release'});clearTimeout(disconnectTimer);disconnectTimer=setTimeout(()=>peerFailed('Connection lost.',token),8000);}
  };
  connection.ontrack=event=>{
    if(!current(token,connection)||role!=='viewer')return;
    const video=$('video');
    if(!connection.remoteMedia){
      const media=connection.remoteMedia=new MediaStream();
      video.onplaying=()=>{
        if(!current(token,connection)||video.srcObject!==media||!video.videoWidth||!video.videoHeight)return;
        connection.hasPicture=true;
        establish(token,connection).catch(error=>peerFailed(error,token));
      };
      video.onresize=()=>{if(!video.paused&&video.readyState>=2)video.onplaying();};
      video.srcObject=media;
    }
    connection.remoteMedia.addTrack(event.track);
    if(event.track.kind==='video'){
      event.track.onended=()=>{if(current(token,connection))peerFailed('The remote screen track ended.',token);};
      video.play().catch(async()=>{
        if(!current(token,connection))return;
        video.muted=true;
        try{await video.play();}catch{if(current(token,connection))peerFailed('Windows could not play the remote screen.',token);}
      });
    }
  };
  connection.ondatachannel=event=>wireChannel(event.channel,token,connection);
  if(role==='host'){
    const track=stream?.getVideoTracks()[0];if(!track||track.readyState!=='live')throw Error('Screen sharing is no longer available.');
    const sender=connection.addTrack(track,stream),parameters=sender.getParameters();
    if(!parameters.encodings?.length)parameters.encodings=[{}];
    parameters.encodings[0].maxBitrate=connectionConfig.profile.bitrate;parameters.encodings[0].maxFramerate=connectionConfig.profile.fps;parameters.degradationPreference='balanced';
    await sender.setParameters(parameters);if(!current(token,connection))return null;
    for(const audio of stream.getAudioTracks())connection.addTrack(audio,stream);
    wireChannel(connection.createDataChannel('control',{ordered:true}),token,connection);
    wireChannel(connection.createDataChannel('pointer',{ordered:false,maxRetransmits:0}),token,connection);
    wireChannel(connection.createDataChannel('clipboard',{ordered:true}),token,connection);
  }
  return connection;
}
async function handleEvent({type,payload}){
  if(type==='ended'){cleanup(payload);return;}
  if(type==='release'){send({type:'release'});return;}
  if(type==='confirm-lock'){
    if(role==='viewer'&&connected&&window.confirm('Lock the remote PC? Remote unlock and sign-in are not supported yet. Someone will need to unlock it locally.'))send({type:'lock'});
    return;
  }
  if(type==='key'){if(role==='viewer'&&connected)send(payload);return;}
  if(type==='reset-peer'){resetPeer();return;}
  if(type==='waiting'){if(active&&role==='host'){$('sessionLabel').textContent='Ready for a connection';status(payload);}return;}
  if(!active)return;
  if(type==='ready'){
    const token=payload.token,connection=await createPeer(token);if(!connection||!current(token,connection))return;
    status('Establishing the encrypted connection.');deadline=setTimeout(()=>peerFailed('Connection timed out. Check TURN settings on both computers.',token),45000);
    if(role==='host'){
      const offer=await connection.createOffer();if(!current(token,connection))return;
      await connection.setLocalDescription(offer);if(!current(token,connection))return;
      await window.desk.signal(token,{description:{type:connection.localDescription.type,sdp:connection.localDescription.sdp},cursor:stream.getVideoTracks()[0].getSettings().cursor||'always'});
    }
  }else if(type==='signal'){
    const token=payload.token,message=payload.data,connection=pc;if(!connection||!current(token,connection))return;
    if(message.description){
      const expected=role==='viewer'?'offer':'answer';if(message.description.type!==expected||connection.remoteDescription)throw Error('Unexpected session description.');
      await connection.setRemoteDescription(message.description);if(!current(token,connection))return;
      if(role==='viewer')$('video').style.cursor=message.cursor==='never'?'default':'none';
      for(const candidate of pendingIce)await connection.addIceCandidate(candidate);pendingIce=[];
      if(role==='viewer'){
        const answer=await connection.createAnswer();if(!current(token,connection))return;
        await connection.setLocalDescription(answer);if(!current(token,connection))return;
        await window.desk.signal(token,{description:{type:connection.localDescription.type,sdp:connection.localDescription.sdp}});
      }
    }else if(message.candidate){
      if(connection.remoteDescription)await connection.addIceCandidate(message.candidate);
      else{if(pendingIce.length>=100)throw Error('Too many network candidates.');pendingIce.push(message.candidate);}
    }
  }
}
function enqueue(event){eventQueue=eventQueue.then(()=>handleEvent(event)).catch(error=>peerFailed(error));}
window.desk.events(event=>{if(starting&&event.type!=='ended')pendingEvents.push(event);else enqueue(event);});
$('form').onsubmit=async event=>{
  event.preventDefault();if(active||starting)return;starting=true;$('start').disabled=true;status('Connecting to the signaling server.');const generation=++sessionGeneration;
  try{
    const config=await window.desk.start({role,server:$('server').value.trim(),code:$('code').value,ice:$('ice').value,audio:$('audio').checked,clipboard:$('clipboard').checked});
    if(generation!==sessionGeneration)return;active=true;
    try{localStorage.setItem('server',$('server').value.trim());}catch{}
    const profile=profiles[$('quality').value];connectionConfig={iceServers:config.iceServers,relayOnly:$('relayOnly').checked,profile,audio:$('audio').checked,clipboard:$('clipboard').checked};
    $('video').muted=!connectionConfig.audio;
    if(role==='host'){
      const captured=await navigator.mediaDevices.getDisplayMedia({video:{cursor:'never',width:{max:profile.width},height:{max:profile.height},frameRate:{ideal:profile.fps,max:profile.fps}},audio:connectionConfig.audio?{echoCancellation:false,noiseSuppression:false,autoGainControl:false}:false});
      if(generation!==sessionGeneration){captured.getTracks().forEach(t=>t.stop());return;}stream=captured;
      if(connectionConfig.audio&&!stream.getAudioTracks().length)throw Error('Windows did not provide a system-audio track. Check the audio device or turn off system audio to connect without sound.');
      const track=stream.getVideoTracks()[0];track.contentHint='detail';track.onended=()=>{if(active)fail(new Error('Screen sharing stopped.'));};
      $('generatedCode').value=config.code;$('codeExpiry').textContent='Expires '+new Date(config.expiresAt).toLocaleString()+'. Reconnect with this code until then.';
    }
    $('form').hidden=true;$('session').hidden=false;$('shareCode').hidden=role!=='host';
    $('sessionLabel').textContent=role==='host'?'Waiting for your other computer':'Connecting to your computer';
    status(role==='host'?'Sharing is ready. This pairing code is valid for 31 days from creation.':'Preparing the connection.');
    starting=false;const events=pendingEvents;pendingEvents=[];events.forEach(enqueue);
  }catch(error){starting=false;await fail(error);}
};
function position(event){
  const video=$('video'),rect=video.getBoundingClientRect();if(!video.videoWidth||!video.videoHeight)return null;
  const scale=Math.min(rect.width/video.videoWidth,rect.height/video.videoHeight),width=video.videoWidth*scale,height=video.videoHeight*scale;
  const x=(event.clientX-rect.left-(rect.width-width)/2)/width,y=(event.clientY-rect.top-(rect.height-height)/2)/height;
  if(x<0||x>1||y<0||y>1)return null;return {type:'move',x,y};
}
$('video').onpointermove=event=>{latestMove=position(event);if(!moveFrame)moveFrame=requestAnimationFrame(()=>{moveFrame=0;if(latestMove)send(latestMove,moves);});};
$('video').onpointerdown=event=>{event.preventDefault();const point=position(event);if(!point)return;$('video').setPointerCapture(event.pointerId);send(point);send({type:'button',button:event.button,down:true});};
$('video').onpointerup=event=>{event.preventDefault();send({type:'button',button:event.button,down:false});};
$('video').onpointercancel=()=>send({type:'release'});$('video').oncontextmenu=event=>event.preventDefault();
$('video').addEventListener('wheel',event=>{event.preventDefault();send({type:'wheel',delta:-Math.sign(event.deltaY)*120});},{passive:false});
window.addEventListener('blur',()=>send({type:'release'}));window.addEventListener('beforeunload',()=>send({type:'release'}));


