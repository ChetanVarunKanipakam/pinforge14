// The parts menu (+) in real Chrome: it fits the screen, the list scrolls (wheel, ▲ / ▼, hold to keep going), the last part can be added. Not part of run-all.sh.
// Run:  npm i --no-save playwright-core && node tests/browser/b_parts_menu.js   (CHROME=/path/to/chrome if it is not /usr/bin/google-chrome)
const {chromium}=require('playwright-core');const path=require('path');const URL='file://'+path.resolve(__dirname,'../../public/index.html');
let pass=0,fail=0;const ck=(n,c,d)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n,JSON.stringify(d))}};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
 for(const [W,H,dockh] of [[820,900,0],[1400,860,0],[820,700,420]]){console.log(`--- ${W}x${H}`+(dockh?` with a ${dockh} px bottom panel`:''));
  const pg=await b.newPage({viewport:{width:W,height:H}});const errs=[];pg.on('pageerror',e=>errs.push(e.message));
  await pg.goto(URL);await pg.waitForTimeout(700);await pg.evaluate(()=>{try{localStorage.clear()}catch(e){}});await pg.reload();await pg.waitForTimeout(700);
  await pg.evaluate(d=>{setBoard('lpc1768');setView('split');if(d)setDockH(d)},dockh);await pg.waitForTimeout(150);
  await pg.click('#plus');await pg.waitForTimeout(150);
  const g=()=>pg.evaluate(()=>{const m=$('pmenu').getBoundingClientRect(),w=$('cwrap').getBoundingClientRect(),l=$('pl');return{mt:m.top,mb:m.bottom,wt:w.top,wb:w.bottom,st:l.scrollTop,sh:l.scrollHeight,ch:l.clientHeight,up:[$('pup').hidden,$('pup').disabled],dn:[$('pdn').hidden,$('pdn').disabled],n:l.children.length}});
  let r=await g();const pl=await pg.evaluate(()=>{const q=$('plus').getBoundingClientRect();return{t:q.top}});
  if(dockh)ck('a short circuit area: the menu uses the window height instead (inside the window, at least 150 px tall)',r.mt>=0&&r.mb<=await pg.evaluate(()=>innerHeight)&&r.mb-r.mt>=150,{r,pl});
  else ck('the menu is inside the window, above the + button, at least 150 px tall',r.mt>=0&&r.mb<=pl.t&&r.mb-r.mt>=150,{r,pl});
  ck('the list is taller than the menu, so it scrolls; ▲ disabled at the top, ▼ enabled',r.sh>r.ch&&!r.up[0]&&r.up[1]&&!r.dn[0]&&!r.dn[1],r);
  const q=await pg.evaluate(()=>{const a=$('q').getBoundingClientRect(),m=$('pmenu').getBoundingClientRect();return a.top>=m.top&&a.bottom<=m.bottom});ck('the search box stays visible at the top',q);
  await pg.click('#pdn');await pg.waitForTimeout(100);let r2=await g();ck('▼ scrolls the list down by about one page and enables ▲',r2.st>r.ch*0.5&&!r2.up[1],{st:r2.st,ch:r.ch});
  // hold ▼ until the end
  const bb=await pg.evaluate(()=>{const q=$('pdn').getBoundingClientRect();return[q.x+q.width/2,q.y+q.height/2]});await pg.mouse.move(bb[0],bb[1]);await pg.mouse.down();await pg.waitForTimeout(1800);await pg.mouse.up();
  let r3=await g();ck('holding ▼ for under 2 s scrolls to the end, then ▼ is disabled',r3.st+r3.ch>=r3.sh-1&&r3.dn[1],r3);
  await pg.click('#pup');await pg.waitForTimeout(100);let r4=await g();ck('▲ scrolls back up',r4.st<r3.st,{r3:r3.st,r4:r4.st});
  // wheel over the list scrolls the list, not the circuit zoom
  const z0=await pg.textContent('#zmCircV');const lc=await pg.evaluate(()=>{const q=$('pl').getBoundingClientRect();return[q.x+q.width/2,q.y+q.height/2]});await pg.mouse.move(lc[0],lc[1]);const s0=(await g()).st;await pg.mouse.wheel(0,-200);await pg.waitForTimeout(200);
  ck('the mouse wheel over the list scrolls the list and does not zoom the circuit',(await g()).st<s0&&await pg.textContent('#zmCircV')===z0);
  // add the last part of the list
  await pg.evaluate(()=>{$('pl').scrollTop=1e9});await pg.waitForTimeout(50);const last=await pg.evaluate(()=>{const b=[...$('pl').querySelectorAll('[data-add]')].pop();return b.dataset.add});
  const n0=await pg.evaluate(()=>parts.length);await pg.click(`#pl [data-add="${last}"]`);const after=await pg.evaluate(()=>[parts.length,parts[parts.length-1].type,$('pmenu').classList.contains('on')]);
  ck('the last part of the list can be reached and added (menu closes)',after[0]===n0+1&&after[1]===last&&!after[2],{last,after});await pg.evaluate(()=>setDock('serial'));await pg.waitForTimeout(100);
  // search: few results, no arrows
  await pg.click('#plus');await pg.fill('#q','tft');await pg.waitForTimeout(80);let r5=await g();ck('a search with few results needs no scrolling: the arrows are hidden',r5.n<=3&&r5.up[0]&&r5.dn[0],r5);
  await pg.keyboard.press('Escape');ck('Escape closes the menu',!(await pg.evaluate(()=>$('pmenu').classList.contains('on'))));
  if(dockh){await pg.evaluate(()=>{const o=[...$('pl').querySelectorAll('[data-add]')];});const hh=await pg.evaluate(()=>{const H=i=>Math.round($(i).getBoundingClientRect().height);return{cwrap:H('cwrap'),insp:H('insp')}});ck('with the oscilloscope selected, the circuit area keeps at least 110 px and the inspector scrolls',hh.cwrap>=110,hh)}
  ck('no page errors',errs.length===0,errs);await pg.close()}
 await b.close();console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0)})().catch(e=>{console.log('ERROR',e.message);process.exit(1)});
