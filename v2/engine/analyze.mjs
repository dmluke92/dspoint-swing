// Defer WebCodecs dependencies so an older WebView can still use native video.
const media=()=>import('../assets/mediabunny.mjs');
import {SKEW,handPt,body,findSwings,preferredSwing,findPositions,findDownswing,findView,plausible,usable,median,measure,steady,findBalls,leaveTime} from './geometry.mjs';
import {RULE_VERSION,takeaway,tempo,nearest,consensus,agrees,estimate} from './decision.mjs';
import {pixels,scan,topReading,headReading} from './club.mjs';
import {reader,model,canvas} from './pose.mjs';
import {registerClip,releaseClip,appendPreview,setGhost,reserveWorkspace,trackDecoder,objectUrl,revokeUrl} from '../player/cache.mjs';

async function contact(frames,pos,a,originals) {
  const {ank,len}=body(a.p), scale=Math.min(1,360/(len*a.height));
  const h=Math.round(a.height*scale), w=Math.round(a.width*scale);
  const y=Math.max(0,Math.floor((ank.y-.18*len)*h)), height=Math.min(h-y,Math.ceil(.5*len*h));
  if(height<1)return null;
  const tmp=canvas(w,height),x=tmp.getContext('2d',{willReadFrequently:true});
  try{
    const pixels=image=>{
      x.drawImage(image,0,-y,w,h);
      const data=x.getImageData(0,0,w,height).data,out=new Uint8Array(w*height);
      for(let i=0;i<out.length;i++)out[i]=data[i*4];
      return out;
    };
    const refs=[pos.T-.2,pos.T,pos.I+.3,pos.I+.55].map(t=>nearest(frames,t));
    const nearFrames=frames.filter(f=>f.t>=pos.I-.16&&f.t<=pos.I+.16);
    const wanted=new Set([...refs,...nearFrames]),data=new Map();
    if(w*height*wanted.size>8*1024*1024)throw Error('장면 수가 너무 많습니다. 일반 속도 영상을 선택하세요.');
    for await(const [f,image] of originals(frames.filter(f=>wanted.has(f))))data.set(f,pixels(image));
    const [P,T,F,G]=refs.map(f=>data.get(f));
    const balls=findBalls(P,T,F,G,w,height,len*h*.025);
    if(!balls.length)return null;
    const near=nearFrames.map(f=>({t:f.t,a:data.get(f)}));
    for(const cells of balls){
      const time=leaveTime([cells],T,F,near);
      if(time==null)continue;
      if(time-pos.I<-.085||time-pos.I>.05||time<=pos.T)continue;
      // A vanished ball is only useful if the hands are down at that time.
      const match=nearest(frames,time);
      if(!usable(match))continue;
      const b=body(match.p);
      if((b.hip.y-handPt(match).y)/b.torso>.48)continue;
      const mean=f=>cells.reduce((sum,i)=>sum+f(i),0)/cells.length;
      return {time,x:(mean(i=>i%w)+.5)/h,y:(y+mean(i=>Math.floor(i/w))+.5)/h};
    }
    return null;
  }finally{tmp.width=0}
}

