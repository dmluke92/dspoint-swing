/* 스윙 랩 계산부: 관절 좌표 → 다섯 동작 찾기 → 교과서 선으로 확인.
 좌표는 화면 높이를 1로 본 값(x도 같은 단위), y는 아래로 갈수록 커진다.
 sample = {t, p:[{x,y,v}×33]}  (MediaPipe Pose 번호) */

'use strict';
const mid = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

function body(p) {
  const sh = mid(p[11], p[12]), hip = mid(p[23], p[24]), ank = mid(p[27], p[28]), head = mid(p[7], p[8]);
  return {sh, hip, ank, head, wr: mid(p[15], p[16]), torso: Math.hypot(sh.x - hip.x, sh.y - hip.y),
    len: Math.hypot(ank.x - head.x, ank.y - head.y)};
}
const usable = s => !!(s.p && [11, 12, 23, 24].every(i => s.p[i].v >= .4) && Math.max(s.p[15].v, s.p[16].v) >= .2);

/* 손 높이: 골반 0, 어깨 1. 스윙은 낮음(어드레스) → 높음(톱) → 낮음(임팩트) → 높음(피니시) */
function track(samples) {
  const ok = samples.filter(usable);
  if (ok.length < 8) return null;
  const T = median(ok.map(s => body(s.p).torso));
  return ok.map(s => {
    const b = body(s.p), w = handPt(s);
    return {t: s.t, h: (b.hip.y - w.y) / T, x: w.x / T, y: w.y / T, bx: b.hip.x / T,
      len: b.len, hx: b.hip.x, av: Math.max(s.p[27].v, s.p[28].v)};
  });
}
const HIGH = .55, LOW = .4;

// 한 장면만 튄 값을 지운다. 30~60fps 정밀 구간만 적용해 10~15fps 거친 스캔의 임팩트 최저점을 보존한다
const smooth = k => k.map((s, i) => {
  const w = k.slice(Math.max(0, i - 1), i + 2).filter(q => Math.abs(q.t - s.t) < .055);
  if (w.length < 3) return s;
  return {...s, h: median(w.map(q => q.h)), x: median(w.map(q => q.x)), y: median(w.map(q => q.y))};
});

/* 실제 풀스윙을 고른다(연습 스윙 뒤 본 스윙은 본 스윙 우선, 카메라로 걷기·손 흔들기 차단) */
export function findSwings(samples) {
  const raw = track(samples);
  if (!raw) return [];
  const dt = raw.length > 2 ? median(raw.slice(1).map((s, i) => s.t - raw[i].t)) : .1;
  const clean = dt < .055 ? pickSwing(smooth(raw)) : [];
  const found = clean.length ? clean : pickSwing(raw);
  const kept = [];
  for (const s of found.sort((a,b)=>b.score-a.score)) {
    if (!kept.some(q => Math.abs(s.impact-q.impact)<.9 ||
        (s.highFrom<=q.finishFrom && q.highFrom<=s.finishFrom))) kept.push(s);
  }
  return kept.sort((a,b)=>a.impact-b.impact);
}
function pickSwing(k) {
  const runs = [];                             // 손이 높은 구간들
  k.forEach((s, i) => {
    if (s.h < HIGH) return;
    const r = runs[runs.length - 1];
    if (r && !k.slice(r.b, i).some(q => q.h < .46)) r.b = i; else runs.push({a: i, b: i});
  });
  const found = [];
  for (let n = 1; n < runs.length; n++) {
    const A = runs[n - 1], F = runs[n], span = k.slice(A.b, F.a + 1);
    const dip = span.reduce((m, s) => s.h < m.h ? s : m), up = k.slice(A.a, A.b + 1).reduce((m, s) => s.h > m.h ? s : m);
    const start = k[A.a].t, rise = A.a && up.t - k[A.a - 1].t;
    // 톱에서 잠깐 머물면 가장 높은 순간이 잴 때마다 달라진다. 톱을 떠나는 때부터 내려온 시간을 센다
    const leave = k.slice(A.a, A.b + 1).filter(s => s.h > up.h - .15).pop();
    const finWin = k.slice(F.a, F.b + 1).filter(s => s.t <= dip.t + 1.4);
    const finPeak = finWin.length ? finWin.reduce((m, s) => s.h > m.h ? s : m) : k[F.a];
    // 1) 어드레스에서 올라온 적이 있어야 함
    if (!k.slice(0, A.a).some(s => s.h < LOW)) continue;
    // 2) 현실적 다운스윙·팔로우스루 시간(9초 가짜 스윙, 화면 보다 폰 끄기 동작 차단)
    const downDur = dip.t - leave.t, upDur = k[F.a].t - dip.t;
    if (downDur > rise * 1.6 + .25 || downDur > 1.15 || upDur > .95) continue;
    // 3) 풀스윙 수직 진폭(가슴 높이 손 흔들기·폰 터치 차단)
    const downAmp = up.h - dip.h, upAmp = finPeak.h - dip.h;
    if (up.h < .80 || finPeak.h < .72 || downAmp < .65 || upAmp < .55) continue;
    // 4) 제자리 스윙 여부(카메라로 걸어오기·프레임 이탈 차단)
    const seg = k.filter(s => s.t >= Math.max(0, start - .3) && s.t <= Math.min(finPeak.t, dip.t + .9));
    if (seg.length >= 3 && seg[0].len != null) {
      const lens = seg.map(s => s.len).sort((a, b) => a - b);
      const medL = lens[lens.length >> 1];
      if (lens[lens.length - 1] / Math.max(1e-3, lens[0]) > 1.38) continue;
      const medX = median(seg.map(s => s.hx));
      if (Math.max(...seg.map(s => Math.abs(s.hx - medX))) > .42 * medL) continue;
      if (seg.filter(s => s.av >= .25).length / seg.length < .55) continue;
    }
    const down = k.filter(s => s.t >= up.t && s.t <= dip.t);
    const drop = Math.max(...down.map((s, i) => i ? (down[i - 1].h - s.h) / Math.max(.03, s.t - down[i - 1].t) : 0));
    const score = drop * Math.min(1.6, downAmp) * Math.min(1.6, upAmp);
    found.push({top: up.t, impact: dip.t, highFrom: start, finishFrom: k[F.a].t, drop, downAmp, upAmp, score});
  }
  return found;
}
function findSwing(samples) {
  return preferredSwing(findSwings(samples));
}
export function preferredSwing(found) {
  if (!found.length) return null;
  const bestScore = Math.max(...found.map(s => s.score));
  const bestAmp = Math.max(...found.map(s => s.downAmp));
  return found.filter(s => s.score > bestScore * .5 && s.downAmp > bestAmp * .7).pop() || null;
}


