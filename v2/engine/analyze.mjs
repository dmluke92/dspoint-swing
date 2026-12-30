import {Input, BlobSource, ALL_FORMATS, CanvasSink} from '../assets/mediabunny.mjs';
import {handPt,body,findSwing,findPositions,findView,plausible,usable,median,measure,findBalls,leaveTime} from './geometry.mjs';
import {RULE_VERSION,takeaway,tempo,nearest,consensus,agrees} from './decision.mjs';
import {reader,model,canvas} from './pose.mjs';

function contact(frames,pos,a) {
  const {ank,len}=body(a.p), scale=Math.min(1,360/(len*a.image.height));
  const h=Math.round(a.image.height*scale), w=Math.round(a.image.width*scale);
  const y=Math.max(0,Math.floor((ank.y-.18*len)*h)), height=Math.min(h-y,Math.ceil(.5*len*h));
  if(height<1)return null;
  const tmp=canvas(w,height),x=tmp.getContext('2d',{willReadFrequently:true});
  try{
    const pixels=f=>{
      x.drawImage(f.image,0,-y,w,h);
      const data=x.getImageData(0,0,w,height).data,out=new Uint8Array(w*height);
      for(let i=0;i<out.length;i++)out[i]=data[i*4];
      return out;
    };
    const [P,T,F,G]=[pos.T-.2,pos.T,pos.I+.3,pos.F].map(t=>pixels(nearest(frames,t)));
    const balls=findBalls(P,T,F,G,w,height,len*h*.025);
    if(!balls.length)return null;
    const near=frames.filter(f=>f.t>=pos.I-.1&&f.t<=pos.I+.16).map(f=>({t:f.t,a:pixels(f)}));
    for(const cells of balls){
      const time=leaveTime([cells],T,F,near);
      if(time==null)continue;
      if(time-pos.I<-.055||time-pos.I>.05)continue;
      const mean=f=>cells.reduce((sum,i)=>sum+f(i),0)/cells.length;
      return {time,x:(mean(i=>i%w)+.5)/h,y:(y+mean(i=>Math.floor(i/w))+.5)/h};
    }
    return null;
  }finally{tmp.width=0}
}

function clubStart(frames,pos,view,poseStart){
  const good=frames.filter(usable);
  if(!good.length)return null;
  const refT=poseStart??pos.A;
  const win=frames.filter(f=>f.t>=Math.max(frames[0].t,pos.T-1.65)&&f.t<=pos.B);
  if(win.length<8)return null;
  const refPose=nearest(good,refT),bA=body(refPose.p);
  const iw=refPose.image.width,ih=refPose.image.height;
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
  const grays=win.map(f=>({t:f.t,g:gray(f.image)}));
  tmp.width=0;
  const dtStep=median(win.slice(1).map((f,i)=>f.t-win[i].t));
  if(!Number.isFinite(dtStep)||dtStep<=0)return null;
  const lag=Math.max(1,Math.round(.09/dtStep));
  if(grays.length<=lag+3)return null;
  const bgRows=Math.max(1,Math.floor(H*.16));
  const series=[];
  for(let i=lag;i<grays.length;i++){
    const A=grays[i-lag].g,B=grays[i].g;
    let bgSum=0;
    for(let y=0;y<bgRows;y++)for(let x=0;x<W;x++)bgSum+=Math.abs(B[y*W+x]-A[y*W+x]);
    const bg=bgSum/(bgRows*W),thresh=Math.max(14,bg*2.8+8);
    let active=0,total=0;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      total++;
      if(Math.abs(B[y*W+x]-A[y*W+x])>thresh)active++;
    }
    series.push({t:grays[i].t,pct:active/Math.max(1,total)*100});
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
}

function cropBox(samples,aspect){
  const good=samples.filter(usable), size=median(good.map(s=>body(s.p).len));
  const x=median(good.map(s=>body(s.p).hip.x)), y=median(good.map(s=>body(s.p).hip.y));
  const h=Math.min(1,Math.max(.35,size*1.85)),w=Math.min(aspect,h*1.18);
  return {x:Math.max(0,Math.min(aspect-w,x-w/2)),y:Math.max(0,Math.min(1-h,y-h*.57)),w,h};
}

class DecodeError extends Error {}

async function* decode(track,height,times,from,to){
  try{
    const sink=new CanvasSink(track,{height,poolSize:1});
    yield* times?sink.canvasesAtTimestamps(times):sink.canvases(from,to);
  }catch(cause){throw new DecodeError('decode',{cause})}
}

function waitEvent(video,event,signal,ready=()=>true){
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted();
    const timer=setTimeout(fail,20000);
    function finish(error){
      clearTimeout(timer);
      video.removeEventListener(event,check);
      video.removeEventListener('error',fail);
      signal?.removeEventListener('abort',abort);
      if(error)reject(error);else resolve();
    }
    function check(){if(ready())finish()}
    function fail(){finish(Error('영상을 열 수 없습니다. MP4 영상을 선택하세요.'))}
    function abort(){finish(signal.reason)}
    video.addEventListener(event,check);
    video.addEventListener('error',fail);
    signal?.addEventListener('abort',abort,{once:true});
  });
}

