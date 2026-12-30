// 압축 프레임, 풀에 들어올 디코드, 분석용 작업 공간을 한 예산에서 예약한다.
const LIMIT=64*1024*1024, MAX=12;
const clips=new Map(), lru=new Map(), urls=new Set();
let blobBytes=0,rgbaBytes=0,slots=0,decoders=0;
const size=f=>(f?.width||0)*(f?.height||0)*4;
const budgetError=()=>Error('영상이 너무 큽니다. 한 스윙만 남긴 짧은 영상을 선택하세요.');
const free=image=>{
  if(image?.close)image.close();
  else if(image && 'src' in image){if(image.removeAttribute)image.removeAttribute('src');else image.src=''}
  else if(image)image.width=0;
};
function evict(state){
  for(const [frame,e] of lru){
    if(state&&e.state!==state)continue;
    lru.delete(frame);
    free(e.image);
    rgbaBytes-=e.bytes;slots--;e.state.count--;
    return true;
  }
  return false;
}
function room(bytes,count=0){
  while(blobBytes+rgbaBytes+bytes>LIMIT||slots+count>MAX)
    if(!evict())throw budgetError();
}
export function reserveWorkspace(bytes,count){
  room(bytes,count);
  rgbaBytes+=bytes;slots+=count;
  let held=true;
  return ()=>{if(held){held=false;rgbaBytes-=bytes;slots-=count}};
}
export function cacheStats(){
  return {decodedCount:slots,maxDecoded:MAX,blobBytes,rgbaBytes,totalBytes:blobBytes+rgbaBytes,activeUrls:urls.size};
}
export const activeDecoders=()=>decoders;
export function trackDecoder(){
  decoders++;
  return ()=>{decoders--};
}
export function objectUrl(blob){
  const url=URL.createObjectURL(blob);
  urls.add(url);
  return url;
}
export function revokeUrl(url){
  if(urls.delete(url))URL.revokeObjectURL(url);
}
function trim(state,max){
  while(state.count>max&&evict(state)){}
}
function perClip(max=MAX){
  return Math.max(1,Math.min(max,clips.size>1?6:MAX));
}
export function registerClip(clip){
  if(clip.released||clips.has(clip))return clip;
  const bytes=clip.frames.reduce((sum,f)=>sum+(f.blob?.size||0),0);
  const ghost=size(clip.ghost);
  room(bytes+ghost);
  const state={bytes,ghost,count:0,latest:-Infinity,pending:new Map()};
  clips.set(clip,state);
  blobBytes+=bytes;rgbaBytes+=ghost;
  for(const s of clips.values())trim(s,perClip());
  try{
    for(const f of clip.frames){
      if(!f.image)continue;
      const img=f.image;
      f.width=img.width;f.height=img.height;
      if(!f.blob&&img.src)f.src=img.src;
      const bytes=size(img);
      trim(state,perClip()-1);
      room(bytes,1);
      delete f.image;
      lru.set(f,{image:img,bytes,state});
      rgbaBytes+=bytes;slots++;state.count++;
    }
  }catch(e){releaseClip(clip);throw e}
  return clip;
}
export function appendPreview(clip,frame){
  const state=clips.get(clip);
  if(!state)throw budgetError();
  const bytes=frame.blob.size;
  room(bytes);
  clip.frames.push(frame);state.bytes+=bytes;blobBytes+=bytes;
}
export function setGhost(clip,image){
  const state=clips.get(clip),bytes=size(image);
  room(bytes);
  clip.ghost=image;state.ghost=bytes;rgbaBytes+=bytes;
}
export function peekFrame(clip,idx,reqId){
  if(!clip||clip.released)return null;
  const state=clips.get(clip);
  if(state&&reqId!=null){
    if(reqId<state.latest)return null;
    state.latest=reqId;
  }
  const frame=clip.frames[idx],entry=lru.get(frame);
  if(!entry)return frame?.image??null;
  lru.delete(frame);lru.set(frame,entry);
  return entry.image;
}
async function decode(frame,task){
  if(frame.blob&&globalThis.createImageBitmap){
    try{return await createImageBitmap(frame.blob)}
    catch(e){if(task.cancelled||!globalThis.Image)throw e}
  }
  const image=new Image(),url=frame.blob?objectUrl(frame.blob):null;
  task.cancel=()=>{if(url)revokeUrl(url);free(image)};
  try{
    image.src=url||frame.src;
    await image.decode();
    return image;
  }finally{if(url)revokeUrl(url);task.cancel=null}
}
export async function ensureFrame(clip,idx,{reqId,maxPerClip}={}){
  if(!clip||clip.released||!clip.frames[idx])return null;
  if(!clips.has(clip))registerClip(clip);
  const state=clips.get(clip),frame=clip.frames[idx];
  if(reqId!=null&&reqId<state.latest)return null;
  const cap=perClip(maxPerClip);
  trim(state,cap);
  const hit=peekFrame(clip,idx,reqId);
  if(hit)return hit;
  if(!frame.blob&&!frame.src)return null;
  const current=()=>!clip.released&&(reqId==null||reqId===state.latest);
  let task=state.pending.get(idx);
  if(!task){
    // 조그가 디코드보다 빨라도 새 이미지가 들어올 자리를 먼저 확보한다.
    while(state.count>=cap||slots>=MAX){
      if(evict(state.count>=cap?state:null))continue;
      const pending=[...clips.values()].flatMap(s=>[...s.pending.values()].map(t=>t.promise));
      if(!pending.length)return null;
      await Promise.race(pending);
      if(!current())return null;
      return ensureFrame(clip,idx,{reqId,maxPerClip});
    }
    const bytes=frame.previewWidth?frame.previewWidth*frame.previewHeight*4:size(frame);
    if(!bytes)throw budgetError();
    room(bytes,1);
    rgbaBytes+=bytes;slots++;state.count++;
    task={reqId,cancelled:false};
    state.pending.set(idx,task);
    task.promise=(async()=>{
      const finish=trackDecoder();
      let image,stored=false;
      try{
        image=await decode(frame,task);
        if(task.cancelled||clip.released||(task.reqId!=null&&task.reqId!==state.latest))return null;
        if(size(image)!==bytes)throw Error('장면 크기가 달라졌습니다.');
        lru.set(frame,{state,image,bytes});stored=true;
        trim(state,perClip(maxPerClip));
        return peekFrame(clip,idx);
      }catch(e){if(!task.cancelled)throw e;return null}
      finally{
        finish();state.pending.delete(idx);
        if(!stored){free(image);rgbaBytes-=bytes;slots--;state.count--}
      }
    })();
  }else if(reqId==null||task.reqId!=null)task.reqId=reqId;
  const image=await task.promise;
  return current()?image:null;
}
export async function warmFrames(clip,indices,{maxPerClip}={}){
  const state=clips.get(clip),latest=state?.latest;
  if(!state)return;
  for(const i of indices){
    if(clip.released||latest!==state.latest)return;
    if(clip.frames[i]&&!peekFrame(clip,i))await ensureFrame(clip,i,{maxPerClip,reqId:latest});
  }
}
export function releaseClip(clip){
  if(!clip||clip.released)return;
  clip.released=true;
  const state=clips.get(clip);
  if(state){
    for(const task of state.pending.values()){task.cancelled=true;task.cancel?.()}
    while(evict(state)){}
    clips.delete(clip);
    blobBytes-=state.bytes;rgbaBytes-=state.ghost;
  }
  for(const f of clip.frames||[]){
    free(f.image);delete f.image;delete f.blob;delete f.src;
  }
  free(clip.ghost);clip.ghost=null;
}
