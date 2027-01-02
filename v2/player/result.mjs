import {S,C,$,$$,ic,fill,concern,club,radios,ratio,title,clear,sig,val,shown,tone,toast} from './common.mjs';
import {primary,order,coverage,roleOf,verdictItems,canCoach} from '../engine/decision.mjs';
import {historyPanel} from '../storage/journal.mjs';
import {drawCard,drawRatio} from '../cards/card.mjs';
import {draw,drawCtl,seek,showEvidence,resetTools} from './player.mjs';

function band(item){
  const {id,state,v,soft,error,disagree}=item;
  if(state==='unread')return '<p>'+C.states.unread.line+'</p>';
  if(item.est)return `<p>${shown(item)} · 자체 기준 ${val(id,soft)}${item.low?' 이상':''}</p><p class="small">${C.result.est_note}</p>`;
  const lo=Math.min(v-(error||0),soft),hi=Math.max(v+(error||0),soft),span=Math.max(1,hi-lo);
  const X=n=>24+312*(n-lo)/span,color='var(--'+tone[state]+')';
  const note=error==null?C.result.error_none:fill(C.result.error_line,{error,unit:C.items[id].unit==='%'?'%p':C.items[id].unit});
  const readsText=item.reads?.length===2&&item.reads.every(Number.isFinite)?` (원본 ${val(id,item.reads[0])} · 반전 ${val(id,item.reads[1])})`:'';
  const reason=error==null&&state==='stable'?'기준선 안쪽이지만 허용 차이는 아직 확정되지 않았습니다.':
    disagree?'같은 장면을 다시 분석했을 때 결과가 달라졌습니다.':
    error==null&&state==='borderline'?C.states.borderline.error_unknown:
    state==='borderline'?borderReason(item):C.states[state].line;
  return `<figure class="band">
    <p>측정 <b>${val(id,v)}</b>${readsText} · 자체 기준 ${val(id,soft)}${item.low?' 이상':''}</p>
    <svg viewBox="0 -16 360 66" role="img" aria-label="${note}">
      ${item.low?'<text x="350" y="-2" text-anchor="end" font-size="14" fill="var(--soft)">안정 →</text>':
        '<text x="10" y="-2" font-size="14" fill="var(--soft)">← 안정</text>'}
      <path d="M10 25H350" stroke="var(--line2)" stroke-width="2"/>
      ${error==null?'':`<rect x="${X(v-error)}" y="15" width="${X(v+error)-X(v-error)}" height="20" rx="3" fill="${color}" opacity=".35"/>`}
      <path d="M${X(soft)} 4V46" stroke="white" stroke-width="2" stroke-dasharray="4 3"/>
      <circle cx="${X(v)}" cy="25" r="8" fill="${color}" stroke="var(--bg)" stroke-width="2"/>
    </svg><figcaption class="small">${note}. ${reason}</figcaption></figure>`;
}
const borderReason=item=>item.disagree?'같은 장면을 다시 분석했을 때 결과가 달라졌습니다.':
  item.error==null?'이 항목은 측정 오차를 아직 확인하지 못했습니다.':
  '측정 오차를 고려하면 기준을 벗어났는지 확실하지 않습니다.';
