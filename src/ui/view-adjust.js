// ---------- adjustable layout: drag the code / circuit divider (Split view) and the top edge of the bottom panel; zoom the code text, the circuit and the panel text separately.
// The sizes are kept in this browser (localStorage, ignored where it is not allowed). Double-click a divider or click a percentage to go back to the default.
const UI=(()=>{try{const v=JSON.parse(localStorage.getItem('pf.ui')||'{}');return v&&typeof v=='object'?v:{}}catch(e){return{}}})();
function uiSave(){try{localStorage.setItem('pf.ui',JSON.stringify(UI))}catch(e){}}
const uiClamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// canvases (logic analyzer, scope) are drawn for their size: redraw them once the dragging pauses
function relayout(){clearTimeout(relayout.t);relayout.t=setTimeout(()=>{try{laDraw()}catch(e){}try{if(dockT=='scope')scDraw(true)}catch(e){}},40)}
// a drag handle: down(e) returns the start state, move(e, state) applies, the end saves
function uiGrip(g,down,move,reset,key){let st=null;
 g.addEventListener('pointerdown',e=>{if(e.button>0)return;st=down(e);g.classList.add('on');try{g.setPointerCapture(e.pointerId)}catch(_){}e.preventDefault()});
 g.addEventListener('pointermove',e=>{if(st){move(e,st);relayout()}});
 const end=()=>{if(!st)return;st=null;g.classList.remove('on');uiSave();relayout()};
 g.addEventListener('pointerup',end);g.addEventListener('pointercancel',end);g.addEventListener('lostpointercapture',end);
 g.addEventListener('dblclick',()=>{reset();uiSave();relayout()});
 g.addEventListener('keydown',e=>{const d=key(e.key);if(d){e.preventDefault();d();uiSave();relayout()}})}

// --- code / circuit divider: width of the code pane in % of the work area (15-85)
function setCodeW(p){p=+(+p).toFixed(1);if(!isFinite(p))return;p=uiClamp(p,15,85);UI.codew=p;$('work').style.setProperty('--codew',p+'%')}
function codeWNow(){const w=$('work').getBoundingClientRect().width,c=$('codePane').getBoundingClientRect().width;return w>0?c/w*100:(UI.codew||42)}
uiGrip($('sgrip'),()=>({}),e=>{const r=$('work').getBoundingClientRect();if(r.width>0)setCodeW((e.clientX-r.left)/r.width*100)},
 ()=>{delete UI.codew;$('work').style.removeProperty('--codew')},
 k=>k=='ArrowLeft'?()=>setCodeW(codeWNow()-2):k=='ArrowRight'?()=>setCodeW(codeWNow()+2):null);

// --- bottom panel height in px (80 px up to the window height minus 120 px); the collapse button still works
function setDockH(h){const d=$('dock');h=Math.round(uiClamp(+h,80,Math.max(120,innerHeight-120)));if(!isFinite(h))return;UI.dockh=h;d.style.setProperty('--dockh',h+'px');d.classList.add('sized');
 if(d.classList.contains('min')){d.classList.remove('min');$('dmin').innerHTML='&#9662;'}}
uiGrip($('dgrip'),e=>({y:e.clientY,h:$('dock').getBoundingClientRect().height}),(e,s)=>setDockH(s.h+(s.y-e.clientY)),
 ()=>{delete UI.dockh;const d=$('dock');d.classList.remove('sized');d.style.removeProperty('--dockh')},
 k=>{const h=()=>$('dock').getBoundingClientRect().height;return k=='ArrowUp'?()=>setDockH(h()+20):k=='ArrowDown'?()=>setDockH(h()-20):null});

// --- text zoom of the code editor and of the bottom panel (font size in px, shown as % of the default)
const ZF={code:{min:9,max:28,def:13,el:'codePane',lab:'zmCodeV'},dock:{min:9,max:24,def:12,el:'dock',lab:'zmDockV'}};
function setFont(k,px){const z=ZF[k];px=Math.round(uiClamp(+px||z.def,z.min,z.max));UI[k+'fs']=px;const el=$(z.el);el.style.setProperty(k=='code'?'--edfs':'--dkfs',px+'px');
 if(k=='code'){el.style.setProperty('--edlh',Math.round(px*20/13)+'px');const c=$('code');if(c)c.dispatchEvent(new Event('scroll'))}
 $(z.lab).textContent=Math.round(px/z.def*100)+'%'}
const fontNow=k=>UI[k+'fs']||ZF[k].def;
for(const [k,box] of [['code','zmCode'],['dock','zmDock']]){
 $(box).addEventListener('click',e=>{const b=e.target.closest('button');if(b){setFont(k,fontNow(k)+(+b.dataset.z));uiSave()}else if(e.target.tagName=='OUTPUT'){setFont(k,ZF[k].def);uiSave()}});
 $(ZF[k].el).addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();setFont(k,fontNow(k)+(e.deltaY<0?1:-1));uiSave()},{passive:false})}

