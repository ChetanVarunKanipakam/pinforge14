// The layout controls in real Chrome (sizes and pointer drags that jsdom cannot do). Not part of run-all.sh: it needs Chrome and playwright-core.
// Run:  npm i --no-save playwright-core && node tests/browser/b_layout.js   (CHROME=/path/to/chrome if it is not /usr/bin/google-chrome)
const {chromium}=require('playwright-core');const path=require('path');
const URL='file://'+path.resolve(__dirname,'../../public/index.html');
let pass=0,fail=0;const ck=(n,c,d)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n,d===undefined?'':JSON.stringify(d))}};
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
 for(const [W,H] of [[820,900],[1400,860]]){
  console.log(`--- viewport ${W}x${H}`);
  const ctx=await b.newContext({viewport:{width:W,height:H}});const pg=await ctx.newPage();
  const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!/api\/health|ERR_FAILED/.test(m.text()))errs.push(m.text())});
  await pg.goto(URL);await pg.waitForTimeout(800);
  await pg.evaluate(()=>{try{localStorage.clear()}catch(e){}});await pg.reload();await pg.waitForTimeout(800);
  await pg.evaluate(()=>setView('split'));await pg.waitForTimeout(200);
  const box=id=>pg.evaluate(i=>{const r=document.getElementById(i).getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}},id);
  let c=await box('codePane'),v=await box('circPane');
  ck('split: code and circuit side by side (same top, code on the left)',Math.abs(c.y-v.y)<2&&c.x<v.x&&c.w>100&&v.w>100,{c,v});
  // drag the divider
  const g=await box('sgrip');await pg.mouse.move(g.x+g.w/2,g.y+100);await pg.mouse.down();await pg.mouse.move(g.x+g.w/2+150,g.y+120,{steps:5});await pg.mouse.up();await pg.waitForTimeout(100);
  const c2=await box('codePane');ck('dragging the divider right widens the code pane by about the drag distance',Math.abs((c2.w-c.w)-150)<12,{before:c.w,after:c2.w});
  await pg.mouse.move(g.x+g.w/2+150,g.y+120);await pg.mouse.down();await pg.mouse.move(5,g.y+120,{steps:5});await pg.mouse.up();
  const c3=await box('codePane'),wk=await box('work');ck('the divider stops at 15 % (code pane cannot vanish)',Math.abs(c3.w/wk.w*100-15)<1.5,c3.w/wk.w);
  await pg.dblclick('#sgrip');await pg.waitForTimeout(100);const c4=await box('codePane');ck('double-click on the divider: back to the default width',Math.abs(c4.w-c.w)<3,{c4:c4.w,c:c.w});
  // code zoom
  const fs=()=>pg.evaluate(()=>['code','hl','gut'].map(i=>getComputedStyle(document.getElementById(i))).map(s=>s.fontSize+'/'+s.lineHeight));
  const f0=await fs();for(let i=0;i<3;i++)await pg.click('#zmCode button[data-z="1"]');const f1=await fs();
  ck('code zoom +: editor, highlight and gutter grow together (13px -> 16px)',f0.every(x=>x==='13px/20px')&&f1.every(x=>x==='16px/25px'),{f0,f1});
  ck('code zoom label shows 123%',await pg.textContent('#zmCodeV')==='123%');
  await pg.click('#zmCodeV');ck('click on the percentage: back to 100%',(await fs()).every(x=>x==='13px/20px'));
  await pg.hover('#code');await pg.keyboard.down('Control');await pg.mouse.wheel(0,-100);await pg.keyboard.up('Control');await pg.waitForTimeout(50);
  ck('Ctrl + wheel over the code zooms the code text',(await fs())[0]==='14px/22px',await fs());
  // dock grip
  const d0=await box('dock'),dg=await box('dgrip');await pg.mouse.move(dg.x+300,dg.y+dg.h/2);await pg.mouse.down();await pg.mouse.move(dg.x+300,dg.y+dg.h/2-120,{steps:5});await pg.mouse.up();await pg.waitForTimeout(100);
  const d1=await box('dock');ck('dragging the panel edge up makes the bottom panel 120 px taller',Math.abs((d1.h-d0.h)-120)<6,{d0:d0.h,d1:d1.h});
  await pg.click('#dmin');const d2=await box('dock');await pg.click('#dmin');const d3=await box('dock');ck('collapse / expand still work with a dragged height',d2.h<45&&Math.abs(d3.h-d1.h)<2,{d2:d2.h,d3:d3.h});
  for(let i=0;i<2;i++)await pg.click('#zmDock button[data-z="1"]');
  const dk=await pg.evaluate(()=>['con','blog','regs'].map(i=>getComputedStyle(document.getElementById(i)).fontSize));
  ck('panel zoom +: Serial Monitor, Build Log and Registers text 12px -> 14px; code text unchanged',dk.every(x=>x==='14px')&&(await fs())[0]==='14px/22px',dk);
  // circuit zoom
  const vb=()=>pg.evaluate(()=>cv.getAttribute('viewBox').split(' ').map(Number));
  const v0=await vb();await pg.click('#czm button[data-z="1"]');const v1=await vb();
  ck('circuit zoom +: the view shows 1/1.25 of the board, same centre, 125%',Math.abs(v1[2]-v0[2]/1.25)<0.1&&Math.abs((v1[0]+v1[2]/2)-(v0[0]+v0[2]/2))<0.1&&await pg.textContent('#zmCircV')==='125%',{v0,v1});
  // wheel keeps the point under the cursor
  const cvb=await box('cv');const mx=cvb.x+cvb.w*0.3,my=cvb.y+cvb.h*0.4;
  const under=()=>pg.evaluate(([x,y])=>{const m=cv.getScreenCTM().inverse(),q=cv.createSVGPoint();q.x=x;q.y=y;const r=q.matrixTransform(m);return[r.x,r.y]},[mx,my]);
  const u0=await under();await pg.mouse.move(mx,my);await pg.mouse.wheel(0,-300);await pg.waitForTimeout(80);const u1=await under(),k1=await pg.textContent('#zmCircV');
  ck('mouse wheel zooms in around the cursor (the point under it stays put)',Math.hypot(u1[0]-u0[0],u1[1]-u0[1])<1&&parseInt(k1)>125,{u0,u1,k1});
  // pan by dragging an empty spot: find an empty point (the svg itself)
  const empty=await pg.evaluate(()=>{const r=cv.getBoundingClientRect();for(let y=r.y+r.height-30;y>r.y+40;y-=17)for(let x=r.x+r.width-30;x>r.x+30;x-=23){const el=document.elementFromPoint(x,y);if(el===cv)return[x,y]}return null});
  const pv0=await vb();await pg.mouse.move(empty[0],empty[1]);await pg.mouse.down();await pg.mouse.move(empty[0]-80,empty[1]-40,{steps:6});await pg.mouse.up();await pg.waitForTimeout(50);const pv1=await vb();
  const s=await pg.evaluate(()=>cv.getScreenCTM().a);
  ck('dragging an empty spot moves the view with the pointer',Math.abs((pv1[0]-pv0[0])-80/s)<1&&Math.abs((pv1[1]-pv0[1])-40/s)<1&&pv1[2]===pv0[2],{pv0,pv1,s});
  // a part can still be dragged by the right amount when zoomed
  await pg.click('#czm button[data-z="0"]');await pg.click('#czm button[data-z="1"]');
  const pp=await pg.evaluate(()=>{const R=cv.getBoundingClientRect();const t=parts.find(p=>{const el=document.querySelector(`[data-p="${p.id}"]`);if(!el)return false;const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(x<R.x+60||x>R.right-60||y<R.y+60||y>R.bottom-20)return false;const h=document.elementFromPoint(x,y);return h&&h.closest('[data-p]')&&h.closest('[data-p]').dataset.p==p.id&&!h.dataset.n&&!h.dataset.b&&!h.dataset.k&&!h.dataset.sw});const el=document.querySelector(`[data-p="${t.id}"]`);const r=el.getBoundingClientRect();return{id:t.id,x:t.x,y:t.y,cx:r.x+r.width/2,cy:r.y+r.height/2}});
  const hit=await pg.evaluate(([x,y])=>{const el=document.elementFromPoint(x,y);const g=el&&el.closest('[data-p]');return g?g.dataset.p:null},[pp.cx,pp.cy]);
  if(hit===pp.id){await pg.mouse.move(pp.cx,pp.cy);await pg.mouse.down();await pg.mouse.move(pp.cx+100,pp.cy,{steps:5});await pg.mouse.up();
   const np=await pg.evaluate(id=>{const t=parts.find(p=>p.id==id);return[t.x,t.y]},pp.id);const s2=await pg.evaluate(()=>cv.getScreenCTM().a);
   ck('when zoomed, dragging a part moves it by the pointer distance in circuit units (grid snapped)',Math.abs((np[0]-pp.x)-100/s2)<=20&&np[1]===pp.y,{from:[pp.x,pp.y],to:np,expect:100/s2})}
  else ck('a part is reachable for the drag test',false,{hit,pp});
  await pg.click('#czm button[data-z="0"]');const vf=await vb();ck('fit button: back to the board view at 100%',vf.join()===v0.join()&&await pg.textContent('#zmCircV')==='100%',{vf,v0});
  // pinch with two touch pointers (synthetic pointer events)
  const pz=await pg.evaluate(()=>{const r=cv.getBoundingClientRect(),cx=r.x+r.width/2,cy=r.y+r.height/2;const ev=(t,id,x,y)=>cv.dispatchEvent(new PointerEvent(t,{pointerId:id,clientX:x,clientY:y,pointerType:'touch',bubbles:true,isPrimary:id==11}));
   ev('pointerdown',11,cx-40,cy);ev('pointerdown',12,cx+40,cy);ev('pointermove',11,cx-80,cy);ev('pointermove',12,cx+80,cy);ev('pointerup',11,cx-80,cy);ev('pointerup',12,cx+80,cy);return document.getElementById('zmCircV').textContent});
  ck('two-finger pinch (fingers twice as far apart) zooms to 200%',pz==='200%',pz);
  await pg.click('#czm button[data-z="0"]');
  // run the TFT example zoomed in: canvas still painted
  await pg.evaluate(()=>setBoard('lpc1768'));await pg.evaluate(()=>{const o=[...$('ex').options];const i=o.findIndex(x=>/ST7735/.test(x.textContent)&&!/DMA/.test(x.textContent));$('ex').value=o[i].value;$('ex').onchange()});
  await pg.waitForTimeout(300);ck('a board switch resets the zoom to 100%',await pg.textContent('#zmCircV')==='100%');
  await pg.click('#czm button[data-z="1"]');await pg.evaluate(()=>doRun());await pg.waitForTimeout(4000);
  const lit=await pg.evaluate(()=>{const c=document.querySelector('#cvd canvas[data-tft]');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]+d[i+1]+d[i+2]>60)n++;return n});
  ck('the TFT still draws while zoomed and running',lit>5000,lit);
  const pr=await vb();const e2=await pg.evaluate(()=>{const r=cv.getBoundingClientRect();for(let y=r.y+r.height-30;y>r.y+40;y-=17)for(let x=r.x+30;x<r.x+r.width-30;x+=23){const el=document.elementFromPoint(x,y);if(el===cv)return[x,y]}return null});
  await pg.mouse.move(e2[0],e2[1]);await pg.mouse.down();await pg.mouse.move(e2[0]+60,e2[1],{steps:4});await pg.mouse.up();const pr2=await vb();
  ck('the view can be moved while the circuit is locked (running)',pr2[0]<pr[0],{pr,pr2});
    await pg.evaluate(()=>stopSim());
  // persistence
  await pg.evaluate(()=>setCodeW(60));await pg.evaluate(()=>uiSave());await pg.reload();await pg.waitForTimeout(800);
  const keep=await pg.evaluate(()=>[document.getElementById('work').style.getPropertyValue('--codew'),getComputedStyle(document.getElementById('code')).fontSize,getComputedStyle(document.getElementById('con')).fontSize,document.getElementById('dock').classList.contains('sized')]);
  ck('after a reload the divider, both text sizes and the panel height are kept',keep.join()==='60%,14px,14px,true',keep);
  ck('no page errors',errs.length===0,errs);
  await ctx.close()}
 await b.close();console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0)})().catch(e=>{console.log('ERROR',e.message);process.exit(1)});
