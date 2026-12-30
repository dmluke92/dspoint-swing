import {C,S,$,$$,ic,col,tone} from './common.mjs';
import {body,usable,handPt,cleanPath} from '../engine/geometry.mjs';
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

export function pane(x,m,i,ox,scale,o){
  const {frames,keys:k}=m,frame=frames[i],img=frame.image;
  const h=Math.min(560*img.height/img.width,700),w=h*img.width/img.height;
  const dx=(560-w)/2,dy=(700-h)/2;
  x.save();x.setTransform(scale,0,0,scale,ox,o.oy||0);
  x.beginPath();x.rect(0,0,560,700);x.clip();
  if(o.photo!==false){
    x.fillStyle='#070a0d';x.fillRect(0,0,560,700);
    x.drawImage(img,dx,dy,w,h);
  }
  const a=info(frames[k.A]),current=info(frame);
  const point=p=>[p.x*h+dx,p.y*h+dy];
  if(o.photo!==false && o.ghost && m.ghost && a && current){
    x.globalAlpha=.8;
    x.drawImage(m.ghost,dx+h*(current.ank.x-a.ank.x),dy+h*(current.ank.y-a.ank.y),w,h);
    x.globalAlpha=1;
  }
  if(o.guide&&a){
    const ref=p=>point({x:p.x+(current?current.ank.x-a.ank.x:0),y:p.y+(current?current.ank.y-a.ank.y:0)});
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
    line(x,[ref(a.hip),ref(a.sh)],'#fff',3,[8,7]);
    const [px,py]=ref(a.head),r=h*a.len*.096;
    line(x,[[px-r,py-r],[px+r,py-r],[px+r,py+r],[px-r,py+r],[px-r,py-r]],'#fff',2,[8,7]);
    let edge=frames[k.A].edge,ex;
    if(m.view==='dtl' && edge && m.items.some(c=>['deep','ee'].includes(c.id)&&c.v!=null))
      ex=a.wr.x>a.hip.x?edge.l:edge.r;
    if(m.view==='face' && edge && m.items.some(c=>c.id==='sway'&&c.v!=null))
      ex=info(frames[k.T]).wr.x<a.wr.x?edge.l:edge.r;
    if(Number.isFinite(ex))line(x,[-.24,.28].map(d=>ref({x:ex,y:a.hip.y+d*a.len})),'#fff',3,[8,7]);
    if(current){
      const code=i===k.T?'bendT':i===k.I?'bend':null;
      const mark=m.items.find(c=>c.id===code);
      line(x,[point(current.hip),point(current.sh)],mark&&mark.v!=null?col(tone[mark.state]):'#f4f7f9',5);
    }
  }
  if(o.path){
    const start=m.tempo?.start??m.pos.A;
    for(const [from,to,color] of [[0,k.T,'sky'],[k.T,k.I,'lime']]){
      const pts=frames.slice(from,Math.min(i,to)+1).filter(f=>f.t>=start&&info(f)).map(f=>{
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
  if(o.name){
    x.fillStyle='#0a0e12df';x.fillRect(10,10,128,42);
    x.fillStyle='#fff';x.font='700 24px "Pretendard Variable",sans-serif';x.fillText(o.name,22,40);
  }
  x.restore();
}
export function draw(){
  const m=S.clip,k=m.keys,t=m.frames[S.i].t,two=S.on.compare&&S.other;
  if(cv.width!==1120||cv.height!==(two?700:1400)){cv.width=1120;cv.height=two?700:1400}
  if(two){
    const target=t-m.pos.I+two.pos.I;
    const f=nearest(two.frames,target);
    pane(cx,m,S.i,0,1,{...S.on,name:'이번'});
    pane(cx,two,two.frames.indexOf(f),560,1,{...S.on,name:m.demo?'다른 예시':'비교 영상'});
  }else pane(cx,m,S.i,0,2,S.on);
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
export function stop(){
  S.playing=false;cancelAnimationFrame(raf);
  $('#playB').innerHTML='<svg><use href="#play"/></svg>';$('#playB').setAttribute('aria-label','재생');
}
function play(){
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
    if(S.i>=last())return stop();
    raf=requestAnimationFrame(step);
  };
  draw();raf=requestAnimationFrame(step);
}
export function seek(i){stop();S.i=Math.max(0,Math.min(last(),i));draw()}
$('#playB').onclick=cv.onclick=()=>S.playing?stop():play();
$('#range').oninput=e=>seek(+e.target.value);
$('#bk').onclick=()=>seek(S.i-1);
$('#fw').onclick=()=>seek(S.i+1);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});

function legend(){
  const L=C.player.legend,o=S.on,s=(c,t)=>`<span><i style="--c:${c}"></i>${t}</span>`,r=[];
  if(o.path)r.push(s('var(--sky)',L.back+' 손'),s('var(--lime)',L.down+' 손'));
  if(o.guide||o.ghost)r.push(s('#fff',L.ghost.replace('흰색: ','')));
  if(o.guide&&S.clip.view==='dtl')r.push(s('#e8c66a',S.clip.shaftSource==='ball'?L.shaftBall:L.shaftEst),s('#c4b5fd',L.balance));
  $('#leg').innerHTML=r.join('')+(o.compare?`<span>${C.player.compare_note}</span>`:o.ghost?`<span>${C.player.ghost_note}</span>`:'');
}
export function drawCtl(){
  const n=last(),{A:a,T:t,I:im}=S.clip.keys,w=(f,g,c)=>`<i style="width:calc(${(g-f)/n*100}% + ${f?3:0}px);--c:${c}"></i>`;
  $('#track').innerHTML=w(0,a,'var(--none)')+w(a,t,'var(--sky)')+w(t,im,'var(--lime)')+w(im,n,'var(--none)');
  $('#range').max=n;
  $('#pos').innerHTML=Object.entries(C.player.positions).map(([p,l])=>`<button type="button" data-p="${p}">${l}</button>`).join('');
  $('#speeds').innerHTML=C.player.speeds.map(s=>`<button type="button" data-s="${parseFloat(s)}" aria-pressed="${parseFloat(s)===S.speed}">${s}</button>`).join('');
  const I={guide:'guide',path:'path',ghost:'ghost',compare:'split'};
  $('#tog').innerHTML=Object.entries(C.player.toggles).map(([t,l])=>`<button type="button" data-t0="${t}" aria-pressed="${S.on[t]}">${ic(I[t])}${l}</button>`).join('');
  legend();
}
$('#pos').onclick=e=>{const p=e.target.dataset.p;if(p)seek(S.clip.keys[p])};
$('#speeds').onclick=e=>{const s=e.target.dataset.s;if(!s)return;S.speed=+s;t0=performance.now();$$('#speeds button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.s===S.speed))};
$('#tog').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;const t=b.dataset.t0;if(t==='compare'&&!S.other){stop();$('#second').click();return}
  S.on[t]=!S.on[t];
  if(S.on[t]&&['ghost','compare'].includes(t)){stop();S.i=S.clip.keys.I}
  $$('#tog button').forEach(q=>q.setAttribute('aria-pressed',S.on[q.dataset.t0]));legend();draw();
};
