import {headReading} from '../engine/club.mjs';

// Personal marks live only on the current clip. No persistence, scoring or sharing.
export function markClub(m,i,pts){
  if(m.view==='face'){
    if(i!==m.keys.T)return false;
    const [a,b]=pts;
    if(Math.hypot(b.x-a.x,b.y-a.y)<.06)return false;
    m.manualClub={top:{a,b,i,deg:Math.atan2(b.y-a.y,Math.abs(b.x-a.x))*180/Math.PI}};
  }else{
    const rows=(m.manualClub?.points||[]).filter(r=>r.i!==i);
    rows.push({b:pts[0],i});
    rows.sort((a,b)=>a.i-b.i);
    m.manualClub=headReading(rows,m.frames,m.keys,m.shaft,m.clubReference,true);
  }
  return true;
}
export function tracePanel(m){
  const panel=document.querySelector('#clubReport');
  if(!panel||!m)return;
  const trace=m.manualClub||m.clubTrace;
  panel.hidden=!trace;
  if(!trace)return;
  const manual=!!m.manualClub;
  const {top,points=[],peak}=trace;
  const btn=(i,t)=>'<button type="button" data-scene="'+i+'">'+t+'</button>';
  const face=m.view==='face';
  const n=top?Math.round(Math.abs(top.deg)):null;
  let title,note,actions;
  if(face){
    title=!top?'톱 샤프트 확인 보류':top.deg>5?'오버스윙 참고 · 수평보다 '+n+'° 아래':top.deg< -5?'톱에서 수평보다 '+n+'° 위':'톱에서 수평 부근';
    note=top?'노란 점선은 화면 수평, 하늘색은 샤프트입니다. 카메라 기울기에 따라 값이 달라지며, 이 각도만으로 오버스윙을 확정할 수 없습니다.':'톱에서 샤프트가 선명하지 않습니다. 그립과 헤드 쪽을 직접 찍어 각도를 확인하세요.';
    actions=btn(top?.i??m.keys.T,'톱 보기');
  }else{
    const up=points.filter(p=>p.i<=m.keys.T),down=points.filter(p=>p.i>m.keys.T);
    title=peak?'다운스윙 · 기준선에서 '+(peak.delta>0?'공 쪽':'몸 쪽')+'으로 벗어남':'헤드 위치 · 백스윙 '+up.length+'장 / 다운스윙 '+down.length+'장';
    note=(peak?'빨간 원은 화면상 간격이 큰 장면입니다. ':m.clubReference!=='scan'?'어드레스 샤프트가 불확실해 이탈 알림은 보류합니다. ':trace.observed?'확인한 구간에서 연속 이탈이 감지되지 않았습니다. ':'이탈 판단은 보류합니다. ')+
      '원은 헤드 위치, 실선은 손 경로입니다. 화면상 차이로 인아웃·아웃인을 판정하지 않습니다.';
    actions=(up.length?btn(up.at(-1).i,'백스윙 보기'):'')+btn(peak?.i??down.at(-1)?.i??m.keys.D??m.keys.I,peak?'이탈 장면 보기':'다운스윙 보기');
  }
  panel.innerHTML='<div class="trace-kicker">'+(face?'정면 · 오버스윙':'후방 · 클럽헤드 경로')+' / '+(manual?'직접 표시':'자동 추정 · 시험용')+'</div><h3>'+title+'</h3><p class="small">'+note+'</p><div class="trace-actions">'+actions+
    '<button type="button" data-mark>'+ (face?'샤프트 직접 재기':'헤드 직접 찍기')+'</button>'+
    (manual?'<button type="button" data-reset>자동 추정 복원</button>':'')+'</div>';
}
export function paintClub(x,m,i,point,line){
  const trace=m.manualClub||m.clubTrace;
  if(!trace)return;
  const {top,points=[],peak}=trace;
  if(top&&i===top.i){
    const {a,b}=top;
    line(x,[a,{x:b.x,y:a.y}].map(point),'#e8c66a',2,[6,5]);
    line(x,[a,b].map(point),'#57e7ff',3);
  }
  let prev;
  for(const r of points){
    if(r.i>i)break;
    const col=r.i<=m.keys.T?'#67caff':'#99ef83';
    if(prev&&r.i-prev.i<=2&&m.frames[r.i].t-m.frames[prev.i].t<.09&&(prev.i<=m.keys.T)===(r.i<=m.keys.T))
      line(x,[prev.b,r.b].map(point),col,2,[3,4]);
    x.save();x.beginPath();x.arc(...point(r.b),r.i===i?10:5,0,Math.PI*2);
    x.strokeStyle='#091820';x.lineWidth=5;x.stroke();
    x.strokeStyle=peak?.i===r.i?'#ff705f':col;x.lineWidth=3;x.stroke();x.restore();
    prev=r;
  }
}
