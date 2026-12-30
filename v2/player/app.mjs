import {S,C,$,$$,T,radios,fill,toast,concern,club} from './common.mjs';
import {analyze,release} from '../engine/analyze.mjs';
import {records,entryFor,historyPanel} from '../storage/journal.mjs';
import {copy,result,refresh,drawAsk,dockCheck} from './result.mjs';
import {examples} from './examples.mjs';
import {camera,closeCamera} from './camera.mjs';
import {cancelCard} from '../cards/card.mjs';
import {RULE_VERSION} from '../engine/decision.mjs';
import {stop,drawCtl,seek,cancelDraw} from './player.mjs';

S.log=[];
S.mode='single';
function syncMode(){
  const compare=S.mode==='compare';
  $$('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===S.mode)));
  $('#pickTitle').textContent=compare?'비교 영상 2개 불러오기':'스윙 영상 불러오기';
  $('#pickSub').textContent=compare?'같은 각도의 스윙 2개 선택':`앨범에서 선택 · ${S.concern==='all'?'기본 ':''}${concern().label}`;
  $('#shootSub').textContent=compare?'지난 스윙과 같은 각도':'정면·후방 가이드';
  $('#demoSub').textContent=compare?'프로 2스윙 바로 비교':'영상 없이 1초 체험';
}
function start(){
  const all=C.concerns.find(c=>c.id==='all'),others=C.concerns.filter(c=>c.id!=='all');
  $('#concerns').innerHTML=`<label class="pick pick-main"><input type="radio" name="c0" value="all" ${S.concern==='all'?'checked':''}><span><b>${all.label}</b><small>잘 모르겠으면 이대로 시작</small></span></label>`+
    `<div class="sel-wrap ${S.concern!=='all'?'on':''}"><select id="concernOpt" name="c0_opt" aria-label="특정 고민 선택"><option value="" ${S.concern==='all'?'selected':''}>특정 고민 선택 (선택사항)</option>${others.map(o=>`<option value="${o.id}" ${S.concern===o.id?'selected':''}>${o.label}</option>`).join('')}</select><svg class="i" aria-hidden="true"><use href="#down"/></svg></div>`;
  $('#clubs').innerHTML=radios('club',C.clubs,S.club,'label');
  $('#viewHint').textContent=concern().view_note;
  $('#optSummary').textContent=`${concern().label} · ${club().label}`;
  $('#logBadge').textContent=fill(C.start.journal_badge,{count:S.log.length});
  syncMode();
}
let job,tail=Promise.resolve();
function show(id){
  stop();
  for(const v of ['start','result','busy','cam'])$('section#'+v).hidden=v!==id;
  if(id!=='start'&&!history.state?.analyzing)history.pushState({analyzing:true},'');
  if(id==='start')history.replaceState(null,'');
  scrollTo(0,0);dockCheck();
}
function discard(){
  cancelDraw();cancelCard();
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
function chooseSwing(candidates,signal){
  const picker=$('#swingPick');
  $('#step').textContent='분석할 스윙을 선택하세요';
  $('#bcv').hidden=$('#steps').hidden=true;
  picker.hidden=false;
  return new Promise((resolve,reject)=>{
    function finish(idx){
      signal.removeEventListener('abort',abort);
      picker.replaceChildren();picker.hidden=true;
      $('#bcv').hidden=$('#steps').hidden=false;
      if(signal.aborted)reject(signal.reason);else resolve(idx);
    }
    const abort=()=>finish(null);
    if(signal.aborted)return abort();
    signal.addEventListener('abort',abort,{once:true});
    for(const {idx,impact,recommended,thumb} of candidates){
      const b=document.createElement('button'),img=new Image();
      b.type='button';b.classList.toggle('recommended',recommended);
      img.alt='';img.src=thumb;
      b.append(img,'스윙 '+(idx+1)+' · '+impact.toFixed(1)+'초'+(recommended?' · 추천':''));
      b.onclick=()=>finish({idx,impact});picker.append(b);
    }
    picker.querySelector('button')?.focus();
  });
}
async function run(file,second=false,autoCompare=false){
  if(job)return;
  const task=job=new AbortController(),signal=task.signal;
  const prev=tail;
  let releaseTail;
  tail=new Promise(r=>{releaseTail=r});
  $('#error').hidden=true;$('#error').textContent='';
  if(second)cancelDraw();
  $('#bcv').width=$('#bcv').width;
  show('busy');progress(file?'영상을 여는 중':'예시를 여는 중',0);
  const awake=navigator.wakeLock?.request('screen').catch(()=>null);
  try{
    await prev;
    signal.throwIfAborted();
    let [clip,other]=file?[await analyze(file,progress,signal,S.club),null]:await examples(progress,signal);
    if(clip.needsPick){
      const chosen=await chooseSwing(clip.candidates,signal);
      signal.throwIfAborted();
      clip=null;
      progress('선택한 스윙을 여는 중',0);
      clip=await analyze(file,progress,signal,S.club,{swingImpact:chosen.impact});
    }
    file=null;
    if(signal.aborted){release(clip);release(other);return}
    if(second){
      if(clip.view!==S.clip.view){release(clip);throw Error(C.journal.mixed_view)}
      release(S.other);S.other=clip;
      S.on.compare=true;show('result');drawCtl();seek(S.clip.keys.I);return;
    }
    discard();
    if(clip.demo)S.club='driver';
    S.clip=clip;S.other=other;S.previous=other?.tempo||S.log.findLast(r=>r.view===clip.view&&r.club===S.club&&r.ruleVersion===RULE_VERSION)?.tempo;
    S.on={guide:true,path:true,ghost:false,compare:Boolean(autoCompare&&other)};S.speed=.25;
    S.photo=$('#photo').checked=false;
    if(!clip.demo){
      try{
        const entry=await entryFor(clip,S.club);
        signal.throwIfAborted();
        S.log=await records('add',entry);
      }
      catch{if(signal.aborted)return;S.storageFailed=true;toast('일지에 저장하지 못했습니다. 결과는 확인할 수 있습니다.')}
    }
    if(signal.aborted)return;
    show('result');result();
  }catch(e){
    if(signal.aborted)return;
    const msg=/[가-힣]/.test(e.message)?e.message:'이 영상을 읽지 못했습니다. 다른 MP4 영상을 선택하세요.';
    if(second){show('result');drawCtl();seek(S.clip.keys.I);toast(msg)}
    else home(msg);
  }finally{
    file=null;
    if(job===task)job=null;
    awake?.then(lock=>lock?.release()).catch(()=>{});
    releaseTail();
  }
}
document.addEventListener('change',e=>{
  const {name,value}=e.target;
  if(name==='c0'){S.concern=value;S.club=concern().club_default;start()}
  if(name==='c0_opt'){S.concern=value||'all';S.club=concern().club_default;start();$('#concernOpt')?.focus({preventScroll:true})}
  if(name==='club'){S.club=value;$('#optSummary').textContent=`${concern().label} · ${club().label}`}
  if(name==='c1'){S.concern=value;refresh()}
  if(name==='place'){S.place=value;drawAsk()}
  if(['c0','c1','place'].includes(name))$(`[name="${name}"][value="${value}"]`)?.focus({preventScroll:true});
});
for(const id of ['file','second'])$('#'+id).onchange=e=>{
  const file=e.target.files[0];e.target.value='';
  if(file)run(file,id==='second');
};
$('#compareFiles').onchange=async e=>{
  const files=[...e.target.files].slice(0,2);e.target.value='';
  if(!files.length)return;
  await run(files.shift(),false,false);
  if(!S.clip||S.clip.demo)return;
  if(files.length)await run(files.shift(),true,false);
  else toast("첫 영상 분석 완료. 아래 '비교' 버튼으로 두 번째 영상을 선택하세요.");
};
$$('[data-mode]').forEach(b=>b.onclick=()=>{S.mode=b.dataset.mode;syncMode()});
$('#optBtn').onclick=()=>{
  const panel=$('#optPanel');
  panel.hidden=!panel.hidden;
  $('#optBtn').setAttribute('aria-expanded',String(!panel.hidden));
};
$('#pick').onclick=()=>(S.mode==='compare'?$('#compareFiles'):$('#file')).click();
$('#demo').onclick=()=>run(null,false,S.mode==='compare');
$('#home').onclick=$('#camClose').onclick=()=>home();
$('#cancel').onclick=()=>home();
$('#shoot').onclick=()=>{
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
    const input=document.createElement('input');
    input.type='file';input.accept='video/*';input.capture='environment';
    input.onchange=()=>{if(input.files.length)run(input.files[0])};
    input.click();return;
  }
  show('cam');
  camera(run,msg=>home(msg||'카메라를 열 수 없습니다. 권한을 확인하거나 영상을 선택하세요.'));
};
$('#copyLink').onclick=async()=>toast(await copy(location.href)?C.start.inapp.copied:C.kakao_cta.copy_failed);
$('#inapp').hidden=!/KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(/i.test(navigator.userAgent);
$('#toLog').onclick=()=>{
  historyPanel($('#history'),S.log.at(-1)?.view||'dtl');
  $('#journal').showModal();
};
$('#closeLog').onclick=()=>$('#journal').close();
addEventListener('popstate',()=>home());
addEventListener('pagehide',()=>home());
$$('[data-t]').forEach(e=>e.textContent=T(e.dataset.t));
if(C.kakao_cta.support_url){const a=$('#startSupport');a.href=C.kakao_cta.support_url;a.hidden=false}
const supportModal=$('#supportModal');
document.addEventListener('click',e=>{
  if(!e.target.closest('#startSupport,[data-support]')||!supportModal.showModal)return;
  e.preventDefault();
  supportModal.showModal();
});
$('#closeSupport').onclick=()=>supportModal.close();
supportModal.onclick=e=>{
  if(e.target!==supportModal)return;
  const {left,right,top,bottom}=supportModal.getBoundingClientRect();
  if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)supportModal.close();
};
$('#chIg').href=C.contents.instagram.url;
$('#chYt').href=C.contents.yt_channel.url;
$('#chBlog').href=C.contents.blog_home.url;
try{S.log=await records()}catch{S.storageFailed=true}
start();
