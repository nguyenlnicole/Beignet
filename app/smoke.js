'use strict';
document.getElementById('run').onclick=async()=>{
  const button=document.getElementById('run'),output=document.getElementById('result'),results=[],peers=[],streams=[];
  button.disabled=true;output.textContent='Checking…';let audioContext,reported=false;
  async function report(ok,error){if(reported)return;reported=true;const result={ok,results,...(error?{error:String(error)}:{})};const destination=await window.desk.smokeResult(result);output.textContent=JSON.stringify(result,null,2)+'\nSaved: '+destination;button.disabled=false;}
  const timeout=setTimeout(()=>report(false,'Local media check timed out.'),30000);
  try{
    const captured=await navigator.mediaDevices.getDisplayMedia({video:{cursor:'never',frameRate:{max:15}},audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});streams.push(captured);
    if(!captured.getAudioTracks().length)throw Error('Windows did not supply a system-audio track.');
    results.push({check:'Primary display and system-audio capture',video:captured.getVideoTracks()[0].getSettings(),audioTrack:true});
    await window.desk.smokeStorage();results.push({check:'Windows encrypted storage round trip',passed:true});
    const a=new RTCPeerConnection({iceServers:[]}),b=new RTCPeerConnection({iceServers:[]});peers.push(a,b);const pendingA=[],pendingB=[];
    a.onicecandidate=e=>{if(e.candidate){if(b.remoteDescription)b.addIceCandidate(e.candidate);else pendingB.push(e.candidate);}};
    b.onicecandidate=e=>{if(e.candidate){if(a.remoteDescription)a.addIceCandidate(e.candidate);else pendingA.push(e.candidate);}};
    const media=new Promise(resolve=>{b.ontrack=e=>{const video=document.getElementById('remote');video.srcObject=e.streams[0];video.onloadeddata=()=>resolve({width:video.videoWidth,height:video.videoHeight});};});
    for(const track of captured.getTracks())a.addTrack(track,captured);
    b.ondatachannel=e=>{e.channel.onmessage=message=>e.channel.send(message.data);};
    const channel=a.createDataChannel('control',{ordered:true});let sentAt;
    const echo=new Promise(resolve=>{channel.onopen=()=>{sentAt=performance.now();channel.send('input-test');};channel.onmessage=e=>resolve({data:e.data,roundTripMs:Math.round(performance.now()-sentAt)});});
    await a.setLocalDescription(await a.createOffer());await b.setRemoteDescription(a.localDescription);for(const c of pendingB)await b.addIceCandidate(c);
    await b.setLocalDescription(await b.createAnswer());await a.setRemoteDescription(b.localDescription);for(const c of pendingA)await a.addIceCandidate(c);
    const [video,control]=await Promise.all([media,echo]);if(!video.width||control.data!=='input-test')throw Error('Missing video or control echo.');
    results.push({check:'Local WebRTC video received',...video},{check:'Control data round trip',...control});
    audioContext=new AudioContext();await audioContext.resume();const tone=audioContext.createOscillator(),volume=audioContext.createGain();volume.gain.value=0.03;tone.connect(volume);volume.connect(audioContext.destination);tone.start();tone.stop(audioContext.currentTime+1.5);
    await new Promise(resolve=>setTimeout(resolve,1800));let audioReceived=false;
    (await b.getStats()).forEach(stat=>{if(stat.type==='inbound-rtp'&&stat.kind==='audio'&&stat.packetsReceived>0&&stat.totalAudioEnergy>0)audioReceived=true;});
    if(!audioReceived)throw Error('The test tone did not reach the remote audio track. Check the Windows playback device.');results.push({check:'System audio reached local peer',passed:true});
    const input=document.getElementById('typing');input.readOnly=false;input.value='';input.focus();await window.desk.smokeType();await new Promise(resolve=>setTimeout(resolve,300));
    if(input.value!=='BeignetRCD typing test')throw Error('Windows native typing did not reach the test field. Keep this window focused.');results.push({check:'Windows native text input',passed:true});input.readOnly=true;
    await report(true);
  }catch(error){await report(false,error.message);}
  finally{clearTimeout(timeout);peers.forEach(p=>p.close());streams.forEach(s=>s.getTracks().forEach(t=>t.stop()));await audioContext?.close();}
};