// Use the end of a high pause only when the next motion is a sustained
// descent. A sharp turn keeps its original apex. Heights use torso units.
function transition(before,sw){
  const rise=before.filter(s=>s.t>=sw.highFrom-.3);
  const apex=rise.reduce((m,s)=>s.h>m.h?s:m);
  let top=apex;
  const high=rise.filter(s=>s.t>=apex.t);
  for(let i=1;i<high.length;i++){
    const q=high[i];
    if(q.t-high[i-1].t>.095 || q.h<apex.h-.15)break;
    if(q.t-apex.t<.11)continue;
    const pre=high.slice(0,i).filter(r=>r.t>=q.t-.08);
    const next=high.slice(i+1).filter(r=>r.t<=q.t+.12);
    if(pre.length<2||next.length<2||next[0].t-q.t>.075)continue;
    // A level stretch followed by a clear drop. Do not chase the
    // descending hands to the bottom of the tolerance band.
    if(Math.max(...pre.map(r=>r.h))-q.h>.045 || q.h<high[i-1].h-.025)continue;
    if(q.h-next.at(-1).h>=.16 && next.every(r=>r.h<=q.h+.025))top=q;
  }
  return top;
}

// The first high, settled pose ends the swing. One wrist outlier should
// neither restart the hold nor move the selection into a later step.
function finishPose(k,impact){
  const after=k.filter(s=>s.t>impact);
  const first=after.findIndex(s=>s.h>=HIGH);
  if(first<0)throw Error('피니시에서 손이 올라가는 장면을 찾지 못했습니다.');
  const end=[];
  for(const s of after.slice(first)){
    if(s.t-after[first].t>1.05 || (end.length&&s.t-end.at(-1).t>.19))break;
    if(s.h<LOW)break;
    // Do not follow a player walking away after the high follow-through.
    if(end.length && s.t>impact+.32 && Math.abs(s.hx-after[first].hx)>.13*after[first].len)break;
    end.push(s);
  }
  const crest=end.findIndex((s,i)=>s.h>=.78&&end[i+1]?.h<=s.h&&s.t>=impact+.22);
  const high=end.reduce((a,b)=>a.h>=b.h?a:b);
  for(let i=0;i<end.length;i++){
    const s=end[i];
    if(s.t<impact+.22 || s.h<.72)continue;
    const win=end.slice(i).filter(r=>r.t<=s.t+.17);
    if(win.length<3||win.at(-1).t-s.t<.115||win.some((r,n)=>n&&r.t-win[n-1].t>.08))continue;
    const x=median(win.map(r=>r.x)),y=median(win.map(r=>r.y));
    const close=r=>Math.hypot(r.x-x,r.y-y)<.12;
    if(Math.hypot(s.x-x,s.y-y)>.06||win.filter(close).length<win.length*.75)continue;
    // Reject a brief flat patch while the hands are still climbing.
    if(end.some(r=>r.t>s.t&&r.t<s.t+.24&&r.h>s.h+.16))continue;
    return s;
  }
  // No hold visible. Prefer the first high turn before the club comes down.
  return crest>=0?end[crest]:high;
}