async function* sample(video,height,times,signal){
  const image=canvas(Math.round(height*video.videoWidth/video.videoHeight),height);
  const ctx=image.getContext('2d',{willReadFrequently:true});
  for(const t of times){
    signal?.throwIfAborted();
    const seeked=waitEvent(video,'seeked',signal);
    const painted=new Promise(resolve=>{
      if(!video.requestVideoFrameCallback)return resolve(null);
      const id=video.requestVideoFrameCallback((_,meta)=>{
        clearTimeout(timer);
        resolve(meta.mediaTime);
      });
      const timer=setTimeout(()=>{video.cancelVideoFrameCallback(id);resolve(null)},450);
    });
    video.currentTime=t;
    await seeked;
    if(!video.requestVideoFrameCallback)await new Promise(r=>setTimeout(r,40));
    const timestamp=await painted??video.currentTime;
    ctx.drawImage(video,0,0,image.width,height);
    yield {canvas:image,timestamp};
  }
}

export async function analyze(file,progress=()=>{},signal,club='iron'){
  if(globalThis.VideoDecoder){
    const input=new Input({source:new BlobSource(file),formats:ALL_FORMATS});
    try{
      let track,duration;
      try{
        track=await input.getPrimaryVideoTrack();
        if(track&&await track.canDecode())duration=await input.computeDuration();
      }catch{ /* 컨테이너 판독 실패 시 브라우저 디코더로 재시도 */ }
      if(Number.isFinite(duration)){
        try{return await processSwing(track,null,duration,progress,signal,club)}
        catch(e){if(!(e instanceof DecodeError))throw e}
      }
    }finally{input.dispose()}
  }
  signal?.throwIfAborted();
  const video=Object.assign(document.createElement('video'),{muted:true,playsInline:true,preload:'auto',hidden:true});
  const url=URL.createObjectURL(file);
  try{
    const loaded=waitEvent(video,'loadeddata',signal);
    video.src=url;
    await loaded;
    if(!Number.isFinite(video.duration)){
      const changed=waitEvent(video,'durationchange',signal,()=>Number.isFinite(video.duration));
      video.currentTime=1e7;
      await changed;
    }
    return await processSwing(null,video,video.duration,progress,signal,club);
  }finally{
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    URL.revokeObjectURL(url);
  }
}

