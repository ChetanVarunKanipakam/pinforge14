// Wires (wiring.js): no wire lies on top of another (crossing is fine; wires on a common pin may share a path), bend points placed while drawing (as in Wokwi),
// dragging a segment of a selected wire, refusals with a hint, red marking, part moves / rotations that would cause an overlap are undone, diagram.json route instructions.
// jsdom has no layout (no screen coordinates), so the pointer steps call the same functions the clicks call; tests/browser/b_wires.js does it with real clicks in Chrome.
const {load}=require('./harness');
let fails=0;const ck=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'   got '+x));if(!c)fails++};
(async()=>{
 const T=await load();const MU=js=>{const r=T.ev(`JSON.stringify((()=>{${js}})())`);return r===undefined?null:JSON.parse(r)};
 // an independent check that reads the drawn paths back from the page
 T.ev(`window.TW={
  paths:()=>[...document.querySelectorAll('#cvd path[data-w]')].map(p=>({i:+p.dataset.w,d:p.getAttribute('d'),pts:p.getAttribute('d').slice(1).split('L').map(s=>s.trim().split(/\\s+/).map(Number))})),
  path:i=>{const q=TW.paths().find(q=>q.i===i);return q?q.pts:null},
  check(){const P=TW.paths(),o={n:P.length,diag:0,ends:0,overlap:[],red:document.querySelectorAll('#cvd .wbad').length};
   const segs=P.map(q=>{const s=[];for(let k=0;k+1<q.pts.length;k++){const a=q.pts[k],b=q.pts[k+1];if(Math.abs(a[0]-b[0])>.01&&Math.abs(a[1]-b[1])>.01)o.diag++;const h=Math.abs(a[1]-b[1])<.01;s.push({h,c:h?a[1]:a[0],lo:Math.min(h?a[0]:a[1],h?b[0]:b[1]),hi:Math.max(h?a[0]:a[1],h?b[0]:b[1])})}return s});
   P.forEach(q=>{const w=wires[q.i],g0=pinGeo(w[0]),g1=pinGeo(w[1]),p=q.pts,n=p.length,along=(a,b,d)=>{const v=[b[0]-a[0],b[1]-a[1]],L=Math.hypot(v[0],v[1]);return L>=G-.5&&Math.abs(v[0]/L-d[0])<.01&&Math.abs(v[1]/L-d[1])<.01};
    if(!(Math.hypot(p[0][0]-g0.p[0],p[0][1]-g0.p[1])<.01&&Math.hypot(p[n-1][0]-g1.p[0],p[n-1][1]-g1.p[1])<.01&&along(p[0],p[1],g0.d)&&along(p[n-1],p[n-2],g1.d)))o.ends++});
   const pins=[...BN.map(b=>[BID+':'+b.id,b.x,b.y])];parts.forEach(t=>Object.keys(D[t.type].pins).forEach(k=>{const g=pinGeo(t.id+':'+k);pins.push([t.id+':'+k,g.p[0],g.p[1]])}));o.overpin=[];
   P.forEach((q,a)=>{const w=wires[q.i];segs[a].forEach(s=>pins.forEach(([n,x,y])=>{if(n==w[0]||n==w[1])return;const c=s.h?y:x,v=s.h?x:y;if(Math.abs(c-s.c)<.01&&v>=s.lo-.01&&v<=s.hi+.01)o.overpin.push(w[0]+'-'+w[1]+' over '+n)}))});
   for(let a=0;a<P.length;a++)for(let b=a+1;b<P.length;b++){const wa=wires[P[a].i],wb=wires[P[b].i];if(wa[0]==wb[0]||wa[0]==wb[1]||wa[1]==wb[0]||wa[1]==wb[1])continue;
    if(segs[a].some(s=>segs[b].some(t=>s.h==t.h&&Math.abs(s.c-t.c)<.01&&Math.min(s.hi,t.hi)-Math.max(s.lo,t.lo)>=-.01)))o.overlap.push(wa[0]+'-'+wa[1]+' / '+wb[0]+'-'+wb[1])}
   return o}}`);
 const J=x=>JSON.stringify(x);

 // ---- every example on both boards
 const ex=MU(`const o=[];for(const b of ['bluepill','lpc1768']){setBoard(b);EXS.forEach(e=>{if((e.board||'bluepill')!=b||!e.circuit)return;applyCircuit(e.circuit);o.push({id:e.id,w:wires.length,...TW.check()})})}return o`);
 const tot=ex.reduce((a,e)=>a+e.w,0);
 ck(`all ${ex.length} examples (${tot} wires): no wire lies on top of a wire it shares no pin with`,ex.length>50&&ex.every(e=>!e.overlap.length),J(ex.filter(e=>e.overlap.length).map(e=>[e.id,e.overlap.slice(0,2)])));
 ck('... none is drawn red, and every wire is drawn',ex.every(e=>e.red===0&&e.n===e.w),J(ex.filter(e=>e.red||e.n!==e.w).map(e=>e.id)));
 ck('... no wire passes over a pin it is not connected to (it would look connected)',ex.every(e=>!e.overpin.length),J(ex.filter(e=>e.overpin.length).map(e=>[e.id,e.overpin.slice(0,2)])));
 ck('... every segment is horizontal or vertical',ex.every(e=>e.diag===0),J(ex.filter(e=>e.diag).map(e=>e.id)));
 ck('... every wire starts and ends on its pins and leaves each pin straight out for at least one grid step',ex.every(e=>e.ends===0),J(ex.filter(e=>e.ends).map(e=>e.id)));

 // ---- pin directions
 ck('pins in a header row leave the part the same way: bar graph A1 / A10 up, C1 / C10 down (the end pins used to point sideways)',
  MU(`setBoard('bluepill');applyCircuit({parts:[{id:'b1',type:'bar',x:300,y:300}],wires:[]});return['A1','A10','C1','C10'].map(n=>pinGeo('b1:'+n).d.join()).join('|')`)==='0,-1|0,-1|0,1|0,1');
 ck('lone pins leave by the nearest edge: resistor ends left / right, push-button legs sideways',
  MU(`applyCircuit({parts:[{id:'r1',type:'res',x:300,y:300},{id:'k1',type:'btn',x:300,y:400}],wires:[]});return['r1:1','r1:2','k1:1.l','k1:2.r'].map(n=>pinGeo(n).d.join()).join('|')`)==='-1,0|1,0|-1,0|1,0');

 // ---- drawing with bend points (what clicks on empty spots do)
 MU(`applyCircuit({parts:[{id:'r1',type:'res',x:400,y:200},{id:'r2',type:'res',x:400,y:360}],wires:[]});return 1`);
 let r=MU(`wStart('r1:1');draw();const h1=$('hint').textContent,ins=$('insp').textContent,btn=!!document.querySelector('#insp [data-act=wundo]')&&!!document.querySelector('#insp [data-act=wcancel]');
  wAddBend([380,100]);wAddBend([600,100]);wAddBend([600,360]);return{h1,ins,btn,pend:pendPts}`);
 ck('while drawing, the hint and the inspector bar say how to bend / finish / cancel (Undo bend and Cancel buttons for touch screens)',/bend the wire/.test(r.h1)&&/target pin to finish/.test(r.h1)&&/new wire/.test(r.ins)&&r.btn,J(r));
 ck('clicks on empty spots become bend points',J(r.pend)==='[[380,100],[600,100],[600,360]]',J(r.pend));
 r=MU(`hoverPin='r2:2';draw();const pv=document.querySelector('#cvd .wprev').getAttribute('d');const ok=wFinish('r1:1','r2:2');if(ok)pend=null;draw();return{ok,pv,pts:wires[0].pts,d:TW.paths()[0].d}`);
 ck('hovering the target pin previews the exact route the wire will get',r.ok&&r.pv===r.d,J(r));
 ck('clicking the target pin finishes the wire through the bend points (pin, stub, bends, stub, pin)',r.d==='M400 200L380 200L380 100L600 100L600 360L480 360'&&J(r.pts)==='[[380,100],[600,100],[600,360]]',J(r));
 r=MU(`wStart('r1:2');wAddBend([500,100]);const a=pendPts.slice();wAddBend([700,100]);const b=pendPts.slice(),h=$('hint').textContent;return{a,b,h,warn:$('hint').classList.contains('warn')}`);
 ck('a bend that only touches another wire at a right angle is fine',J(r.a)==='[[500,100]]',J(r));
 ck('a bend that would run along another wire is refused, with a hint',J(r.b)==='[[500,100]]'&&/top of a wire/.test(r.h)&&r.warn,J(r));
 r=MU(`wAddBend([500,40]);const a=pendN.length;wUndoBend();const b=pendN.length,c=pendPts.slice();wAddBend([500,40]);wAddBend([700,40]);const ok=wFinish('r1:2','r2:1');if(ok)pend=null;draw();return{a,b,c,ok,chk:TW.check(),p:TW.path(1)}`);
 ck('Undo bend takes back the last click',r.a===2&&r.b===1&&J(r.c)==='[[500,100]]',J(r));
 ck('a wire that crosses another one is accepted; the result has no overlap',r.ok&&r.chk.overlap.length===0&&r.chk.red===0&&r.chk.n===2,J(r));
  r=MU(`const n=wires.length;const ok=wFinish('r2:2','r1:1');return{ok,n2:wires.length,n,h:$('hint').textContent}`);
 ck('wiring the same two pins again is refused',r.n2===r.n&&/already wired/.test(r.h),J(r));
 r=MU(`wStart('r2:1');draw();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));const a=pend;
  wStart('r2:1');wAddBend([380,500]);document.dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace',bubbles:true}));const b=[pend,pendPts.length];
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Backspace',bubbles:true}));const c=pend;
  wStart('r2:1');draw();document.querySelector('#insp [data-act=wcancel]').click();return{a,b,c,d:pend,n:wires.length}`);
 ck('Esc cancels the wire; Backspace removes the last bend, then cancels; the Cancel button cancels; nothing is added',r.a===null&&r.b[0]==='r2:1'&&r.b[1]===0&&r.c===null&&r.d===null&&r.n===2,J(r));

 // ---- dragging a segment of a selected wire
 r=MU(`wMsg='';sel={k:'w',i:0};draw();return{h:document.querySelectorAll('#cvd rect[data-h]').length,auto:!!document.querySelector('#insp [data-act=autor]'),hint:$('hint').textContent}`);
 ck('a selected wire shows a square on every segment that can move (not on the pin stubs), and an Auto route button',r.h===4&&r.auto&&/Drag a segment/.test(r.hint),J(r));
 r=MU(`wSegDragStart(0,2);wSegDragMove([0,60]);dragH=null;draw();return{d:TW.paths()[0].d,pts:wires[0].pts}`);
 ck('dragging the top segment moves it; the bend points follow',r.d==='M400 200L380 200L380 60L600 60L600 360L480 360',J(r));
 r=MU(`wMsg='';const p0=JSON.stringify(wires[0].pts);wSegDragStart(0,3);wSegDragMove([500,0]);const a=JSON.stringify(wires[0].pts),h=$('hint').textContent;wSegDragMove([520,0]);const b=TW.paths()[0].d;dragH=null;draw();return{same:a===p0,h,b,chk:TW.check()}`);
 ck('dragging a segment onto another wire\'s line is refused with a hint (it is not quietly re-routed elsewhere either)',r.same&&/Blocked/.test(r.h),J(r));
 ck('... one step further (only crossings) it is accepted',r.b==='M400 200L380 200L380 60L520 60L520 360L480 360'&&r.chk.overlap.length===0&&r.chk.red===0,J(r));
 r=MU(`wMsg='';const d0=TW.paths()[0].d;wSegDragStart(0,1);wSegDragMove([440,0]);const a=TW.paths()[0].d,h=$('hint').textContent;wSegDragMove([340,0]);dragH=null;draw();return{d0,a,h,d:TW.paths()[0].d,chk:TW.check()}`);
 ck('the segment next to a pin cannot be dragged back over the pin\'s own stub',r.a===r.d0&&/Blocked/.test(r.h),J(r));
 ck('dragged away from the pin it moves, and the wire still leaves the pin straight out',r.d==='M400 200L340 200L340 60L520 60L520 360L480 360'&&r.chk.ends===0&&r.chk.overlap.length===0,J(r));
 r=MU(`wAutoRoute(wires[0]);return{pts:wires[0].pts||null,chk:TW.check(),auto:!!document.querySelector('#insp [data-act=autor]')}`);
 ck('Auto route drops the bend points; still no overlap; the button goes away',r.pts===null&&r.chk.overlap.length===0&&r.chk.red===0&&!r.auto,J(r));

 // ---- double-click on a wire deletes it (as in Wokwi)
 r=MU(`sel=null;draw();const E=()=>{const p=document.querySelector('#cvd path[data-w="1"]');p.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true}));};E();const s=JSON.stringify(sel);E();return{s,n:wires.length}`);
 ck('two quick presses on the same spot of a wire: the first selects it, the second deletes it',r.s==='{"k":"w","i":1}'&&r.n===1,J(r));

 // ---- wires that cannot avoid each other are red; moves / rotations that would cause that are undone
 r=MU(`wMsg='';applyCircuit({parts:[{id:'r1',type:'res',x:400,y:300},{id:'r2',type:'res',x:400,y:420}],wires:[['r1:1','r1:2','green'],['r2:1','r2:2','blue']]});wires[0].pts=[[360,300],[360,200],[500,200]];draw();
  const c0=TW.check(),t=part('r2');drag={t,dx:0,dy:0,x0:t.x,y0:t.y,bad0:wBadSet()};t.y=200;draw();const mid=TW.check().red;dispatchEvent(new MouseEvent('pointerup',{bubbles:true}));return{c0,mid,y:t.y,h:$('hint').textContent,red:TW.check().red}`);
 ck('dragging a part so that its wired pins land on another wire: red while dragging, moved back on release, with a hint',r.c0.red===0&&r.mid>0&&r.y===420&&/Moved back/.test(r.h)&&r.red===0,J(r));
 r=MU(`wMsg='';const t=part('r2');t.x=360;t.y=120;draw();const c=TW.check();sel={k:'p',id:'r2'};rotSel();return{c,rot:t.rot,h:$('hint').textContent,red:TW.check().red}`);
 ck('a rotation that would put a pin stub on another wire is undone, with a hint',r.c.red===0&&r.c.overlap.length===0&&r.rot===0&&/Not rotated/.test(r.h)&&r.red===0,J(r));
 r=MU(`const t=part('r2');t.x=600;t.y=500;draw();sel={k:'p',id:'r2'};rotSel();return{rot:t.rot,chk:TW.check()}`);
 ck('... elsewhere the rotation goes through',r.rot===1&&r.chk.red===0&&r.chk.overlap.length===0,J(r));
 r=MU(`wMsg='';wires[1].pts=[[360,300],[360,200],[500,200]];draw();return{red:TW.check().red,h:$('hint').textContent,warn:$('hint').classList.contains('warn')}`);
 ck('wires forced on top of each other (e.g. edited bend points) are drawn red and the hint counts them',r.red===2&&/2 wires lie on top/.test(r.h)&&r.warn,J(r));

 // ---- diagram.json
 r=MU(`delete wires[1].pts;draw();const before=TW.paths().map(q=>q.d),d=toDiagram(),ins=d.connections[0][3];applyDiagram(JSON.parse(JSON.stringify(d)));return{ins,auto:d.connections[1][3],same:JSON.stringify(TW.paths().map(q=>q.d))===JSON.stringify(before),pts:!!wires[0].pts}`);
 ck('diagram.json: a wire with bend points is saved as Wokwi route instructions (h / v moves, * then the target side)',Array.isArray(r.ins)&&r.ins.includes('*')&&r.ins.every(s=>s==='*'||/^[hv]-?\d+(\.\d+)?$/.test(s))&&r.auto.length===0,J(r));
 ck('... and loads back to the same drawing',r.same&&r.pts,J(r));
 r=MU(`const d=toDiagram();d.connections[0][3]=['h-20','v-100','h120','*','h20'];applyDiagram(d);return TW.paths().find(q=>wires[q.i][0]=='r1:1').d`);
 ck('Wokwi route instructions are read: the source moves from the source pin, the target moves from the target pin',r==='M400 300L380 300L380 200L500 200L500 300L480 300',r);

 // ---- pins: a wire never passes over a pin it is not connected to; bends snap to 10 px, so a wire can pass between two pins of a row
 r=MU(`wMsg='';applyCircuit({parts:[{id:'r1',type:'res',x:400,y:200},{id:'b1',type:'bar',x:520,y:300}],wires:[]});
  wStart('r1:2');wAddBend([540,200]);wAddBend([540,420]);const a=pendPts.slice(),h=$('hint').textContent;
  wCancel();wStart('r1:2');wAddBend([530,200]);wAddBend([530,420]);const b=pendPts.slice();wCancel();return{a,h,b,s:[wSnap(374),wSnap(366),wSnap(386)]}`);
 ck('a bend that would lead the wire over a pin it is not connected to is refused, with a hint',J(r.a)==='[[540,200]]'&&/pass over a pin/.test(r.h),J(r));
 ck('bend points snap to 10 px: the same wire passes between two pins of the bar graph',J(r.b)==='[[530,200],[530,420]]'&&J(r.s)==='[370,370,390]',J(r));
 r=MU(`applyCircuit({parts:[{id:'b1',type:'bar',x:300,y:300}],wires:[['b1:A1','bluepill:PA0','green'],['b1:A10','bluepill:PB1','green']]});
  const k=wires.length;parts[0].y=100;draw();return{chk:TW.check(),n:k}`);
 ck('auto routing goes round pin rows and between pins, never over them',r.chk.overpin.length===0&&r.chk.red===0&&r.chk.overlap.length===0,J(r));
 console.log(fails?'SOME FAILED':'ALL PASSED');process.exit(fails?1:0)})();
