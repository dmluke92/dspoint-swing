import {$} from './common.mjs';
import {reader,model,canvas} from '../engine/pose.mjs';
import {createCameraGuard} from '../engine/geometry.mjs';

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
  s.read?.dispose();
  if(s.cv)s.cv.width=0;
  rec.onclick=null;
  video.srcObject=null;
  rec.disabled=true;
}
export async function camera(onFile,onError){
  closeCamera();
  const s=session={};
  rec.textContent='시작';tip.textContent='카메라 준비 중';
  let stage='camera';
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    if(session!==s){stream.getTracks().forEach(t=>t.stop());return}
    video.srcObject=s.stream=stream;
    await video.play();
    stage='model';
    const detector=await model();
    if(session!==s)return;
    const read=s.read=reader(detector),guard=createCameraGuard();
    $('#fr').classList.toggle('on',false);
    const aspect=video.videoWidth/video.videoHeight;
    const cv=s.cv=canvas(Math.round(360*aspect),360);
    const ctx=cv.getContext('2d',{willReadFrequently:true});
    s.guide=setInterval(()=>{
      if(video.readyState<2)return;
      ctx.drawImage(video,0,0,cv.width,cv.height);
      const patch=new Uint8Array(4*16*16);
      let n=0;
      for(const x of [0,cv.width-16])for(const y of [0,cv.height-16]){
        const {data}=ctx.getImageData(x,y,16,16);
        for(let i=0;i<data.length;i+=4)patch[n++]=(77*data[i]+150*data[i+1]+29*data[i+2])>>8;
      }
      const q=guard(read(cv,0).p,aspect,patch);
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
            r.onerror=()=>{if(session===s)onError('영상 녹화 중 오류가 발생했습니다. 다시 시도하거나 앨범에서 영상을 선택하세요.')};
            r.start();beep(s.audio,880);
          }catch{onError();return}
        }
        tip.textContent='촬영 중 · '+(15+count)+'초';
        if(count===-15){beep(s.audio,880);clearInterval(s.timer);if(s.recorder?.state==='recording')s.recorder.stop()}
      },1000);
    };
  }catch{
    if(s===session)onError(stage==='model'?
      '자세 인식 파일을 불러오지 못했습니다. 네트워크를 확인한 뒤 다시 시도하세요.':
      '카메라를 열 수 없습니다. 권한을 확인하거나 영상을 선택하세요.');
  }
}
