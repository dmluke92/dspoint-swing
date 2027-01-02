import {RULE_VERSION,verdictItems,roleOf,ERR, CHECKS, body, median, track, usable} from './geometry.mjs';

export {RULE_VERSION, ROLE, roleOf, verdictItems} from './geometry.mjs';
export const canCoach = item => roleOf(item?.id)==='verdict' && item.state==='flag';

export function classify(v,lo,soft,error,low=false,hi=lo){
  if(v==null)return 'unread';
  if(low){
    if(error!=null&&hi<soft-error)return 'flag';
    return v<=soft?'borderline':'stable';
  }
  if(error!=null&&lo>soft+error)return 'flag';
  return v>=soft?'borderline':'stable';
}

// 숫자를 반올림하기 전에 판정한다. 서로 다른 방향에서 읽어 모두 넘었을 때만 확정.
export function decide(check, reads, error=ERR[check.id], strictMismatch=true) {
  const {soft}=check;
  if(reads.length<2 || !reads.every(Number.isFinite)) return {...check,v:null,state:'unread',error};
  const lo=Math.min(...reads), hi=Math.max(...reads);
  const v=reads.reduce((a,b)=>a+b,0)/reads.length;
  if(strictMismatch && roleOf(check.id)==='verdict' && error!=null && hi-lo>2*error){
    return {...check,v:null,state:'unread',error,lo,hi,disagree:true,reason:'doubt'};
  }
  const low=Boolean(check.low),state=classify(v,lo,soft,error,low,hi);
  return {...check,v,error,state,lo,hi,disagree:state==='borderline'&&(low?hi>soft:lo<soft)};
}

export function consensus(view,measurements) {
  return CHECKS[view].map(c=>{
    const pair=measurements.map(m=>m[c.id]);
    const reads=pair.map(r=>r?.v??null);
    return {...decide(c,reads),reads,evidenceReads:pair.map(r=>r?.evidence??null),ruleVersion:RULE_VERSION};
  });
}
// 추정값으로 받아들이는 범위. 프로·회원 영상 168편에서 실제로 나온 값의 바깥은 버린다.
const RANGE={tall:[50,76],knee:[140,180],up:[-7,8],flat:[40,100],bendT:[-12,16],bend:[-5,19],rise:[-18,12],deep:[-9,7],ee:[-6,8],
  close:[5,45],ott:[-25,30],depth:[-35,10],rsa:[-13,5],sway:[-5,11],hang:[-17,8]};
// 두 읽기가 어긋나면 그 두 값에서, 읽지 못했으면 다른 관절로 얻은 값에서 추정한다.
// 추정만으로 '확인 필요'를 확정하지 않고, 근거가 하나도 없으면 비워 둔다.
export function estimate(item,guesses=[]){
  const range=RANGE[item.id];
  if(item.v!=null||!range)return item;
  const reads=(item.reads??[]).filter(Number.isFinite);
  const c=(reads.length?reads:guesses).filter(v=>Number.isFinite(v)&&v>=range[0]&&v<=range[1]);
  if(!c.length)return item;
  const v=c.reduce((a,b)=>a+b,0)/c.length,over=item.low?v<=item.soft:v>=item.soft;
  return {...item,v,state:over?'borderline':'stable',est:true,disagree:over&&c.some(n=>item.low?n>item.soft:n<item.soft),reason:undefined};
}
export const order=['flag','borderline','stable','unread'];
function ranked(items,priority) {
  const rank=id=>priority.includes(id)?priority.indexOf(id):priority.length;
  // 같은 상태면 두 읽기가 모두 가리킨 것이 먼저라야 같은 영상에서 답이 바뀌지 않는다.
  // 안정끼리는 기준에 가장 가까운 것을 보되, 허용 차이 안의 순위는 잴 때마다 바뀌므로 고민별 순서로 정한다.
  const unsure=i=>i.est||i.disagree?1:0;
  const over=i=>Number.isFinite(i.v)?(i.low?i.soft-i.v:i.v-i.soft)/(i.error||1):0;
  const sorted=[...items].sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state)||
    unsure(a)-unsure(b)||(a.state==='stable'?over(b)-over(a):0)||rank(a.id)-rank(b.id)),first=sorted[0];
  if(first?.state!=='stable')return first;
  return sorted.filter(i=>i.state==='stable'&&unsure(i)===unsure(first)&&over(i)>=over(first)-1)
    .sort((a,b)=>rank(a.id)-rank(b.id))[0];
}
export function primary(items,priority=[]) {
  const eligible=verdictItems(items);
  // 개별 측정 테스트의 부분 목록에만 판정 항목이 없을 수 있다.
  return ranked(eligible.length?eligible:items,priority);
}
export function coverage(items,priority=[]){
  const eligible=verdictItems(items),total=eligible.length;
  const excluded=eligible.filter(i=>i.state==='unread'),unread=excluded.length;
  const priorityUnread=excluded.filter(i=>priority.includes(i.id)).length;
  return {total,measured:total-unread,unread,priorityUnread,
    // 절반 넘게 못 봤을 때만 부분 확인으로 답을 미룬다. 그보다 적으면 측정한 항목 안에서 답한다.
    partial:unread*2>total&&primary(eligible,priority)?.state==='stable',
    allTotal:items.length,allMeasured:items.filter(i=>i.state!=='unread').length};
}