// --- circuit zoom and pan: the SVG viewBox is the board's own box scaled by 1/k around the centre (cx, cy); k = 0.5 ... 5
const CZ={k:1,cx:null,cy:null,base:null};
function czApply(){if(!CZ.base)CZ.base=(cv.getAttribute('viewBox')||'0 0 760 520').split(/[\s,]+/).map(Number);const b=CZ.base,w=b[2]/CZ.k,h=b[3]/CZ.k;
 if(CZ.cx==null){CZ.cx=b[0]+b[2]/2;CZ.cy=b[1]+b[3]/2}
 CZ.cx=uiClamp(CZ.cx,b[0]-b[2]/2,b[0]+b[2]*1.5);CZ.cy=uiClamp(CZ.cy,b[1]-b[3]/2,b[1]+b[3]*1.5);   // the view stays near the board
 cv.setAttribute('viewBox',[CZ.cx-w/2,CZ.cy-h/2,w,h].map(v=>+v.toFixed(2)).join(' '));$('zmCircV').textContent=Math.round(CZ.k*100)+'%'}
// called by the board switch after it set the board's viewBox
function czReset(){CZ.base=null;CZ.k=1;CZ.cx=CZ.cy=null;czApply()}
function czFit(){CZ.k=1;CZ.cx=CZ.cy=null;czApply()}
// zoom by f, keeping the SVG point `at` (default: the centre) on the same spot of the screen
function czZoom(f,at){if(!CZ.base)czApply();const k=uiClamp(CZ.k*f,0.5,5);if(k===CZ.k)return;if(at){CZ.cx=at[0]-(at[0]-CZ.cx)*CZ.k/k;CZ.cy=at[1]-(at[1]-CZ.cy)*CZ.k/k}CZ.k=k;czApply()}
$('czm').addEventListener('click',e=>{const b=e.target.closest('button');if(b){const z=+b.dataset.z;if(z)czZoom(z>0?1.25:0.8);else czFit()}else if(e.target.tagName=='OUTPUT')czFit()});
$('czm').addEventListener('pointerdown',e=>e.stopPropagation());
cv.addEventListener('wheel',e=>{e.preventDefault();czZoom(Math.pow(1.0015,-e.deltaY*(e.deltaMode==1?16:1)),pt(e))},{passive:false});
// pan: drag an empty spot (inspector.js starts it with czPanStart); pinch: two fingers on the canvas
let czPan=null;const czPtr=new Map();let czPinch=null;
function czPanStart(e){const m=cv.getScreenCTM();czPan={x:e.clientX,y:e.clientY,cx:CZ.cx,cy:CZ.cy,s:m&&m.a?m.a:1,moved:false};try{cv.setPointerCapture(e.pointerId)}catch(_){}}
cv.addEventListener('pointerdown',e=>{czPtr.set(e.pointerId,[e.clientX,e.clientY]);
 if(czPtr.size==2){const [a,b]=[...czPtr.values()],mid={clientX:(a[0]+b[0])/2,clientY:(a[1]+b[1])/2};czPinch={d:Math.hypot(a[0]-b[0],a[1]-b[1])||1,k:CZ.k,at:pt(mid)};czPan=null;drag=null;dragH=null;dragFrom=null;bendTry=null;if(!pendPts.length)pend=null}});
cv.addEventListener('pointermove',e=>{if(czPtr.has(e.pointerId))czPtr.set(e.pointerId,[e.clientX,e.clientY]);
 if(czPinch&&czPtr.size>=2){const [a,b]=[...czPtr.values()];czZoom(czPinch.k*(Math.hypot(a[0]-b[0],a[1]-b[1])||1)/czPinch.d/CZ.k,czPinch.at);return}
 if(czPan){const dx=e.clientX-czPan.x,dy=e.clientY-czPan.y;if(Math.abs(dx)+Math.abs(dy)>3)czPan.moved=true;if(czPan.moved){CZ.cx=czPan.cx-dx/czPan.s;CZ.cy=czPan.cy-dy/czPan.s;czApply()}}});
const czUp=e=>{czPtr.delete(e.pointerId);if(czPtr.size<2)czPinch=null;if(czPtr.size==0)czPan=null};
addEventListener('pointerup',czUp);addEventListener('pointercancel',czUp);   // on the window: a finger lifted outside the canvas must not stay counted (the next tap would look like a pinch)

// restore what this browser had
if(UI.codew)setCodeW(UI.codew);if(UI.dockh)setDockH(UI.dockh);setFont('code',fontNow('code'));setFont('dock',fontNow('dock'));