/* 촘촘히 다시 잰 좌표로 다섯 순간의 시각을 정한다 */
function findPositions(samples, sw) {
  const k = smooth(track(samples));
  const before = k.filter(s => s.t < sw.impact);
  const top = transition(before,sw);
  // 임팩트: 톱 다음에 손이 가장 낮은 순간. 흔들림을 줄이려고 바닥 근처 시각의 가운데를 쓴다
  const down = k.filter(s => s.t > top.t && s.t < sw.finishFrom + .001), low = down.reduce((m, s) => s.y > m.y ? s : m);
  const floor = down.filter(s => Math.abs(s.t - low.t) < .1 && low.y - s.y < .02);
  const impact = (floor[0].t + floor[floor.length - 1].t) / 2;
  // 어드레스: 톱에서 거꾸로 가며 손이 낮고 거의 멈춘 마지막 순간
  const up = k.filter(s => s.t < top.t), speed = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1e-3, b.t - a.t);
  const v = up.map((s, i) => i ? speed(up[i - 1], s) : 0), fast = Math.max(...v.slice(1));
  // 테이크어웨이 초반도 느려서, 손이 어드레스 높이(톱 직전 3초의 가장 낮은 쪽)에 있을 때만 인정한다
  const lows = up.filter(s => s.t > top.t - 3).map(s => s.h).sort((a, b) => a - b), rest = Math.min(LOW, lows[lows.length >> 3] + .12);
  let i = up.length - 1;
  while (i > 0 && !(up[i].h < rest && v[i] < fast * .12)) i--;
  if (i <= 0) { const lowest = up.reduce((m, s, n) => s.y > up[m].y ? n : m, 0); i = lowest; }
  const address = i === 0 || up[i].t < .15 && v[i] >= fast * .12 ? null : up[i].t;   // null: 이미 움직이는 중에 시작한 영상
  // 백스윙: 손이 가슴 높이를 지나는 순간(앞쪽 팔이 지면과 거의 나란한 때)
  const q = k.findIndex(s => s.t > address && s.t < top.t && s.h >= .62), a0 = k[q - 1], b0 = k[q];
  const back = q > 0 ? {t: a0.t + (b0.t - a0.t) * Math.min(1, Math.max(0, (.62 - a0.h) / (b0.h - a0.h || 1)))} : {t: (address + top.t) / 2};
  const fin=finishPose(k,impact);
  const bClean = address!=null && q>0 && a0.h<.62 && b0.t-a0.t<.12-1e-9;
  const bHeight=bClean ? .62 : k.reduce((a,b)=>Math.abs(a.t-back.t)<=Math.abs(b.t-back.t)?a:b).h;
  return {A: address, B: back.t, T: top.t, I: impact, F: fin.t, bClean, bHeight};
}

// B의 보간 높이와 같은 지점을 한 번만 지나야 한다. 예시에는 관절 대신 손·골반 트랙이 있다.
export function findDownswing(samples,pos,bClean,bHeight) {
  if(bClean!==true || !Number.isFinite(bHeight))return null;
  const raw=samples[0]?.points ? exampleTrack(samples) : track(samples);
  if(!raw)return null;
  const k=smooth(raw).filter(s=>s.t>=pos.T && s.t<=pos.I);
  let time=null;
  for(let i=1;i<k.length;i++){
    const l=k[i-1],r=k[i];
    if(l.h>=bHeight && r.h<bHeight){
      if(time!=null || r.t-l.t>=.12-1e-9 || r.t<=l.t)return null;
      time=l.t+(r.t-l.t)*(l.h-bHeight)/(l.h-r.h);
    }
  }
  return time!=null && time>pos.T && time<pos.I ? time : null;
}
function exampleTrack(frames){
  const T=median(frames.map(f=>f.points.torso));
  return frames.map(({t,points:p})=>({t,h:(p.hip.y-p.wr.y)/T,x:p.wr.x/T,y:p.wr.y/T}));
}
export function exampleDownswing(frames,pos){
  const k=smooth(exampleTrack(frames));
  const clean=k.some((s,i)=>i && s.t>pos.A && s.t<pos.T && k[i-1].h<.62 && s.h>=.62 && s.t-k[i-1].t<.12-1e-9);
  return findDownswing(frames,pos,clean,.62);
}

/* 공 후보: 톱 앞뒤에는 있고 친 뒤에는 없는, 바닥보다 밝은 작은 점들.
   A,T,F,G = 톱 조금 전·톱·친 뒤 두 장면의 밝기 배열(w×h), d = 공 지름(칸). 후보마다 칸 번호 목록을 돌려준다 */
const BALL = 22;                               // 밝기 0~255에서 이만큼 달라져야 공으로 본다
function findBalls(A, T, F, G, w, h, d) {
  const on = i => T[i] - F[i] > BALL && T[i] - G[i] > BALL && Math.abs(A[i] - T[i]) < BALL;
  const seen = new Uint8Array(w * h), full = d * d * .785;
  const found = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || !on(i)) continue;
    const cells = [i]; seen[i] = 1;
    let l = w, r = 0, t = h, b = 0, gap = 0;
    for (let n = 0; n < cells.length; n++) {
      const c = cells[n], x = c % w, y = (c - x) / w;
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); gap += T[c] - (F[c] + G[c]) / 2;
      for (const q of [x && c - 1, x < w - 1 && c + 1, c - w, c + w]) if (q > 0 && q < w * h && !seen[q] && on(q)) { seen[q] = 1; cells.push(q); }
    }
    const W = r - l + 1, H = b - t + 1;
    if (cells.length < full * .25 || W > d * 1.9 || H > d * 1.9 || W > H * 2.2 || H > W * 2.2 || cells.length < W * H * .45) continue;
    found.push({cells, gap: gap / cells.length});
  }
  return found.sort((a, b) => b.gap - a.gap).slice(0, 12).map(f => f.cells);
}
/* 임팩트: 후보 가운데 딱 한 번 사라지고 다시 나타나지 않는 점이 공이다. 그 점이 있던 마지막 장면의 시각.
   그림자나 발은 서서히 변하거나 왔다 갔다 해서 걸러진다. frames = [{t, a: 밝기 배열}] */
