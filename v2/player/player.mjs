import {ensureFrame,peekFrame,warmFrames} from './cache.mjs';
import {C,S,$,$$,ic,col,tone,toast} from './common.mjs';
import {body,usable,handPt,cleanPath} from '../engine/geometry.mjs';
import {viewport,manualPoint,angleDegrees,jogDrag,faceGuides,evidenceLines} from './tools.mjs';
import {tracePanel,paintClub,markClub} from './club.mjs';
import {nearest} from '../engine/decision.mjs';

const cv=$('#cv'),cx=cv.getContext('2d'),last=()=>S.clip.frames.length-1;
const info=s=>s.points||(usable(s)?body(s.p):null);
function line(x,pts,c,w,dash=[]){
  if(pts.length<2)return;
  x.save();x.lineCap=x.lineJoin='round';x.setLineDash(dash);
  x.beginPath();pts.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));
  x.strokeStyle='#0a0e1299';x.lineWidth=w+2;x.stroke();
  x.strokeStyle=c;x.lineWidth=w;x.stroke();x.restore();
}

// 직접 그린 선은 이 플레이어에서만 보관한다. 카드에는 전달하지 않는다.
let marks={},tool=null,draft=null,evidence=null,selectedId=null;
function annotation(x,mark,point){
  const pts=mark.pts.map(point);
  line(x,pts,'#ffb989',3);
  x.fillStyle='#ffb989';
  for(const p of pts){x.beginPath();x.arc(...p,5,0,7);x.fill()}
  if(pts.length===3){
    const [u,v]=pts[1];
    x.font='700 23px sans-serif';
    x.fillStyle='#070a0de6';x.fillRect(Math.min(460,u+6),Math.max(0,v-36),94,32);
    x.fillStyle='#ffb989';x.fillText(angleDegrees(mark.pts).toFixed(1)+'°',Math.min(465,u+11),Math.max(24,v-12));
  }
}
function renderEvidence(x,item,frame,point,aspect){
  const reads=item.evidenceReads||[],labels=[];
  if(item.id==='stand'){
    const ankle=frame.p?.[reads[0]?.foot];
    if(ankle)line(x,[point(ankle),point({...ankle,y:body(frame.p).hip.y})],'#c4b5fd',2,[5,5]);
    labels.push('그림 확인');
  }else if(item.state==='unread')labels.push('측정 제외');
  else reads.forEach((ev,i)=>{
    if(!ev)return;
    for(const {kind,pts} of evidenceLines(ev,aspect)){
      const color=item.id==='arm'?'#94a3b8':i?'#c4b5fd':'#ffdf83';
      const dash=kind==='rawLine'?[3,7]:kind==='shiftedLine'?[11,5]:[];
      line(x,pts.map(point),color,i?2:3.5,dash);
    }
    const foot=ev.anchor==='front'?'앞발':ev.anchor==='rear'?'뒷발':'';
    if(foot&&!labels.includes(foot))labels.push(foot);
    if(ev.limitedByHip&&!labels.includes('골반 제한'))labels.push('골반 제한');
    if(ev.pairs&&!labels.includes('같은 높이 비교'))labels.push('같은 높이 비교');
  });
  if(!reads.some(Boolean)&&item.state!=='unread')labels.push(item.est?'다른 관절로 추정':'원본 좌표 없음');
  x.fillStyle='#070a0de6';x.fillRect(10,638,540,50);
  x.fillStyle='#fff';x.font='700 24px sans-serif';
  x.fillText(['근거',C.items[item.id].name,...labels].join(' · '),20,671,514);
}
export function pane(x,m,i,ox,scale,o){
  const {frames,keys:k}=m,frame=frames[i],img=o.image||peekFrame(m,i)||frame;
  const {h,w,dx,dy,point}=viewport(frame.width?frame:img);
  x.save();x.setTransform(scale,0,0,scale,ox,o.oy||0);
  x.beginPath();x.rect(0,0,560,700);x.clip();
  if(o.photo!==false){
    x.fillStyle='#070a0d';x.fillRect(0,0,560,700);
    x.drawImage(img,dx,dy,w,h);
  }
  const a=info(frames[k.A]),current=info(frame);
  if(!o.evidence && o.photo!==false && o.ghost && m.ghost && a && current){
    x.globalAlpha=.8;
    x.drawImage(m.ghost,dx+h*(current.ank.x-a.ank.x),dy+h*(current.ank.y-a.ank.y),w,h);
    x.globalAlpha=1;
  }
  const fixedOnly=o.evidence&&!o.evidence.evidenceReads?.some(Boolean)&&m.demo;
  if((fixedOnly||(!o.evidence&&o.guide))&&a){
    const ref=point;
    if(m.view==='dtl'&&m.shaft){
      line(x,m.shaft.map(ref),'#e8c66a',2.5,[10,6]);
      const at=y=>ref({x:m.balance,y});
      line(x,[at(m.ground),at(a.sh.y)],'#c4b5fd',2,[5,5]);
      x.save();x.fillStyle='#c4b5fd';x.strokeStyle='#0a0e12cc';x.lineWidth=1.5;
      for(const y of [a.sh.y+.065*a.len,m.knee,m.ground]){
        x.beginPath();x.arc(...at(y),4.5,0,7);x.fill();x.stroke();
      }
      x.restore();
    }
    const dtl=m.view==='dtl',address=frames[k.A].p;
    line(x,[ref(a.hip),ref(dtl?a.head:a.sh)],'#fff',3,[8,7]);
    if(dtl&&i===k.A){
      const close=m.items.find(c=>c.id==='close');
      if(['flag','borderline'].includes(close?.state)&&close.evidenceReads?.[0]?.pts)
        line(x,close.evidenceReads[0].pts.map(point),col(tone[close.state]),4);
    }
    if(dtl&&address){
      const [knee,ankle]=a.wr.x>=a.hip.x?[26,28]:[25,27];
      line(x,[a.hip,address[knee],address[ankle]].map(ref),'#ffffff99',1.5,[5,6]);
    }
    const [px,py]=ref(a.head),r=h*a.len*.096;
    line(x,[[px-r,py-r],[px+r,py-r],[px+r,py+r],[px-r,py+r],[px-r,py-r]],'#fff',2,[8,7]);
    let edge=frames[k.A].edge,ex;
    if(m.view==='dtl' && edge && m.items.some(c=>['deep','ee'].includes(c.id)&&c.v!=null))
      ex=a.wr.x>=a.hip.x?edge.l:edge.r;
    if(m.view==='face'){
      const top=info(frames[k.T]),target=top?.wr&&a.wr?(top.wr.x<a.wr.x?1:-1):null;
      const fixed=faceGuides(frames[k.A],a,target);
      if(fixed){
        line(x,fixed.shoulders.map(point),'#e8c66a',2.5,[8,6]);
        line(x,fixed.wall.map(point),'#c4b5fd',2,[5,5]);
        line(x,fixed.ears.map(point),'#fff',2,[5,5]);
        if(current&&frame.p)line(x,[11,12].map(n=>point(frame.p[n])),'#f4f7f9',2.5);
        if(edge&&m.items.some(c=>c.id==='sway'&&c.v!=null))ex=target>0?edge.l:edge.r;
      }
    }
    if(Number.isFinite(ex))line(x,[-.24,.28].map(d=>ref({x:ex,y:a.hip.y+d*a.len})),'#fff',3,[8,7]);
    if(current){
      const id=i===k.I?'bend':i===k.T?'bendT':null;
      const bend=dtl&&id?m.items.find(c=>c.id===id):null;
      line(x,[point(current.hip),point(dtl?current.head:current.sh)],bend?.v!=null?col(tone[bend.state]):'#f4f7f9',4);
      if(m.view==='face'&&frame.p){
        const rsa=m.items.find(c=>c.id==='rsa');
        if(i===k.T&&rsa&&rsa.state!=='unread')
          line(x,[current.head,current.hip].map(point),col(tone[rsa.state]),3);
        const arm=m.items.find(c=>c.id==='arm');
        if(i===k.I&&arm?.state!=='unread'&&arm?.evidenceReads?.[0]?.pts)
          line(x,arm.evidenceReads[0].pts.map(point),'#94a3b8',3);
      }
    }
  }
  if(o.evidence)renderEvidence(x,o.evidence,frame,point,w/h);
  if(o.path&&!o.evidence&&a){
    const start=m.tempo?.start??m.pos.A;
    // At the downswing checkpoint show the rest of the comparison
    // interval as well. The wrist marker still follows the selected frame.
    const until=o.compareHands&&i===k.D?k.I:i;
    for(const [from,to,color] of [[0,k.T,'sky'],[k.T,k.I,'lime']]){
      const pts=frames.slice(from,Math.min(until,to)+1).filter(f=>f.t>=start&&info(f)).map(f=>{
        const [x,y]=point(handPt(f));return {x,y};
      });
      const path=cleanPath(pts,a.torso*h);
      if(path.length<2)continue;
      x.save();x.lineCap=x.lineJoin='round';x.beginPath();x.moveTo(path[0].x,path[0].y);
      for(let j=1;j<path.length;j++){
        const p=path[j],q=path[j+1]||p;
        x.quadraticCurveTo(p.x,p.y,(p.x+q.x)/2,(p.y+q.y)/2);
      }
      const width=color==='sky'?3:3.5;
      x.strokeStyle='#0a0e1299';x.lineWidth=width+2;x.stroke();
      x.strokeStyle=col(color);x.lineWidth=width;x.stroke();x.restore();
    }
    if(current&&frame.t>=start&&i<=k.I){
      x.fillStyle='#fff';x.beginPath();x.arc(...point(handPt(frame)),6,0,7);x.fill();
    }
  }
  if(o.clubOverlay&&!o.evidence&&o.path)paintClub(x,m,i,point,line);
  for(const mark of o.manual||[])annotation(x,mark,point);
  if(o.name){
    x.fillStyle='#0a0e12df';x.fillRect(10,10,128,42);
    x.fillStyle='#fff';x.font='700 24px "Pretendard Variable",sans-serif';x.fillText(o.name,22,40);
  }
  x.restore();
}
let requestId=0,playBusy=false;
export function cancelDraw(){
  requestId++;playBusy=false;
  cv.setAttribute('aria-busy','false');
}
export function draw(){
  if(!S.clip?.frames[S.i])return;
  const m=S.clip,k=m.keys,t=m.frames[S.i].t,two=S.on.compare&&S.other;
  if(cv.width!==1120||cv.height!==(two?700:1400)){cv.width=1120;cv.height=two?700:1400}
  const options=side=>({...S.on,compareHands:!side&&!S.playing&&S.first?.id==='ott',clubOverlay:true,evidence:side?null:evidence,
    manual:evidence?[]:[...Object.values(marks),draft].filter(mark=>mark?.side===side)});
  const pairs=[[m,S.i]];
  if(two)pairs.push([two,two.frames.indexOf(nearest(two.frames,t-m.pos.I+two.pos.I))]);
  const maxPerClip=two?6:12;
  const drawPairs=(images)=>{
    pairs.forEach(([clip,i],side)=>{
      pane(cx,clip,i,side*560,two?1:2,{...options(side),image:images[side],
        name:two?(side?(m.demo?'다른 예시':'비교 영상'):'이번'):null});
    });
    cv.setAttribute('aria-busy','false');
    for(const [clip,i] of pairs)warmFrames(clip,[i,i-1,i+1],{maxPerClip}).catch(()=>{});
  };
  if(S.playing){
    const hit=pairs.map(([clip,i])=>peekFrame(clip,i));
    if(hit.every(Boolean))drawPairs(hit);
    else if(!playBusy){
      playBusy=true;
      const epoch=requestId,target=S.i;
      Promise.all(pairs.map(([clip,i])=>ensureFrame(clip,i,{maxPerClip})))
        .then(images=>{
          playBusy=false;
          if(!S.playing||epoch!==requestId||S.clip!==m||m.released||(two&&S.other!==two))return;
          if(images.every(Boolean))drawPairs(images);
          if(S.i!==target)draw();
        })
        .catch(()=>{
          playBusy=false;
          if(!S.playing||epoch!==requestId||m.released)return;
          cv.setAttribute('aria-busy','false');stop();toast('장면을 불러오지 못했습니다.');
        });
    }
  }else{
    const reqId=++requestId;
    playBusy=false;
    const paint=()=>{
      if(reqId!==requestId||S.clip!==m||m.released||S.i!==pairs[0][1]||(two&&S.other!==two))return;
      const images=pairs.map(([clip,i])=>peekFrame(clip,i,reqId));
      if(images.some(img=>!img))return false;
      drawPairs(images);
      return true;
    };
    if(!paint()){
      cv.setAttribute('aria-busy','true');
      const failed=()=>{
        if(reqId!==requestId||m.released)return;
        cv.setAttribute('aria-busy','false');stop();toast('장면을 불러오지 못했습니다.');
      };
      Promise.all(pairs.map(([clip,i])=>ensureFrame(clip,i,{reqId,maxPerClip})))
        .then(()=>{if(paint()===false)failed()}).catch(failed);
    }
  }
  $('#head').style.left=S.i/last()*100+'%';
  const range=$('#range');
  range.value=S.i;
  const name=Object.keys(k).find(p=>k[p]===S.i);
  range.setAttribute('aria-valuetext', (C.player.positions[name]||'')+' '+t.toFixed(3)+'초 · '+(S.i+1)+' / '+(last()+1));
  $$('#pos button').forEach(b=>b.setAttribute('aria-pressed',k[b.dataset.p]===S.i));
  const u=$('#ph');
  if(u&&m.tempo)u.style.setProperty('--progress',Math.max(0,Math.min(1,(t-m.tempo.start)/(m.pos.I-m.tempo.start)))*100+'%');
}
let raf,t0;
export function stop(sync=false){
  const was=S.playing;
  S.playing=false;playBusy=false;cancelAnimationFrame(raf);
  $('#playB').innerHTML='<svg><use href="#play"/></svg>';$('#playB').setAttribute('aria-label','재생');
  if(sync&&was&&S.clip?.frames[S.i]&&!S.clip.released)draw();
}
function setEvidence(item){
  evidence=item;
  $('#evidence').setAttribute('aria-pressed',Boolean(item));
  legend();
}
export function showEvidence(id){
  const item=S.clip.items.find(c=>c.id===id);
  if(!item)return;
  stop();selectTool(null);selectedId=id;S.i=S.clip.keys[item.at];setEvidence(item);draw();
}
function play(){
  if(evidence)setEvidence(null);
  selectTool(null);
  if(S.i>=last())S.i=0;
  S.playing=true;
  $('#playB').innerHTML='<svg><use href="#pause"/></svg>';$('#playB').setAttribute('aria-label','멈춤');
  const frames=S.clip.frames;
  t0=performance.now();
  const step=now=>{
    const i=S.i;
    while(S.i<last()){
      const ms=(frames[S.i+1].t-frames[S.i].t)*1000/S.speed;
      if(now-t0<ms)break;
      t0+=ms;S.i++;
    }
    if(i!==S.i)draw();
    if(S.i>=last())return stop(true);
    raf=requestAnimationFrame(step);
  };
  draw();raf=requestAnimationFrame(step);
}
export function seek(i){stop();if(tool==='shaft')draft=null;if(evidence)setEvidence(null);S.i=Math.max(0,Math.min(last(),i));draw()}
$('#playB').onclick=()=>S.playing?stop(true):play();
$('#evidence').onclick=()=>{
  if(evidence){setEvidence(null);draw()}
  else {
    const selected=S.clip.items.find(c=>c.id===selectedId&&S.clip.keys[c.at]===S.i);
    showEvidence(selected?.id??S.first.id);
  }
};
const jog=$('#jog'),drag=jogDrag(i=>{if(i!==S.i)seek(i)});
jog.onpointerdown=e=>{
  if(e.isPrimary===false||e.button!==0)return;
  stop(true);jog.setPointerCapture(e.pointerId);drag.start(e,S.i);
};
jog.onpointermove=e=>drag.move(e,last());
jog.onpointerup=jog.onpointercancel=jog.onlostpointercapture=drag.end;

