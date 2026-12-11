// ---------- inspector
function bar(){const key=JSON.stringify(sel)+parts.length+wires.length+(sel&&sel.k=='w'&&wires[sel.i]?wires[sel.i][2]+!!wires[sel.i].pts:'')+locked()+(pend||'')+pendN.length;if(key==barKey)return;barKey=key;let h='';const dis=locked()?' disabled':'';
 if(pend&&!locked()){const n=pendN.length;h=`<b>new wire</b><span>from ${pend}${n?' · '+n+' bend'+(n>1?'s':''):''}</span><button data-act="wundo"${n?'':' disabled'}>Undo bend</button><button data-act="wcancel">Cancel</button><span>tap empty spots to bend it, tap the target pin to finish</span>`}
 else if(sel&&sel.k=='p'&&part(sel.id)){const t=part(sel.id),a=t.attrs||(t.attrs={});h=`<b>${t.id}</b><span>${D[t.type].t}</span>`;
  if(t.type=='led')h+=`<select data-a="color"${dis}>${Object.keys(LC).map(c=>`<option${a.color==c?' selected':''}>${c}</option>`).join('')}</select>`;
  if(t.type=='res')h+=`<input type="number" min="1" data-a="value" value="${a.value||220}" style="width:80px"${dis}> Ω`;
  if(t.type=='btn')h+=`<select data-a="color"${dis}>${['green','red','blue','yellow','white','black'].map(c=>`<option${a.color==c?' selected':''}>${c}</option>`).join('')}</select>`;
  const selOpt=(k,arr)=>`<select data-a="${k}"${dis}>${arr.map(c=>`<option${a[k]==c?' selected':''}>${c}</option>`).join('')}</select>`;
  if(t.type=='seg7'||t.type=='seg4')h+=`<span>common</span>${selOpt('common',['cathode','anode'])}<span>colour</span>${selOpt('color',Object.keys(SEGC))}`;
  if(t.type=='rgb')h+=`<span>common</span>${selOpt('common',['cathode','anode'])}`;
  if(t.type=='bar')h+=`<span>colour</span>${selOpt('color',Object.keys(SEGC))}`;
  if(t.type=='buzz')h+=`<span>sound</span>${selOpt('sound',['on','off'])}`;
  if(t.type=='servo')h+=`<span>pulse µs</span><input type="number" data-a="min" value="${a.min||1000}" style="width:70px"${dis}> to <input type="number" data-a="max" value="${a.max||2000}" style="width:70px"${dis}><span>0° to 180°; needs V+ and GND wired</span>`;
  if(t.type=='lcd')h+=`<span>wire VSS→GND, VDD→5V, RW→GND, then RS, E and D4–D7 (or D0–D7)</span>`;
  if(I2CD[t.type]&&I2CD[t.type].ins){const sp=I2CD[t.type];h+=sp.ins(t,a,dis,selOpt);if(sp.pull)h+=`<span>on-board pull-ups</span>${selOpt('pullups',['on','off'])}`}
  if(t.type=='kp')h+=`<span>click keys, or type 0-9 * # A-D while running</span>`;
  if(t.type=='sw')h+=`<span>click the switch (works while running)</span>`;
  if(t.type=='la')h+=`<span>Wire D0–D7 to any pin or net; they appear in the Logic Analyzer tab. Without this part, active pins are shown automatically.</span>`;
  if(t.type=='pot')h+=`<input type="range" min="0" max="4095" value="${t.val??2048}" data-v="1" title="Turn the knob (works while running)">`;
  h+=`<button data-act="rot"${dis}>Rotate (R)</button><button data-act="del"${dis}>Delete</button>`}
 else if(sel&&sel.k=='w'&&wires[sel.i]){h=`<b>wire</b>`+Object.keys(COL).map(c=>`<button class="sw" data-wc="${c}" title="${c}" style="background:${COL[c]}"${dis}></button>`).join('')+`${wires[sel.i].pts?`<button data-act="autor"${dis}>Auto route</button>`:''}<button data-act="del"${dis}>Delete</button><span>drag a segment sideways to move it · double-click deletes</span>`}
 else h=locked()?'The circuit is locked while the simulation runs. You can still press buttons and turn potentiometers.':'Select a part or wire to edit it · + adds parts · Delete removes · R rotates';$('insp').innerHTML=h}
function delSel(){if(locked()||!sel)return;if(sel.k=='w')wires.splice(sel.i,1);else{const id=sel.id;parts=parts.filter(t=>t.id!=id);wires=wires.filter(w=>!w[0].startsWith(id+':')&&!w[1].startsWith(id+':'))}sel=null;draw()}
function rotSel(){if(locked()||!sel||sel.k!='p')return;const t=part(sel.id),r0=t.rot||0,b0=wBadSet();t.rot=(r0+1)%4;if(wNewBad(b0)){t.rot=r0;wFlash('Not rotated: its wires would lie on top of other wires')}draw()}
$('insp').addEventListener('click',e=>{const g=e.target;if(g.dataset.act=='del')delSel();if(g.dataset.act=='rot')rotSel();if(g.dataset.act=='wundo')wUndoBend();if(g.dataset.act=='wcancel')wCancel();if(g.dataset.act=='autor'&&sel&&sel.k=='w'&&!locked())wAutoRoute(wires[sel.i]);if(g.dataset.act=='eeclear'&&!locked()){const q=sel&&sel.k=='p'&&part(sel.id);if(q){q.mem=null;draw()}}if(g.dataset.wc&&sel&&!locked()){wires[sel.i][2]=g.dataset.wc;draw()}});
$('insp').addEventListener('input',e=>{const g=e.target,t=sel&&sel.k=='p'&&part(sel.id);if(!t)return;if(g.dataset.v){t.val=+g.value;draw();return}if(g.dataset.sv){(t.attrs=t.attrs||{})[g.dataset.sv]=g.value;ver++;if(M&&M.setPin)M.setPin();draw();return}if(locked())return;if(g.dataset.a){(t.attrs=t.attrs||{})[g.dataset.a]=g.value;delete DV[t.id];draw()}});
addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key=='Enter'){e.preventDefault();doRun();return}if((e.ctrlKey||e.metaKey)&&(e.key=='b'||e.key=='B')){e.preventDefault();doBuild();return}
 if(pend&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)){if(e.key=='Escape'){wCancel();return}if(e.key=='Backspace'||e.key=='Delete'){e.preventDefault();if(pendN.length)wUndoBend();else wCancel();return}}
 if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||!sel)return;if(e.key=='Delete'||e.key=='Backspace'){e.preventDefault();delSel()}if((e.key=='r'||e.key=='R'))rotSel();if(e.key=='Escape'){sel=null;pend=null;draw()}});
