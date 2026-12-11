// ---------- parts menu (+)
function menu(){const q=$('q').value.toLowerCase();$('pl').innerHTML=CAT.filter(c=>partOk(c[0])&&(c[1]+c[2]).toLowerCase().includes(q)).map(c=>`<button data-add="${c[0]}">${c[1]}<span>${c[2]}</span></button>`).join('')||'<div style="padding:6px;color:var(--mu)">No parts found</div>';$('pl').scrollTop=0;pScroll()}
// the list scrolls inside the menu (wheel, touch, scrollbar); the arrow buttons show only when there is more than fits, and scroll a page per click or keep going while held
function pScroll(){const l=$('pl'),more=l.scrollHeight>l.clientHeight+1;$('pup').hidden=$('pdn').hidden=!more;$('pup').disabled=l.scrollTop<=0;$('pdn').disabled=l.scrollTop+l.clientHeight>=l.scrollHeight-1}
$('pl').addEventListener('scroll',pScroll);addEventListener('resize',()=>{if($('pmenu').classList.contains('on')){pPlace();pScroll()}});
for(const [id,dir] of [['pup',-1],['pdn',1]]){const b=$(id);let t=null;const stop=()=>{clearTimeout(t);clearInterval(t);t=null};
 const step=n=>{const l=$('pl');l.scrollTop+=dir*n;pScroll()};
 b.addEventListener('pointerdown',e=>{if(b.disabled)return;e.preventDefault();step(Math.max(40,$('pl').clientHeight-40));stop();let v=30;t=setTimeout(()=>{t=setInterval(()=>{step(v);v=Math.min(90,v+4);if(b.disabled)stop()},40)},350)});
 b.addEventListener('pointerup',stop);b.addEventListener('pointerleave',stop);b.addEventListener('pointercancel',stop);
 b.addEventListener('keydown',e=>{if(e.key=='Enter'||e.key==' '){e.preventDefault();step(Math.max(40,$('pl').clientHeight-40))}})}
// place the menu above the + button: inside the circuit area when it has room, otherwise over the bar above it (a short circuit area under a tall bottom panel)
function pPlace(){const m=$('pmenu');if(!m.classList.contains('on'))return;const p=$('plus').getBoundingClientRect(),w=$('cwrap').getBoundingClientRect();
 m.style.right=Math.max(8,innerWidth-p.right)+'px';let room=p.top-w.top-16;if(room<300)room=Math.max(room,Math.min(p.top-16,420));
 if(room>=150){m.style.top='auto';m.style.bottom=(innerHeight-p.top+8)+'px';m.style.maxHeight=room+'px'}else{m.style.bottom='auto';m.style.top='8px';m.style.maxHeight=Math.max(150,innerHeight-16)+'px'}}
$('plus').onclick=e=>{e.stopPropagation();if(locked())return;$('pmenu').classList.toggle('on');pPlace();$('q').value='';menu();$('q').focus()};
addEventListener('keydown',e=>{if(e.key=='Escape'&&$('pmenu').classList.contains('on'))$('pmenu').classList.remove('on')});
$('pmenu').addEventListener('click',e=>e.stopPropagation());$('q').addEventListener('input',menu);addEventListener('click',()=>$('pmenu').classList.remove('on'));
$('pl').addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(!b||locked())return;const ty=b.dataset.add,id=ty+(++cnt);const pp=BRD.addPos?BRD.addPos(ty,cnt):DEVPOS[ty]||[380+(cnt%2)*40,80+(cnt%5)*80];parts.push({id,type:ty,x:pp[0],y:pp[1],rot:0,val:2048,pos:0,kdown:[],attrs:defAttrs(ty)});sel={k:'p',id};$('pmenu').classList.remove('on');draw();if(ty=='dso'||ty=='cro')setDock('scope')});