async function clubStart(frames,pos,view,poseStart,originals){
  const good=frames.filter(usable);
  if(!good.length)return null;
  const refT=poseStart??pos.A;
  const win=frames.filter(f=>f.t>=Math.max(frames[0].t,pos.T-1.65)&&f.t<=pos.B);
  if(win.length<8)return null;
  const refPose=nearest(good,refT),bA=body(refPose.p);
  const iw=refPose.width,ih=refPose.height;
  const W=120,H=Math.round(W*ih/iw);
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const ballDir=bA.wr.x>=bA.hip.x?1:-1;
  const x0=clamp(Math.round((view==='dtl'?(ballDir>0?bA.hip.x-.10*bA.len:bA.wr.x-.55*bA.len):bA.wr.x-.48*bA.len)*H),0,W-2);
  const x1=clamp(Math.round((view==='dtl'?(ballDir>0?bA.wr.x+.55*bA.len:bA.hip.x+.10*bA.len):bA.wr.x+.48*bA.len)*H),x0+1,W-1);
  const y0=clamp(Math.round((bA.wr.y-.10*bA.len)*H),0,H-2);
  const y1=clamp(Math.round((bA.ank.y+.12*bA.len)*H),y0+1,H-1);
  const tmp=canvas(W,H),ctx=tmp.getContext('2d',{willReadFrequently:true});
  const gray=img=>{
    ctx.drawImage(img,0,0,W,H);
    const d=ctx.getImageData(0,0,W,H).data,o=new Uint8Array(W*H);
    for(let i=0;i<o.length;i++)o[i]=(d[i*4]*77+d[i*4+1]*150+d[i*4+2]*29)>>8;
    return o;
  };
  try{
    const dtStep=median(win.slice(1).map((f,i)=>f.t-win[i].t));
    if(!Number.isFinite(dtStep)||dtStep<=0)return null;
    const lag=Math.max(1,Math.round(.09/dtStep));
    if(win.length<=lag+3)return null;
    if(W*H*(lag+1)>8*1024*1024)throw Error('영상 비율을 확인하세요.');
    const bgRows=Math.max(1,Math.floor(H*.16));
    const series=[],ring=[];
    for await(const [f,image] of originals(win)){
      const B=gray(image);
      ring.push(B);
      if(ring.length<=lag)continue;
      const A=ring.shift();
      let bgSum=0;
      for(let y=0;y<bgRows;y++)for(let x=0;x<W;x++)bgSum+=Math.abs(B[y*W+x]-A[y*W+x]);
      const bg=bgSum/(bgRows*W),thresh=Math.max(14,bg*2.8+8);
      let active=0,total=0;
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        total++;
        if(Math.abs(B[y*W+x]-A[y*W+x])>thresh)active++;
      }
      series.push({t:f.t,pct:active/Math.max(1,total)*100});
    }
    const sm=series.map((s,i)=>({...s,pctM:median(series.slice(Math.max(0,i-1),i+2).map(q=>q.pct))}));
    const anchorT=Math.min(refT,pos.T-.50);
    const pre=sm.filter(s=>s.t<=anchorT+.05);
    const pool=(pre.length>=4?pre:sm.slice(0,Math.max(4,sm.length>>1))).map(s=>s.pctM).sort((a,b)=>a-b);
    const base=pool[Math.floor(pool.length*.25)];
    const peak=Math.max(...sm.map(s=>s.pctM));
    if(peak-base<2.0)return null;
    const cut=Math.max(base+1.5,Math.min(base*2.5+1.2,base+(peak-base)*.18));
    let idx=sm.length-1;
    while(idx>0&&sm[idx].pctM<cut)idx--;
    while(idx>1){
      if(sm[idx-1].pctM>=cut){idx--;continue}
      if(idx>2&&sm[idx-2].pctM>=cut&&sm[idx-1].pctM>=cut*.75){idx-=2;continue}
      break;
    }
    const t0=Math.max(win[0].t,sm[idx].t-lag*dtStep*.65);
    if(t0>=refT||pos.T-t0>1.45||refT-t0>.48)return null;
    return t0;
  }finally{tmp.width=0}
}

function cropBox(samples,aspect){
  const good=samples.filter(usable), size=median(good.map(s=>body(s.p).len));
  const x=median(good.map(s=>body(s.p).hip.x)), y=median(good.map(s=>body(s.p).hip.y));
  const h=Math.min(1,Math.max(.35,size*1.85)),w=Math.min(aspect,h*1.18);
  return {x:Math.max(0,Math.min(aspect-w,x-w/2)),y:Math.max(0,Math.min(1-h,y-h*.57)),w,h};
}

class DecodeError extends Error {}
export class VideoReadError extends Error {}

async function* decode(track,height,times,signal,from,to){
  const finish=trackDecoder();
  let last;
  try{
    const {CanvasSink}=await media();
    const sink=new CanvasSink(track,{height,poolSize:1});
    const stream=(times?sink.canvasesAtTimestamps(times):sink.canvases(from,to))[Symbol.asyncIterator]();
    try{
      for(;;){
        const {value:frame,done}=await bounded(stream.next(),12000,signal);
        if(done)break;
        if(frame)last=frame.canvas;
        yield frame;
      }
    }finally{stream.return?.().catch(()=>{})}
  }catch(cause){checkAbort(signal);throw new DecodeError('decode',{cause})}
  finally{if(last)last.width=0;finish()}
}