function readPlain({id,v,soft}){
  if(Number.isFinite(v)&&v<=0&&['sway','up','bend','bendT','ee','deep','ott'].includes(id))
    return `측정값은 ${val(id,v)}예요 (기준 ${val(id,soft)})`;
  return fill(C.items[id].read_plain,{value:val(id,v),soft:val(id,soft)});
}
// 얼마나 벗어났는지를 측정값 그대로 말한다. 기준에 못 미친 값을 문제로 부풀리지 않는다.
function severity(item){
  const k=C.result.severity;
  if(item.state==='unread'||S.clip.demo)return '';
  const line=item.state==='borderline'&&!clear(item)?k.near:k[item.state];
  return fill(line,{count:S.coverage.measured,value:shown(item),soft:val(item.id,item.soft)+(item.low?' 이상':'')});
}
function header(){
  const {id,state}=S.first;
  const {partial,measured,total,unread}=S.coverage;
  const focusLabel=partial?'부분 확인':state==='flag'||clear(S.first)?'제일 먼저 고칠 곳':state==='borderline'?'제일 먼저 확인할 곳':
    state==='stable'?(S.clip.demo?'이번 스윙':'다음으로 다듬을 곳'):'분석 결과';
  const subtitle=partial?(S.clip.demo?'일부 항목 생략 (프로 예시)':`측정 제외 ${unread}개`):severity(S.first);
  const tile=partial?`<b>${measured}/${total}</b>`:state==='stable'?ic('chk') :`<span class="phaseName">${C.player.positions[id==='ott'?'D':S.first.at]}</span>`;
  $('#bugM').innerHTML=$('#bugD').innerHTML=`<div class="bug ${partial?'unread':state}"><div class="tile">${tile}</div><div class="what"><span class="focusLabel">${focusLabel}</span><h1 tabindex="-1">${title()}</h1>${subtitle?'<p>'+subtitle+'</p>':''}</div></div>`;
}
const facts=entries=>'<dl class="facts">'+entries.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
const practiceTask=c=>c.id==='all'?'':`<h3>나중에 공을 칠 때</h3><p>${c.ball_check}</p><p class="feelCheck">${c.feel_check}</p>`;
const canReference=item=>roleOf(item.id)==='verdict'&&item.state==='borderline';
function coaching(item){
  const ref=canReference(item);
  if(!canCoach(item)&&!ref)return '';
  const it=C.items[item.id],d=it.drill,r=C.result;
  const drill=`<section class="${ref?'refDrillBody':'drill'}">
    <h3>${d.name}</h3><p class="feel">${it.feel}</p>
    <ol>${d.steps.map(s=>'<li>'+s+'</li>').join('')}</ol>
    ${facts([[r.drill_good,d.feedback_good],[r.drill_bad,d.feedback_bad],['안전',d.caution]])}
    <p class="small">${C.disclaimers.drill}</p><p class="small">${r.source_label} · ${d.source}</p></section>`;
  if(!ref)return `<details class="refDrill mainDrill"><summary>연습 방법 보기</summary>${drill}</details>`;
  return `<aside class="holdbox"><strong>${C.states.borderline.action}</strong><p>${C.states.borderline.action_note}</p></aside>
    <details class="refDrill"><summary>같은 동작이 반복될 때 해볼 연습</summary>${drill}</details>`;
}
function scrollToScreen(){
  if(innerWidth<900)$('.screen').scrollIntoView({block:'start'});
}
const needsLines=id=>['tall','flat','knee'].includes(id);
function jumpEvidence(id){
  showEvidence(id);
  scrollToScreen();
}
function jumpScene(at){
  S.on.guide=S.on.path=true;
  drawCtl();seek(S.clip.keys[at]);
  scrollToScreen();
}
$('#secLink').onclick=e=>{
  const {proof,watch}=e.target.dataset;
  if(proof)return jumpEvidence(proof);
  if(watch!==undefined&&needsLines(S.first.id))return jumpEvidence(S.first.id);
  if(watch!==undefined)return jumpScene(S.first.id==='ott'&&S.clip.keys.D!=null?'D':S.first.at);
};
function connection(c,item){
  const {partial,measured,unread,total}=S.coverage;
  const all=c.id==='all',it=C.items[item.id];
  if(partial){
    if(S.clip.demo)return `핵심 판정 ${total}개 중 ${measured}개가 표시된 프로 예시입니다 (일부 항목 생략).`;
    const note=`확인한 ${measured}개 항목은 기준 안에 있지만 나머지 ${unread}개는 영상에서 잘 보이지 않았습니다.`;
    return note+(all?' 전신이 잘 보이도록 같은 자리에서 다시 촬영해 주세요.':` ${c.short} 판단을 위해 전신이 보이게 다시 촬영해 주세요.`);
  }
  switch(item.state){
    case 'flag':return it.links[c.id]||C.link_fallback+' '+it.links.all;
    case 'borderline':return borderReason(item)+' '+(all?it.plain:`${c.short} 고민이 있다면 ${it.links[c.id]||C.link_fallback+' '+it.links.all}`);
    case 'stable':return all?C.states.stable.body_none:
      `핵심 판정 항목에서는 ${c.short} 고민과 연결된 큰 변화가 보이지 않았습니다. 이 앱이 볼 수 없는 ${c.app_cannot} 쪽부터 점검해 보세요.`;
    default:return C.states.unread.line;
  }
}
function link(){
  const item=S.first,{id,state,v,soft}=item,it=C.items[id],c=concern(),r=C.result;
  const specific=c.id!=='all',watch=canCoach(item)||canReference(item);
  const intro=[['측정 방법',it.metric]];
  const limit=['ott','depth'].includes(id)?'손의 위치만 비교합니다. 클럽이 지나간 방향이나 공이 휜 원인은 알 수 없습니다.':c.app_cannot;
  const tabs=[C.concerns.find(o=>o.id==='all'),...C.concerns.filter(o=>o.id!=='all')];
  const taskHtml=practiceTask(c);
  const wasOpen=$('#secLink').querySelector?.('.metricDetail')?.open;
  $('#secLink').innerHTML=`
    ${watch?`<section class="watchbox"><h3>영상에서 확인할 곳</h3><p>${it.watch_line}</p>
      <button type="button" class="btn q" data-watch>이 장면 보기</button></section>`:`<p class="lead">${connection(c,item)}</p>`}
    <div id="coaching">${coaching(item)}</div>
    <details class="metricDetail"${wasOpen?' open':''}>
      <summary>고민 바꾸기 · 측정 근거</summary>
      <div class="chips" role="radiogroup" aria-label="${C.start.concern_label}">${radios('c1',tabs,S.concern,'short')}</div>
      <div class="concernBox" aria-live="polite">
        ${specific?`<p class="small">${c.principle}</p>`:''}
        ${watch?`<p>${connection(c,item)}</p>`:''}
        <section id="practiceTask"${taskHtml?'':' hidden'}>${taskHtml}</section>
      </div>
      <p class="small limitNote">${r.cause_line}</p>
      ${watch?`<button type="button" class="btn q" data-proof="${id}">측정 근거 보기</button>`:''}
      <div class="link">${watch?'<p>'+readPlain(item)+'</p>':''}${band(item)}${facts([...intro,['볼 수 없는 것',limit]])}</div>
    </details>`;
}
function tempo(){
  const t=C.tempo,m=S.clip,d=m.tempo,prev=S.previous;
  const html='<h2>'+t.title+'</h2>';
  if(!d){$('#secTempo').innerHTML=html+'<p>'+t.unread+'</p>';return}
  const sum=Math.max(d.back+d.down,prev?prev.back+prev.down:0);
  const bar=(v,past)=>`<div class="tb ${past?'past':''}" style="width:${(v.back+v.down)/sum*100}%"><i style="width:${v.back/(v.back+v.down)*100}%"></i><i style="flex:1"></i>${past?'':'<u id="ph"></u>'}</div>`;
  $('#secTempo').innerHTML=html+`<div class="tempo"><p class="num">${ratio(d)}<small> : 1</small></p></div>
    ${bar(d,false)}${prev?bar(prev,true):''}
    <div class="tl"><b style="color:var(--sky)">${fill(t.back,{sec:d.back.toFixed(2)})}</b><b style="color:var(--lime)">${fill(t.down,{sec:d.down.toFixed(2)})}</b></div>
    ${prev?'<p class="small">아래 띠 · '+(m.demo?'다른 예시':'지난 스윙')+' '+ratio(prev)+' : 1</p>':''}
    <p class="small">${t.line} ${fill(t.error_line,{fps:m.fps,ms:(1/m.fps).toFixed(2)})}</p>
    ${m.demo?'':'<p class="small">손이 움직이기 시작한 때부터 '+(m.ball?'공이 사라지기 직전':'손이 가장 낮아진 때 부근')+'까지 추정했습니다.</p>'}`;
}
function axisRow(c){
  const it=C.items[c.id],role=roleOf(c.id),guide=role==='guide',ref=role==='reference';
  const badge=guide?'<span class="ref">그림 확인</span>':ref?
    '<span class="ref">참고 · '+(c.v==null?'측정 제외':val(c.id,c.v))+'</span>':
    sig(c.state,c.v==null?C.states.unread.short:shown(c));
  const desc=guide?it.plain:c.v==null?C.states.unread.reasons[c.reason]||C.states.unread.line:
    it.plain+' · '+(c.est?C.result.est_note:c.error==null?C.result.error_none:'허용 차이 ±'+val(c.id,c.error));
  return `<button type="button" data-item="${c.id}" data-role="${role}"><b>${it.name}</b>${badge}
    <span class="small">${desc}</span></button>`;
}
function axes(){
  const m=S.clip;
  S.axes=C.axes.map(axis=>{
    const list=axis[m.view].map(id=>m.items.find(c=>c.id===id)).filter(Boolean);
    const eligible=verdictItems(list);
    const s=order.find(state=>eligible.some(c=>c.state===state))||'unread';
    const note=eligible.length?'':list.some(c=>roleOf(c.id)==='reference')?'참고':'그림 확인';
    return {...axis,list,s,note,...coverage(list),count:eligible.filter(c=>c.state===s).length};
  });
  $('#secAxes').innerHTML='<h2>4개 축</h2><div class="axes">'+S.axes.map(x=>{
    const badge=x.note?'<span class="ref">'+x.note+'</span>':sig(x.s,x.unread&&x.measured?`${C.states[x.s].label} ${x.count} · 제외 ${x.unread}`:undefined);
    return `<details ${x.s==='flag'?'open':''}><summary><div><h3>${x.label}</h3><p>${x.desc}</p></div>${badge}${ic('down')}</summary>
      <div class="items">${x.list.map(axisRow).join('')}</div></details>`;
  }).join('')+'</div>';
}
$('#secAxes').onclick=e=>{
  const b=e.target.closest('[data-item]');if(b)jumpEvidence(b.dataset.item);
};
function message(){
  const k=C.kakao_cta,f=S.first;
  const t=S.coverage.partial||f.state==='unread'?k.template_partial:{flag:k.template,borderline:k.template_borderline,stable:k.template_stable,unread:k.template_borderline}[f.state];
  const note=(S.concern==='all'?'':'\n고민 · '+concern().label)+(S.place?'\n희망 지역 · '+S.place:'');
  if(S.clip.demo)return '프로님, 스윙랩 예시를 봤어요. 제 '+club().label+' 스윙도 상담받을 수 있을까요?'+note;
  return fill(t,{
    title:title(),question:C.items[f.id].question,view:C.views[S.clip.view],club:club().label
  })+note;
}
function feedbackMessage(){
  return C.kakao_cta.feedback_prefix+'\n'+message();
}
function drawMedia(){
  const r=C.recommend,ids=[...new Set(S.first.state==='flag'?[...r.by_item[S.first.id],...r.by_concern[S.concern],...r.hold]:r.hold)].slice(0,r.max);
  $('#secMedia').innerHTML=`<h2>이어서 볼 내용</h2><ul class="media">${ids.map(i=>{const c=C.contents[i];return `<li><a href="${c.url}" target="_blank" rel="noopener"><span class="ic">${ic(c.channel==='youtube'?'vid':'doc')}</span><span><b>${c.title}</b><span class="small">${c.channel==='youtube'?'유튜브':'네이버 블로그'} ${c.length||c.kind}</span></span>${ic('pin')}</a></li>`}).join('')}</ul>`;
}
export function drawAsk(){
  const k=C.kakao_cta;
  const open=$('#ask').querySelector?.('details')?.open;
  const found=!S.clip.demo&&!S.coverage.partial&&(S.first.state==='flag'||clear(S.first));
  const heading=S.clip.demo?'내 스윙도 궁금하신가요?':found?k.title_problem:k.title;
  $('#ask').innerHTML=`<div><h2>${heading}</h2><p>${found?k.why_problem:k.why}</p></div>
    <div class="ask-btns"><div class="places" role="radiogroup" aria-label="레슨 지역">${radios('place',k.place_options.map(p=>({id:p,l:p})),S.place,'l')}</div>
    <button class="btn" type="button" data-ask>${k.button}</button><p class="small">${k.body}</p>
    <pre id="msg">${message()}</pre>
    <details${open?' open':''}><summary>방문이 어려우면 · 영상 피드백 문의</summary>
    <button class="btn q" type="button" data-feedback>${k.feedback_button}</button>
    <p class="small">${k.feedback_note}</p><a class="txt" href="${C.contents.blog_first_lesson.url}" target="_blank" rel="noopener">${k.secondary}</a></details>
    <a id="openChat" hidden class="txt" href="${C.contents.kakao.url}" target="_blank" rel="noopener">카카오톡 직접 열기</a></div>`;
}
export const copy=async t=>{try{await navigator.clipboard.writeText(t);return true}catch{
  const a=document.createElement('textarea');a.value=t;a.style.cssText='position:fixed;opacity:0';document.body.append(a);a.select();
  let r=false;try{r=document.execCommand('copy')}catch{}a.remove();return r}};

