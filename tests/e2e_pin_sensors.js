// HC-SR04, DHT11 / DHT22, PIR, LDR, NTC and the 5 V supply part, used through the page on both boards (compiled firmware measures the pulses with a timer).
const {load}=require('./harness');
let fails=0;const ck=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'   got '+x));if(!c)fails++};
const J=(T,s)=>JSON.parse(T.ev('JSON.stringify('+s+')'));
const exIdx=(T,id)=>T.ev(`EXS.findIndex(e=>e.id=="${id}")`);
const pick=(T,id)=>T.ev(`$('ex').value=${exIdx(T,id)};$('ex').onchange()`);
const upto=(T,t)=>{for(let i=0;i<60000&&T.ev('simT')<t&&!T.ev('M.halted');i++)T.ev('fwTick()')};
const start=(T,id)=>{pick(T,id);T.ev('doRun()');T.ev('clearInterval(fwTimer)')};
const rerun=T=>{T.ev('stopSim()');T.ev('doRun()');T.ev('clearInterval(fwTimer)')};
const con=T=>T.ev('$("con").textContent');
const attr=(T,id,k,v)=>T.ev(`part("${id}").attrs["${k}"]="${v}";ver++`);
const dist=T=>{const m=[...con(T).matchAll(/distance = (\d+)\.(\d) cm   \(echo (\d+) us\)/g)];return m.length?{cm:+m[m.length-1][1]+m[m.length-1][2]/10,us:+m[m.length-1][3]}:null};
(async()=>{
 const T=await load();
 // ---- registration and diagram names
 const menu=()=>{T.ev('$("q").value="";menu()');return T.ev('$("pl").textContent')};
 const mb=menu();
 ck('Blue Pill parts menu lists the new sensors (HC-SR04, DHT11, DHT22, PIR, LDR, NTC)',['HC-SR04','DHT11','DHT22','PIR','LDR','NTC'].every(k=>mb.includes(k)),mb.slice(-300));
 ck('  and the 5 V supply under Power',/5 V supply/.test(mb));
 ck('Wokwi type names for diagram.json (hc-sr04, dht22, pir-motion-sensor, photoresistor-sensor, ntc-temperature-sensor)',['hcsr04:wokwi-hc-sr04','dht22:wokwi-dht22','pir:wokwi-pir-motion-sensor','ldr:wokwi-photoresistor-sensor','ntc:wokwi-ntc-temperature-sensor'].every(s=>{const[a,b]=s.split(':');return T.ev(`D["${a}"].t`)==b}));
 ck('sensors are not I2C devices (the bus code ignores them)',['hcsr04','dht11','dht22','pir','ldr','ntc','psu5'].every(t=>!T.ev(`D["${t}"].i2c`)));

 // ---- HC-SR04 on the Blue Pill
 start(T,'hcsr04_distance');upto(T,0.8);let d=dist(T);
 ck('HC-SR04: 100 cm reads 100.0 cm from an echo of 5831 us',!!d&&Math.abs(d.cm-100)<=0.2&&Math.abs(d.us-5831)<=12,JSON.stringify(d)+con(T).slice(-90));
 attr(T,'hc1','distance','30');upto(T,1.6);d=dist(T);ck('  changing the distance in the inspector takes effect at once (30 cm = 1749 us)',!!d&&Math.abs(d.cm-30)<=0.2&&Math.abs(d.us-1749)<=12,JSON.stringify(d));
 attr(T,'hc1','distance','2');upto(T,2.4);d=dist(T);ck('  2 cm (the minimum) gives 117 us',!!d&&Math.abs(d.us-117)<=8,JSON.stringify(d));
 attr(T,'hc1','distance','450');upto(T,3.2);ck('  beyond 4 m there is no echo and ECHO stays high ~38 ms: "out of range"',/out of range/.test(con(T)),con(T).slice(-80));
 ck('  the sensor is powered from the 5V pin',T.ev('devPower(part("hc1")).on')&&T.ev('devPower(part("hc1")).v')==5);
 T.ev('stopSim()');
 pick(T,'hcsr04_distance');T.ev('wires=wires.filter(w=>!w.some(x=>x.startsWith("hc1:VCC")))');T.ev('doRun()');T.ev('clearInterval(fwTimer)');upto(T,0.8);
 ck('  without VCC the sensor is dead and the program reports it instead of hanging',/no echo/.test(con(T))&&!dist(T),con(T).slice(-90));
 T.ev('stopSim()');
 pick(T,'hcsr04_distance');T.ev('wires=wires.map(w=>w[0]=="hc1:VCC"?["hc1:VCC","bluepill:3V3.2",w[2]]:w)');T.ev('doRun()');T.ev('clearInterval(fwTimer)');upto(T,0.8);
 ck('  powered from 3.3 V the HC-SR04 (needs 4.5 V) does not work, the HC-SR04P variant does',/no echo/.test(con(T))&&(attr(T,'hc1','model','HC-SR04P'),T.ev('I2CC={};devPower(part("hc1")).on')===true));
 T.ev('stopSim()');

 // ---- DHT11
 start(T,'dht11_read');upto(T,2.2);let c=con(T);
 ck('DHT11: reads 24 C and 50 % humidity with a valid checksum (start signal, 40 bits, 26 / 70 us timing)',/DHT11: 24 C   50 % humidity/.test(c),c);
 attr(T,'dh1','temperature','37');attr(T,'dh1','humidity','81');upto(T,4.6);
 ck('  new inspector values are read on the next request (37 C, 81 %)',/DHT11: 37 C   81 % humidity/.test(con(T)),con(T).slice(-80));
 T.ev('stopSim()');
 pick(T,'dht11_read');attr(T,'dh1','pullup','off');T.ev('doRun()');T.ev('clearInterval(fwTimer)');upto(T,2.2);
 ck('  a bare sensor without any pull-up cannot raise the line: the program reports DATA stays low',/stays low/.test(con(T))&&!/DHT11: \d/.test(con(T)),con(T).slice(-90));
 T.ev('stopSim()');
 pick(T,'dht11_read');T.ev('wires=wires.filter(w=>!w.some(x=>x.startsWith("dh1:VCC")))');T.ev('doRun()');T.ev('clearInterval(fwTimer)');upto(T,2.2);
 ck('  an unpowered sensor has no pull-up either: DATA stays low',/stays low/.test(con(T)),con(T).slice(-80));
 T.ev('stopSim()');
 ck('DHT22 data: 33.3 % and -12.5 C encode as 0x014D, 0x807D (sign bit) + checksum',(()=>{const b=J(T,'dhtBytes("dht22",{attrs:{temperature:"-12.5",humidity:"33.3"}})');return b.join()==[1,0x4D,0x80,0x7D,(1+0x4D+0x80+0x7D)&255].join()})());
 ck('DHT11 data: integers, decimals zero, checksum = sum of the four bytes',(()=>{const b=J(T,'dhtBytes("dht11",{attrs:{temperature:"24",humidity:"50"}})');return b.join()==[50,0,24,0,74].join()})());
 ck('DHT frame: response 80 us low + 80 us high, then 40 x (50 us low + 26 / 70 us high), final 50 us low',(()=>{const f=J(T,'dhtFrame(dhtBytes("dht11",{attrs:{temperature:"24",humidity:"50"}}))');return f[0].join()=='30,0'&&f[1].join()=='110,1'&&f[2].join()=='190,0'&&f[3][0]-f[2][0]==50&&f.length==3+79+2&&f[f.length-1][0]-f[f.length-2][0]==50})());

 // ---- PIR
 start(T,'pir_motion');upto(T,1.5);
 T.ev('I2CD.pir.act(part("pir1"),devOf(part("pir1")),"motion")');upto(T,2.0);
 ck('PIR: a trigger during warm-up is refused and logged',!/motion detected/.test(con(T))&&/warming up/.test(con(T)),con(T).slice(-60));
 upto(T,6.2);T.ev('I2CD.pir.act(part("pir1"),devOf(part("pir1")),"motion")');upto(T,6.6);
 ck('  after warm-up a trigger raises OUT, the program prints "motion detected" and the on-board LED (PC13, active low) turns on',/motion detected/.test(con(T))&&T.ev('S.PC13.o')===0,con(T).slice(-60)+T.ev('S.PC13.o'));
 upto(T,9.5);
 ck('  OUT falls after the 3 s hold time ("quiet again", LED off)',/quiet again/.test(con(T))&&T.ev('S.PC13.o')===1,con(T).slice(-60));
 T.ev('I2CD.pir.act(part("pir1"),devOf(part("pir1")),"motion")');upto(T,9.9);
 ck('  the sensor is blind for ~2.5 s after OUT falls: an immediate trigger is ignored',!/motion detected\r?\n[^]*motion detected/.test(con(T)),con(T).slice(-80));
 upto(T,12.2);T.ev('I2CD.pir.act(part("pir1"),devOf(part("pir1")),"motion")');upto(T,12.6);
 ck('  and works again afterwards',(con(T).match(/motion detected/g)||[]).length==2,(con(T).match(/motion detected/g)||[]).length);
 T.ev('stopSim()');

 // ---- LDR + NTC on the ADC
 start(T,'analog_sensors');upto(T,0.5);c=con(T);
 const ld=+(/light ADC = (\d+)/.exec(c)||[])[1],nt=/temperature = (-?\d+\.\d) C/.exec(c);
 ck('LDR at 500 lux reads ~3846 on the ADC (R_LDR = 647 ohm in a 10 k divider)',Math.abs(ld-3846)<=8,ld);
 ck('NTC at 24 C reads back as 24.0 C through the Steinhart formula in the firmware',!!nt&&Math.abs(+nt[1]-24)<=0.3,c.slice(-90));
 attr(T,'ntc1','temperature','-5');attr(T,'ldr1','lux','1');upto(T,1.2);c=con(T);const nt2=/temperature = (-?\d+\.\d) C/g,all=[...c.matchAll(nt2)];
 ck('  changing temperature to -5 C and light to 1 lux: the program follows (about -5 C, dark LED on)',Math.abs(+all[all.length-1][1]+5)<=0.5&&T.ev('S.PC13.o')===0,all[all.length-1][1]+' led='+T.ev('S.PC13.o'));
 ck('  the LDR module DO pin is low above the threshold and high below it',(()=>{T.ev('I2CC={}');const lo=J(T,'drvOf("ldr1:DO")');attr(T,'ldr1','lux','900');return lo===1&&T.ev('drvOf("ldr1:DO")')===0})());
 T.ev('stopSim()');

 // ---- LPC1768 board
 T.ev('setBoard("lpc1768")');
 const ml=menu();
 ck('LPC1768 parts menu lists the sensors and the 5 V supply',['HC-SR04','DHT11','PIR','LDR','NTC','5 V supply'].every(k=>ml.includes(k)),ml.slice(-200));
 start(T,'lpc_hcsr04');upto(T,0.9);d=dist(T);
 ck('LPC1768 HC-SR04: 100 cm with the 5 V supply part, Timer0 stopwatch (echo 5831 us)',!!d&&Math.abs(d.cm-100)<=0.2&&Math.abs(d.us-5831)<=12,JSON.stringify(d)+con(T).slice(-80));
 ck('  the 5 V supply part powers the sensor (5 V)',T.ev('devPower(part("hc1")).v')==5);
 attr(T,'hc1','distance','250');upto(T,1.9);d=dist(T);ck('  250 cm = 14578 us',!!d&&Math.abs(d.cm-250)<=0.3&&Math.abs(d.us-14578)<=15,JSON.stringify(d));
 T.ev('stopSim()');
 pick(T,'lpc_hcsr04');T.ev('wires=wires.filter(w=>!w.some(x=>x.startsWith("psu1:5V")))');T.ev('doRun()');T.ev('clearInterval(fwTimer)');upto(T,0.9);
 ck('  without the 5 V supply wired the board (3V3 only) cannot power it: ECHO just sits at the pin pull-up and the program never sees a pulse end',/echo never ended|no echo/.test(con(T))&&!dist(T),con(T).slice(-80));
 T.ev('stopSim()');
 start(T,'lpc_dht11');upto(T,2.3);
 ck('LPC1768 DHT11: open-drain line (FIODIR toggled), 24 C / 50 %',/DHT11: 24 C   50 % humidity/.test(con(T)),con(T));
 T.ev('stopSim()');
 start(T,'lpc_ldr_ntc');upto(T,0.7);c=con(T);const l2=+(/light ADC = (\d+)/.exec(c)||[])[1],n2=/temperature = (-?\d+\.\d) C/.exec(c);
 ck('LPC1768 LDR + NTC on AD0.5 / AD0.4: ~3846 and 24.0 C',Math.abs(l2-3846)<=8&&!!n2&&Math.abs(+n2[1]-24)<=0.3,c.slice(-100));
 T.ev('stopSim()');

 // ---- editing a part must not change the example it came from
 pick(T,'lpc_hcsr04');attr(T,'hc1','distance','77');pick(T,'lpc_hcsr04');
 ck('selecting the example again restores its own values (the edit did not leak into the example)',T.ev('part("hc1").attrs.distance')==='100',T.ev('part("hc1").attrs.distance'));
 // ---- diagram round trip
 start(T,'lpc_hcsr04');const dg=J(T,'toDiagram()');
 ck('diagram.json export carries the sensor types and attributes',dg.parts.some(p=>p.type=='wokwi-hc-sr04'&&p.id=='hc1'&&p.attrs.distance=='100')&&dg.parts.some(p=>p.type=='board-psu5'),JSON.stringify(dg.parts.map(p=>p.type)));
 T.ev(`applyDiagram(${JSON.stringify(dg)})`);
 ck('  and importing it restores them',T.ev('parts.some(p=>p.type=="hcsr04")')&&T.ev('parts.some(p=>p.type=="psu5")')&&T.ev('wires.length')==dg.connections.length,T.ev('parts.map(p=>p.type).join()'));
 T.ev('stopSim()');
 ck('no script errors in the page',T.errs.length==0,T.errs.join('|').slice(0,300));
 console.log(fails?'FAIL e2e_pin_sensors: '+fails:'PASS all pin-sensor checks');process.exit(fails?1:0);
})().catch(e=>{console.log('FAIL e2e_pin_sensors crashed: '+e.stack);process.exit(1)});
