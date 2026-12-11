// Oscilloscopes (DSO and CRO) used through the page: what a probe records is checked against signals whose timing is known from the firmware and the sensor models.
const {load}=require('./harness');
let fails=0;const ck=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'   got '+x));if(!c)fails++};
const J=(T,s)=>JSON.parse(T.ev('JSON.stringify('+s+')'));
const exIdx=(T,id)=>T.ev(`EXS.findIndex(e=>e.id=="${id}")`);
const pick=(T,id)=>T.ev(`$('ex').value=${exIdx(T,id)};$('ex').onchange()`);
const upto=(T,t)=>{for(let i=0;i<60000&&T.ev('simT')<t&&!T.ev('M.halted');i++)T.ev('fwTick()')};
const start=(T,id)=>{pick(T,id);T.ev('doRun()');T.ev('clearInterval(fwTimer)')};
const meas=(T,k,span=0.05,id='osc1')=>J(T,`scMeasure(part("${id}"),${k},{t0:simT-${span},t1:simT})`);
const edges=(T,k,id='osc1')=>J(T,`scEdges(part("${id}"),${k})`);
const near=(a,b,tol)=>a!=null&&Math.abs(a-b)<=tol;
// pulses above a threshold: [tRise, tFall, vMax]
const pulses=(e,th)=>{const o=[];let t=null,vm=0;for(let i=1;i<e.length;i++){const a=e[i-1][1],b=e[i][1];if(a<th&&b>=th){t=e[i][0];vm=b}else if(a>=th&&b<th&&t!=null){o.push([t,e[i][0],vm]);t=null}else if(t!=null)vm=Math.max(vm,b)}return o};
const mock=T=>T.ev("window.__t=[];window.__s=0;window.__l=0;window.__ctx=new Proxy({},{get:(o,k)=>k in o?o[k]:(...a)=>{if(k=='fillText')window.__t.push(String(a[0]));if(k=='stroke')window.__s++;if(k=='lineTo')window.__l++},set:(o,k,v)=>{o[k]=v;return true}});1");
(async()=>{
 const T=await load();T.ev('HTMLCanvasElement.prototype.getContext=function(){return null}');
 // ---- registration
 T.ev('$("q").value="";menu()');const mb=T.ev('$("pl").textContent');
 ck('parts menu lists the digital oscilloscope and the CRO under Instrument',/Digital oscilloscope/.test(mb)&&/CRO \(analog/.test(mb),mb.slice(-200));
 ck('the Oscilloscope tab exists in the bottom panel',T.ev('!!document.querySelector("#dock [data-d=scope]")'));
 T.ev('document.querySelector("#pl [data-add=dso]").click()');
 ck('adding a scope part opens its tab',T.ev('parts.some(p=>p.type=="dso")')&&T.ev('dockT')=='scope');
 ck('Wokwi-style type names for diagram.json and not I2C devices',T.ev('D.dso.t')=='board-dso'&&T.ev('D.cro.t')=='board-cro'&&!T.ev('D.dso.i2c')&&!T.ev('D.cro.i2c'));
 T.ev('parts=[];wires=[]');

 // ---- Blue Pill signals: PWM, GPIO, UART
 start(T,'scope_demo');upto(T,0.3);
 const c1=meas(T,0),c2=meas(T,1),c4=meas(T,3);
 ck('CH1 (PA0, TIM2 PWM): 1 kHz, 25 % duty, 3.3 V swing',near(c1.freq,1000,2)&&near(c1.duty,25,1)&&near(c1.vpp,3.3,0.05)&&near(c1.vmax,3.3,0.05),JSON.stringify(c1));
 ck('CH2 (PA6, TIM3 PWM): 2.5 kHz, 50 % duty',near(c2.freq,2500,5)&&near(c2.duty,50,1),JSON.stringify(c2));
 ck('CH4 (PB0, GPIO toggled by SysTick): 500 Hz, 50 % duty (exact event times)',near(c4.freq,500,1)&&near(c4.duty,50,1)&&near(c4.vpp,3.3,0.05),JSON.stringify(c4));
 const e3=edges(T,2),iv=e3.slice(1).map((e,i)=>e[0]-e3[i][0]).filter(x=>x>1e-5&&x<5e-4);
 ck('CH3 (PA9, USART1 TX, character U): bit time 104 us, idle level high before the first start bit',iv.length>20&&near(Math.min(...iv)*1e6,104.2,4)&&near(e3[0][1],3.3,0.05),(Math.min(...iv)*1e6)+' '+JSON.stringify(e3[0]));
 ck('probe channels are wired and the scope GND is on the circuit ground (no warning drawn)',(()=>{mock(T);T.ev('scRender(window.__ctx,800,560,part("osc1"))');return !T.ev('window.__t').some(s=>/GND is not connected/.test(s))})());
 mock(T);T.ev('scRender(window.__ctx,800,560,part("osc1"))');const tx=J(T,'window.__t');
 ck('DSO screen: status, time base, channel scales and a measurement panel with the frequency of CH1',tx.some(s=>/TRIG|AUTO|STOP/.test(s))&&tx.some(s=>/1 ms\/div/.test(s))&&tx.some(s=>/Freq\s+(1 kHz|999\.\d+ Hz)/.test(s))&&T.ev('window.__s')>=4&&T.ev('window.__l')>200,tx.join('|')+' strokes='+T.ev('window.__s')+' lineTo='+T.ev('window.__l'));
 // trigger
 const p=()=>'part("osc1")';
 const fr=J(T,`(()=>{const f=scFrame(${p()});return{ttr:f.ttr,t0:f.t0,t1:f.t1,trig:scState(${p()}).trig}})()`);
 const s1=J(T,`scSer(${p()},0)`);
 const vAt=(s,t)=>{let v=null;for(let i=0;i<s.t.length;i++){if(s.t[i]<=t)v=s.v[i];else break}return v};
 ck('trigger: a rising edge through 1.65 V on CH1 is found, shown at the screen centre, window = 10 divisions',fr.trig&&fr.ttr!=null&&vAt(s1,fr.ttr-1e-7)<1.65&&vAt(s1,fr.ttr+1e-7)>=1.65&&near(fr.t0,fr.ttr-0.005,1e-9)&&near(fr.t1-fr.t0,0.01,1e-9),JSON.stringify(fr));
 T.ev(`${p()}.attrs.tlev="5";${p()}.attrs.tmode="normal"`);const fn=J(T,`(()=>{const f=scFrame(${p()});return{t0:f.t0,same:f.t0==${JSON.stringify(fr.t0)}}})()`);
 ck('NORMAL mode: with no trigger the last triggered screen stays',fn.same,JSON.stringify(fn));
 T.ev(`${p()}.attrs.tmode="auto"`);const fa=J(T,`(()=>{const f=scFrame(${p()});return{t1:f.t1,now:simNow(),ttr:f.ttr}})()`);
 ck('AUTO mode: with no trigger the scope free-runs and shows the newest 10 ms',fa.ttr===null&&near(fa.t1,fa.now,1e-6),JSON.stringify(fa));
 T.ev(`${p()}.attrs.tlev="1.65"`);
 T.ev('setDock("scope");scDraw(true)');
 ck('the control panel lists the time base, trigger and four channels',T.ev('$("scCtl").querySelectorAll("select[data-k=tdiv],select[data-k=tsrc],select[data-k=v4],select[data-k=c3]").length')==4);
 T.ev('(()=>{const s=document.querySelector("#scCtl [data-k=tdiv]");s.value="0.002";s.dispatchEvent(new Event("change",{bubbles:true}))})()');
 ck('changing the time base in the panel changes the scope setting',T.ev(`${p()}.attrs.tdiv`)==='0.002');
 T.ev('(()=>{const c=document.querySelector("#scCtl [data-c=e4]");c.checked=false;c.dispatchEvent(new Event("change",{bubbles:true}))})()');
 ck('a channel can be switched off',T.ev(`${p()}.attrs.e4`)==='0');
 T.ev(`${p()}.attrs.e4="1";${p()}.attrs.tdiv="0.001"`);
 T.ev('document.querySelector("#scCtl [data-b=auto]").click()');
 ck('Autoset: time base for ~3 periods of CH1 (0.5 ms/div), 5 V/div for 3.3 V in a 2-division band, stacked positions, trigger at mid level',T.ev(`${p()}.attrs.tdiv`)==='0.0005'&&T.ev(`${p()}.attrs.v1`)==='5'&&T.ev(`${p()}.attrs.p1`)==='3'&&T.ev(`${p()}.attrs.p4`)==='-3'&&T.ev(`${p()}.attrs.tlev`)==='1.65',JSON.stringify(J(T,`${p()}.attrs`)));
 T.ev('document.querySelector("#scCtl [data-b=run]").click()');const held=J(T,`scFrame(${p()}).t0`);upto(T,0.36);
 ck('Stop freezes the screen while the simulation keeps running',T.ev(`scState(${p()}).hold`)===true&&near(J(T,`scFrame(${p()}).t0`),held,1e-12));
 T.ev('document.querySelector("#scCtl [data-b=run]").click()');
 T.ev(`${p()}.attrs.tlev="1.65";${p()}.attrs.tdiv="0.001"`);T.ev('document.querySelector("#scCtl [data-b=single]").click()');upto(T,0.40);
 const sh=T.ev(`scFrame(${p()}),scState(${p()}).hold`),t0s=J(T,`scState(${p()}).win.t0`);upto(T,0.45);
 ck('Single: the scope arms, captures the next trigger once and holds that screen',sh===true&&near(J(T,`scFrame(${p()}).t0`),t0s,1e-12)&&t0s>0.3,JSON.stringify([sh,t0s]));
 T.ev('stopSim()');

 // ---- ground reference
 start(T,'scope_demo');T.ev('wires=wires.filter(w=>!w.some(x=>x.startsWith("osc1:GND")))');upto(T,0.1);mock(T);T.ev('scRender(window.__ctx,800,560,part("osc1"))');
 ck('probe ground not connected: the screen says so (a probe needs the circuit ground)',J(T,'window.__t').some(s=>/GND is not connected/.test(s)),J(T,'window.__t').slice(0,6).join('|'));
 T.ev('stopSim()');

 // ---- CRO
 start(T,'cro_demo');upto(T,0.3);mock(T);T.ev('scRender(window.__ctx,800,560,part("cro1"))');const tc=J(T,'window.__t');
 ck('CRO screen: TIME/DIV, trigger lock and the two channel scales; both traces are drawn',tc.some(s=>/TIME\/DIV 1 ms/.test(s))&&tc.some(s=>/LOCK/.test(s))&&tc.some(s=>/CH2/.test(s))&&T.ev('window.__s')>=4&&T.ev('window.__l')>100,tc.join('|')+' strokes='+T.ev('window.__s')+' lineTo='+T.ev('window.__l'));
 T.ev('part("cro1").attrs.xy="1"');mock(T);T.ev('scRender(window.__ctx,800,560,part("cro1"))');
 ck('CRO X-Y mode draws CH1 against CH2',J(T,'window.__t').some(s=>/X-Y/.test(s))&&T.ev('window.__s')>=1);
 ck('CRO has two channels and its own controls (VOLTS/DIV, persistence, X-Y)',(()=>{T.ev('setDock("scope");$("scCtl").dataset.sig="";scDraw(true)');const h=T.ev('$("scCtl").innerHTML');return /VOLTS\/DIV/.test(h)&&/data-c="persist"/.test(h)&&/data-c="xy"/.test(h)&&!/CH3/.test(h)})());
 T.ev('stopSim()');

 // ---- HC-SR04: TRIG and ECHO
 start(T,'hcsr04_scope');upto(T,0.8);
 const tr=pulses(edges(T,0),1.65),ec=pulses(edges(T,1),1.65);
 ck('HC-SR04 TRIG pulse is 12 us wide at 3.3 V',tr.length>=1&&near((tr[0][1]-tr[0][0])*1e6,12,3)&&near(tr[0][2],3.3,0.05),JSON.stringify(tr[0]));
 ck('HC-SR04 ECHO is 5.0 V (sensor on the 5V pin) and 5831 us wide for 100 cm',ec.length>=1&&near((ec[0][1]-ec[0][0])*1e6,5831,12)&&near(ec[0][2],5.0,0.1),JSON.stringify(ec[0]));
 ck('ECHO rises about 300 us after the TRIG pulse ends',near((ec[0][0]-tr[0][1])*1e6,300,8),(ec[0][0]-tr[0][1])*1e6);
 T.ev('part("hc1").attrs.distance="30";ver++');upto(T,1.6);const ec2=pulses(edges(T,1),1.65);
 ck('after moving the target to 30 cm the echo is 1749 us wide',near((ec2[ec2.length-1][1]-ec2[ec2.length-1][0])*1e6,1749,12),(ec2[ec2.length-1][1]-ec2[ec2.length-1][0])*1e6);
 T.ev('stopSim()');

 // ---- DHT11: decode the 40-bit frame from what the scope recorded
 start(T,'dht11_scope');upto(T,2.2);
 const ed=edges(T,0),lows=[];for(let i=1;i<ed.length;i++)if(ed[i-1][1]<1.65&&ed[i][1]>=1.65){let j=i-1;while(j>0&&ed[j-1][1]<1.65)j--;lows.push([ed[j][0],ed[i][0]])}
 const st=lows.filter(l=>l[1]-l[0]>0.015)[0],after=ed.filter(e=>e[0]>st[1]-1e-9);
 ck('DHT11 start signal: the MCU holds DATA low for 20 ms',!!st&&near((st[1]-st[0])*1e3,20,0.5),st&&(st[1]-st[0])*1e3);
 const rel=st[1],E=after.slice(1).map(e=>e[0]);   // E[0] = response falling edge
 ck('sensor answers 30 us after the release: 80 us low, 80 us high',near((E[0]-rel)*1e6,30,3)&&near((E[1]-E[0])*1e6,80,3)&&near((E[2]-E[1])*1e6,80,3),[E[0]-rel,E[1]-E[0],E[2]-E[1]].map(x=>x*1e6));
 const bits=[],hw=[],lw=[];for(let i=0;i<40;i++){const rise=E[3+2*i],fall=E[4+2*i],w=(fall-rise)*1e6;hw.push(w);lw.push((rise-E[2+2*i])*1e6);bits.push(w>45?1:0)}
 const bytes=[0,1,2,3,4].map(b=>parseInt(bits.slice(b*8,b*8+8).join(''),2));
 ck('40 bits decoded from the scope edges: humidity 50, temperature 24, checksum 74',bytes.join()=='50,0,24,0,74',bytes.join());
 ck('every bit is 50 us low followed by 26 us (0) or 70 us (1) high',lw.every(x=>near(x,50,3))&&hw.every(x=>near(x,26,3)||near(x,70,3)),[Math.min(...lw),Math.max(...lw),Math.min(...hw),Math.max(...hw)]);
 const f2=J(T,'scFrame(part("osc1"))');
 ck('burst trigger: the sweep starts on the first rising edge (the release), then the hold-off ignores the bits inside the frame',f2.ttr!=null&&near(f2.ttr,rel,5e-6),JSON.stringify([f2.ttr,rel]));
 T.ev('stopSim()');

 // ---- I2C bus
 start(T,'eeprom_scope');upto(T,0.45);
 const scl=edges(T,0),sda=edges(T,1),sclHigh=t=>{let v=null;for(const e of scl){if(e[0]<=t)v=e[1];else break}return v!=null&&v>1.65};
 let starts=0,stops=0;for(let i=1;i<sda.length;i++){if(sda[i-1][1]>1.65&&sda[i][1]<1.65&&sclHigh(sda[i][0]))starts++;if(sda[i-1][1]<1.65&&sda[i][1]>1.65&&sclHigh(sda[i][0]))stops++}
 const rises=pulses(scl,1.65).map(x=>x[0]),per=rises.slice(1).map((t,i)=>t-rises[i]).filter(x=>x<1e-4).sort((a,b)=>a-b);
 ck('I2C on the scope: START (SDA falls while SCL is high) and STOP (SDA rises while SCL is high) are visible',starts>=2&&stops>=2,starts+'/'+stops);
 ck('I2C SCL clock is 100-400 kHz',per.length>10&&1/per[Math.floor(per.length/2)]>=90e3&&1/per[Math.floor(per.length/2)]<=420e3,per.length&&1/per[Math.floor(per.length/2)]);
 // the logic analyzer in probe mode must also tell SCL from SDA when pull-up resistors (which join nets for voltage purposes) are fitted
 T.ev(`parts.push({id:'la1',type:'la',x:340,y:420,attrs:{}});wires.push(['la1:D0','bluepill:PB10','green'],['la1:D1','bluepill:PB11','blue'],['la1:GND','bluepill:GND.2','black']);laSample()`);
 ck('logic analyzer probes on SCL and SDA resolve to PB10 and PB11 (not the same pin)',T.ev('LAalias["la1:D0"]')=='PB10'&&T.ev('LAalias["la1:D1"]')=='PB11',T.ev('JSON.stringify(LAalias)'));
 T.ev('stopSim()');

 // ---- layout: at desktop and phone sizes every text of the screen lies inside the canvas, with 4 channels, cursors on, and the CRO
 const lay=(id,W,H)=>{start(T,id);upto(T,0.05);T.ev('scSample()');T.ev(`window.__q=[];window.__cx=new Proxy({},{get:(o,k)=>k=='measureText'?(()=>({width:7})):k in o?o[k]:(...a)=>{if(k=='fillText')window.__q.push([String(a[0]),a[1],a[2],o.font])},set:(o,k,v)=>{o[k]=v;return true}});scRender(window.__cx,${W},${H},scParts()[0])`);const q=J(T,'window.__q');T.ev('stopSim()');return q};
 for(const [id,W,H] of [['scope_demo',800,400],['scope_demo',360,320],['scope_demo',360,260],['cro_demo',800,400],['cro_demo',360,300]]){const q=lay(id,W,H),bad=q.filter(t=>t[2]>H-2||t[1]<0||t[1]+t[0].length*6.6>W+1);
  ck(`${id} ${W}x${H}: all ${q.length} texts of the screen are inside the canvas`,q.length>3&&bad.length==0,JSON.stringify(bad.slice(0,3)))}
 // ---- LPC1768 board
 T.ev('setBoard("lpc1768")');T.ev('$("q").value="";menu()');
 ck('LPC1768 parts menu offers the oscilloscopes too',/Digital oscilloscope/.test(T.ev('$("pl").textContent')));
 start(T,'lpc_scope');upto(T,0.25);const l1=meas(T,0),l2=meas(T,1),e3l=edges(T,2),ivl=e3l.slice(3).map((e,i)=>e[0]-e3l[i+2][0]).filter(x=>x>1e-5&&x<5e-4);
 ck('LPC1768 timer interrupts: P2.0 = 1 kHz, P2.1 = 3.33 kHz, 50 % duty',near(l1.freq,1000,3)&&near(l1.duty,50,1)&&near(l2.freq,3333,12)&&near(l2.duty,50,1),JSON.stringify([l1.freq,l1.duty,l2.freq,l2.duty]));
 ck('LPC1768 UART0 stream of U: 104 us per bit, continuous frames',ivl.length>50&&near(Math.min(...ivl)*1e6,104,5),Math.min(...ivl)*1e6);
 T.ev('stopSim()');

 // ---- diagram round trip
 start(T,'lpc_scope');T.ev('part("osc1").attrs.tdiv="0.0002";part("osc1").attrs.tlev="2.5"');const dg=J(T,'toDiagram()');
 ck('diagram.json export carries the scope settings',dg.parts.some(q=>q.type=='board-dso'&&q.attrs.tdiv=='0.0002'&&q.attrs.tlev=='2.5'),JSON.stringify(dg.parts.map(q=>q.type)));
 T.ev(`applyDiagram(${JSON.stringify(dg)})`);
 ck('  and importing it restores the scope and its probes',T.ev('part("osc1").type')=='dso'&&T.ev('part("osc1").attrs.tdiv')=='0.0002'&&T.ev('wires.filter(w=>w[0].startsWith("osc1:")).length')==4,T.ev('parts.map(p=>p.type).join()'));
 T.ev('stopSim()');
 ck('no script errors in the page',T.errs.length==0,T.errs.join('|').slice(0,300));
 console.log(fails?'FAIL e2e_scope: '+fails:'PASS all oscilloscope checks');process.exit(fails?1:0);
})().catch(e=>{console.log('FAIL e2e_scope crashed: '+e.stack);process.exit(1)});
