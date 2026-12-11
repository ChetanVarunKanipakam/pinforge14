// PWM1 and the timer match outputs of the LPC1768 in the page: the servo sweeps, the buzzer plays a scale, and what is measured matches the registers.
const {load}=require('./harness');
let fails=0;const ck=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'   got '+x));if(!c)fails++};
const exIdx=(T,id)=>T.ev(`EXS.findIndex(e=>e.id=="${id}")`);
const pick=(T,id)=>T.ev(`$('ex').value=${exIdx(T,id)};$('ex').onchange()`);
const start=(T,id)=>{T.ev('if(run)stopSim()');pick(T,id);T.ev('doRun()');T.ev('clearInterval(fwTimer)')};
const sample=(T,tEnd,f)=>{const o=[];for(let i=0;i<200000&&T.ev('simT')<tEnd&&!T.ev('M.halted');i++){T.ev('fwTick()');o.push(f())}return o};
(async()=>{
 const T=await load();T.ev('HTMLCanvasElement.prototype.getContext=function(){return null}');
 T.ev('setBoard("lpc1768")');
 ck('LPC1768 parts menu offers the servo again',(T.ev('$("q").value="";menu();$("pl").textContent')).includes('Servo'));
 // ---- servo on PWM1.1
 start(T,'lpc_servo');
 const ang=()=>T.ev('devOf(part("sv1")).angle'),pw=()=>T.ev('devOf(part("sv1")).pw');
 const a=sample(T,3.2,()=>[T.ev('simT'),ang(),pw()]);
 const angles=a.map(x=>x[1]),pws=a.map(x=>x[2]).filter(x=>x>0).filter((x,i,l)=>i==0||x!==l[i-1]);   // each pulse once
 ck('servo example runs without halting',!T.ev('M.halted'),T.ev('M.halted'));
 ck('servo sweeps over most of its range (about 0 to 180 degrees)',Math.min(...angles.slice(10))<25&&Math.max(...angles)>155,Math.min(...angles.slice(10))+' '+Math.max(...angles));
 ck('measured servo pulses are 1.0 to 2.0 ms wide (the first PWM cycle is low, as measured on the board, so there is no long first pulse)',pws.length>20&&Math.min(...pws)>0.00095&&Math.max(...pws)<0.00205,Math.min(...pws)+' '+Math.max(...pws));
 // the angle follows the pulse width: 1.5 ms is the middle
 const mid=a.find(x=>x[2]>0.00148&&x[2]<0.00152);ck('a 1.5 ms pulse gives about 90 degrees',mid&&Math.abs(mid[1]-90)<6,JSON.stringify(mid));
 ck('PWM1.1 pin P2.0 is marked as a PWM output in the page',T.ev('PWMON["P2.0"]')==1);
 // no 5 V on the servo: it must not move
 T.ev('if(run)stopSim()');pick(T,'lpc_servo');T.ev('wires=wires.filter(w=>!w.some(x=>x.startsWith("psu1:5V")))');T.ev('doRun()');T.ev('clearInterval(fwTimer)');
 const b=sample(T,1.5,()=>ang());ck('without 5 V the servo does not move',Math.max(...b)-Math.min(...b)<1,Math.min(...b)+' '+Math.max(...b));
 // ---- buzzer on MAT2.0
 start(T,'lpc_buzzer');
 const f=sample(T,2.8,()=>T.ev('devOf(part("bz1")).freq'));
 const seen=n=>f.some(x=>Math.abs(x-n)<n*0.02);
 ck('buzzer example runs without halting',!T.ev('M.halted'),T.ev('M.halted'));
 ck('buzzer plays the scale: C4 262 Hz, E4 330 Hz, G4 392 Hz, C5 523 Hz are heard',[262,330,392,523].every(seen),JSON.stringify([...new Set(f.map(x=>Math.round(x)))].slice(0,20)));
 ck('MAT2.0 pin P0.6 is marked as a driven pin',T.ev('PWMON["P0.6"]')==1);
 // ---- the oscilloscope on a PWM1 pin and on a match-output pin
 T.ev('if(run)stopSim()');pick(T,'lpc_servo');T.ev("parts.push({id:'osc1',type:'dso',x:200,y:480,attrs:{}});wires.push(['osc1:CH1','lpc1768:P2.0','yellow'],['osc1:GND','lpc1768:GND.3','black'])");T.ev('doRun()');T.ev('clearInterval(fwTimer)');
 sample(T,1.0,()=>0);
 const m=JSON.parse(T.ev('JSON.stringify(scMeasure(part("osc1"),0,{t0:simNow()-0.3,t1:simNow()}))'));
 ck('oscilloscope on PWM1.1: 50 Hz, pulse 5 to 10 % of the period, 3.3 V high',m&&Math.abs(m.freq-50)<0.5&&m.duty>4.9&&m.duty<10.1&&Math.abs(m.vmax-3.3)<0.05,JSON.stringify(m));
 T.ev('if(run)stopSim()');pick(T,'lpc_buzzer');T.ev("parts.push({id:'osc1',type:'dso',x:200,y:480,attrs:{}});wires.push(['osc1:CH1','lpc1768:P0.6','yellow'],['osc1:GND','lpc1768:GND.3','black'])");T.ev('doRun()');T.ev('clearInterval(fwTimer)');
 sample(T,0.2,()=>0);
 const m2=JSON.parse(T.ev('JSON.stringify(scMeasure(part("osc1"),0,{t0:simNow()-0.1,t1:simNow()}))'));
 ck('oscilloscope on MAT2.0: the first note C4 is a 262 Hz square wave with 50 % duty',m2&&Math.abs(m2.freq-262)<3&&Math.abs(m2.duty-50)<1.5,JSON.stringify(m2));
 ck('no script errors in the page',T.errs.length==0,T.errs.join('|').slice(0,300));
 console.log(fails?'FAIL e2e_lpc_pwm: '+fails:'PASS all LPC PWM checks');process.exit(fails?1:0);
})();
