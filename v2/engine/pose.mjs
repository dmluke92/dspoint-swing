import {body,median} from './geometry.mjs';

let pending;
export function model(){
  if(pending)return pending;
  const request=load();
  let timer;
  const limit=new Promise((_,reject)=>{
    timer=setTimeout(()=>{
      reject(Error('자세 인식 준비 시간이 초과됐습니다.'));
      request.then(detector=>detector.close?.(),()=>{});
    },60000);
  });
  pending=Promise.race([request,limit]).catch(e=>{
    pending=null;
    throw Error('AI 분석 파일을 불러오지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.',{cause:e});
  }).finally(()=>clearTimeout(timer));
  return pending;
}
async function load(){
  const {FilesetResolver,PoseLandmarker}=await import('../assets/vision/vision_bundle.mjs');
  const base=new URL('../assets/vision',import.meta.url).href;
  const files=await FilesetResolver.forVisionTasks(base);
  return PoseLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:base+'/full.task',delegate:'CPU'},
    runningMode:'IMAGE',numPoses:1,outputSegmentationMasks:true,
    minPoseDetectionConfidence:.4,minPosePresenceConfidence:.4
  });
}

const swap=[0,4,5,6,1,2,3,8,7,10,9,...Array.from({length:22},(_,i)=>i%2?i+10:i+12)];
export function canvas(w,h){
  return Object.assign(document.createElement('canvas'),{width:w,height:h});
}
function contour(mask,p,w,h,flip) {
  const {hip,torso}=body(p),cx=Math.round(hip.x*h),y0=Math.round(hip.y*h);
  const n=Math.max(4,Math.round(torso*h*.18)),l=[],r=[];
  for(let y=y0;y<y0+n;y++){
    const on=x=>mask[y*w+(flip?w-1-x:x)]>.5;
    if(cx<0||cx>=w||!on(cx))continue;
    let a=cx,b=cx;
    while(a>0&&on(a-1))a--;
    while(b<w-1&&on(b+1))b++;
    if(a>0&&b<w-1){l.push(a/h);r.push(b/h)}
  }
  return l.length>=n/2?{l:median(l),r:median(r)}:null;
}

export function reader(detector){
  const src=canvas(1,1),x=src.getContext('2d',{willReadFrequently:true});
  const read=(image,t,flip=false,ghost=false)=>{
    // Float32 segmentation rows must be aligned in the WASM image buffer.
    const w=Math.ceil(image.width/16)*16,h=image.height;
    if(src.width!==w||src.height!==h){src.width=w;src.height=h}
    x.setTransform(flip?-1:1,0,0,1,flip?w:0,0);
    x.fillStyle='#000';x.fillRect(0,0,w,h);x.drawImage(image,0,0);
    const sample={t,p:null};
    detector.detect(src,result=>{
      const pts=result.landmarks[0];
      if(!pts)return;
      sample.p=pts.map((_,i)=>{
        const a=pts[flip?swap[i]:i];
        return {x:(flip?1-a.x:a.x)*w/h,y:a.y,v:a.visibility??1};
      });
      const seg=result.segmentationMasks?.[0];
      if(!seg||seg.width!==w||seg.height!==h)return;
      const mask=seg.getAsFloat32Array();
      sample.edge=contour(mask,sample.p,w,h,flip);
      if(ghost){
        const layer=canvas(image.width,h),g=layer.getContext('2d'),data=g.createImageData(w,h);
        for(let i=0;i<mask.length;i++){
          if(mask[i]<.5)continue;
          const border=[-3,3,-3*w,3*w].some(d=>mask[i+d]<.5);
          data.data.set([255,255,255,border?235:85],4*i);
        }
        g.putImageData(data,0,0);
        sample.ghost=layer;
      }
    });
    return sample;
  };
  read.dispose=()=>{src.width=0};
  return read;
}
