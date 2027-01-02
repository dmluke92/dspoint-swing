import {peekFrame,ensureFrame} from '../player/cache.mjs';
import {C,$,S,fill,val,clubGroup} from '../player/common.mjs';
import {CHECKS,ERR,roleOf,RULE_VERSION} from '../engine/geometry.mjs';
import {canvas} from '../engine/pose.mjs';
let pending;
function connect(){
  return pending??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('dspoint-swing-lab-v2',1);
    let expired=false;
    const timer=setTimeout(()=>{expired=true;pending=null;reject(Error('일지 연결 시간 초과'))},3000);
    req.onupgradeneeded=()=>req.result.createObjectStore('swings',{keyPath:'id',autoIncrement:true});
    req.onsuccess=()=>{clearTimeout(timer);if(expired)req.result.close();else {req.result.onclose=()=>{pending=null};resolve(req.result)}};
    req.onerror=req.onblocked=()=>{clearTimeout(timer);if(!expired)pending=null;expired=true;reject(Error('일지를 열 수 없습니다.'))};
  });
}
export async function records(operation='list',entry){
  const db=await connect();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('swings',operation==='list'?'readonly':'readwrite');
    const store=tx.objectStore('swings');
    if(operation==='clear')store.clear();
    if(operation==='add')store.add(entry);
    const req=store.getAll();
    req.onsuccess=()=>{
      if(operation==='add')for(const row of req.result.slice(0,-20))store.delete(row.id);
    };
    const timer=setTimeout(()=>{try{tx.abort()}catch{}reject(Error('일지 응답 시간 초과'))},4000);
    tx.oncomplete=()=>{clearTimeout(timer);resolve(req.result.slice(-20))};
    tx.onabort=tx.onerror=()=>{clearTimeout(timer);reject(tx.error)};
  });
}
export async function entryFor(clip,club){
  const img=peekFrame(clip,clip.keys.I)??await ensureFrame(clip,clip.keys.I);
  if(!img||clip.released)throw Error('장면을 열 수 없습니다.');
  const thumb=canvas(112,140),x=thumb.getContext('2d');
  const scale=Math.min(112/img.width,140/img.height),w=img.width*scale,h=img.height*scale;
  x.drawImage(img,(112-w)/2,(140-h)/2,w,h);
  const url=thumb.toDataURL('image/jpeg',.72);
  thumb.width=0;
  return {date:Date.now(),view:clip.view,club,thumb:url,
    tempo:clip.tempo,timingVersion:2,ruleVersion:RULE_VERSION,values:Object.fromEntries(clip.items.filter(i=>roleOf(i.id)!=='guide').map(i=>[i.id,i.est?null:i.v]))};
}

