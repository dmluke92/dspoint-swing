// 영상 높이 1단위 좌표 ↔ 560×700 한 칸 ↔ 캔버스 실제 픽셀.
export function viewport(image,scale=1,ox=0,oy=0){
  const h=Math.min(560*image.height/image.width,700),w=h*image.width/image.height;
  const dx=(560-w)/2,dy=(700-h)/2;
  const point=p=>[p.x*h+dx,p.y*h+dy];
  const inverse=(x,y)=>{
    const u=(x-ox)/scale-dx,v=(y-oy)/scale-dy;
    return u>=0&&v>=0&&u<=w&&v<=h?{x:u/h,y:v/h}:null;
  };
  return {h,w,dx,dy,point,inverse};
}
export function manualPoint(event,rect,canvas,images){
  const x=(event.clientX-rect.left)*canvas.width/rect.width;
  const y=(event.clientY-rect.top)*canvas.height/rect.height;
  const side=images.length===2&&x>=560?1:0;
  const p=viewport(images[side],images.length===2?1:2,side*560).inverse(x,y);
  return p?{side,p}:null;
}
export function angleDegrees([a,b,c]){
  if(!a||!b||!c)return null;
  const x=a.x-b.x,y=a.y-b.y,u=c.x-b.x,v=c.y-b.y;
  if(Math.hypot(x,y)<1e-8||Math.hypot(u,v)<1e-8)return null;
  return Math.atan2(Math.abs(x*v-y*u),x*u+y*v)*180/Math.PI;
}
export function jogFrame(start,dx,last){
  return Math.max(0,Math.min(last,start+Math.trunc(dx/10)));
}
export function jogDrag(seek){
  let drag;
  return {
    start(e,i){drag={id:e.pointerId,x:e.clientX,i}},
    move(e,last){if(drag&&drag.id===e.pointerId)seek(jogFrame(drag.i,e.clientX-drag.x,last))},
    end(e){if(drag?.id===e.pointerId)drag=null}
  };
}

// 재생 중에는 기준 장면의 발만 사용한다. 현재 장면에서 발 번호를 다시 고르지 않는다.
export function faceGuides(A,a,target){
  if(!A.p||!a||!target)return null;
  const foot=A.p[27].x*target>A.p[28].x*target?27:28;
  const x=A.p[foot].x;
  return {foot,wall:[{x,y:a.ank.y+.055*a.len},{x,y:a.sh.y}],
    shoulders:[A.p[11],A.p[12]],
    ears:[-1,1].map(d=>({x:a.head.x+d*.14*a.len,y:a.head.y}))};
}
export function evidenceLines(ev,aspect){
  if(!ev)return [];
  const lines=[];
  const add=(kind,pts)=>{if(pts?.length>1)lines.push({kind,pts})};
  add('rawLine',ev.baseline);
  add('now',ev.pts);
  for(const pair of ev.pairs||[])add('now',pair);
  if(!ev.pts)for(const kind of ['rawLine','shiftedLine','now']){
    const pos=ev[kind];
    if(Number.isFinite(pos))add(kind,ev.axis==='y'?[{x:0,y:pos},{x:aspect,y:pos}]:[{x:pos,y:0},{x:pos,y:1}]);
  }
  return lines;
}