function leaveTime(balls, T, F, frames) {
  for (const cells of balls) {
    const diff = (X, Y) => cells.reduce((s, i) => s + Math.abs(X[i] - Y[i]), 0), full = diff(F, T);
    const gone = frames.map(f => diff(f.a, T) / full), n = gone.findIndex(g => g > .5);
    if (n > 1 && n < frames.length - 2 && gone.slice(0, n).every(g => g < .42) && gone.slice(n + 1).every(g => g > .62)) return frames[n - 1].t;
  }
  return null;
}

/* 찾은 장면이 말이 되는지: 어드레스와 임팩트에서는 손이 내려와 있고 톱·피니시는 올라가 있으며 카메라 거리 급변이 없다 */
function plausible(key) {
  const h = k => { const b = body(key[k].p), w = handPt(key[k]); return (b.hip.y - w.y) / b.torso; };
  const base = Math.max(h('A'), h('I'));
  const lens = ['A', 'T', 'I'].map(k => body(key[k].p).len);
  const finOk = !key.F?.p || h('F') > base + .35;
  return h('A') < HIGH && h('I') < HIGH && h('T') > base + .55 && finOk &&
    Math.max(...lens) / Math.max(1e-3, Math.min(...lens)) < 1.35;
}

/* 정면이면 어깨가 넓게, 후방이면 겹쳐 보인다. */
function findView(p) {
  const b = body(p), w = Math.abs(p[11].x - p[12].x) / b.torso, stance = Math.abs(p[27].x - p[28].x) / b.len;
  return w > .55 && stance > .2 ? 'face' : w < .42 ? 'dtl' : 'slant';
}

/* ───── 교과서 선으로 확인 (TPI 레벨 1 영상 진단선) ─────
   key[단계] = {p, edge:{l,r}}  edge = 골반 높이에서 몸 윤곽의 왼쪽·오른쪽 끝(x)
   값은 어드레스 때 머리~발목 길이를 100으로 본 %. 단일 진단에서 일반 항목은 need 이상, low 항목은 need 미만일 때 표시한다.
   임팩트 머리 높이 2%는 교재의 '2~3cm만 떠도 양성'(약 3cm), 나머지 need는 교과서 수치가 아니라 측정 흔들림을 넘기 위한 여유다.
   tall·knee·flat·arm은 %가 아니라 각도(°)다. 체형마다 정답이 달라서 누가 봐도 벗어난 값만 잡는다.
   soft: 교재 선에서 벗어나기는 했지만 문제라고 부르기엔 작은 값('조금'). bend는 교재의 척추 각도선(자세 상실)이다. */
export const SKEW = 15;
export function handPt(s){
  if(s.points?.wr)return s.points.wr;
  const a=s.p[15],b=s.p[16];
  return Math.min(a.v,b.v)>=.45&&Math.hypot(a.x-b.x,a.y-b.y)<=.35*body(s.p).torso?mid(a,b):a.v>=b.v?a:b;
}
export function plane(frames,A,T,I,ball){
  const point=s=>s.points||body(s.p),a=point(A),foot=ball>0?27:28;
  const ankle=s=>s.points?.ank.x??s.p[foot].x;
  const x=s=>handPt(s).x-ankle(s)+ankle(A);
  const pc=d=>100*d*ball/a.len;
  const good=frames.filter(s=>s.t>=A.t&&s.t<=I.t&&(s.points||usable(s)));
  const torso=median(good.map(s=>point(s).torso));
  const path=good.map(s=>({t:s.t,x:x(s),h:(point(s).hip.y-handPt(s).y)/torso}));
  const back=path.filter(s=>s.t<=T.t),down=path.filter(s=>s.t>=T.t).reverse();
  function crossing(list,h){
    for(let i=1;i<list.length;i++){
      const l=list[i-1],r=list[i];
      if(l.h<h&&r.h>=h&&Math.abs(r.t-l.t)<.12)return l.x+(r.x-l.x)*(h-l.h)/(r.h-l.h);
    }
  }
  // 같은 높이에서 교차한 손 위치를 어드레스 발 기준으로 환산한 좌표.
  const pairs=Array.from({length:7},(_,i)=>{
    const h=.25+i*.05,y=a.hip.y-h*torso;
    return [{x:crossing(back,h),y},{x:crossing(down,h),y}];
  }).filter(pair=>pair.every(p=>Number.isFinite(p.x)));
  const gaps=pairs.map(([b,d])=>pc(d.x-b.x));
  const rawLine=a.sh.x,shiftedLine=rawLine+(ankle(T)-ankle(A));
  return {
    ott:gaps.length>=4?{v:median(gaps),evidence:{pairs,foot,anchor:'front'}}:null,
    depth:{v:pc(x(T)-rawLine),evidence:{rawLine,shiftedLine,now:handPt(T).x,foot,anchor:'front'}}
  };
}
export const RULE_VERSION = 'v2.3-grip';
export const ROLE = Object.freeze({
  sway:'verdict', hang:'verdict', rsa:'verdict',
  tall:'verdict', knee:'verdict', up:'verdict', flat:'verdict', bendT:'verdict',
  deep:'verdict', rise:'verdict', ott:'verdict', depth:'verdict', close:'verdict',
  drift:'reference', level:'reference', arm:'reference',
  bend:'verdict', ee:'verdict', hold:'reference', stand:'guide'
});
export const roleOf = id => ROLE[id];
export const verdictItems = items => items.filter(c => roleOf(c.id)==='verdict');