const day=row=>new Date(row.date).toLocaleDateString('ko-KR',{month:'numeric',day:'numeric'});
export function historyPanel(panel,view,id,filter='all'){
  const j=C.journal;
  const rows=S.log.filter(r=>r.view===view&&(filter==='all'||clubGroup(r.club)===filter));
  const checks=CHECKS[view].filter(i=>roleOf(i.id)!=='guide');
  const check=checks.find(i=>i.id===id)??checks[0];
  id=check.id;
  panel.innerHTML='<h2>'+j.title+'</h2><p class="small">'+C.disclaimers.journal+'</p>';
  if(!S.log.length){
    panel.insertAdjacentHTML('beforeend','<p>'+ (S.storageFailed?'저장 공간에 접근할 수 없습니다.':C.start.journal_empty)+'</p>');
    return;
  }
  const select=(name,options,selected)=>'<select aria-label="'+name+'">'+options.map(([key,label])=>
    '<option value="'+key+'" '+(key===selected?'selected':'')+'>'+label+'</option>').join('')+'</select>';
  panel.insertAdjacentHTML('beforeend',select('촬영 방향',Object.entries(C.views),view)+' '+select('측정 항목',checks.map(c=>[c.id,C.items[c.id].name+(roleOf(c.id)==='reference'?' (참고)':'')]),id)+' '+select('클럽',[['all','전체'],...C.clubs.map(c=>[c.id,c.label])],filter));
  const [angle,item,clubs]=panel.querySelectorAll('select');
  angle.onchange=()=>historyPanel(panel,angle.value,undefined,filter);
  item.onchange=()=>historyPanel(panel,view,item.value,filter);
  clubs.onchange=()=>historyPanel(panel,view,id,clubs.value);
  const comparable=rows.filter(row=>row.ruleVersion===RULE_VERSION),excluded=rows.length-comparable.length;
  if(excluded)panel.insertAdjacentHTML('beforeend','<p class="small">이전 기준 기록 '+excluded+'건은 비교에서 제외했습니다.</p>');
  const measured=comparable.filter(r=>Number.isFinite(r.values[id])),v=measured.map(r=>r.values[id]);
  const n=v.length,err=ERR[id],base=check.soft;
  if(n>=2){
    const diff=v.at(-1)-v.at(-2);
    const note=fill(j.difference,{count:n,diff:val(id,Math.abs(diff))});
    const min=Math.min(...v,base-(err||0))-1,max=Math.max(...v,base+(err||0))+1;
    const X=i=>34+286*i/(n-1),Y=y=>126-100*(y-min)/(max-min);
    const text=(x,y,t,anchor='middle')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="var(--soft)" font-size="13">${t}</text>`;
    panel.insertAdjacentHTML('beforeend',`<p class="lead">${note}</p>
      <div class="chart"><svg role="img" aria-label="${C.items[id].name} ${v.map(n=>val(id,n)).join(', ')}" viewBox="0 0 360 158">
      ${err==null?'':`<rect x="24" width="308" y="${Y(base+err)}" height="${Y(base-err)-Y(base+err)}" fill="var(--s3)"/>`}
      <path d="M24 ${Y(base)}h308" stroke="white" stroke-dasharray="5 5"/>
      <polyline points="${v.map((y,i)=>X(i)+','+Y(y)).join(' ')}" fill="none" stroke="var(--soft)" stroke-width="2"/>
      ${v.map((y,i)=>`<circle cx="${X(i)}" cy="${Y(y)}" r="${i===n-1?6:4}" fill="var(--ink)"/>`).join('')}
      ${text(24,150,day(measured[0]),'start')}${text(333,150,day(measured.at(-1)),'end')}
      ${text(34,Y(v[0])-10,val(id,v[0]))}${text(320,Y(v.at(-1))-10,val(id,v.at(-1)))}</svg>
      <p class="small">${fill(j.range,{count:n})} · ${roleOf(id)==='reference'?'참고 기준':'자체 기준'} ${val(id,base)}${check.low?' 이상':''} ${err==null?'':' · '+j.band+' ±'+val(id,err)}</p></div>`);
  }else panel.insertAdjacentHTML('beforeend','<p>'+(n?j.empty:'이 방향에서 측정한 기록이 없습니다.')+'</p>');
  const ul=document.createElement('ul');
  ul.className='logs';
  for(const row of [...rows].reverse()){
    const li=document.createElement('li'),img=new Image();
    img.src=row.thumb;img.alt='';
    li.append(img,day(row)+' · '+(row.club==='iron'?'아이언':row.club==='wedge'?'웨지':C.clubs.find(c=>c.id===row.club)?.label??'미지정')+' · '+val(id,row.values[id]));ul.append(li);
  }
  panel.append(ul);
  panel.insertAdjacentHTML('beforeend','<p class="small">'+j.mixed_view+'</p><button class="txt" type="button">전체 '+j.delete+'</button>');
  panel.querySelector('button').onclick=async()=>{
    if(!confirm(fill(j.delete_confirm,{count:S.log.length})))return;
    try{
      S.log=await records('clear');
      $('#logBadge').textContent=fill(C.start.journal_badge,{count:0});
      historyPanel(panel,view,id);
      if(panel!==$('#secLog'))$('#secLog').replaceChildren();
    }catch{panel.querySelector('button').textContent='기록을 지우지 못했습니다.'}
  };
}
