import {ensureFrame,registerClip} from './cache.mjs';
import {nearest,classify,RULE_VERSION} from '../engine/decision.mjs';
import {guides,release} from '../engine/analyze.mjs';
import {CHECKS,ERR,plane,exampleDownswing,spineTilt} from '../engine/geometry.mjs';

async function load(src){
  const image=new Image();
  image.src=src;await image.decode();return image;
}
async function clip(m,name){
  const frames=[];
  for(const [i,src] of m.frames.entries()){
    const bytes=Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0));
    const blob=new Blob([bytes],{type:'image/webp'});
    const points={};
    for(const field of ['wr','ank','sh','head','hip']){
      const [x,y]=m.track[field][i];points[field]={x:x*m.w/m.h,y};
    }
    points.torso=Math.hypot(points.sh.x-points.hip.x,points.sh.y-points.hip.y);
    points.len=Math.hypot(points.head.x-points.ank.x,points.head.y-points.ank.y);
    frames.push({blob,width:m.w,height:m.h,t:i/30,points,edge:{l:m.track.edge[i]*m.w/m.h}});
  }
  const pos=Object.fromEntries(Object.entries(m.keys).map(([key,i])=>[key,frames[i].t]));
  // Phase 2 실측 예시 두 편. 시안용 가상 안정 사례와 일지는 가져오지 않는다.
  const {A,T,I}=m.keys,a=frames[A].points,ball=a.wr.x>=a.hip.x?1:-1;
  const change=i=>spineTilt(a,ball)-spineTilt(frames[i].points,ball);
  const values=name==='A'?[59,148,1,66,change(T),0,change(I),1,-7,null]:
    [59,151,0,59,change(T),null,change(I),null,-8,null];
  const extra=plane(frames,frames[A],frames[T],frames[I],ball);
  // 예시 어드레스 이미지에서 원본과 반전을 다시 읽은 간격(%). 축약 track에는 무릎과 손끝이 없다.
  const gripReads=name==='A'?[31.605126576184905,30.29981136335349]:[29.855649937420015,30.749279069488487];
  values.push(extra.ott?.v??null,extra.depth.v,(gripReads[0]+gripReads[1])/2);
  const items=CHECKS.dtl.map((c,i)=>{
    const v=values[i],error=ERR[c.id];
    const state=classify(v,v,c.soft,error,c.low,v);
    return {...c,v,state,error,reason:c.id==='hold'?'short':'slant'};
  });
  const keys={...m.keys,D:null},tD=exampleDownswing(frames,pos);
  const f=tD==null?null:nearest(frames,tD);
  if(f&&f.t>pos.T&&f.t<pos.I){keys.D=frames.indexOf(f);pos.D=f.t}
  const result={ruleVersion:RULE_VERSION,frames,keys,pos,items,view:'dtl',fps:30,ghost:await load(m.ghost),tempo:m.tempo,demo:true};
  try{
    registerClip(result);
    const image=await ensureFrame(result,A);
    return Object.assign(result,guides({...frames[A],image},null,'driver'));
  }catch(e){release(result);throw e}
}
export async function examples(progress=()=>{},signal){
  const clips=[];
  progress('예시를 여는 중',.15);
  try{
    const r=await fetch(new URL('../assets/examples.json',import.meta.url),{signal});
    if(!r.ok)throw Error(String(r.status));
    const media=await r.json();
    progress('예시를 여는 중',.55);
    for(const name of ['A','B']){
      signal?.throwIfAborted();
      clips.push(await clip(media[name],name));
      signal?.throwIfAborted();
    }
    progress('예시를 여는 중',.95);
    return clips;
  }catch(cause){
    clips.forEach(release);
    throw Error('예시 영상을 불러오지 못했습니다. 네트워크를 확인한 뒤 다시 눌러 주세요.',{cause});
  }
}
