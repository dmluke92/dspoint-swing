import {$} from './common.mjs';
import {reader,model,canvas} from '../engine/pose.mjs';
import {frameTip} from '../engine/geometry.mjs';

let session;
function beep(ctx,hz){
  try{
    const osc=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime;
    osc.frequency.value=hz;gain.gain.setValueAtTime(.09,t);
    gain.gain.exponentialRampToValueAtTime(.001,t+.14);
    osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(t+.15);
  }catch{}
}
const video=$('#camImg'),rec=$('#rec'),tip=$('#tip');
export function closeCamera(){
  const s=session;
  if(!s)return;
  session=null;
  if(s.audio)setTimeout(()=>s.audio.close().catch(()=>{}),200);
  clearInterval(s.timer);clearInterval(s.guide);
  if(s.recorder?.state==='recording')s.recorder.stop();
  s.stream?.getTracks().forEach(t=>t.stop());
  video.srcObject=null;
  rec.disabled=true;
}
export async function camera(onFile,onError){
  closeCamera();
  const s=session={};
  rec.textContent='시작';tip.textContent='카메라 준비 중';
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    if(session!==s){stream.getTracks().forEach(t=>t.stop());return}
    video.srcObject=s.stream=stream;
    await video.play();
    const read=reader(await model());
    if(session!==s)return;
    const aspect=video.videoWidth/video.videoHeight;
    const cv=canvas(Math.round(360*aspect),360);
    s.guide=setInterval(()=>{
      if(video.readyState<2)return;
      cv.getContext('2d').drawImage(video,0,0,cv.width,cv.height);
      const q=frameTip(read(cv,0).p,aspect);
      tip.textContent=q.text;$('#fr').classList.toggle('on',q.ok);
    },450);
    rec.disabled=false;
    rec.onclick=()=>{
      rec.disabled=true;clearInterval(s.guide);
      try{s.audio=new AudioContext();s.audio.resume().catch(()=>{})}catch{}
      let count=10;
      tip.textContent=count+'초 뒤 촬영';
      s.timer=setInterval(()=>{
        count--;
        if(count>0&&count<=3)beep(s.audio,660);
        if(count>0){tip.textContent=count+'초 뒤 촬영';return}
        if(count===0){
          try{
            const parts=[],r=s.recorder=new MediaRecorder(stream);
            r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
            r.onstop=()=>{
              if(session!==s)return;
              const file=new Blob(parts,{type:r.mimeType});
              closeCamera();onFile(file);
            };
            r.onerror=()=>{if(session===s)onError()};
            r.start();beep(s.audio,880);
          }catch{onError();return}
        }
        tip.textContent='촬영 중 · '+(15+count)+'초';
        if(count===-15){beep(s.audio,880);clearInterval(s.timer);s.recorder.stop()}
      },1000);
    };
  }catch{if(s===session)onError()}
}
