// Wires with real mouse and touch input in Chrome: click a pin, click empty spots to bend, click the target pin; Esc / right-click cancel; dragging while drawing pans;
// drag a segment of a selected wire (by its square or by the wire itself); double-click deletes; refused spots leave the wire as it was. Not part of run-all.sh.
// Run:  npm i --no-save playwright-core && node tests/browser/b_wires.js   (CHROME=/path/to/chrome if it is not /usr/bin/google-chrome)
const {chromium}=require('playwright-core');const path=require('path');const URL='file://'+path.resolve(__dirname,'../../public/index.html');
let pass=0,fail=0;const ck=(n,c,d)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n,JSON.stringify(d))}};
const SETUP=()=>{setBoard('bluepill');setView('circuit');applyCircuit({parts:[{id:'r1',type:'res',x:400,y:200},{id:'r2',type:'res',x:400,y:360}],wires:[]});czFit();draw()};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
 for(const mode of ['mouse','touch']){console.log('--- '+mode);
  const ctx=await b.newContext(mode=='touch'?{viewport:{width:412,height:860},hasTouch:true,isMobile:true,deviceScaleFactor:2}:{viewport:{width:1300,height:900}});
  const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.goto(URL);await pg.waitForTimeout(600);await pg.evaluate(SETUP);await pg.waitForTimeout(150);
  // circuit point -> screen point
  const S=async(x,y)=>pg.evaluate(([x,y])=>{const m=cv.getScreenCTM(),p=cv.createSVGPoint();p.x=x;p.y=y;const r=p.matrixTransform(m);return[r.x,r.y]},[x,y]);
  const tap=async(x,y)=>{const [a,c]=await S(x,y);if(mode=='touch')await pg.touchscreen.tap(a,c);else await pg.mouse.click(a,c);await pg.waitForTimeout(60)};
  const st=()=>pg.evaluate(()=>({pend,pts:pendPts.slice(),n:wires.length,w0:wires[0]&&(wires[0].pts||null),d:[...document.querySelectorAll('#cvd path[data-w]')].map(p=>p.getAttribute('d')),hint:$('hint').textContent,red:document.querySelectorAll('#cvd .wbad').length}));
  await tap(400,200);let s=await st();ck(mode+': a press on a pin starts a wire',s.pend==='r1:1',s);
  if(mode=='mouse'){const [a,c]=await S(560,140);await pg.mouse.move(a,c);await pg.waitForTimeout(60);const pv=await pg.evaluate(()=>{const p=document.querySelector('#cvd .wprev');return p&&p.getAttribute('d')});ck('mouse: the dashed preview follows the pointer (pin, stub, corner, pointer)',pv==='M400 200L380 200L380 140L560 140',pv)}
  await tap(380,100);await tap(600,100);await tap(600,360);s=await st();ck(mode+': presses on empty spots add bend points',JSON.stringify(s.pts)==='[[380,100],[600,100],[600,360]]',s);
  await tap(480,360);s=await st();ck(mode+': a press on the target pin finishes the wire through the bends',s.pend===null&&s.n===1&&s.d[0]==='M400 200L380 200L380 100L600 100L600 360L480 360',s);
  // a bend on top of that wire is refused
  await tap(480,200);await tap(500,100);await tap(700,100);s=await st();ck(mode+': a press that would run the new wire along the first one is refused (with a hint)',JSON.stringify(s.pts)==='[[500,100]]'&&/top of a wire/.test(s.hint),s);
  // dragging on an empty spot while drawing moves the view, adds no bend
  const vb0=await pg.evaluate(()=>{czZoom(1.5);return cv.getAttribute('viewBox')});const [a1,c1]=await S(320,400);
  if(mode=='mouse'){await pg.mouse.move(a1,c1);await pg.mouse.down();await pg.mouse.move(a1-60,c1-40,{steps:5});await pg.mouse.up()}
  else{await pg.evaluate(([x,y])=>{const E=(t,x,y)=>cv.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,pointerId:7,pointerType:'touch',bubbles:true,isPrimary:true}));const tg=document.elementFromPoint(x,y);const D=(t,x,y)=>tg.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,pointerId:7,pointerType:'touch',bubbles:true,isPrimary:true}));D('pointerdown',x,y);for(let k=1;k<=5;k++)E('pointermove',x-12*k,y-8*k);window.dispatchEvent(new PointerEvent('pointerup',{clientX:x-60,clientY:y-40,pointerId:7,pointerType:'touch',bubbles:true}));cv.dispatchEvent(new PointerEvent('pointerup',{clientX:x-60,clientY:y-40,pointerId:7,pointerType:'touch',bubbles:true}))},[a1,c1])}
  await pg.waitForTimeout(80);s=await st();const vb1=await pg.evaluate(()=>cv.getAttribute('viewBox'));ck(mode+': dragging an empty spot while drawing moves the view and adds no bend',vb1!==vb0&&s.pts.length===1&&s.pend==='r1:2',{vb0,vb1,s});
  await pg.evaluate(()=>{czFit();draw()});await pg.waitForTimeout(60);
  if(mode=='mouse'){await pg.keyboard.press('Escape');s=await st();ck('mouse: Esc cancels the wire being drawn',s.pend===null&&s.n===1,s);
   await tap(480,200);const [a2,c2]=await S(700,450);await pg.mouse.click(a2,c2,{button:'right'});s=await st();ck('mouse: a right-click cancels it too',s.pend===null&&s.n===1,s)}
  else{await pg.tap('#insp [data-act=wcancel]');s=await st();ck('touch: the Cancel button in the bar cancels the wire',s.pend===null&&s.n===1,s)}
  // select the wire and drag its top segment by the square
  await tap(490,100);s=await pg.evaluate(()=>({sel,h:document.querySelectorAll('#cvd rect[data-h]').length}));ck(mode+': a press on the wire selects it and shows the segment squares',s.sel&&s.sel.k=='w'&&s.h===4,s);
  const drag=async(x0,y0,x1,y1)=>{const [a,c]=await S(x0,y0),[e,f]=await S(x1,y1);
   if(mode=='mouse'){await pg.mouse.move(a,c);await pg.mouse.down();await pg.mouse.move(e,f,{steps:8});await pg.mouse.up()}
   else await pg.evaluate(([a,c,e,f])=>{const tg=document.elementFromPoint(a,c),o={pointerId:9,pointerType:'touch',bubbles:true,isPrimary:true};tg.dispatchEvent(new PointerEvent('pointerdown',{...o,clientX:a,clientY:c}));for(let k=1;k<=8;k++)cv.dispatchEvent(new PointerEvent('pointermove',{...o,clientX:a+(e-a)*k/8,clientY:c+(f-c)*k/8}));window.dispatchEvent(new PointerEvent('pointerup',{...o,clientX:e,clientY:f}))},[a,c,e,f]);
   await pg.waitForTimeout(80)};
  await drag(490,100,490,60);s=await st();ck(mode+': dragging the square of the top segment moves that segment',s.d[0]==='M400 200L380 200L380 60L600 60L600 360L480 360'&&JSON.stringify(s.w0)==='[[380,60],[600,60],[600,360]]',s);
  await drag(600,220,660,220);s=await st();ck(mode+': dragging the selected wire itself moves the segment under the finger / pointer',s.d[0]==='M400 200L380 200L380 60L660 60L660 360L480 360',s);
  // a second wire, then try to drag the first one on top of it
  await tap(400,360);await tap(380,300);await tap(560,300);await tap(560,420);await tap(480,200);s=await st();ck(mode+': a second wire with bends',s.n===2&&s.red===0,s);
  await tap(520,60);await drag(660,220,560,220);s=await st();ck(mode+': dragging a segment onto the other wire\'s line: it follows up to the last free spot and stops there (hint)',s.d[0]==='M400 200L380 200L380 60L570 60L570 360L480 360'&&/Blocked/.test(s.hint)&&s.red===0,s);
  // double-click / double-tap deletes
  if(mode=='mouse'){const [a3,c3]=await S(520,60);await pg.mouse.dblclick(a3,c3)}else{await tap(520,60);await tap(520,60)}await pg.waitForTimeout(80);
  s=await st();ck(mode+': a double-click (double-tap) on a wire deletes it',s.n===1,s);
  ck(mode+': no errors in the page',errs.length===0,errs);
  await pg.screenshot({path:'/tmp/b_wires_'+mode+'.png'});await ctx.close()}
 await b.close();console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0)})();