export function checkAbort(signal){
  if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
}
function waitEvent(video,event,signal,ready=()=>true,begin){
  return new Promise((resolve,reject)=>{
    checkAbort(signal);
    // 일부 내장 브라우저는 loadeddata를 생략하고 canplay만 보낸다.
    const poll=(event==='loadeddata'||event==='seeked')?setInterval(()=>{
      if(video.readyState>=2&&video.videoWidth&&!video.seeking)check();
    },100):null;
    const timer=setTimeout(fail,15000);
    function finish(error){
      clearInterval(poll);clearTimeout(timer);
      video.removeEventListener(event,check);
      video.removeEventListener('error',fail);
      signal?.removeEventListener('abort',abort);
      if(error)reject(error);else resolve();
    }
    function check(){if(ready())finish()}
    function fail(){finish(new VideoReadError('영상 읽기가 중단됐습니다. 기기에서 재생되는 MP4 영상인지 확인해 주세요.'))}
    function abort(){finish(signal.reason)}
    video.addEventListener(event,check);
    video.addEventListener('error',fail);
    signal?.addEventListener('abort',abort,{once:true});
    try{begin()}catch{fail()}
  });
}

function raceAbort(promise,signal){
  if(!signal)return promise;
  if(signal.aborted)return Promise.reject(signal.reason);
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
    promise.then(
      value=>{signal.removeEventListener('abort',abort);resolve(value)},
      error=>{signal.removeEventListener('abort',abort);reject(error)}
    );
  });
}

async function* sample(video,height,times,signal){
  const image=canvas(Math.round(height*video.videoWidth/video.videoHeight),height);
  const ctx=image.getContext('2d',{willReadFrequently:true});
  const finish=trackDecoder();
  try{
    let missedPaints=0;
    for(const t of times){
      checkAbort(signal);
      let id,timer;
      const painted=new Promise(resolve=>{
        if(!video.requestVideoFrameCallback||missedPaints>=2)return resolve(null);
        id=video.requestVideoFrameCallback((_,meta)=>{
          missedPaints=0;id=null;clearTimeout(timer);resolve(meta.mediaTime);
        });
        timer=setTimeout(()=>{missedPaints++;resolve(null)},180);
      });
      let mediaTime;
      try{
        await waitEvent(video,'seeked',signal,()=>!video.seeking&&Math.abs(video.currentTime-t)<.12,()=>{video.currentTime=t});
        if(!video.requestVideoFrameCallback||missedPaints>=2)await new Promise(r=>setTimeout(r,40));
        mediaTime=await painted;
        checkAbort(signal);
      }finally{
        clearTimeout(timer);
        if(id!=null)video.cancelVideoFrameCallback?.(id);
      }
      ctx.drawImage(video,0,0,image.width,height);
      yield {canvas:image,timestamp:mediaTime??video.currentTime,seek:t,exact:mediaTime!=null};
    }
  }finally{image.width=0;finish()}
}

async function bounded(promise,ms,signal){
  let timer;
  try{return await raceAbort(Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(new DecodeError('영상 준비 시간이 초과됐습니다.')),ms);
  })]),signal)}finally{clearTimeout(timer)}
}

export async function analyze(file,progress=()=>{},signal,club='iron',options={}){
  if(globalThis.VideoDecoder&&!options.compatible){
    let input;
    try{
      let track,duration;
      try{
        const {Input,BlobSource,ALL_FORMATS}=await bounded(media(),8000,signal);
        input=new Input({source:new BlobSource(file),formats:ALL_FORMATS});
        track=await bounded(input.getPrimaryVideoTrack(),8000,signal);
        if(track&&await bounded(track.canDecode(),8000,signal))duration=await bounded(input.computeDuration(),8000,signal);
      }catch{ /* 컨테이너 판독 실패 시 브라우저 디코더로 재시도 */ }
      if(Number.isFinite(duration)){
        try{return await processSwing(track,null,duration,progress,signal,club,options)}
        catch(e){if(!(e instanceof DecodeError))throw e}
      }
    }finally{input?.dispose()}
  }
  checkAbort(signal);
  const video=Object.assign(document.createElement('video'),{muted:true,defaultMuted:true,playsInline:true,preload:'auto'});
  video.setAttribute('webkit-playsinline','');
  video.setAttribute('aria-hidden','true');
  video.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
  progress('기기 재생 방식으로 영상 여는 중',.01);
  const url=objectUrl(file);
  try{
    document.body.append(video);
    await waitEvent(video,'loadeddata',signal,undefined,()=>{video.src=url;video.load()});
    if(!Number.isFinite(video.duration)){
      await waitEvent(video,'durationchange',signal,()=>Number.isFinite(video.duration),()=>{video.currentTime=1e7});
    }
    return await processSwing(null,video,video.duration,progress,signal,club,options);
  }finally{
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    revokeUrl(url);
  }
}