const CHECKS = {
  face: [
    {id: 'level', at: 'A', name: '어깨 기울기', need: 2, soft: 0},
    {id: 'drift', at: 'B', name: '머리 옆 이동', need: 6, soft: 3},
    {id: 'rsa', at: 'T', name: '상체 기울기', need: 3, soft: 0},
    {id: 'sway', at: 'T', name: '골반이 옆으로 밀림', need: 4, soft: 2},
    {id: 'hang', at: 'I', name: '앞발로 옮겨 가기', need: 3, soft: 0},
    {id: 'arm', at: 'I', name: '앞팔 펴짐', need: 30, soft: 15},
    {id: 'stand', at: 'F', name: '앞발 위에 서기', need: 9, soft: 5}
  ],
  dtl: [
    {id: 'tall', at: 'A', name: '상체 숙임', need: 75, soft: 71},
    {id: 'knee', at: 'A', name: '무릎 굽힘', need: 178, soft: 172},
    {id: 'up', at: 'B', name: '머리 높이', need: 5, soft: 3},
    {id: 'flat', at: 'T', name: '어깨 기울기', need: 75.5, soft: 71.5},
    {id: 'bendT', at: 'T', name: '숙인 각도', need: 10, soft: 8},
    {id: 'deep', at: 'T', name: '엉덩이 자리', need: 6.5, soft: 3.5},
    {id: 'bend', at: 'I', name: '숙인 각도', need: 12, soft: 9},
    {id: 'ee', at: 'I', name: '엉덩이 자리', need: 5.5, soft: 2.5},
    {id: 'rise', at: 'I', name: '머리 높이', need: 2, soft: 1},
    {id: 'hold', at: 'F', name: '균형 잡고 서기', need: 8, soft: 4},
    {id:'ott',at:'I',name:'다운스윙 손 궤도',need:12,soft:7},
    {id:'depth',at:'T',name:'톱 손 깊이',need:0,soft:-8},
    {id: 'close', at: 'A', name: '어드레스 그립 간격', need: 16.5, soft: 18.5, low: true}
  ]
};
const DEG = 180 / Math.PI;
// 귀 중점과 골반 중점을 잇는 선의 전경각. 예시의 축약 좌표에도 같은 식을 쓴다.
export const spineTilt = (b,ball) => 90 - Math.atan2(b.hip.y - b.head.y, (b.head.x - b.hip.x) * ball) * DEG;
const angle = (a, b, c) => { const d = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)) * DEG; return d > 180 ? 360 - d : d; };

/* 돌려주는 값: v = 문제 쪽으로 간 정도, 그리고 화면에 그릴 것.
   line·now = 세로선과 지금 자리(x), level·now = 가로선과 지금 높이(y), pts = 이어 그을 관절 */
function measure(view, key, samples = []) {
  const results=measureRaw(view,key,samples);
  for(const {id,at} of CHECKS[view]){
    const r=results[id];
    if(!r)continue;
    const {pts,now,level,line}=r;
    r.evidence=id==='stand'?{at,foot:r.evidence.foot}:{
      at, ...(view==='face'?{target:results.target}:{}),
      ...(pts?{pts}:{}), ...(now!=null?{now}:{}),
      ...(level!=null?{axis:'y',shiftedLine:level}:{}),
      ...(line!=null?{shiftedLine:line}:{}), ...r.evidence
    };
  }
  return results;
}
// 한 장면의 관절 위치가 튀면 값 전체가 튄다. 앞뒤 reach장면까지의 중앙값을 쓴다.
// 움직이는 구간은 앞뒤가 모두 있을 때만 중앙값이 제자리를 지킨다.
export function steady(frames,key,reach=1){
  const i=frames.findIndex(f=>f.t===key?.t);
  if(i<0||!key.p)return key;
  const near=n=>frames.slice(Math.max(0,i-n),i+n+1).filter(f=>f.p&&Math.abs(f.t-key.t)<=n*.055);
  const mid3=(list,pick)=>median(list.map(pick)),win=near(reach);
  const edges=[reach,reach+1].map(n=>near(n).map(f=>f.edge).filter(Boolean)).find(e=>e.length>reach);
  const edge=edges?{l:mid3(edges,e=>e.l),r:mid3(edges,e=>e.r)}:key.edge;
  if(win.length<2*reach+1)return {...key,edge};
  return {...key,edge,p:key.p.map((_,j)=>({x:mid3(win,f=>f.p[j].x),y:mid3(win,f=>f.p[j].y),v:mid3(win,f=>f.p[j].v)}))};
}
// 후방 어드레스의 그립 높이에서 허벅지 중심선까지의 수평 간격.
function addressGap(A,a,ball,pc){
  if(!(Math.max(A.p[25].v,A.p[26].v)>=.35))return null;
  const wr=handPt(A),fpts=[17,18,19,20].map(i=>A.p[i]).filter(p=>p?.v>=.35);
  const avg=k=>fpts.reduce((s,p)=>s+p[k],0)/fpts.length;
  const grip=fpts.length?{x:wr.x*.45+avg('x')*.55,y:wr.y*.45+avg('y')*.55}:wr;
  const kneeMid=mid(A.p[25],A.p[26]);
  const tFrac=(grip.y-a.hip.y)/Math.max(1e-4,kneeMid.y-a.hip.y);
  const thighX=a.hip.x+tFrac*(kneeMid.x-a.hip.x);
  return {v:pc((grip.x-thighX)*ball),pts:[{x:thighX,y:grip.y},grip],evidence:{baseline:[a.hip,kneeMid]}};
}