// 예전 저장본에는 머리선과 새 윤곽 보정에 필요한 좌표가 없다.
// 과거 규칙 재생은 당시의 기준·허용 차이·권한을 그대로 유지한다.
const oldLimits={bend:[6.5,3],ee:[2,null],flat:[70,3],ott:[8,4],bendT:[8,2]};
function oldDecision(check,reads,strict){
  const [soft,error]=oldLimits[check.id]??[check.soft,ERR[check.id]];
  const item=decide({...check,soft},reads,error,strict&&!['bend','ee'].includes(check.id));
  if(item.state==='unread')return item;
  const {lo,hi,v}=item;
  const state=error==null?(hi<soft?'stable':'borderline'):
    lo>soft+error?'flag':hi<soft-error?'stable':'borderline';
  return {...item,state,disagree:state==='borderline'&&error!=null&&Math.abs(v-soft)>error};
}
export function replayDecision(view,rawPairs,{mode=RULE_VERSION,priority=[]}={}){
  const current=mode===RULE_VERSION||mode==='v2.2-tpi',sprint=mode==='sprint1';
  const pairs=Array.isArray(rawPairs)?Object.fromEntries(CHECKS[view]
    .filter(c=>rawPairs.some(m=>Object.hasOwn(m,c.id))).map(c=>[c.id,rawPairs.map(m=>m[c.id])])):rawPairs;
  const items=CHECKS[view].filter(c=>pairs[c.id]!=null&&(c.id!=='close'||mode===RULE_VERSION||mode==='saved')).map(c=>{
    const p=pairs[c.id],reads=Array.isArray(p)?p:p.reads??[p.read0,p.read1];
    const item={...(current||c.id==='close'?decide(c,reads):oldDecision(c,reads,sprint)),reads};
    if(p.state==='unread'||(c.id==='stand'&&item.hi-item.lo>2*item.error&&mode!=='saved'))
      return {...item,state:'unread',v:null};
    return mode==='saved'&&p.state?{...item,state:p.state,v:p.v}:item;
  });
  const eligible=sprint?verdictItems(items).filter(c=>!['bend','ee'].includes(c.id)):
    current?verdictItems(items):items;
  const first=ranked(eligible,priority);
  const unread=eligible.filter(i=>i.state==='unread');
  const stats={
    total:eligible.length,measured:eligible.length-unread.length,unread:unread.length,
    priorityUnread:unread.filter(i=>priority.includes(i.id)).length,
    partial:unread.length>0&&first?.state==='stable',
    ...(current||sprint?{allTotal:items.length,allMeasured:items.filter(i=>i.state!=='unread').length}:{})
  };
  return {items,first,coverage:stats,ruleVersion:sprint?'v2.1-sprint1':mode};
}
export function nearest(list,t){
  return list.reduce((best,x)=>Math.abs(x.t-t)<Math.abs(best.t-t)?x:best);
}

// 손이 낮게 머물던 구간과 지속해서 떠나는 구간의 변곡점.
// 중간에 손목이 한 번 튀거나 공 앞에서 흔들린 구간은 시작점으로 쓰지 않는다.
export function takeaway(samples,pos){
  const k=track(samples)?.filter(q=>q.t<pos.B && q.t>=pos.T-2.5);
  if(!k || k.length<5 || samples.at(-1).t<pos.T) return null;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const filtered=k.map((a,i)=>{
    const w=k.slice(Math.max(0,i-1),i+2);
    return {...a,x:median(w.map(s=>s.x)),y:median(w.map(s=>s.y))};
  });
  for(const scale of [1,1.65])for(let i=filtered.length-3;i>=2;i--){
    const s=filtered[i], before=filtered.slice(0,i+1).filter(p=>p.t>=s.t-.18);
    const after=filtered.slice(i+1).filter(p=>p.t<=s.t+.22);
    if(s.h>.38||before.length<3||after.length<2||after.at(-1).t-s.t<.09)continue;
    const base={x:median(before.map(p=>p.x)),y:median(before.map(p=>p.y))};
    if(Math.max(...before.map(p=>dist(base,p)))>.045*scale||dist(s,base)>.025*scale)continue;
    const far=filtered.slice(i+1).filter(p=>p.t>s.t+.14);
    if(far.length && far.every(p=>dist(base,p)>.055) && dist(base,after.at(-1))>.09)
      return before.filter(p=>dist(p,base)<.014).at(-1)?.t??s.t;
  }
  return null;
}
export function tempo(pos,start,frames,ball=false){
  if(![start,pos.B,pos.T,pos.I].every(Number.isFinite))return null;
  if(frames){
    const path=track(frames.filter(f=>f.t<=pos.I+.11));
    if(!path)return null;
    // Timing precision depends on observations around the turn and strike,
    // never on how long the finish was held or a target tempo ratio.
    for(const t of [start,pos.T,pos.I]){
      const nearby=path.filter(q=>Math.abs(q.t-t)<.105);
      if(!nearby.some(q=>q.t<t-.001)||!nearby.some(q=>q.t>t+.001))return null;
      if(nearby.some((q,i)=>i&&q.t-nearby[i-1].t>.09))return null;
    }
    const down=path.filter(q=>q.t>=pos.T&&q.t<=pos.I);
    if(down.length<4||down.some((q,i)=>i&&q.t-down[i-1].t>.1))return null;
    if(!ball){
      const low=down.filter(q=>q.h<.25);
      if(!low.length||pos.I-low[0].t>.15)return null;
    }
  }
  if(start==null||start>=pos.B||pos.B>=pos.T||pos.T>=pos.I)return null;
  return {start,back:pos.T-start,down:pos.I-pos.T};
}
export function agrees(a,b){
  if(!usable(a)||!usable(b))return false;
  const u=body(a.p),v=body(b.p),angle=q=>Math.atan2(q.sh.x-q.hip.x,q.hip.y-q.sh.y);
  return Math.abs(angle(u)-angle(v))<8*Math.PI/180 &&
    ['hip','sh','head'].every(j=>Math.hypot(u[j].x-v[j].x,u[j].y-v[j].y)<u.len*.06);
}