async function picker(swings,recommended,all,source,signal){
  const image=canvas(140,175),x=image.getContext('2d'),candidates=[];
  try{
    for await(const f of source){
      checkAbort(signal);
      if(!f)throw new DecodeError();
      const idx=candidates.length,s=swings[idx],src=f.canvas;
      const z=Math.min(140/src.width,175/src.height);
      x.fillStyle='#070a0d';x.fillRect(0,0,140,175);
      x.drawImage(src,(140-z*src.width)/2,(175-z*src.height)/2,z*src.width,z*src.height);
      candidates.push({idx,top:s.top,impact:s.impact,recommended:s===recommended,thumb:image.toDataURL('image/jpeg',.78)});
    }
    if(candidates.length!==swings.length)throw new DecodeError();
    return {needsPick:true,viewGuess:findView(nearest(all.filter(usable),recommended.highFrom-.3).p),candidates};
  }finally{image.width=0}
}

// 재생용 JPEG만 크기를 줄인다. 판독에는 이 이미지를 사용하지 않는다.
async function frameJpeg(src,encoder,signal){
  if(!encoder.sync){
    try{
      const blob=await bounded(new Promise(resolve=>src.toBlob(resolve,'image/jpeg',.78)),3500,signal);
      if(blob)return blob;
    }catch{checkAbort(signal)}
    // WebView can omit the toBlob callback. Switch once for the remaining frames.
    encoder.sync=true;
  }
  const encoded=src.toDataURL('image/jpeg',.78);
  if(!encoded.startsWith('data:image/jpeg;base64,'))throw Error('장면 저장에 실패했습니다.');
  const bytes=atob(encoded.slice(encoded.indexOf(',')+1));
  const data=new Uint8Array(bytes.length);
  for(let i=0;i<data.length;i++)data[i]=bytes.charCodeAt(i);
  return new Blob([data],{type:'image/jpeg'});
}
async function preview(image,remaining,encoder,signal){
  let src=image;
  try{
    for(;;){
      const blob=await frameJpeg(src,encoder,signal);
      if(!blob)throw Error('장면 저장에 실패했습니다.');
      if(blob.size<=remaining)return {blob,previewWidth:src.width,previewHeight:src.height};
      if(src.width<64||src.height<64)throw Error('영상이 너무 큽니다. 한 스윙만 남겨 주세요.');
      const w=Math.ceil(src.width*.75),h=Math.ceil(src.height*.75);
      if(src!==image)src.width=0;
      src=canvas(w,h);
      src.getContext('2d').drawImage(image,0,0,w,h);
    }
  }finally{if(src!==image)src.width=0}
}
async function processSwing(track,video,duration,progress,signal,club='iron',options={}){
  const displayHeight=track?.displayHeight??video.videoHeight;
  const aspect=(track?.displayWidth??video.videoWidth)/displayHeight;
  const frames=[],clip={frames},encoder={sync:!!options.compatible};
  let done=false,read,image,unreserve;
  const update=async (message,n,image)=>{
    checkAbort(signal);
    progress(message,n,image);
    await new Promise(r=>setTimeout(r,0));
  };
  try{
    if(!Number.isFinite(duration)||duration>30||duration<.7)throw Error('어드레스부터 피니시까지 30초 이내 영상을 선택하세요. 사진 앱에서 스윙 한 번만 남기고 자른 뒤 다시 올려 주세요.');
    if(video){
      try{await bounded(video.play(),1200,signal)}catch{/* 사용자 동작이 필요한 WebView도 일시 정지 상태에서 탐색 가능 */}
      finally{video.pause()}
    }
    checkAbort(signal);
    await update('자세 인식 준비 중',.01);
    checkAbort(signal);
    // 모델 로딩은 작업 공간 예약·클립 등록 전에 수행해 로딩 중 취소해도 예약이 남지 않게 한다.
    const landmarker=await raceAbort(model(),signal);
    checkAbort(signal);
    // 8개 슬롯: 소스·크롭·Pose·보조 캔버스 및 픽셀 배열. 나머지는 공용 풀에 남긴다.
    unreserve=reserveWorkspace(24*1024*1024,8);
    registerClip(clip);
    read=reader(landmarker);
    checkAbort(signal);
    const coarseHeight=Math.min(540,Math.round(760/aspect));
    const all=[];
    // WebCodecs가 되돌려 준 실제 표시 시각을 사용한다. 이전 seek 화면을 읽지 않는다.
    const times=Array.from({length:Math.ceil(duration*10)},(_,i)=>i/10);
    for await(const frame of track?decode(track,coarseHeight,times,signal):sample(video,coarseHeight,times,signal)){
      checkAbort(signal);
      if(!frame||frame.timestamp===all.at(-1)?.t)continue;
      all.push(read(frame.canvas,frame.timestamp));
      if(all.length%3===1)await update('풀스윙 찾는 중',.04+.36*frame.timestamp/duration,frame.canvas);
    }
    const swings=findSwings(all),recommended=preferredSwing(swings)??swings[0];
    if(options.swingImpact==null&&options.swingIndex==null&&swings.length>=2){
      const times=swings.map(s=>s.impact);
      return await picker(swings,recommended,all,track?decode(track,coarseHeight,times,signal):sample(video,coarseHeight,times,signal),signal);
    }
    const pickByImpact=()=>{
      if(!swings.length)return null;
      const near=swings.filter(s=>Math.abs(s.impact-options.swingImpact)<.45)
        .sort((a,b)=>Math.abs(a.impact-options.swingImpact)-Math.abs(b.impact-options.swingImpact));
      return near[0]??recommended;
    };
    const swing=options.swingImpact!=null?pickByImpact():
      options.swingIndex==null?recommended:swings[options.swingIndex];
    if(!swing)throw Error('풀스윙을 찾지 못했습니다. 머리부터 발끝과 두 손이 모두 보이는 일반 속도 풀스윙 영상을 선택해 주세요.');
    const from=Math.max(0,swing.top-1.85), to=Math.min(duration,swing.impact+1.94);
    const around=all.filter(s=>usable(s)&&s.t>=from&&s.t<=to);
    if(median(around.map(s=>body(s.p).len))*displayHeight<150)throw Error('몸이 너무 작게 찍혔습니다. 머리부터 발끝까지 화면에 크게 들어오도록 가까이서 다시 찍어 주세요.');
    const box=cropBox(around,aspect);
    around.length=all.length=0;
    const fineHeight=Math.min(displayHeight,Math.round(800/Math.max(1,aspect)));
    const step=Math.max(1/30,(to-from)/240);
    const fine=track?decode(track,fineHeight,null,signal,from,to):
      sample(video,fineHeight,Array.from({length:Math.ceil((to-from)/step)},(_,i)=>from+i*step),signal);
    // 한 스윙만 보관한다. 고속 영상도 프레임을 건너뛰지 않도록 메모리 상한을 둔다.
    const height=Math.min(600,Math.round(820/box.w*box.h)),width=Math.round(height*box.w/box.h);
    image=canvas(width,height);
    const ctx=image.getContext('2d',{willReadFrequently:true});
    function crop(f){
      const h=f.canvas.height;
      ctx.drawImage(f.canvas,box.x*h,box.y*h,box.w*h,box.h*h,0,0,width,height);
      return image;
    }
    // 하나의 크롭만 재사용한다. 원본 표시 시각(폴백은 동일 seek 인자)을 다시 읽는다.
    async function* originals(list,checkingClub=true){
      const times=list.map(f=>track?f.t+1e-6:f.seek);
      let i=0;
      for await(const src of track?decode(track,fineHeight,times,signal):sample(video,fineHeight,times,signal)){
        checkAbort(signal);
        const f=list[i++];
        if(!src||!f)throw new DecodeError('장면 시각이 일치하지 않습니다.');
        const strict=track||(f.exact&&src.exact);
        if(strict?Math.abs(src.timestamp-f.t)>.001:(src.seek!==f.seek||Math.abs(src.timestamp-f.t)>.05))
          throw new DecodeError('장면 시각이 일치하지 않습니다.');
        if(checkingClub&&i%6===0)await update('클럽 움직임 확인 중',.81);
        yield [f,crop(src)];
      }
      if(i!==list.length)throw new DecodeError('장면이 누락되었습니다.');
    }
    let remaining=16*1024*1024,seenExact=false;
    for await(const f of fine){
      checkAbort(signal);
      if(!track){
        if(f.exact)seenExact=true;
        const prev=frames.at(-1);
        if(prev&&(f.timestamp===prev.t||(seenExact&&!f.exact&&f.seek-prev.seek<.045)))continue;
      }
      if(frames.length>=300)throw Error('슬로모션 등 장면 수가 너무 많은 영상입니다. 일반 속도(30~60프레임) 영상으로 다시 선택해 주세요.');
      const raw=read(crop(f),f.timestamp);
      const encoded=await preview(image,remaining/(300-frames.length),encoder,signal);
      checkAbort(signal);
      remaining-=encoded.blob.size;
      appendPreview(clip,{...raw,...encoded,width,height,seek:f.seek,exact:f.exact!==false});
      if(frames.length%3===1)await update('손과 몸의 움직임 확인 중',.41+.4*(f.timestamp-from)/(to-from),image);
    }
    const fineSwings=findSwings(frames);
    const distance=q=>Math.abs(q.impact-swing.impact);
    const sw=fineSwings.filter(q=>distance(q)<.45).sort((a,b)=>distance(a)-distance(b))[0]??swing;
    const good=frames.filter(usable);
    if(good.length<10)throw Error('손이 가려져 동작을 구분하지 못했습니다. 두 손과 클럽이 잘 보이도록 밝은 곳에서 다시 찍어 주세요.');
    const {bClean,bHeight,...pos}=findPositions(frames,sw);
    if(pos.A==null)throw Error('어드레스 정지 장면이 보이지 않습니다. 치기 전 1초 이상 멈춘 일반 속도 영상을 선택해 주세요.');
    const start=takeaway(frames,pos);
    const view0=findView(nearest(good,start??pos.A).p);
    await update('클럽 움직임 확인 중',.81);
    const visual=view0!=='slant'?await clubStart(frames,pos,view0,start,originals):null;
    const finalStart=visual!=null?Math.min(visual,start??pos.A):start;
    const hit=await contact(frames,pos,nearest(good,pos.A),originals);
    pos.I=hit?.time??pos.I;
    if(finalStart!=null)pos.A=Math.min(finalStart,pos.A);
    const keys={},mirror={},original={};
    for(const k of 'ABTIF'){
      const f=nearest(good,pos[k]);
      pos[k]=f.t;
      keys[k]=frames.indexOf(f);
      original[k]=f;
    }
    if(!plausible(original)||!Object.values(pos).every((v,i,a)=>!i||v>a[i-1]))
      throw Error('다섯 동작을 구분하지 못했습니다. 한 번의 풀스윙을 선택하세요.');
    const view=findView(original.A.p);
    if(view==='slant')throw Error('카메라 각도가 비스듬합니다. 후방은 공과 타깃 선과 나란히, 정면은 가슴을 마주 보고 다시 찍어 주세요.');
    const tD=findDownswing(frames,pos,bClean,bHeight);
    const down=tD==null?null:nearest(good,tD);
    const verify=frames.filter(s=>(s.t>=pos.F&&s.t<=pos.F+.6)||(view==='dtl'&&s.t>=pos.A&&s.t<=pos.I)),mirrored=[];
    const clubRows=[];
    let background=null;
    const nearby=view==='face'?frames.filter(f=>Math.abs(f.t-pos.T)<.077&&usable(f)):[];
    // 어드레스는 모든 값의 기준이라 더 넓게, 움직이는 장면은 바로 앞뒤만 함께 읽는다.
    const reach=k=>k==='A'?2:1;
    const beside=Object.keys(original).flatMap(k=>frames.slice(Math.max(0,keys[k]-reach(k)),keys[k]+reach(k)+1));
    const wanted=new Set([...Object.values(original),...verify,down,...nearby,...beside]);
    const ordered=frames.filter(f=>wanted.has(f));
    let count=0;
    for await(const [f,raw] of originals(ordered,false)){
      if(f===original.A){
        setGhost(clip,read(raw,f.t,false,true).ghost);
        if(view==='dtl')Object.assign(clip,guides({...f,image:raw},hit,club));
      }
      if(f===original.A)background=pixels(raw);
      if(view==='face'?nearby.includes(f):background&&f.t>pos.A&&f.t<=pos.I&&usable(f)){
        const img=pixels(raw);
        const ray=background&&scan(img,f,view==='face',background);
        if(ray){
          // Without media timestamps, seeks may produce the same decoded frame twice.
          let sample=0;
          for(let j=0;j<img.data.length;j+=124)sample=(Math.imul(sample,31)+img.data[j]+img.data[j+1]+img.data[j+2])|0;
          if(!clubRows.slice(-2).some(q=>q.sample===sample))clubRows.push({...ray,i:frames.indexOf(f),sample});
        }
      }
      const flipped=read(raw,f.t,true);
      for(const k of 'ABTIF')if(original[k]===f)mirror[k]=flipped;
      mirrored.push(flipped);
      if(f===down&&f.t>pos.T&&f.t<pos.I&&agrees(f,flipped)){
        keys.D=frames.indexOf(f);pos.D=f.t;
      }
      if(++count%4===1)await update('좌우 반전 교차 확인 중',.82+.17*count/ordered.length,raw);
    }
    keys.D??=null;pos.D??=null;
    checkAbort(signal);
    const firm={},firmMirror={},reliable={},borrowed={};
    // 그 장면을 두 번 읽은 결과가 어긋나면, 두 읽기가 일치하는 가장 가까운 장면을 빌린다(초).
    const reachTime={A:.15,B:.08,T:.12,I:.04,F:.15};
    for(const k of Object.keys(original)){
      firm[k]=steady(frames,original[k],reach(k));
      firmMirror[k]=steady(mirrored,mirror[k],reach(k));
      reliable[k]=agrees(firm[k],firmMirror[k]);
      if(reliable[k])continue;
      const gap=f=>Math.abs(f.t-pos[k]);
      const pair=mirrored.filter(m=>gap(m)<=reachTime[k]).sort((a,b)=>gap(a)-gap(b))
        .map(m=>[frames.find(f=>f.t===m.t),m]).find(([f,m])=>f&&agrees(f,m));
      if(pair){[firm[k],firmMirror[k]]=pair;reliable[k]=borrowed[k]=true}
    }
    background=null;
    clip.clubReference=reliable.A?clip.shaftSource:null;
    clip.clubTrace=view==='face'?{top:reliable.T?topReading(clubRows,keys.T):null}:
      headReading(clubRows,frames,keys,clip.shaft,clip.clubReference);
    const first=measure(view,firm,frames);
    const second=mirror.A.p&&mirror.T.p&&mirror.I.p?measure(view,firmMirror,mirrored):{};
    const items=consensus(view,[first,second]);
    for(const c of items){
      // 피니시 발목이나 판정 항목을 두 번 읽은 값이 크게 어긋나면 평균값을 표시하지 않는다.
      const footMismatch=c.id==='stand' && c.hi-c.lo>2*c.error;
      if(!reliable.A||!reliable[c.at]||(c.id==='ott'&&!reliable.T)||footMismatch){
        c.state='unread';c.v=null;c.reason='doubt';
      }else Object.assign(c,estimate(c,[first,second].map(m=>m.guess?.[c.id])));
      if(c.v!=null&&(borrowed.A||borrowed[c.at]||(c.id==='ott'&&borrowed.T)))
        Object.assign(c,{est:true,state:c.state==='flag'?'borderline':c.state});
      if(c.id==='close'&&c.v==null){
        c.reason=Math.abs(original.A.p[27].x-original.A.p[28].x)>SKEW/100*body(original.A.p).len?'slant':'doubt';
      }else if(c.v==null&&!c.reason)c.reason=['ott','depth'].includes(c.id)?'hands':c.id==='hold'?'short':c.id==='rsa'?'slant':(['ee','deep'].includes(c.id)&&Math.abs(original.A.p[27].x-original.A.p[28].x)>SKEW / 100*body(original.A.p).len?'slant':'clothes');
    }
    const fps=Math.round(1/median(frames.slice(1).map((s,i)=>s.t-frames[i].t)));
    const reads=[first,second].map(m=>Object.fromEntries(items.map(c=>[c.id,m[c.id]?.v??null])));
    const evidenceReads=[first,second].map(m=>Object.fromEntries(items.map(c=>[c.id,m[c.id]?.evidence??null])));
    Object.assign(clip,{ruleVersion:RULE_VERSION,evidenceReads,keys,view,items,pos,reads,tempo:tempo(pos,finalStart,frames,!!hit),fps,ball:hit!=null});
    done=true;
    return clip;
  }finally{
    read?.dispose();
    if(image)image.width=0;
    unreserve?.();
    if(!done)release(clip);
  }
}
export function release(clip){
  if(!clip)return;
  releaseClip(clip);
  if(clip.frames)clip.frames.length=0;
}

