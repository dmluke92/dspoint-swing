import {S,C,$,club,fill,col,ratio,title,val,tone,toast} from '../player/common.mjs';
import {pane} from '../player/player.mjs';
import {ensureFrame,peekFrame,objectUrl,revokeUrl} from '../player/cache.mjs';

let renderId=0;
const downloads=new Set();
function lock(value){$('#save').disabled=$('#share').disabled=value}
export function cancelCard(){
  renderId++;lock(true);
  for(const url of downloads)revokeUrl(url);
  downloads.clear();
  const modal=$('#cardModal');
  if(modal.open)modal.close();
  modal.querySelector('img')?.removeAttribute?.('src');
}
export async function drawCard(){
  const id=++renderId,photo=S.photo,sequence=S.ratio==='sequence';
  lock(true);
  try{
    await render(id,photo,sequence);
    if(id===renderId&&S.clip&&!S.clip.released)lock(sequence&&!photo);
  }catch{
    if(id===renderId){
      $('#card').width=$('#card').width;
      toast('카드를 만들지 못했습니다. 장면을 다시 선택하세요.');
    }
  }
}
async function render(id,photo,sequence){
  const s=C.share_card,f=s[S.ratio],[W,H]=f.size,c=$('#card'),x=c.getContext('2d',{willReadFrequently:true}),d=S.clip,first=S.first,story=S.ratio==='story',by=story?1050:770,M=64;
  c.width=W;c.height=H;c.style.width=(story?232:290)+'px';c.style.aspectRatio=W+'/'+H;
  const F=(z,w=800)=>x.font=`${w} ${z}px "Pretendard Variable",Pretendard,sans-serif`,txt=(t,X,Y,cl=col('ink'))=>{x.fillStyle=cl;x.fillText(t,X,Y)},sc=W/560,oy=story?0:-250;
  x.fillStyle=col('bg');x.fillRect(0,0,W,H);
  const current=()=>id===renderId&&S.clip===d&&!d.released&&photo===S.photo;
  if(sequence){
    const keys=[...'ABTDIF'].filter(k=>d.keys[k]!=null);
    F(38);txt(s.brand,40,60);
    x.textAlign='right';txt(keys.length+'장면 시퀀스',W-40,60,col('lime'));
    x.textAlign='left';F(28,600);
    txt([club().label,C.views[d.view],d.tempo?fill(s.tempo_line,{ratio:ratio(d.tempo)}):'템포 측정 제외'].join('  ·  '),40,108,col('soft'));
    for(let n=0;n<6;n++){
      const X=32+n%2*516,Y=142+Math.floor(n/2)*398;
      x.fillStyle='#070a0d';x.fillRect(X,Y,500,382);
      const k=keys[n];
      if(!k){x.strokeStyle=col('line');x.lineWidth=1;x.strokeRect(X+.5,Y+.5,499,381);continue}
      if(photo){
        const image=await ensureFrame(d,d.keys[k]);
        if(!current())return;
        if(!image)throw Error();
        pane(x,d,d.keys[k],X+99,.54,{image,oy:Y+2,photo:true,manual:[]});
      }
      x.strokeStyle=col('line');x.lineWidth=1;x.strokeRect(X+.5,Y+.5,499,381);
      x.fillStyle='#070a0de0';x.fillRect(X+10,Y+10,160,48);
      F(26);txt(C.player.positions[k],X+24,Y+44);
    }
    if(!photo){
      x.fillStyle=col('bg');x.fillRect(0,668,W,106);
      x.fillStyle=col('ink');F(30);x.textAlign='center';
      x.fillText(`사진 포함(얼굴 노출)을 켜면 ${keys.length}컷 시퀀스를 저장할 수 있습니다`,W/2,733,W-60);
    }
    return;
  }
  const {partial,measured,total,unread}=S.coverage;
  const sk=col(partial?'none':tone[first.state]);
  const index=d.keys[first.state==='flag'?first.at:'I'];
  const image=photo?(peekFrame(d,index)??await ensureFrame(d,index)):null;
  if(!current())return;
  if(photo&&!image)throw Error();
  pane(x,d,index,0,sc,{image,photo,guide:true,path:true,oy,manual:[]});
  let g=x.createLinearGradient(0,by-260,0,by+60);g.addColorStop(0,'#0a0e1200');g.addColorStop(1,'#0a0e12');x.fillStyle=g;x.fillRect(0,by-260,W,320);x.fillStyle=col('bg');x.fillRect(0,by+60,W,H);
  g=x.createLinearGradient(0,0,0,story?420:230);g.addColorStop(0,'#0a0e12e6');g.addColorStop(1,'#0a0e1200');x.fillStyle=g;x.fillRect(0,0,W,story?420:230);
  x.textBaseline='alphabetic';F(42);txt(s.brand,M,story?300:112);F(27,600);txt(s.byline,M,story?342:154,col('soft'));
  if(d.demo)txt('프로 예시 · 드라이버',M,story?384:196);
  /* 숫자 판 + 제목 판 */
  const h=200,tw=300,cut=40;x.fillStyle=col('s2');x.fillRect(0,by,W,h);
  x.fillStyle=sk;x.beginPath();x.moveTo(0,by);x.lineTo(M+tw,by);x.lineTo(M+tw-cut,by+h);x.lineTo(0,by+h);x.fill();
  if(!partial&&first.state==='stable'){x.strokeStyle='#14100a';x.lineWidth=16;x.lineCap=x.lineJoin='round';x.beginPath();x.moveTo(M+40,by+106);x.lineTo(M+86,by+150);x.lineTo(M+176,by+56);x.stroke()}
  else{const value=partial?`${measured}/${total}`:val(first.id,first.v);F(136);F(Math.min(136,Math.floor(264/x.measureText(value).width*136)));txt(value,M,by+138,'#14100a')}
  const TX=M+tw+30;F(52);const words=title().split(' ');let l1='';while(words.length&&x.measureText((l1+' '+words[0]).trim()).width<W-TX-M)l1=(l1+' '+words.shift()).trim();
  const l2=words.join(' ');txt(l1,TX,by+(l2?72:92));if(l2)txt(l2,TX,by+132);F(30,700);txt(partial?`핵심 판정 부분 확인 · 제외 ${unread}개`:first.state==='stable'?'핵심 판정 안정 · 참고 별도':C.states[first.state].label+(first.est?' · 추정':'')+' · '+C.items[first.id].name,TX,by+(l2?178:146),sk);
  /* 템포 */
  const ty=by+272,bw=W-M*2; if(d.tempo){const {back,down}=d.tempo,bk=bw*back/(back+down);F(44);txt(fill(s.tempo_line,{ratio:ratio(d.tempo)}),M,ty);
  F(28,600);x.textAlign='right';txt(`백스윙 ${back.toFixed(2)}초, 다운스윙 ${down.toFixed(2)}초`,W-M,ty,col('soft'));x.textAlign='left';
  x.fillStyle=col('sky');x.fillRect(M,ty+22,bk,36);x.fillStyle=col('lime');x.beginPath();x.moveTo(M+bk+4,ty+22);x.lineTo(W-M,ty+22);x.lineTo(W-M,ty+58);x.lineTo(M+bk-6,ty+58);x.fill();
  }else{F(36);txt('템포 측정 제외',M,ty)}
  /* 4개 축 */
  S.axes.forEach((a,i)=>{const X=M+i*bw/4,cc=col({flag:'flag',borderline:'edge',stable:'ok',unread:'none'}[a.s]);F(32,700);txt(a.label,X,ty+128);
    x.save();x.translate(X,ty+146);x.scale(2,2);x.fillStyle=x.strokeStyle=cc;x.lineWidth=2;x.beginPath();
    if(a.s==='flag')x.fillRect(1,1,10,10);else if(a.s==='borderline'){x.moveTo(6,.5);x.lineTo(11.5,6);x.lineTo(6,11.5);x.lineTo(.5,6);x.fill()}else if(a.s==='stable'){x.arc(6,6,4.2,0,7);x.stroke()}else{x.moveTo(1.5,6);x.lineTo(10.5,6);x.stroke()}x.restore();
    const mixed=a.unread&&a.measured;
    const label=a.note||(!mixed?C.states[a.s].label:a.s==='stable'?`${a.measured}/${a.total} 안정`:`${C.states[a.s].short} ${a.count} · 제외 ${a.unread}`);
    F(27,700);F(Math.min(27,27*195/x.measureText(label).width),700);txt(label,X+34,ty+168,cc)});
  F(26,700);txt(s.invite,M,ty+237);
  F(24,600);txt(s.footnote,M,ty+204,col('soft'));x.textAlign='right';txt(s.site,W-M,ty+204,col('soft'));x.textAlign='left';
}
export function drawRatio(){$('#ratio').innerHTML=['story','feed','sequence'].map(r=>`<button type="button" data-r="${r}" aria-pressed="${r===S.ratio}">${C.share_card[r].label} ${C.share_card[r].ratio}</button>`).join('')}
$('#ratio').onclick=e=>{const r=e.target.dataset.r;if(r){S.ratio=r;drawRatio();drawCard();$(`#ratio [data-r=${r}]`).focus()}};
$('#photo').onchange=e=>{S.photo=e.target.checked;drawCard()};
const png=()=>new Promise(r=>$('#card').toBlob(r,'image/png'));
async function save(){
  const id=renderId;
  if($('#save').disabled)return;
  if(/KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(/i.test(navigator.userAgent)){
    const modal=$('#cardModal'),img=modal.querySelector('img');
    img.src=$('#card').toDataURL('image/png');
    modal.onclose=()=>img.removeAttribute('src');
    modal.showModal();return;
  }
  const b=await png();
  if(id!==renderId||!b)return;
  const a=document.createElement('a'),url=objectUrl(b);downloads.add(url);a.href=url;a.download=`swinglab_${S.ratio}.png`;a.click();setTimeout(()=>{revokeUrl(url);downloads.delete(url)},4000);toast(C.share_card.saved)}
$('#save').onclick=save;
$('#share').onclick=async()=>{
  const id=renderId,b=await png();
  if(!b||id!==renderId||$('#share').disabled)return;
  const f=new File([b],'swinglab.png',{type:'image/png'});if(!navigator.canShare?.({files:[f]}))return save();try{await navigator.share({files:[f]})}catch(e){if(id===renderId&&e.name!=='AbortError')save()}};
$('#dockShare').onclick=()=>{$('#shareBox').open=true;$('#secShare').scrollIntoView()};

