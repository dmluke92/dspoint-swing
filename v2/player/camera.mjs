import {$} from './common.mjs';
import {reader,model,canvas} from '../engine/pose.mjs';
import {createCameraGuard} from '../engine/geometry.mjs';

const duration=10000,delay=3000;
const recordingTip='1초 멈췄다가 스윙하고 피니시를 1초 유지하세요.';
let session;
const cam=$('section#cam'),video=$('#camImg'),rec=$('#rec'),tip=$('#tip'),hint=$('#camHint');
const frame=$('#fr'),flip=$('#camFlip'),timer=$('#camDelay'),count=$('#camCount');
const angles=[...document.querySelectorAll('#camAngle button')];
const pressed=(b,on)=>b.setAttribute('aria-pressed',String(on));
const angleName={face:'정면',dtl:'후방'};
function beep(ctx,hz){
  if(!ctx)return;
  try{
    const osc=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime;
    osc.frequency.value=hz;gain.gain.setValueAtTime(.09,t);
    gain.gain.exponentialRampToValueAtTime(.001,t+.14);
    osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(t+.15);
  }catch{}
}

// Overlay only the visible object-fit:contain area, including after rotation.
function fitGuide(){
  if(!video.videoWidth||!video.videoHeight)return;
  const scale=Math.min(video.clientWidth/video.videoWidth,video.clientHeight/video.videoHeight);
  frame.style.width=video.videoWidth*scale+'px';
  frame.style.height=video.videoHeight*scale+'px';
}
function phase(s,name){
  s.phase=cam.dataset.phase=name;
  const ready=name==='ready';
  for(const b of [...angles,flip,timer])b.disabled=!ready;
  rec.disabled=name==='opening'||name==='saving';
  count.hidden=name!=='waiting';
  if(!ready)frame.classList.remove('on');
}
function guideText(s){
  const ok=Boolean(s.status?.ok),actual=s.status?.view;
  frame.classList.toggle('on',ok&&actual===s.angle);
  const tips={'화면 안에 서기':'사람 윤곽에 맞춰 서세요','조금 뒤로':'카메라에서 조금 멀어지세요',
    '조금 가까이':'카메라에 조금 더 가까이 서세요','가운데로':'몸을 화면 가운데로 옮겨 주세요',
    '정면이나 후방으로':'카메라 각도를 맞춰 주세요'};
  const prompt=s.angle==='face'?'가슴이 카메라를 향하게 서세요':'공이 '+(s.flip?'왼쪽':'오른쪽')+'에 보이게 서세요';
  tip.textContent=ok?(actual===s.angle?'전신이 잘 보여요':angleName[actual]+'으로 보입니다. 방향을 확인하세요'):
    tips[s.status?.text]||s.status?.text||'사람 윤곽에 맞춰 서세요';
  hint.textContent=ok&&actual===s.angle?recordingTip:prompt;
  frame.dataset.angle=s.angle;
  frame.classList.toggle('flip',s.flip);
  for(const b of angles)pressed(b,b.dataset.angle===s.angle);
  pressed(flip,s.flip);pressed(timer,s.delay);
  rec.textContent=s.delay?'3초 뒤 시작':'바로 촬영 · 10초';
}

function releaseGuide(s){
  clearInterval(s.guide);
  s.read?.dispose();s.read=null;
  if(s.cv)s.cv.width=0;
  s.cv=null;
}
async function startGuide(s){
  // The model may be cold. A working camera never has to wait for it.
  try{
    const detector=await model();
    if(session!==s||!['ready','waiting'].includes(s.phase))return;
    const read=s.read=reader(detector),cv=s.cv=canvas(1,360);
    const ctx=cv.getContext('2d',{willReadFrequently:true});
    let guard=createCameraGuard();
    s.guide=setInterval(()=>{
      if(session!==s||!['ready','waiting'].includes(s.phase)||video.readyState<2||!video.videoHeight)return;
      if(s.phase==='waiting'&&s.deadline-performance.now()<500)return;
      try{
        const aspect=video.videoWidth/video.videoHeight;
        const width=Math.max(16,Math.round(360*aspect));
        if(cv.width!==width){cv.width=width;guard=createCameraGuard()}
        ctx.drawImage(video,0,0,cv.width,cv.height);
        const patch=new Uint8Array(4*16*16);
        let n=0;
        for(const x of [0,cv.width-16])for(const y of [0,cv.height-16]){
          const {data}=ctx.getImageData(x,y,16,16);
          for(let i=0;i<data.length;i+=4)patch[n++]=(77*data[i]+150*data[i+1]+29*data[i+2])>>8;
        }
        s.status=guard(read(cv,0).p,aspect,patch);
        if(s.phase==='ready')guideText(s);
        else{
          const ready=s.status.ok&&s.status.view===s.angle;
          frame.classList.toggle('on',ready);
          if(ready&&!s.cued){s.cued=true;beep(s.audio,1040)}
        }
      }catch{releaseGuide(s);s.status=null;if(s.phase==='ready')guideText(s)}
    },450);
  }catch{ /* The static silhouette stays available without live detection. */ }
}