function selectTool(kind){
  tool=kind;draft=null;
  $('#drawHint').textContent=kind==='shaft'?'같은 장면에서 그립과 헤드 쪽을 차례로 찍으세요.':kind==='head'?'헤드 중심을 찍고 한 장씩 이동하세요. 같은 장면을 다시 찍으면 수정됩니다.':kind==='line'?'영상에서 두 점을 차례로 누르세요.':kind==='angle'?'시작점, 꼭짓점, 끝점 순서로 누르세요.':'';
  $$('#drawTools [aria-pressed]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===tool));
  cv.classList.toggle('marking',Boolean(tool));
  const finish=$('#finishClub');
  if(finish)finish.hidden=!['shaft','head'].includes(tool);
}
export function resetTools(){
  marks={};selectTool(null);evidence=null;selectedId=null;
  $('#drawTools').open=false;tracePanel(S.clip);
  $('#evidence').setAttribute('aria-pressed',false);
}
$('#drawTools').onclick=e=>{
  const kind=e.target.dataset.tool;if(!kind)return;
  stop(true);if(evidence)setEvidence(null);
  if(kind==='clear'){marks={};delete S.clip.manualClub;tracePanel(S.clip)}
  selectTool(kind==='clear'||tool===kind?null:kind);draw();
};
$('#drawTools').ontoggle=e=>{
  if(!e.target.open&&tool){selectTool(null);draw()}
};
const finishClub=$('#finishClub');
if(finishClub)finishClub.onclick=()=>{selectTool(null);draw()};
const report=$('#clubReport');
if(report)report.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const m=S.clip;
  stop();selectTool(null);S.on.path=S.on.guide=true;S.on.compare=S.on.ghost=false;drawCtl();
  if(b.hasAttribute('data-reset')){
    delete m.manualClub;tracePanel(m);seek(S.i);return;
  }
  if(b.hasAttribute('data-mark')){
    const face=m.view==='face';
    seek(face?m.keys.T:(m.keys.D??Math.max(m.keys.T+1,m.keys.I-2)));
    $('#drawTools').open=true;selectTool(face?'shaft':'head');
  }else seek(Number(b.dataset.scene));
  $('.screen').scrollIntoView({block:'start'});
};
cv.onclick=e=>{
  if(!tool)return $('#playB').click();
  if(cv.getAttribute?.('aria-busy')==='true')return;
  const dims=f=>f.image||f;
  const images=[dims(S.clip.frames[S.i])];
  if(S.on.compare&&S.other)images.push(dims(S.other.frames[0]));
  const hit=manualPoint(e,cv.getBoundingClientRect(),cv,images);
  if(!hit)return;
  const {side,p}=hit;
  if(tool==='head'||tool==='shaft'){
    if(side!==0||S.on.compare)return;
    if(tool==='head'&&(S.i<S.clip.keys.A||S.i>S.clip.keys.I)){toast('어드레스부터 임팩트 사이를 선택하세요.');return}
    if(tool==='shaft'&&S.i!==S.clip.keys.T){toast('톱 장면에서만 잴 수 있습니다.');return}
    if(tool==='shaft'&&!draft){draft={side,pts:[p],i:S.i};draw();toast('같은 장면에서 헤드 쪽을 찍으세요.');return}
    if(tool==='shaft'&&draft.i!==S.i){draft=null;toast('현재 장면에서 다시 시작하세요.');return}
    if(!markClub(S.clip,S.i,tool==='head'?[p]:[draft.pts[0],p])){toast('두 점을 더 멀리 찍으세요.');return}
    if(tool==='shaft')selectTool(null);
    tracePanel(S.clip);draw();return;
  }
  if(!draft||draft.side!==side)draft={side,pts:[]};
  const prev=draft.pts.at(-1);
  if(prev&&Math.hypot(p.x-prev.x,p.y-prev.y)<1e-8)return;
  draft.pts.push(p);
  if(draft.pts.length===(tool==='angle'?3:2)){
    if(tool==='angle'&&angleDegrees(draft.pts)==null){draft.pts.pop();return}
    marks[tool]=draft;selectTool(null);
  }
  draw();
};
$('#range').oninput=e=>seek(+e.target.value);
$('#bk').onclick=()=>seek(S.i-1);
$('#fw').onclick=()=>seek(S.i+1);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop(true)});

