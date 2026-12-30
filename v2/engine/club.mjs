import {body,handPt,usable} from './geometry.mjs';

// Coordinates, including x, use frame height as the unit. The hand only
// bounds the search. Never synthesize an endpoint from a wrist position.
export function pixels(canvas){
  return canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height);
}
const rad=Math.PI/180;
function grip(f){
  const w=handPt(f),pts=f.p.slice(17,21).filter(p=>p.v>.35);
  return pts.length?{x:(w.x+pts.reduce((n,p)=>n+p.x,0)/pts.length)/2,
    y:(w.y+pts.reduce((n,p)=>n+p.y,0)/pts.length)/2}:w;
}
function diff(a,i,b,j){
  return Math.max(Math.abs(a[i]-b[j]),Math.abs(a[i+1]-b[j+1]),Math.abs(a[i+2]-b[j+2]));
}
// Sample a family of narrow rays crossing the grip region. A shaft is a
// thin ridge (contrast on BOTH sides) sustained across consecutive bins.
export function scan(img,f,face,bg=null){
  if(!usable(f))return null;
  const {width:w,height:h,data:d}=img,b=body(f.p),g=grip(f),size=b.len*h;
  if(!(size>=100&&size<=h*1.25))return null;
  const sign=Math.sign(g.x-b.hip.x)||1;
  // At the top, a wrist landmark can land on the cap. Search a strip
  // above the head only when the projected hand and head overlap.
  const occluded=face&&Math.hypot(g.x-b.head.x,g.y-b.head.y)<.19*b.len;
  const stride=Math.max(2,Math.round(size/125)),radius=Math.max(2,Math.round(size*.009));
  const max=size*(face?.79:.84),start=size*(face?.10:.07),min=size*(face?.32:.20);
  let best=null,other=0;
  const all=[];
  function probe(deg,off,sideSign){
    const ux=sideSign*Math.cos(rad*deg),uy=Math.sin(rad*deg),x0=g.x*h-uy*off,y0=g.y*h+ux*off;
    const side=4*(Math.round(ux*radius)*w-Math.round(uy*radius));
    let hits=0,score=0,run=0,longest=0,last=0,changes=0,gap=0;
    for(let t=start;t<max;t+=stride){
      const x=Math.round(x0+ux*t),y=Math.round(y0+uy*t);
      if(x<radius+1||x>=w-radius-1||y<radius+1||y>=h-radius-1)break;
      const j=4*(y*w+x),l=j-side,r=j+side;
      const c=Math.min(diff(d,j,d,l),diff(d,j,d,r))-.48*diff(d,l,d,r);
      if(c>11){
        if(gap>2)run=0;
        gap=0;run++;hits++;last=t;
        if(bg&&diff(d,j,bg.data,j)>18){
          // Projector screens and trim can shift a few pixels between frames.
          // Reject a matching background ridge even when the camera drifts.
          const old=bg.data;
          if(Math.min(diff(d,j,old,l),diff(d,j,old,r))>15&&
            Math.min(diff(old,j,old,l),diff(old,j,old,r))<.72*c)changes++;
        }
        longest=Math.max(longest,run);
        score+=Math.min(1,c/48);
      }else gap++;
      if(gap*stride>size*.094)break;
    }
    if(last<min||hits*stride<size*(face?.17:.09)||longest*stride<size*(face?.102:.062))return;
    const support=hits*stride/(last-start+stride);
    if(support<.45||bg&&changes<.50*hits)return;
    const merit=(score+.45*longest)*stride/size*support;
    const q={deg,off,x0,y0,ux,uy,last,merit,support,sideSign};
    all.push(q);
    if(!best||merit>best.merit)best=q;
  }
  const limit=Math.max(6,Math.ceil(size*.055));
  for(let a=face?-55:-172;a<=(face?68:172);a+=2)
    for(let off=-limit;off<=limit;off+=2){
      probe(a,off,sign);
      if(face)probe(a,off,-sign);
    }
  if(!best&&occluded){
    for(let a=-54;a<=66;a+=2)for(const s of [-1,1]){
      for(let k=limit+1;k<size*.21;k+=2)probe(a,-s*k,s);
    }
  }
  if(!best)return null;
  const initial=best;
  for(let a=initial.deg-2;a<=initial.deg+2;a+=.5)
    for(let off=initial.off-5;off<=initial.off+5;off++)probe(a,off,initial.sideSign);
  for(const q of all)if(q.sideSign!==best.sideSign||Math.abs(q.deg-best.deg)>9)other=Math.max(other,q.merit);
  const {deg,ux,uy,x0,y0,last,merit}=best;
  const pt=(t,k=0)=>({x:(x0+ux*t-uy*k)/h,y:(y0+uy*t+ux*k)/h});
  const ray={deg,a:pt(0),b:pt(last),merit,margin:merit-other};
  if(face){
    if(Math.abs(best.off)>limit&&(merit<.19||ray.a.y>b.head.y||ray.a.y<0))return null;
    return ray;
  }
  if(!bg||merit<.115||other>.86*merit||Math.abs(uy)<.14)return null;
  // A wider moving component must be present at the shaft end.
  // Reject cropped endpoints, stationary lines and a continuing shaft.
  const R=Math.max(4,Math.round(size*.027));
  let found=null;
  for(let t=last-R;t<=last+2*R;t+=Math.max(2,R/2)){
    const p=pt(t),x=Math.round(p.x*h),y=Math.round(p.y*h);
    if(x<R||y<R||x>=w-R||y>=h-R)continue;
    let mass=0,sx=0,sy=0,wide=0;
    for(let v=-R;v<=R;v+=2)for(let u=-R;u<=R;u+=2){
      const j=4*((y+v)*w+x+u);
      if(diff(d,j,bg.data,j)<30)continue;
      mass++;sx+=x+u;sy+=y+v;
      if(Math.abs(ux*v-uy*u)>.43*R)wide++;
    }
    if(mass<.18*R*R||mass>.85*R*R||wide<.22*mass)continue;
    if(!found||mass>found.mass)found={mass,x:sx/mass/h,y:sy/mass/h};
  }
  if(!found)return null;
  const torsoX=(b.sh.x+b.hip.x)/2;
  if(found.y>b.head.y-.04*b.len&&found.y<b.ank.y+.02*b.len&&
    Math.abs(found.x-torsoX)<.14*b.len+Math.abs(b.sh.x-b.hip.x)/2)return null;
  if(g.y<b.sh.y&&found.y>g.y+.1*b.len)return null;
  if(g.y>b.hip.y-.25*b.torso&&found.y<g.y&&last<.36*size)return null;
  const tail=pt(last+R*3);
  if(tail.x<=0||tail.y<=0||tail.x>=w/h||tail.y>=1)return null;
  const j=4*(Math.floor(tail.y*h)*w+Math.floor(tail.x*h));
  if(diff(d,j,bg.data,j)>25)return null;
  return {...ray,b:{x:found.x,y:found.y}};
}

