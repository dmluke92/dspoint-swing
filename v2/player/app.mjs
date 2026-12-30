import {S,C,$,$$,T,radios,fill,toast,concern} from './common.mjs';
import {analyze,release} from '../engine/analyze.mjs';
import {records,entryFor,historyPanel} from '../storage/journal.mjs';
import {copy,result,refresh,drawAsk,dockCheck} from './result.mjs';
import {examples} from './examples.mjs';
import {camera,closeCamera} from './camera.mjs';
import {stop,drawCtl,seek} from './player.mjs';

S.log=[];
function start(){
  const all=C.concerns.find(c=>c.id==='all'),others=C.concerns.filter(c=>c.id!=='all');
  $('#concerns').innerHTML=`<label class="pick pick-main"><input type="radio" name="c0" value="all" ${S.concern==='all'?'checked':''}><span><b>${all.label}</b><small>잘 모르겠으면 이대로 시작</small></span></label>`+
    `<div class="sel-wrap ${S.concern!=='all'?'on':''}"><select id="concernOpt" name="c0_opt" aria-label="특정 고민 선택"><option value="" ${S.concern==='all'?'selected':''}>특정 고민 선택 (선택사항)</option>${others.map(o=>`<option value="${o.id}" ${S.concern===o.id?'selected':''}>${o.label}</option>`).join('')}</select><svg class="i" aria-hidden="true"><use href="#down"/></svg></div>`;
  $('#clubs').innerHTML=radios('club',C.clubs,S.club,'label');
  $('#viewHint').textContent=concern().view_note;
  $('#logBadge').textContent=fill(C.start.journal_badge,{count:S.log.length});
}
let job;
function show(id){
  stop();
  for(const v of ['start','result','busy','cam'])$('#'+v).hidden=v!==id;
  if(id!=='start'&&!history.state?.analyzing)history.pushState({analyzing:true},'');
  if(id==='start')history.replaceState(null,'');
  scrollTo(0,0);dockCheck();
}
function discard(){
  release(S.clip);release(S.other);S.clip=S.other=S.previous=null;
  for(const id of ['bcv','card','cv'])$('#'+id).width=$('#'+id).width;
  $('#secLog').replaceChildren();$('#history').replaceChildren();
}
function home(message=''){
  job?.abort();job=null;closeCamera();discard();
  $('#error').hidden=!message;$('#error').textContent=message;
  start();show('start');
  if(message){$('#error').focus({preventScroll:true});$('#error').scrollIntoView({block:'nearest'})}
}
function progress(text,n,img){
  $('#step').textContent=text+' · '+Math.round(n*100)+'%';
  $$('#steps i').forEach((el,i)=>el.classList.toggle('on',n*3>i));
  if(!img)return;
  const cv=$('#bcv'),x=cv.getContext('2d'),z=Math.min(cv.width/img.width,cv.height/img.height);
  x.clearRect(0,0,cv.width,cv.height);
  x.drawImage(img,(cv.width-img.width*z)/2,(cv.height-img.height*z)/2,img.width*z,img.height*z);
}
async function run(file,second=false){
  if(job)return;
  const task=job=new AbortController(),signal=task.signal;
  $('#error').hidden=true;$('#error').textContent='';
  show('busy');progress(file?'영상을 여는 중':'예시를 여는 중',0);
  const awake=navigator.wakeLock?.request('screen').catch(()=>null);
  try{
    const [clip,other]=file?[await analyze(file,progress,signal),null]:await examples(progress);
    if(signal.aborted){release(clip);release(other);return}
    if(second){
      if(clip.view!==S.clip.view){release(clip);throw Error(C.journal.mixed_view)}
      release(S.other);S.other=clip;
      S.on.compare=true;show('result');drawCtl();seek(S.clip.keys.I);return;
    }
    discard();
    if(clip.demo)S.club='driver';
    S.clip=clip;S.other=other;S.previous=other?.tempo||S.log.findLast(r=>r.view===clip.view&&r.club===S.club)?.tempo;
    S.on={guide:true,path:true,ghost:false,compare:false};S.speed=.25;
    S.photo=$('#photo').checked=false;
    if(file){
      try{S.log=await records('add',entryFor(clip,S.club))}
      catch{S.storageFailed=true;toast('일지에 저장하지 못했습니다. 결과는 확인할 수 있습니다.')}
    }
    if(signal.aborted)return;
    show('result');result();
  }catch(e){
    if(signal.aborted)return;
    const msg=/[가-힣]/.test(e.message)?e.message:'이 영상을 읽지 못했습니다. 다른 MP4 영상을 선택하세요.';
    if(second){show('result');toast(msg)}
    else home(msg);
  }finally{
    if(job===task)job=null;
    awake?.then(lock=>lock?.release()).catch(()=>{});
  }
}
document.addEventListener('change',e=>{
  const {name,value}=e.target;
  if(name==='c0'){S.concern=value;S.club=concern().club_default;start()}
  if(name==='c0_opt'){S.concern=value||'all';S.club=concern().club_default;start();$('#concernOpt')?.focus({preventScroll:true})}
  if(name==='club')S.club=value;
  if(name==='c1'){S.concern=value;refresh()}
  if(name==='place'){S.place=value;drawAsk()}
  if(['c0','c1','place'].includes(name))$(`[name="${name}"][value="${value}"]`)?.focus({preventScroll:true});
});
for(const id of ['file','second'])$('#'+id).onchange=e=>{
  const file=e.target.files[0];e.target.value='';
  if(file)run(file,id==='second');
};
$('#pick').onclick=()=>$('#file').click();
$('#demo').onclick=()=>run(null);
$('#home').onclick=$('#camClose').onclick=()=>home();
$('#cancel').onclick=()=>{
  if(S.clip){job?.abort();job=null;show('result')}
  else home();
};
$('#shoot').onclick=()=>{
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
    const input=document.createElement('input');
    input.type='file';input.accept='video/*';input.capture='environment';
    input.onchange=()=>{if(input.files.length)run(input.files[0])};
    input.click();return;
  }
  show('cam');
  camera(run,()=>home('카메라를 열 수 없습니다. 권한을 확인하거나 영상을 선택하세요.'));
};
$('#copyLink').onclick=async()=>toast(await copy(location.href)?C.start.inapp.copied:C.kakao_cta.copy_failed);
$('#inapp').hidden=!/KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(/i.test(navigator.userAgent);
$('#toLog').onclick=()=>{
  historyPanel($('#history'),S.log.at(-1)?.view||'dtl');
  $('#journal').showModal();
};
$('#closeLog').onclick=()=>$('#journal').close();
addEventListener('popstate',()=>home());
addEventListener('pagehide',()=>{closeCamera();job?.abort()});
$$('[data-t]').forEach(e=>e.textContent=T(e.dataset.t));
if(C.kakao_cta.support_url){const a=$('#startSupport');a.href=C.kakao_cta.support_url;a.textContent=C.kakao_cta.support_label;$('#startSupportWrap').hidden=false}
try{S.log=await records()}catch{S.storageFailed=true}
start();