function measureRaw(view, key, samples) {
  const {A, B = {}, T, I, F = {}} = key, a = body(A.p), t = body(T.p), i = body(I.p), L = a.len, pc = v => v / L * 100;
  // 손에 들고 찍으면 화면이 움직인다. 그 구간에 땅에 붙어 있는 발목을 기준으로 어드레스 선을 옮긴다.
  // 발목 위치도 몇 % 흔들려서, 옮긴 선과 원래 선 두 가지로 봐도 나왔을 때만 인정한다(더 작은 값을 쓴다)
  const shift = (k, foot) => ({x: k.p[foot].x - A.p[foot].x, y: k.p[foot].y - A.p[foot].y});
  // 치마·수건·그림자가 윤곽을 흐린다. 골반 관절도 같은 쪽으로 움직였을 때만 윤곽 값을 믿는다
  const agree = (gap, hip) => pc(hip) > .5 ? gap : Math.min(gap, hip);
  if (view === 'dtl') {
    const ball = a.wr.x >= a.hip.x ? 1 : -1, rear = e => ball > 0 ? e.l : e.r;   // 공은 손이 있는 쪽
    // 공이 오른쪽에 보이면 오른손잡이: 앞다리 = 왼쪽
    const front = ball > 0 ? 27 : 28, trail = ball > 0 ? [24, 26, 28] : [23, 25, 27], [lead, back] = ball > 0 ? [11, 12] : [12, 11];
    // 두 발이 타깃 라인 방향으로 겹쳐 보이지 않으면 카메라가 틀어진 것. 그때는 골반이 돌기만 해도 앞으로 나온 것처럼 보인다
    const square = pc(Math.abs(A.p[27].x - A.p[28].x)) <= SKEW;
    const agreeEE = (gap, hip) => pc(hip) > .5 ? Math.min(gap, hip + .02 * L) : Math.min(gap, hip);
    const seat = k => {
      if (!square || !A.edge || !k.edge) return null;
      const m = shift(k, front), line = rear(A.edge) + m.x, now = rear(k.edge);
      const gap=Math.min((now-line)*ball,(now-rear(A.edge))*ball);
      const hip=(body(k.p).hip.x-a.hip.x-Math.max(0,m.x*ball)*ball)*ball;
      const used=agreeEE(gap,hip);
      return {v:pc(used),line,now,evidence:{rawLine:rear(A.edge),foot:front,anchor:'front',limitedByHip:used<gap}};
    };
    const head = k => { if (!k.p) return null; const m = shift(k, front), y = body(k.p).head.y; return {v: pc(Math.min(a.head.y + m.y, a.head.y) - y), level: a.head.y + m.y, now: y, evidence:{rawLine:a.head.y,foot:front,anchor:"front"}}; };
    const tilt = b => spineTilt(b,ball);
    const upright = k => { const b = body(k.p); return {v: tilt(a) - tilt(b), pts: [b.head, b.hip], evidence:{baseline:[a.head,a.hip]}}; };
    const leg = trail.map(n => A.p[n]);
    const after = F.p ? samples.filter(s => usable(s) && s.t >= F.t && s.t <= F.t + .6).map(s => s.p[23].x + s.p[24].x - 2 * s.p[front].x) : [];
    // 윤곽이나 발 정렬 때문에 직접 잴 수 없을 때 골반 관절에서 얻는 추정 재료.
    // 톱에서는 골반이 돌아 관절이 윤곽보다 평균 2.8%p 앞에 보인다(프로·회원 12스윙, 보정 뒤 대부분 허용 차이 3 안).
    const hipShift = k => pc((body(k.p).hip.x-k.p[front].x-a.hip.x+A.p[front].x)*ball);
    return {
      guess: {deep: hipShift(T)-2.8, ee: hipShift(I), close: addressGap(A,a,ball,pc)?.v},
      ...plane(samples,A,T,I,ball),
      close: square?addressGap(A,a,ball,pc):null,
      tall: {v: 90 - Math.atan2((a.sh.x - a.hip.x) * ball, a.hip.y - a.sh.y) * DEG, pts: [a.sh, a.hip]},
      knee: {v: angle(...leg), pts: leg},
      up: head(B),
      flat: {v: 90 - Math.atan2(T.p[lead].y - T.p[back].y, Math.abs(T.p[lead].x - T.p[back].x)) * DEG, pts: [T.p[back], T.p[lead]]},
      bendT: upright(T), bend: upright(I),
      deep: seat(T), ee: seat(I), rise: head(I),
      // 피니시 뒤 0.4초도 찍히지 않았으면 균형은 말하지 않는다
      hold: after.length > 4 && samples.some(s => usable(s) && s.t >= F.t + .4 && s.t <= F.t + .61) ? {v: pc((Math.max(...after) - Math.min(...after)) / 2), pts: [mid(F.p[23], F.p[24]), F.p[front]],evidence:{foot:front,anchor:'front'}} : null
    };
  }
  const target = t.wr.x < a.wr.x ? 1 : -1, trail = e => target > 0 ? e.l : e.r, lead = e => target > 0 ? e.r : e.l;
  const footAt = (p, dir) => p[27].x * dir > p[28].x * dir ? 27 : 28, front = footAt(A.p, target), rearFoot = footAt(A.p, -target);
  const [sh, el, wr, other] = target > 0 ? [11, 13, 15, 12] : [12, 14, 16, 11];   // 앞쪽(타깃 쪽) 팔
  const mt = shift(T, rearFoot), mi = shift(I, front), foot = I.p[front].x, line = A.edge && trail(A.edge) + mt.x;
  const b = B.p && body(B.p), mb = B.p && shift(B, rearFoot), f = F.p && body(F.p);
  const swayGap=A.edge&&T.edge?Math.min((line-trail(T.edge))*target,(trail(A.edge)-trail(T.edge))*target):null;
  const swayUsed=agree(swayGap,(a.hip.x-t.hip.x)*target+Math.min(0,mt.x*target));
  const hangGap=I.edge?pc((foot-lead(I.edge))*target):null;
  const hangLimit=pc(Math.min((a.hip.x+mi.x-i.hip.x)*target,(a.hip.x-i.hip.x)*target))+3;
  return {
    target,
    // 카메라가 조금 돌아 어드레스 머리가 앞에 보이면 그만큼을 빼고 톱에서 더 움직인 양만 본다
    guess: {rsa: pc((t.head.x-t.hip.x-a.head.x+a.hip.x)*target)},
    // 오른손이 아래에 있어서 앞쪽 어깨가 조금 높은 게 자연스럽다
    level: {v: pc(A.p[sh].y - A.p[other].y), pts: [A.p[other], A.p[sh]]},
    drift: b ? {v: pc(Math.min((a.head.x - b.head.x) * target, (a.head.x + mb.x - b.head.x) * target)), line: a.head.x + mb.x, now: b.head.x, high: true, evidence:{rawLine:a.head.x,foot:rearFoot,anchor:'rear'}} : null,
    // 어드레스부터 머리가 타깃 쪽이면 카메라가 정면이 아닐 수 있어서 판단하지 않는다
    rsa: pc((a.head.x - a.hip.x) * target) > 3 ? null : {v: pc((t.head.x - t.hip.x) * target), line: t.hip.x, now: t.head.x, high: true, pts:[t.head,t.hip]},
    sway: swayGap==null?null:{v:pc(swayUsed),line,now:trail(T.edge),
      evidence:{foot:rearFoot,anchor:'rear',rawLine:trail(A.edge),limitedByHip:swayUsed<swayGap}},
    // 앞쪽 엉덩이가 앞발 선에 못 미치고, 골반도 어드레스보다 앞으로 가지 않았을 때만 뒤에 남은 것으로 본다
    hang: hangGap==null?null:{v:Math.min(hangGap,hangLimit),line:foot,now:lead(I.edge),
      evidence:{foot:front,anchor:'front',rawLine:A.p[front].x,limitedByHip:hangLimit<hangGap}},
    arm: {v: 180 - angle(I.p[sh], I.p[el], I.p[wr]), pts: [I.p[sh], I.p[el], I.p[wr]]},
    stand: f ? {v: pc((F.p[front].x - f.hip.x) * target), evidence:{foot:front}} : null
  };
}