// ---------- canvas interaction (editing is blocked while running)
const pt=e=>{const m=cv.getScreenCTM();if(!m)return[0,0];const q=cv.createSVGPoint();q.x=e.clientX;q.y=e.clientY;const r=q.matrixTransform(m.inverse());return[r.x,r.y]};
let wTap=null;   // the last press on a wire: two presses on the same wire, within 400 ms and 8 px, with nothing in between = double-click: delete it (as in Wokwi)
cv.addEventListener('pointerdown',e=>{const g=e.target,n=g.dataset.n,tap=wTap;cur=pt(e);wTap=null;
 if(pend&&!n&&!locked()){bendTry={x:e.clientX,y:e.clientY};if(typeof czPanStart=='function')czPanStart(e);return}   // drawing a wire: a click adds a bend, a drag moves the view
 if(g.dataset.k){const[id,k]=g.dataset.k.split(':'),t=part(id),i=+k;t.kdown=(t.kdown||[]).filter(x=>x!==i);t.kdown.push(i);t.kptr=true;t.dt=performance.now();sel={k:'p',id};draw();return}
 if(g.dataset.sw){const t=part(g.dataset.sw);t.pos=t.pos?0:1;sel={k:'p',id:t.id};draw();devStep(devNow());return}
 if(g.dataset.b){const t=part(g.dataset.b);t.down=true;t.dt=performance.now();sel={k:'p',id:t.id};draw();return}
 if(n){if(locked())return;if(pend&&pend!=n){if(wFinish(pend,n))pend=null}else if(pend==n){wCancel();return}else{wStart(n);dragFrom=n}draw();return}
 if(g.dataset.h!==undefined){if(!locked()){const[i,k]=g.dataset.h.split(':').map(Number);wSegDragStart(i,k)}return}
 if(g.dataset.w!==undefined){if(!locked()){const i=+g.dataset.w,now=performance.now();
   if(tap&&tap.w===wires[i]&&now-tap.t<400&&Math.abs(e.clientX-tap.x)+Math.abs(e.clientY-tap.y)<8){wires.splice(i,1);sel=null;draw();return}wTap={w:wires[i],t:now,x:e.clientX,y:e.clientY};
   if(sel&&sel.k=='w'&&sel.i==i){const k=wNearSeg(i,cur);if(k>=0)wSegDragStart(i,k)}else{sel={k:'w',i};draw()}}return}
 const pg=g.closest('[data-p]');if(pg){const t=part(pg.dataset.p);sel={k:'p',id:t.id};pend=null;if(!locked())drag={t,dx:cur[0]-t.x,dy:cur[1]-t.y,x0:t.x,y0:t.y,bad0:wBadSet()};draw();return}
 sel=null;pend=null;draw();if(typeof czPanStart=='function')czPanStart(e)});   // an empty spot: deselect and start moving the view (view-adjust.js)
cv.addEventListener('pointermove',e=>{cur=pt(e);if(dragH){wSegDragMove(cur)}else if(drag){drag.t.x=snap(cur[0]-drag.dx);drag.t.y=snap(cur[1]-drag.dy);draw()}else if(pend){hoverPin=(e.target.dataset&&e.target.dataset.n)||null;draw()}});
cv.addEventListener('contextmenu',e=>{if(pend){e.preventDefault();wCancel()}});   // right-click cancels the wire being drawn
addEventListener('pointerup',e=>{
 if(bendTry){const b=bendTry;bendTry=null;if(pend&&Math.abs(e.clientX-b.x)+Math.abs(e.clientY-b.y)<=4){const p=pt(e);wAddBend([wSnap(p[0]),wSnap(p[1])])}}
 if(dragFrom){const el=document.elementFromPoint(e.clientX,e.clientY),n=el&&el.dataset&&el.dataset.n;if(n&&n!=dragFrom&&!locked()&&pend==dragFrom&&!pendPts.length){if(wFinish(dragFrom,n))pend=null}dragFrom=null;draw()}
 if(drag){const t=drag.t;if((t.x!==drag.x0||t.y!==drag.y0)&&wNewBad(drag.bad0)){t.x=drag.x0;t.y=drag.y0;wFlash('Moved back: there its wires would lie on top of other wires');draw()}}
 drag=null;dragH=null;parts.forEach(t=>{const w=Math.max(0,45-(performance.now()-(t.dt||0)));if(t.down){setTimeout(()=>{t.down=false;draw()},w)}if(t.kptr){t.kptr=false;setTimeout(()=>{t.kdown=[];draw()},w)}})});

$('insp').addEventListener('click',e=>{const b=e.target.closest('[data-sact]');if(!b)return;const t=sel&&sel.k=='p'&&part(sel.id),sp=t&&I2CD[t.type];if(sp&&sp.act)sp.act(t,devOf(t),b.dataset.sact)});