// 2D-offset thin-rod Radon shaft scan -> ball contact -> club-angle fallback.
export function guides(frame,hit,club='iron'){
  const a=frame.points||body(frame.p),wr=handPt(frame),sign=wr.x>=a.hip.x?1:-1;
  const feet=[29,30,31,32].map(i=>frame.p?.[i]);
  const balance=feet.every(p=>p?.v>=.35)?
    feet.reduce((x,p,i)=>x+p.x*(i<2?.05:.45),0):a.ank.x+sign*.12*a.len;
  const ground=a.ank.y+.055*a.len;
  const knee=frame.p?(frame.p[25].y+frame.p[26].y)/2:(a.hip.y+ground)/2;
  const fpts=frame.p?[17,18,19,20].map(i=>frame.p[i]).filter(p=>p?.v>=.35):[];
  const grip=fpts.length?{
    x:wr.x*.45+(fpts.reduce((s,p)=>s+p.x,0)/fpts.length)*.55,
    y:wr.y*.45+(fpts.reduce((s,p)=>s+p.y,0)/fpts.length)*.55
  }:{x:wr.x+sign*.015*a.len,y:wr.y+.025*a.len};
  const dy=ground-grip.y;
  let best={score:0,deg:54,sx:grip.x};
  if(frame.image?.width&&frame.image?.height&&dy>0){
    const image=frame.image,h=image.height,w=image.width,tmp=canvas(w,h),ctx=tmp.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0);
    const data=ctx.getImageData(0,0,w,h).data;
    tmp.width=0;
    const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
    const L=(px,py)=>{
      const k=4*(clamp(py,0,h-1)*w+clamp(px,0,w-1));
      return (77*data[k]+150*data[k+1]+29*data[k+2])>>8;
    };
    const dPx=Math.max(4,Math.round(.014*a.len*h));
    for(let oi=-4;oi<=4;oi++){
      const sx=grip.x+sign*oi*.010*a.len;
      for(let deg=36;deg<=66;deg++){
        const rad=deg*Math.PI/180,tan=Math.tan(rad);
        const ux=sign*Math.cos(rad),uy=Math.sin(rad),nx=-uy,ny=ux;
        let dHits=0,bHits=0,dRun=0,bRun=0,dMaxR=0,bMaxR=0,dStr=0,bStr=0;
        for(let i=4;i<=27;i++){
          const y=grip.y+dy*i/30,xx=sx+sign*(y-grip.y)/tan;
          const px=xx*h,py=y*h;
          if(px<10||px>w-11||py<4||py>h-5)continue;
          let cMin=255,cMax=0;
          for(const s of [-1.2,0,1.2]){
            const v=L(Math.round(px+nx*s),Math.round(py+ny*s));
            if(v<cMin)cMin=v;
            if(v>cMax)cMax=v;
          }
          const lL=L(Math.round(px-nx*dPx),Math.round(py-ny*dPx));
          const lR=L(Math.round(px+nx*dPx),Math.round(py+ny*dPx));
          const sideDiff=Math.abs(lL-lR);
          const darkC=Math.min(lL,lR)-cMin;
          const brightC=cMax-Math.max(lL,lR);
          if(darkC>=10&&sideDiff<45){dHits++;dRun++;dStr+=Math.min(40,darkC);if(dRun>dMaxR)dMaxR=dRun}else dRun=0;
          if(brightC>=10&&sideDiff<45){bHits++;bRun++;bStr+=Math.min(40,brightC);if(bRun>bMaxR)bMaxR=bRun}else bRun=0;
        }
        for(const [hits,run,str] of [[dHits,dMaxR,dStr],[bHits,bMaxR,bStr]]){
          const score=hits>=12&&run>=6?hits*10+run*6+str*.25:0;
          if(score>best.score)best={score,deg,sx};
        }
      }
    }
  }
  let shaftSource,anchor,end;
  if(best.score>0){
    shaftSource='scan';
    anchor={x:best.sx,y:grip.y};
    end={x:best.sx+sign*dy/Math.tan(best.deg*Math.PI/180),y:ground};
  }else if(hit&&hit.y>grip.y){
    shaftSource='ball';
    anchor=grip;
    end=hit;
  }else{
    shaftSource='est';
    const deg=club==='driver'?47:club==='wedge'?60:54;
    anchor=grip;
    end={x:grip.x+sign*dy/Math.tan(deg*Math.PI/180),y:ground};
  }
  const y=a.head.y-.07*a.len;
  return {shaftSource,shaft:[end,{x:anchor.x+(y-anchor.y)*(end.x-anchor.x)/(end.y-anchor.y),y}],balance,knee,ground};
}