async function processSwing(track,video,duration,progress,signal,club='iron'){
  const displayHeight=track?.displayHeight??video.videoHeight;
  const aspect=(track?.displayWidth??video.videoWidth)/displayHeight;
  const frames=[];
  let done=false;
  const update=async (message,n,image)=>{
    signal?.throwIfAborted();
    progress(message,n,image);
    await new Promise(r=>setTimeout(r,0));
  };
  try{
    if(!Number.isFinite(duration)||duration>30||duration<.7)throw Error('어드레스부터 피니시까지 30초 이내 영상을 선택하세요. 사진 앱에서 스윙 한 번만 남기고 자른 뒤 다시 올려 주세요.');
    if(video)await video.play().then(()=>video.pause(),()=>{});
    await update('자세 인식 준비 중',.01);
    const read=reader(await model());
    const coarseHeight=Math.min(540,Math.round(760/aspect));
    const all=[];
    // WebCodecs가 되돌려 준 실제 표시 시각을 사용한다. 이전 seek 화면을 읽지 않는다.
    const times=Array.from({length:Math.ceil(duration*10)},(_,i)=>i/10);
    for await(const frame of track?decode(track,coarseHeight,times):sample(video,coarseHeight,times,signal)){
      if(!frame||frame.timestamp===all.at(-1)?.t)continue;
      all.push(read(frame.canvas,frame.timestamp));
      if(all.length%3===1)await update('풀스윙 찾는 중',.04+.36*frame.timestamp/duration,frame.canvas);
    }
    const swing=findSwing(all);
    if(!swing)throw Error('풀스윙을 찾지 못했습니다. 머리부터 발끝과 두 손이 모두 보이는 일반 속도 풀스윙 영상을 선택해 주세요.');
    const from=Math.max(0,swing.top-1.85), to=Math.min(duration,swing.impact+1.94);
    const around=all.filter(s=>usable(s)&&s.t>=from&&s.t<=to);
    if(median(around.map(s=>body(s.p).len))*displayHeight<150)throw Error('몸이 너무 작게 찍혔습니다. 머리부터 발끝까지 화면에 크게 들어오도록 가까이서 다시 찍어 주세요.');
    const box=cropBox(around,aspect);
    const fineHeight=Math.min(displayHeight,Math.round(800/Math.max(1,aspect)));
    const step=Math.max(1/30,(to-from)/240);
    const fine=track?decode(track,fineHeight,null,from,to):
      sample(video,fineHeight,Array.from({length:Math.ceil((to-from)/step)},(_,i)=>from+i*step),signal);
    // 한 스윙만 보관한다. 고속 영상도 프레임을 건너뛰지 않도록 메모리 상한을 둔다.
    const height=Math.min(600,Math.round(820/box.w*box.h)),width=Math.round(height*box.w/box.h);
    for await(const f of fine){
      if(frames.length>=300)throw Error('슬로모션 등 장면 수가 너무 많은 영상입니다. 일반 속도(30~60프레임) 영상으로 다시 선택해 주세요.');
      const image=canvas(width,height),h=f.canvas.height;
      image.getContext('2d',{willReadFrequently:true}).drawImage(f.canvas,box.x*h,box.y*h,box.w*h,box.h*h,0,0,width,height);
      frames.push({...read(image,f.timestamp),image});
      if(frames.length%3===1)await update('손과 몸의 움직임 확인 중',.41+.4*(f.timestamp-from)/(to-from),image);
    }
    const sw=findSwing(frames)??swing, good=frames.filter(usable);
    if(good.length<10)throw Error('손이 가려져 동작을 구분하지 못했습니다. 두 손과 클럽이 잘 보이도록 밝은 곳에서 다시 찍어 주세요.');
    const pos=findPositions(frames,sw);
    if(pos.A==null)throw Error('어드레스 정지 장면이 보이지 않습니다. 치기 전 1초 이상 멈춘 일반 속도 영상을 선택해 주세요.');
    const start=takeaway(frames,pos);
    const view0=findView(nearest(good,start??pos.A).p);
    const visual=view0!=='slant'?clubStart(frames,pos,view0,start):null;
    const finalStart=visual!=null?Math.min(visual,start??pos.A):start;
    const hit=contact(frames,pos,nearest(good,pos.A));
    pos.I=hit?.time??pos.I+.01;
    if(finalStart!=null)pos.A=Math.min(finalStart,pos.A);
    const keys={},mirror={},original={};
    for(const k of 'ABTIF'){
      const f=nearest(good,pos[k]);
      pos[k]=f.t;
      keys[k]=frames.indexOf(f);
      original[k]=f;
      mirror[k]=read(f.image,f.t,true);
    }
    if(!plausible(original)||!Object.values(pos).every((v,i,a)=>!i||v>a[i-1]))
      throw Error('다섯 동작을 구분하지 못했습니다. 한 번의 풀스윙을 선택하세요.');
    const view=findView(original.A.p);
    if(view==='slant')throw Error('카메라 각도가 비스듬합니다. 후방은 공과 타깃 선과 나란히, 정면은 가슴을 마주 보고 다시 찍어 주세요.');
    const ghost=read(original.A.image,pos.A,false,true).ghost;
    const verify=frames.filter(s=>(s.t>=pos.F&&s.t<=pos.F+.6)||(view==='dtl'&&s.t>=pos.A&&s.t<=pos.I)),reflected=[];
    for(const f of verify){
      reflected.push(read(f.image,f.t,true));
      if(reflected.length%4===1)await update('좌우 반전 교차 확인 중',.82+.17*reflected.length/verify.length,f.image);
    }
    const reliable=Object.fromEntries(Object.keys(pos).map(k=>[k,agrees(original[k],mirror[k])]));
    const first=measure(view,original,frames);
    const second=mirror.A.p&&mirror.T.p&&mirror.I.p?measure(view,mirror,reflected):{};
    const items=consensus(view,[first,second]);
    for(const c of items){
      // 피니시 발목이나 판정 항목을 두 번 읽은 값이 크게 어긋나면 평균값을 표시하지 않는다.
      const footMismatch=c.id==='stand' && c.hi-c.lo>2*c.error;
      if(!reliable.A||!reliable[c.at]||(c.id==='ott'&&!reliable.T)||footMismatch||c.reason==='doubt'){
        c.state='unread';c.v=null;c.reason='doubt';
      }else if(c.v==null)c.reason=['ott','depth'].includes(c.id)?'hands':c.id==='hold'?'short':c.id==='rsa'?'slant':(['ee','deep'].includes(c.id)&&Math.abs(original.A.p[27].x-original.A.p[28].x)>.09*body(original.A.p).len?'slant':'clothes');
    }
    const fps=Math.round(1/median(frames.slice(1).map((s,i)=>s.t-frames[i].t)));
    const reads=[first,second].map(m=>Object.fromEntries(items.map(c=>[c.id,m[c.id]?.v??null])));
    const evidenceReads=[first,second].map(m=>Object.fromEntries(items.map(c=>[c.id,m[c.id]?.evidence??null])));
    done=true;
    return {ruleVersion:RULE_VERSION,evidenceReads,...(view==="dtl"?guides(original.A,hit,club):{}),frames,keys,view,items,pos,reads,ghost,tempo:tempo(pos,finalStart),fps,ball:hit!=null};
  } finally {

    if(!done)release({frames});
  }
}
export function release(clip){
  if(!clip)return;
  const free=img=>{if(!img)return;if('src'in img)img.src='';else img.width=0};
  for(const f of clip.frames)free(f.image);
  free(clip.ghost);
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