/* 같은 장면을 따로 두 번 읽은 값이 어긋나면 몸을 잘못 짚은 것이다(어두워서 팔이 묻힌 영상 등).
   잘 읽은 영상은 상체 기울기 7도, 자리 5% 안에서 맞았다 */
const TWICE = {tilt: 8, gap: .06, near: .05};
function sameTwice(k, samples) {
  const s = samples.filter(usable).reduce((m, x) => m && Math.abs(m.t - k.t) <= Math.abs(x.t - k.t) ? m : x, null);
  if (!k.p || !s || !(Math.abs(s.t - k.t) < TWICE.near)) return true;   // 견줄 장면이 없으면 판단하지 않는다
  const a = body(k.p), b = body(s.p), lean = q => Math.atan2(q.sh.x - q.hip.x, q.hip.y - q.sh.y) * DEG;
  return Math.abs(lean(a) - lean(b)) < TWICE.tilt && ['sh', 'hip', 'head'].every(n => Math.hypot(a[n].x - b[n].x, a[n].y - b[n].y) < TWICE.gap * a.len);
}

function diagnose(view, key, samples = []) {
  const read = measure(view, key, samples), sure = Object.fromEntries(Object.keys(key).map(k => [k, sameTwice(key[k], samples)]));
  const m = Object.fromEntries(CHECKS[view].filter(c => sure.A && sure[c.at]).map(c => [c.id, read[c.id]]));   // 어드레스가 기준이라 A가 틀리면 모두 모른다
  return CHECKS[view].map(c => {
    const item=m[c.id]||{v:null}, v=item.v;
    const found=v!=null&&(c.low?v<c.need:v>=c.need);
    const some=v!=null&&!found&&(c.low?v<=c.soft:v>=c.soft);
    return {...c,...item,doubt:!(sure.A&&sure[c.at]),found,some};
  });
}

