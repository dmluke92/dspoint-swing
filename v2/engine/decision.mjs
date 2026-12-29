import {ERR, CHECKS, body, median, track, usable} from './geometry.mjs';

// 숫자를 반올림하기 전에 판정한다. 서로 다른 방향에서 읽어 모두 넘었을 때만 확정.
export function decide(check, reads, error=ERR[check.id]) {
  const {soft}=check;
  if(reads.length<2 || !reads.every(Number.isFinite)) return {...check,v:null,state:'unread',error};
  const lo=Math.min(...reads), hi=Math.max(...reads);
  const v=reads.reduce((a,b)=>a+b,0)/reads.length;
  const state=error==null ? (hi<soft?'stable':'borderline')
    : lo>soft+error ? 'flag' : hi<soft-error ? 'stable' : 'borderline';
  return {...check,v,error,state,lo,hi,disagree:state==='borderline'&&error!=null&&Math.abs(v-soft)>error};
}

export function consensus(view,measurements) {
  return CHECKS[view].map(c=>decide(c,measurements.map(m=>m[c.id]?.v)));
}
export const order=['flag','borderline','stable','unread'];
export function primary(items,priority) {
  const rank=id=>priority.includes(id)?priority.indexOf(id):priority.length;
  return [...items].sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state)||rank(a.id)-rank(b.id))[0];
}
export function coverage(items,priority=[]){
  const total=items.length,excluded=items.filter(i=>i.state==='unread'),unread=excluded.length;
  const priorityUnread=excluded.filter(i=>priority.includes(i.id)).length;
  return {total,measured:total-unread,unread,priorityUnread,partial:unread>0&&primary(items,priority)?.state==='stable'};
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
export function tempo(pos,start){
  if(start==null||start>=pos.B||pos.B>=pos.T||pos.T>=pos.I)return null;
  return {start,back:pos.T-start,down:pos.I-pos.T};
}
export function agrees(a,b){
  if(!usable(a)||!usable(b))return false;
  const u=body(a.p),v=body(b.p),angle=q=>Math.atan2(q.sh.x-q.hip.x,q.hip.y-q.sh.y);
  return Math.abs(angle(u)-angle(v))<8*Math.PI/180 &&
    ['hip','sh','head'].every(j=>Math.hypot(u[j].x-v[j].x,u[j].y-v[j].y)<u.len*.06);
}