export function closeCamera(){
  const s=session;
  if(!s)return;
  session=null;
  if(s.audio)setTimeout(()=>s.audio.close().catch(()=>{}),200);
  clearTimeout(s.stopAt);clearInterval(s.tick);releaseGuide(s);
  s.observer?.disconnect();
  video.removeEventListener('resize',fitGuide);
  window.removeEventListener('resize',fitGuide);
  if(s.recorder?.state==='recording')s.recorder.stop();
  s.stream?.getTracks().forEach(t=>t.stop());
  for(const b of [...angles,flip,timer,rec])b.onclick=null;
  video.srcObject=null;rec.disabled=true;
}

export async function camera(onFile,onError){
  closeCamera();
  const s=session={angle:'dtl',flip:false,delay:false};
  phase(s,'opening');guideText(s);
  tip.textContent='카메라 준비 중';
  function fail(message){
    if(session!==s)return;
    closeCamera();onError(message);
  }
  function finish(){
    if(session!==s||s.phase!=='recording')return;
    clearInterval(s.tick);clearTimeout(s.stopAt);
    phase(s,'saving');tip.textContent='촬영 완료';hint.textContent='스윙 분석을 준비합니다';
    beep(s.audio,880);
    if(s.recorder.state==='recording')s.recorder.stop();
  }
  function prepareSound(){
    if(s.audio)return;
    try{s.audio=new AudioContext();s.audio.resume().catch(()=>{})}catch{}
  }
  function record(){
    if(session!==s||!['ready','waiting'].includes(s.phase))return;
    clearInterval(s.tick);releaseGuide(s);
    try{
      const parts=[],r=s.recorder=new MediaRecorder(s.stream);
      r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      r.onstop=()=>{
        if(session!==s)return;
        if(!parts.length){fail('영상이 저장되지 않았습니다. 다시 촬영해 주세요.');return}
        const file=new Blob(parts,{type:r.mimeType});
        closeCamera();onFile(file);
      };
      r.onerror=()=>fail('녹화 중 오류가 발생했습니다. 다시 시도하거나 앨범에서 영상을 선택하세요.');
      r.start();
      const until=performance.now()+duration;
      s.stopAt=setTimeout(finish,duration);
      phase(s,'recording');prepareSound();beep(s.audio,880);
      rec.textContent='촬영 끝내고 분석';
      hint.textContent=recordingTip;
      const update=()=>{tip.textContent='촬영 중 · '+Math.max(0,Math.ceil((until-performance.now())/1000))+'초 남음'};
      update();s.tick=setInterval(update,200);
    }catch{fail('녹화를 시작하지 못했습니다. 앨범에서 영상을 선택해 주세요.')}
  }
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
    if(session!==s){stream.getTracks().forEach(t=>t.stop());return}
    video.srcObject=s.stream=stream;
    await video.play();
    if(session!==s)return;
    video.addEventListener('resize',fitGuide);
    window.addEventListener('resize',fitGuide);
    if(window.ResizeObserver){s.observer=new ResizeObserver(fitGuide);s.observer.observe(video)}
    fitGuide();
    for(const b of angles)b.onclick=()=>{s.angle=b.dataset.angle;guideText(s)};
    flip.onclick=()=>{s.flip=!s.flip;guideText(s)};
    timer.onclick=()=>{s.delay=!s.delay;guideText(s)};
    rec.onclick=()=>{
      if(s.phase==='recording'){finish();return}
      if(s.phase==='waiting'){record();return}
      if(s.phase!=='ready')return;
      if(!s.delay){record();return}
      s.deadline=performance.now()+delay;
      prepareSound();
      phase(s,'waiting');rec.textContent='기다리지 않고 촬영';
      tip.textContent='곧 10초간 촬영합니다';hint.textContent='윤곽에 맞춰 준비 자세를 잡으세요.';
      const until=s.deadline;
      count.textContent='3';beep(s.audio,660);
      s.tick=setInterval(()=>{
        const left=Math.ceil((until-performance.now())/1000);
        if(left<=0){record();return}
        if(left!==Number(count.textContent)){count.textContent=left;beep(s.audio,660)}
      },100);
    };
    phase(s,'ready');guideText(s);
    startGuide(s);
  }catch{fail('카메라를 열 수 없습니다. 권한을 확인하거나 영상을 선택하세요.')}
}