export function topReading(rows,top){
  const valid=rows.filter(r=>r.merit>=.12&&r.margin>=.025);
  const center=valid.find(r=>r.i===top);
  if(!center||!valid.some(r=>r!==center&&Math.abs(r.deg-center.deg)<=7&&Math.sign(r.b.x-r.a.x)===Math.sign(center.b.x-center.a.x)))return null;
  return center;
}
export function headReading(rows,frames,keys,shaft,source,manual=false){
  if(!frames[keys.A]?.p)return {points:manual?rows:[]};
  const size=body(frames[keys.A].p).len;
  const kept=manual?rows:rows.filter((r,i)=>[rows[i-1],rows[i+1]].some(q=>q&&
    (q.i<=keys.T)===(r.i<=keys.T)&&Math.abs(q.i-r.i)<=2&&
    Math.abs(frames[q.i].t-frames[r.i].t)<.09&&Math.abs(r.deg-q.deg)<32&&
    Math.hypot(r.b.x-q.b.x,r.b.y-q.b.y)<.32*size));
  if(!shaft||source!=='scan'||!size)return {points:kept};
  const [a,b]=shaft,dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  const setup=body(frames[keys.A].p);
  const area=kept.filter(r=>r.i>keys.T&&r.i<keys.I&&r.b.y>=setup.hip.y&&r.b.y<=a.y&&
    (manual||((a.x-setup.hip.x)*(r.b.x-setup.hip.x)>0&&r.deg>5&&r.deg<89&&
      Math.hypot(r.b.x-r.a.x,r.b.y-r.a.y)>.29*size&&r.merit>.1)));
  // Screen distance only. A display threshold, not a ball-flight or path diagnosis.
  let peak=null,prev=null,observed=false;
  for(const r of area){
    const delta=((r.b.x-a.x)*dy-(r.b.y-a.y)*dx)*Math.sign(dx)/(len*size);
    const adjacent=prev&&r.i-prev.i<=2&&frames[r.i].t-frames[prev.i].t<.09;
    if(adjacent)observed=true;
    if(adjacent&&Math.sign(delta)===Math.sign(prev.delta)&&Math.min(Math.abs(delta),Math.abs(prev.delta))>.1){
      for(const q of [prev,{...r,delta}])if(!peak||Math.abs(q.delta)>Math.abs(peak.delta))peak=q;
    }
    prev={...r,delta};
  }
  return {points:kept,peak,observed};
}
