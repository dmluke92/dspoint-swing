export const C=await fetch(new URL('../content/copy.json',import.meta.url)).then(r=>r.json());
export const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
export const T=p=>p.split('.').reduce((o,k)=>o[k],C);
export const fill=(s,v)=>s.replace(/\{(\w+)\}/g,(m,k)=>v[k]??m);
export const ic=n=>`<svg class="i" aria-hidden="true"><use href="#${n}"/></svg>`;
export const sig=(s,t)=>`<span class="sig ${s}"><svg aria-hidden="true"><use href="#s-${s}"/></svg>${t??C.states[s].label}</span>`;
export const CSS=getComputedStyle(document.documentElement),col=n=>CSS.getPropertyValue('--'+n).trim();

export const S={concern:'all',club:'iron_wedge',place:null,ratio:'story',photo:false,i:0,speed:.25,playing:false,on:{guide:true,path:true,ghost:false,compare:false}};
export const concern=()=>C.concerns.find(c=>c.id===S.concern);
// 기존 기록은 일지 필터와 템포 비교에서만 묶는다.
export const clubGroup=id=>id==='iron'||id==='wedge'?'iron_wedge':id;
export const club=()=>C.clubs.find(c=>c.id===S.club);
export const val=(id,n)=>Number.isFinite(n)?Number(n.toFixed(1))+C.items[id].unit:'—';
// 다른 측정으로 채운 값은 어디에 나오든 추정이라고 밝힌다.
export const shown=i=>(i.est?'추정 ':'')+val(i.id,i.v);
export const ratio=t=>t?(t.back/t.down).toFixed(1):'—';
// 두 읽기가 모두 기준을 넘은 경계만 동작 이름으로 단정하고, 갈리거나 추정한 값은 '확인'으로 남긴다.
export const clear=i=>i.state==='borderline'&&!i.disagree&&!i.est&&i.error!=null&&(i.low?i.v<=i.soft:i.v>=i.soft);
export const title=()=>S.coverage?.partial?`핵심 판정 ${S.coverage.total}개 중 ${S.coverage.measured}개만 확인됨`:S.first.state==='flag'||clear(S.first)?C.items[S.first.id].title:S.first.state==='borderline'?C.items[S.first.id].edge_title:S.first.state==='stable'?(S.clip.demo?C.states.stable.headline_none:C.items[S.first.id].name):C.states.unread.label;
export const tone={stable:'ok',borderline:'edge',flag:'flag',unread:'none'};
let tt;export function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),3200)}
export const radios=(name,list,cur,lab)=>list.map(o=>`<label class="pick"><input type="radio" name="${name}" value="${o.id}" ${o.id===cur?'checked':''}><span>${o[lab]}</span></label>`).join('');
