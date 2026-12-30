import {S,C,$,$$,ic,fill,concern,club,radios,ratio,title,sig,val,tone,toast} from './common.mjs';
import {primary,order,coverage,roleOf,verdictItems,canCoach} from '../engine/decision.mjs';
import {historyPanel} from '../storage/journal.mjs';
import {drawCard,drawRatio} from '../cards/card.mjs';
import {draw,drawCtl,seek,showEvidence,resetTools} from './player.mjs';

function band(item){
  const {id,state,v,soft,error,disagree}=item;
  if(state==='unread')return '<p>'+C.states.unread.line+'</p>';
  const lo=Math.min(v-(error||0),soft),hi=Math.max(v+(error||0),soft),span=Math.max(1,hi-lo);
  const X=n=>24+312*(n-lo)/span,color='var(--'+tone[state]+')';
  const note=error==null?C.result.error_none:fill(C.result.error_line,{error,unit:C.items[id].unit==='%'?'%p':C.items[id].unit});
  const readsText=item.reads?.length===2&&item.reads.every(Number.isFinite)?` (원본 ${val(id,item.reads[0])} · 반전 ${val(id,item.reads[1])})`:'';
  const reason=error==null&&state==='stable'?'기준선 안쪽이지만 허용 차이는 아직 확정되지 않았습니다.':
    disagree?'두 번 읽은 값이 기준선 양쪽으로 갈려 확정하지 않았습니다.':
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
const borderReason=item=>item.disagree?'두 번 읽은 값이 기준선 양쪽으로 갈려 확정하지 않았습니다.':
  item.error==null?'판독 허용 차이를 아직 정하지 않아 확정하지 않았습니다.':
  item.low?'기준보다 가깝지만 두 번 읽기 모두 확정 기준을 넘지는 못했습니다.':
  '기준선은 넘었지만 두 번 읽기 모두 확정 기준을 넘지는 못했습니다.';
function readPlain({id,v,soft}){
  if(Number.isFinite(v)&&v<=0&&['sway','up','bend','bendT','ee','deep','ott'].includes(id))
    return `측정값은 ${val(id,v)}예요 (기준 ${val(id,soft)})`;
  return fill(C.items[id].read_plain,{value:val(id,v),soft:val(id,soft)});
}
function header(){
  const {id,state,v}=S.first;
  const {partial,measured,total,unread}=S.coverage;
  const focusLabel=partial?'부분 확인':state==='flag'?'#1 먼저 고칠 곳':
    state==='borderline'?'먼저 눈으로 확인할 곳 (경계)':state==='stable'?'핵심 판정 안정':'핵심 판정';
  const subtitle=partial?(S.clip.demo?'일부 항목 생략 (프로 예시)':`측정 제외 ${unread}개 · 다시 촬영 권장`):
    state==='flag'||state==='borderline'?readPlain(S.first):`${sig(state)} ${C.items[id].name}`;
  const tile=partial?`<b>${measured}/${total}</b>`:state==='stable'?ic('chk'):'<b class="num">'+val(id,v)+'</b>';
  $('#bugM').innerHTML=$('#bugD').innerHTML=`<div class="bug ${partial?'unread':state}"><div class="tile">${tile}</div><div class="what"><span class="focusLabel">${focusLabel}</span><h1 tabindex="-1">${title()}</h1><p>${subtitle}</p></div></div>`;
}
const facts=entries=>'<dl class="facts">'+entries.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
let answers={};
const hasPain=()=>Object.values(answers).includes('pain');
const practiceTask=c=>c.id==='all'||hasPain()?'':`<h3>오늘 연습장에서 확인할 것 1개</h3><p>${c.ball_check}</p><p class="feelCheck"><b>함께 느껴 볼 감각</b> ${c.feel_check}</p>`;
const canReference=item=>roleOf(item.id)==='verdict'&&item.state==='borderline';
function coaching(item,expanded=false){
  const ref=canReference(item);
  if(!canCoach(item)&&!ref)return '';
  const it=C.items[item.id],d=it.drill,r=C.result,key=it.body_check,check=C.body_checks[key];
  const value=answers[key],pain=hasPain();
  const options=[['ok','편함'],['tight','한쪽이 막힘'],['pain','아픔']];
  const note=pain?check.if_pain:value==='tight'?check.if_tight:'';
  const body=`<section class="${ref?'refBodyCheck':'bodyCheck'}">
    <h3>몸 확인</h3><p>${check.prompt}</p>
    <div class="toolRow" role="group" aria-label="몸 확인">${options.map(([id,label])=>
      `<button type="button" data-answer="${id}" aria-pressed="${id===value}">${label}</button>`).join('')}</div>
    <p role="status" class="${pain?'pain':'small'}">${note}</p></section>`;
  const drill=pain?'':`<section class="${ref?'refDrillBody':'drill'}"><p class="feel"><b>느낌 한 줄</b> ${it.feel}</p>
    <h3>${ref?'참고 연습':r.drill_label} · ${d.name}</h3>
    <ol>${d.steps.map(s=>'<li>'+s+'</li>').join('')}</ol>
    ${facts([[r.drill_good,d.feedback_good],[r.drill_bad,d.feedback_bad],['안전',d.caution]])}
    <p class="small">${C.disclaimers.drill}</p><p class="small">${r.source_label} · ${d.source}</p></section>`;
  if(!ref)return '<h3>오늘 해볼 연습</h3>'+body+
    (drill&&value==='tight'?`<details class="tightDrill"><summary>동작 범위를 줄인 뒤 참고할 드릴 보기</summary>${drill}</details>`:drill);
  const refDrill=drill&&value==='tight'?`<details class="tightDrill"><summary>동작 범위를 줄인 뒤 참고할 연습 보기</summary>${drill}</details>`:drill;
  return `<aside class="holdbox"><strong>${C.states.borderline.action}</strong><p>${C.states.borderline.action_note}</p></aside>
    <details class="refDrill"${expanded?' open':''}>
      <summary>눈으로 봐도 비슷하다면? 참고 연습법 보기</summary>
      <p class="small">${borderReason(item)} 영상 각도 때문일 수 있으니 먼저 눈으로 확인하시고, 실제 고민이 맞을 때만 참고하세요.</p>
      ${body}${refDrill}
    </details>`;
}
function scrollToScreen(){
  if(innerWidth<900)$('.screen').scrollIntoView({block:'start'});
}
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
  const {answer,proof,watch}=e.target.dataset;
  if(proof)return jumpEvidence(proof);
  if(watch!==undefined)return jumpScene(S.first.at);
  if(!answer||!(canCoach(S.first)||canReference(S.first)))return;
  answers[C.items[S.first.id].body_check]=answer;
  $('#coaching').innerHTML=coaching(S.first,$('#coaching .refDrill')?.open);
  const task=$('#practiceTask');
  if(task){
    const html=practiceTask(concern());
    task.innerHTML=html;
    task.hidden=!html;
  }
  $(`[data-answer="${answer}"]`).focus({preventScroll:true});
};
function connection(c,item){
  const {partial,measured,unread,total}=S.coverage;
  const all=c.id==='all',it=C.items[item.id];
  if(partial){
    if(S.clip.demo)return `핵심 판정 ${total}개 중 ${measured}개가 표시된 프로 예시입니다 (일부 항목 생략).`;
    const note=`핵심 판정 ${total}개 중 확인된 ${measured}개는 기준선 안쪽이지만, ${unread}개는 측정에서 제외돼 전체 판단이 어렵습니다. 참고 기록은 판정에 넣지 않았습니다.`;
    return note+(all?' 전신이 잘 보이도록 같은 자리에서 다시 촬영해 주세요.':` ${c.short} 판단을 위해 전신이 보이게 다시 촬영해 주세요.`);
  }
  switch(item.state){
    case 'flag':return it.links[c.id]||C.link_fallback+' '+it.links.all;
    case 'borderline':return all?
      `${borderReason(item)} 먼저 위 영상에서 기준선과 함께 눈으로 확인해 보세요.`:
      it.links[c.id]?
        `확정 오류는 아니지만, ${c.short} 고민이 있다면 이 부분부터 눈으로 확인해 보세요. ${it.links[c.id]}`:
        `${C.link_fallback} 확정 오류는 아니지만 참고로 살펴볼 부분입니다. ${it.links.all}`;
    case 'stable':return all?C.states.stable.body_none:
      `핵심 판정 항목에서는 ${c.short} 고민과 연결된 큰 변화가 보이지 않았습니다. 이 앱이 볼 수 없는 ${c.app_cannot} 쪽부터 점검해 보세요.`;
    default:return C.states.unread.line;
  }
}
function link(){
  const item=S.first,{id,state,v,soft}=item,it=C.items[id],c=concern(),r=C.result;
  const specific=c.id!=='all',watch=canCoach(item)||canReference(item);
  const intro=state==='flag'?[['측정',it.metric],['뜻',it.meaning]]:[['살펴볼 곳',it.plain]];
  const limit=['ott','depth'].includes(id)?'2D 손 궤도 추정입니다. 클럽 페이스, 패스, 구질은 판정할 수 없습니다.':c.app_cannot;
  const tabs=[C.concerns.find(o=>o.id==='all'),...C.concerns.filter(o=>o.id!=='all')];
  const taskHtml=practiceTask(c);
  $('#secLink').innerHTML=`<h2>${r.concern_prefix}</h2>
    <div class="chips" role="radiogroup" aria-label="${C.start.concern_label}">${radios('c1',tabs,S.concern,'short')}</div>
    <div class="concernBox" aria-live="polite">
      ${specific?`<p class="small">${c.principle}</p><h3>이 영상과의 연결</h3>`:''}
      <p class="lead">${connection(c,item)}</p>
      <section id="practiceTask"${taskHtml?'':' hidden'}>${taskHtml}</section>
    </div>
    ${watch?`<section class="watchbox"><h3>영상에서 바로 확인</h3><p>${it.watch_line}</p>
      <div class="watchActions"><button type="button" class="btn" data-watch>장면 바로 보기</button>
      <button type="button" class="btn" data-proof="${id}">측정 근거 보기</button></div></section>`:''}
    <p class="small limitNote">${r.cause_line}</p>
    <div id="coaching">${coaching(item)}</div>
    <details class="metricDetail">
      <summary>수치·허용 범위 자세히 보기 (측정 ${val(id,v)} · 기준 ${val(id,soft)}${item.low?' 이상':''})</summary>
      <div class="link">${band(item)}${facts([...intro,['볼 수 없는 것',limit],[r.self_check_label,it.self_check]])}</div>
    </details>`;
}
function tempo(){
  const t=C.tempo,m=S.clip,d=m.tempo,prev=S.previous;
  const html='<h2>'+t.title+'</h2>';
  if(!d){$('#secTempo').innerHTML=html+'<p>백스윙 시작을 구분하기 어려워 템포는 제외했습니다.</p>';return}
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
    sig(c.state,c.v==null?C.states.unread.short:val(c.id,c.v));
  const desc=guide?it.plain:c.v==null?C.states.unread.reasons[c.reason]||C.states.unread.line:
    it.plain+' · '+(c.error==null?C.result.error_none:'허용 차이 ±'+val(c.id,c.error));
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
  const t=S.coverage.partial?k.template_partial:{flag:k.template,borderline:k.template_borderline,stable:k.template_stable,unread:k.template_borderline}[f.state];
  return fill(S.clip.tempo?t:t.split('\n').filter(s=>!s.includes('{ratio}')).join('\n'),{
    ...S.coverage,place:S.place||k.place_default,concern:concern().label,item:C.items[f.id].name,value:val(f.id,f.v),
    view:C.views[S.clip.view]+(S.clip.demo?' 예시':''),club:club().label,ratio:ratio(S.clip.tempo)
  });
}
function feedbackMessage(){
  const lines=message().split('\n');
  lines[0]=`스윙랩 보고 왔어요 / ${C.kakao_cta.feedback_prefix} / ${concern().label}`;
  return lines.join('\n');
}
function drawMedia(){
  const r=C.recommend,ids=[...new Set(S.first.state==='flag'?[...r.by_item[S.first.id],...r.by_concern[S.concern],...r.hold]:r.hold)].slice(0,r.max);
  $('#secMedia').innerHTML=`<h2>이어서 볼 내용</h2><ul class="media">${ids.map(i=>{const c=C.contents[i];return `<li><a href="${c.url}" target="_blank" rel="noopener"><span class="ic">${ic(c.channel==='youtube'?'vid':'doc')}</span><span><b>${c.title}</b><span class="small">${c.channel==='youtube'?'유튜브':'네이버 블로그'} ${c.length||c.kind}</span></span>${ic('pin')}</a></li>`}).join('')}</ul>`;
}
export function drawAsk(){
  const k=C.kakao_cta;
  $('#ask').innerHTML=`<div><h2>${k.title}</h2><p style="margin-top:6px">${k.body}</p></div><div style="display:grid;gap:12px"><div class="places" role="radiogroup" aria-label="레슨 지역">${radios('place',k.place_options.map(p=>({id:p,l:p})),S.place,'l')}</div>
   <pre id="msg">${message()}</pre><div class="ask-btns"><button class="btn" type="button" data-ask>${k.button}</button><button class="btn q" type="button" data-feedback>${k.feedback_button}</button></div><p class="small">${k.feedback_note}</p><div class="row"><a class="txt" href="${C.contents.kakao.url}" target="_blank" rel="noopener">카카오톡 열기</a><a class="txt" href="${C.contents.blog_first_lesson.url}" target="_blank" rel="noopener">${k.secondary}</a></div></div>`;
}
export const copy=async t=>{try{await navigator.clipboard.writeText(t);return true}catch{
  const a=document.createElement('textarea');a.value=t;a.style.cssText='position:fixed;opacity:0';document.body.append(a);a.select();
  let r=false;try{r=document.execCommand('copy')}catch{}a.remove();return r}};

document.addEventListener('click',async e=>{
  const isFeedback=Boolean(e.target.closest('[data-feedback]'));
  if(!isFeedback&&!e.target.closest('[data-ask]'))return;
  const done=await copy(isFeedback?feedbackMessage():message());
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
  resetTools();answers={};$('#secDetails').open=false;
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
  drawCtl();tempo();axes();drawRatio();refresh();draw();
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
    return `<button type="button" data-jump="${c.at}"><b>${label}</b>${sig(c.state,c.v==null?'측정 제외':C.items[c.id].name+' '+val(c.id,c.v))}</button>`;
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