document.addEventListener('click',async e=>{
  const isFeedback=Boolean(e.target.closest('[data-feedback]'));
  if(!isFeedback&&!e.target.closest('[data-ask]'))return;
  const question=isFeedback?feedbackMessage():message();
  $('#msg').textContent=question;
  $('#openChat').hidden=false;
  const done=await copy(question);
  toast(done?C.kakao_cta.toast:C.kakao_cta.copy_failed);
  if(done)window.open(C.contents.kakao.url,'_blank','noopener');
  $('#ask').scrollIntoView({block:'center'});
});
export function refresh(){
  S.first=primary(verdictItems(S.clip.items),concern().priority[S.clip.view]);
  S.coverage=coverage(S.clip.items,concern().priority[S.clip.view]);
  header();summary();link();drawMedia();drawAsk();drawCard();
  historyPanel($('#secLog'),S.clip.view,S.first.id,S.club);
}
export function result(){
  resetTools();$('#secDetails').open=false;$('#shareBox').open=false;
  $('#secLink').innerHTML='';$('#ask').innerHTML='';
  const m=S.clip;
  $('#home').textContent=m.demo?'내 스윙으로 해보기':'처음으로';
  S.i=m.keys.I;
  $('#meta').textContent=[C.views[m.view],club().label,m.demo?'프로 예시':m.fps+' fps'].join(' · ');
  const support=C.kakao_cta.support_url?`<div class="resultSupport"><div><b>스윙랩이 도움이 되셨나요?</b><p>운영과 기능 개선에 쓰겠습니다.</p></div><p class="supportTo">받는 분 · <b>이동민 프로</b> (미국 PGA Class A)</p><a class="donate support-link" data-support href="${C.kakao_cta.support_url}" target="_blank" rel="noopener"><svg class="i" aria-hidden="true"><use href="#cup"/></svg>카카오페이로 바로 응원하기</a></div>`:'';
  const more=['ball_flight','threshold','percent','safety','journal','affiliation'].map(k=>'<p class="small">'+C.disclaimers[k]+'</p>').join('')+
    '<p class="small">'+C.result.source_label+' · '+C.sources_public_label+'</p>';
  $('#end').innerHTML=support+
    '<p class="small">'+C.disclaimers.privacy+'</p>'+
    '<p class="small">'+C.disclaimers.limit_2d+'</p>'+
    '<details class="disclaimerMore"><summary>측정 기준·안내 자세히 보기</summary>'+more+'</details>';
  drawCtl();tempo();axes();drawRatio();refresh();
  if(canCoach(S.first)||canReference(S.first)){
    S.i=S.first.id==='ott'?(m.keys.D??m.keys.I):m.keys[S.first.at];
  }
  if(needsLines(S.first.id)&&(canCoach(S.first)||canReference(S.first)))showEvidence(S.first.id);
  else draw();
  $$('.bug h1').find(h=>h.offsetParent)?.focus({preventScroll:true});
}
let askSeen=false;
export function dockCheck(){$('#dock').classList.toggle('off',$('#result').hidden||askSeen||scrollY<260)}
new IntersectionObserver(e=>{askSeen=e[0].isIntersecting;dockCheck()}).observe($('#ask'));
addEventListener('scroll',dockCheck,{passive:true});
function summary(){
  const {items,view,tempo}=S.clip,priority=concern().priority[view];
  const groups=view==='dtl'?
    [['플레인·손 궤도','ott','depth'],['자세·척추','bend','bendT','flat','tall','knee','close'],['머리·엉덩이','ee','rise','deep','up']]:
    [['하체 이동','sway','hang'],['상체 축','rsa'],['참고 기록','drift','level','arm']];
  const cards=groups.map(([label,...ids])=>{
    const group=items.filter(i=>ids.includes(i.id));
    const c=primary(verdictItems(group),priority);
    if(!c){
      const ref=group.find(i=>i.v!=null)||group[0];
      if(!ref)return `<button type="button" data-jump="I"><b>${label}</b><span class="ref">미측정</span></button>`;
      return `<button type="button" data-jump="${ref.at}"><b>${label}</b><span class="ref">참고</span>
        <span class="refValues">${group.map(i=>C.items[i.id].name+' '+val(i.id,i.v)).join(' · ')}</span></button>`;
    }
    return `<button type="button" data-jump="${c.at}"><b>${label}</b>${sig(c.state,c.v==null?'측정 제외':C.items[c.id].name+' '+shown(c))}</button>`;
  });
  cards.push(`<button data-jump="T"><b>스윙 템포</b><span class="ratio">${tempo?'◷ '+ratio(tempo)+' : 1':'— 측정 제외'}</span></button>`);
  const more=verdictItems(items).filter(i=>i.id!==S.first.id&&['flag','borderline'].includes(i.state)),chips=[];
  while(more.length&&chips.length<2){
    const c=primary(more,priority);
    more.splice(more.indexOf(c),1);
    chips.push(`<button data-jump="${c.at}">${chips.length+2} · ${C.items[c.id].name}</button>`);
  }
  $('#secSummary').innerHTML='<h2>이번 스윙 핵심 요약</h2><div class="summaryGrid">'+cards.join('')+'</div>'+
    (chips.length?'<p class="small">먼저 볼 곳 외 같이 볼 곳</p><div class="extraChecks">'+chips.join('')+'</div>':'');
}
$('#secSummary').onclick=e=>{
  const b=e.target.closest('[data-jump]');if(!b)return;
  jumpScene(b.dataset.jump);
};