function legend(){
  const L=C.player.legend,o=S.on,s=(c,t)=>`<span><i style="--c:${c}"></i>${t}</span>`,r=[];
  if(evidence){
    const dual=evidence.evidenceReads?.every(Boolean)&&evidence.state!=='unread'&&evidence.id!=='stand';
    $('#leg').innerHTML=dual?(evidence.id==='arm'?s('#94a3b8','앞팔 참고선'):s('#ffdf83','원본')+s('#c4b5fd','반전'))+
      (evidence.evidenceReads.some(ev=>ev?.rawLine!=null||ev?.baseline!=null)?'<span>짧은 점선 원선 · 긴 점선 보정선 · 실선 현재</span>':''):
      S.clip.demo?'<span>예시에는 어드레스 참고선만 표시합니다.</span>':'<span>해당 장면을 직접 확인하세요.</span>';
    return;
  }
  if(o.guide&&S.clip.view==='face'&&S.clip.frames[S.clip.keys.A].p)
    r.push(s('#e8c66a',L.shoulder),s('#c4b5fd',L.leadWall));
  if(o.path)r.push(s('var(--sky)',L.back+' 손'),s('var(--lime)',L.down+' 손'));
  const trace=S.clip.manualClub||S.clip.clubTrace;
  if(o.path&&trace?.points?.length)r.push('<span>○ 헤드 추정 위치 · 점선은 연결된 구간</span>');
  if(o.path&&trace?.top)r.push(s('#57e7ff','톱 샤프트')+s('#e8c66a','화면 수평'));
  if(o.guide||o.ghost)r.push(s('#fff',L.address));
  if(o.guide&&S.clip.view==='dtl')r.push(s('#e8c66a',({scan:L.shaftScan,ball:L.shaftBall,est:L.shaftEst})[S.clip.shaftSource]??L.shaftEst),s('#c4b5fd',L.balance));
  $('#leg').innerHTML=r.join('')+(o.compare?`<span>${C.player.compare_note}</span>`:o.ghost?`<span>${C.player.ghost_note}</span>`:'');
}
export function drawCtl(){
  const n=last(),{A:a,T:t,I:im}=S.clip.keys,w=(f,g,c)=>`<i style="width:calc(${(g-f)/n*100}% + ${f?3:0}px);--c:${c}"></i>`;
  $('#track').innerHTML=w(0,a,'var(--none)')+w(a,t,'var(--sky)')+w(t,im,'var(--lime)')+w(im,n,'var(--none)');
  $('#range').max=n;
  $('#pos').classList.toggle('six',S.clip.keys.D!=null);
  $('#pos').innerHTML=Object.entries(C.player.positions).filter(([p])=>S.clip.keys[p]!=null).map(([p,l])=>`<button type="button" data-p="${p}">${l}</button>`).join('');
  $('#speeds').innerHTML=C.player.speeds.map(s=>`<button type="button" data-s="${parseFloat(s)}" aria-pressed="${parseFloat(s)===S.speed}">${s}</button>`).join('');
  const I={guide:'guide',path:'path',ghost:'ghost',compare:'split'};
  $('#tog').innerHTML=Object.entries(C.player.toggles).map(([t,l])=>`<button type="button" data-t0="${t}" aria-pressed="${S.on[t]}">${ic(I[t])}${l}</button>`).join('');
  legend();
}
$('#pos').onclick=e=>{const p=e.target.dataset.p;if(p)seek(S.clip.keys[p])};
$('#speeds').onclick=e=>{const s=e.target.dataset.s;if(!s)return;S.speed=+s;t0=performance.now();$$('#speeds button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.s===S.speed))};
$('#tog').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;const t=b.dataset.t0;if(t==='compare'&&!S.other){selectTool(null);stop();$('#second').click();return}
  if(evidence)setEvidence(null);
  if(t==='compare')selectTool(null);
  S.on[t]=!S.on[t];
  if(S.on[t]&&['ghost','compare'].includes(t)){stop();S.i=S.clip.keys.I}
  $$('#tog button').forEach(q=>q.setAttribute('aria-pressed',S.on[q.dataset.t0]));legend();draw();
};
