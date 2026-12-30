import {guides} from '../engine/analyze.mjs';
import {CHECKS,ERR,plane} from '../engine/geometry.mjs';

async function load(src){
  const image=new Image();
  image.src=src;await image.decode();return image;
}
async function clip(m,name){
  const images=await Promise.all(m.frames.map(load)),frames=[];
  for(const [i,image] of images.entries()){
    const points={};
    for(const field of ['wr','ank','sh','head','hip']){
      const [x,y]=m.track[field][i];points[field]={x:x*m.w/m.h,y};
    }
    points.torso=Math.hypot(points.sh.x-points.hip.x,points.sh.y-points.hip.y);
    points.len=Math.hypot(points.head.x-points.ank.x,points.head.y-points.ank.y);
    frames.push({image,t:i/30,points,edge:{l:m.track.edge[i]*m.w/m.h}});
  }
  const pos=Object.fromEntries(Object.entries(m.keys).map(([key,i])=>[key,frames[i].t]));
  // Phase 2 실측 예시 두 편. 시안용 가상 안정 사례와 일지는 가져오지 않는다.
  const values=name==='A'?[59,148,1,66,4,0,5,1,-7,null]:[59,151,0,59,2,null,9,null,-8,null];
  const {A,T,I}=m.keys,a=frames[A].points;
  const extra=plane(frames,frames[A],frames[T],frames[I],a.wr.x>=a.hip.x?1:-1);
  values.push(extra.ott?.v??null,extra.depth.v);
  const items=CHECKS.dtl.map((c,i)=>{
    const v=values[i],error=ERR[c.id];
    const state=v==null?'unread':error==null?(v<c.soft?'stable':'borderline'):
      v>c.soft+error?'flag':v<c.soft-error?'stable':'borderline';
    return {...c,v,state,error,reason:c.id==='hold'?'short':'slant'};
  });
  return {...guides(frames[A],null,'driver'),frames,keys:m.keys,pos,items,view:'dtl',fps:30,ghost:await load(m.ghost),tempo:m.tempo,demo:true};
}
export async function examples(progress=()=>{}){
  progress('예시를 여는 중',.15);
  try{
    const r=await fetch(new URL('../assets/examples.json',import.meta.url));
    if(!r.ok)throw Error(String(r.status));
    const media=await r.json();
    progress('예시를 여는 중',.55);
    const clips=[await clip(media.B,'B'),await clip(media.A,'A')];
    progress('예시를 여는 중',.95);
    return clips;
  }catch(cause){
    throw Error('예시 영상을 불러오지 못했습니다. 네트워크를 확인한 뒤 다시 눌러 주세요.',{cause});
  }
}