// 후방 bend·bendT·ee·flat·ott는 40편의 원본과 반전 절대차 p90을 올림(° 또는 %p).
// 임상 기준이 아닌 이 앱의 판독 여유다. 근거와 제외 사례는 tests/tpi_calib_report.md 참조.
// close는 고유 프로 39편 전체(39쌍)의 Δ p90 1.89%p를 올림. tests/grip_calib_report.md 참조.
const ERR = {close:2,ott:5,depth:4,deep: 3, ee: 3, hold: null, sway: 1, hang: 1, tall: 2, knee: 5, up: 2, flat: 4, bendT: 2, bend: 3, rise: 3, level: 2, drift: 3, rsa: 1, arm: 6, stand: 3};

/* 찍기 전 안내. p = 화면 높이를 1로 본 좌표, aspect = 화면 너비/높이. ok일 때만 "거리 맞음" */
function frameTip(p, aspect) {
  if (!p || !usable({p})) return {ok: false, text: '화면 안에 서기'};
  const b = body(p), xs = [11, 12, 15, 16, 23, 24, 27, 28].map(i => p[i].x), feet = Math.min(p[27].v, p[28].v) >= .5;
  if (!feet || b.ank.y + .05 * b.len > .98 || b.head.y - .12 * b.len < .03) return {ok: false, text: '조금 뒤로'};
  if (b.len < .35) return {ok: false, text: '조금 가까이'};
  if (Math.min(...xs) < .04 * aspect || Math.max(...xs) > .96 * aspect) return {ok: false, text: '가운데로'};
  return findView(p) === 'slant' ? {ok: false, text: '정면이나 후방으로'} : {ok: true, text: '거리 맞음'};
}

export {body, ERR, CHECKS, frameTip, usable, track, findSwing, findPositions, findBalls, leaveTime, plausible, findView, measure, diagnose, median, mid};
export function cleanPath(path,torso){
  const filter=(list,fn)=>list.map((p,i)=>i&&i<list.length-1?fn(list[i-1],p,list[i+1]):p);
  // 한 번 튄 점은 양옆 점의 평균도 흐트러뜨리므로 가장 큰 점프부터 고른다.
  const jumps=path.map((p,i)=>{
    if(!i||i===path.length-1)return 0;
    const m=mid(path[i-1],path[i+1]);
    return Math.hypot(p.x-m.x,p.y-m.y);
  });
  const fixed=path.map((p,i)=>jumps[i]>.22*torso&&jumps[i]>jumps[i-1]&&jumps[i]>=jumps[i+1]?
    mid(path[i-1],path[i+1]):p);
  const med=filter(fixed,(a,p,b)=>({x:median([a.x,p.x,b.x]),y:median([a.y,p.y,b.y])}));
  const result=[],smooth=filter(med,(a,p,b)=>mid(p,mid(a,b)));
  smooth.forEach((p,i)=>{
    const q=result.at(-1);
    if(!q||i===smooth.length-1||Math.hypot(p.x-q.x,p.y-q.y)>=2.5)result.push(p);
  });
  return result;
}

// 네 모서리의 평균 절대 밝기 차이를 사용한다. 어깨 각도는 기기 수평의 근거가 아니다.
export function createCameraGuard(){
  let previous;
  const recent=[];
  return (p,aspect,patch)=>{
    let motion=typeof patch==='number'?patch:0;
    if(patch?.length){
      if(previous?.length===patch.length){
        for(let i=0;i<patch.length;i++)motion+=Math.abs(previous[i]-patch[i]);
        motion/=patch.length;
      }
      previous=patch.slice();
    }
    const tip=frameTip(p,aspect),shaky=motion>14;
    recent.push({view:tip.ok&&!shaky?findView(p):null,shaky});
    if(recent.length>5)recent.shift();
    for(const view of ['face','dtl']){
      if(recent.filter(r=>r.view===view).length>=3)
        return {ok:true,view,text:view==='face'?'정면 준비됨 · 시작하세요':'후방 준비됨 · 시작하세요'};
    }
    const moving=shaky||recent.filter(r=>r.shaky).length>=3;
    return {ok:false,view:null,text:moving?'카메라를 고정하세요':tip.ok?'구도 확인 중':tip.text};
  };
}
