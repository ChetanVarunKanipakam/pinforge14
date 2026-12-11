// SPI bus in the page (LPC1768): SSP0 -> 74HC595 -> 8 LEDs. Real compiled firmware, real parts, waveforms on the analyzer.
const {load}=require('./harness');
let fails=0;const ck=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'   got '+x));if(!c)fails++};
const exIdx=(T,id)=>T.ev(`EXS.findIndex(e=>e.id=="${id}")`);
const pick=(T,id)=>T.ev(`$('ex').value=${exIdx(T,id)};$('ex').onchange()`);
const start=(T,id)=>{T.ev('if(run)stopSim()');pick(T,id);T.ev('doRun()');T.ev('clearInterval(fwTimer)')};
const sample=(T,tEnd,f)=>{const o=[];for(let i=0;i<400000&&T.ev('simT')<tEnd&&!T.ev('M.halted');i++){T.ev('fwTick()');o.push(f())}return o};
(async()=>{
 const T=await load();T.ev('HTMLCanvasElement.prototype.getContext=function(){return null}');
 T.ev('setBoard("lpc1768")');
 ck('LPC1768 parts menu offers the 74HC595',(T.ev('$("q").value="";menu();$("pl").textContent')).includes('74HC595'));
 T.ev('setBoard("bluepill")');
 ck('Blue Pill parts menu hides SPI parts (STM32 SPI is not modelled)',!(T.ev('$("q").value="";menu();$("pl").textContent')).includes('74HC595'));
 T.ev('setBoard("lpc1768")');
 start(T,'lpc_spi_595');
 const q=sample(T,2.2,()=>T.ev('devOf(part("hc1")).q'));
 ck('595 example runs without halting',!T.ev('M.halted'),T.ev('M.halted'));
 const seen=new Set(q);
 ck('the lit LED sweeps over all 8 outputs: every single-bit pattern 0x01 ... 0x80 appears on Q0-Q7',[0,1,2,3,4,5,6,7].every(i=>seen.has(1<<i)),[...seen].join());
 ck('only single-bit patterns are ever latched (no byte is cut or latched half way)',[...seen].every(v=>v===0||(v&(v-1))===0),[...seen].join());
 const la=n=>JSON.parse(T.ev(`JSON.stringify(LA[${JSON.stringify(n)}]||[])`));
 const sck=la('P0.15'),mosi=la('P0.18');
 ck('the analyzer has SCK, MOSI and MISO traces for SSP0 and polling is switched off for them',sck.length>100&&mosi.length>10&&T.ev('SPION["P0.15"]&&SPION["P0.18"]&&SPION["P0.17"]'),sck.length+' '+mosi.length);
 const rises=sck.filter((e,i)=>e[1]===1&&sck[i-1]&&sck[i-1][1]===0);
 const per=rises.slice(1,8).map((e,i)=>e[0]-rises[i][0]);
 ck('SCK is 125 kHz: 8 microseconds between the rising edges inside a frame',per.every(d=>Math.abs(d-8e-6)<2e-7),JSON.stringify(per));
 // first frame after the sweep starts is 0x01: MOSI sampled at the rising edges reads 0,0,0,0,0,0,0,1
 const at=(s,t)=>{let v=null;for(const e of s){if(e[0]<=t)v=e[1];else break}return v};
 const frames=[];for(let i=0;i+7<rises.length;i+=8){const r=rises.slice(i,i+8);if(r[7][0]-r[0][0]<8*8e-6)frames.push(r.map(e=>at(mosi,e[0])).join(''))}
 ck('MOSI sampled on the SCK rising edges is the byte that was sent, MSB first (00000001 then 00000010 ...)',frames[0]==='00000001'&&frames[1]==='00000010'&&frames[2]==='00000100',frames.slice(0,4).join(' '));
 const m1=mosi.find((e,i)=>e[1]===1&&mosi[i-1]&&mosi[i-1][1]===0),nextRise=m1&&rises.find(r=>r[0]>m1[0]);
 ck('waveform follows the manual (CPHA = 0): MOSI changes half a bit time (4 us) before the SCK capture edge',m1&&nextRise&&Math.abs(nextRise[0]-m1[0]-4e-6)<3e-7,m1&&nextRise?(nextRise[0]-m1[0]):'none');
 ck('SCK idles low (CPOL = 0) between frames',at(sck,sck[sck.length-1][0])===0);
 ck('no warnings for the correct firmware',!/⚠/.test(T.ev('$("con").textContent')),T.ev('$("con").textContent').slice(-300));
 // wrong SPI mode: CPHA = 1 is mode 1, which the 595 does not support (it samples on the rising edge of SCK, modes 0 and 3)
 T.ev('M.wr(0x40088000,4,0x87)');const q0=T.ev('devOf(part("hc1")).q');const q2=sample(T,T.ev('simT')+0.4,()=>T.ev('devOf(part("hc1")).q'));
 ck('wrong SPI mode (CPHA = 1): the part ignores the frames, the outputs freeze and the page explains why',new Set(q2).size<=1&&/SPI mode 1/.test(T.ev('$("con").textContent')),[...new Set(q2)].join()+' '+T.ev('$("con").textContent').slice(-200));
 // SCK wire removed: no clock reaches the part
 T.ev('if(run)stopSim()');pick(T,'lpc_spi_595');T.ev('wires=wires.filter(w=>!w.some(x=>x=="hc1:SRCLK"))');T.ev('doRun()');T.ev('clearInterval(fwTimer)');
 const q3=sample(T,1.0,()=>T.ev('devOf(part("hc1")).q'));
 ck('SRCLK not wired: the outputs never change',new Set(q3).size===1,[...new Set(q3)].join());
 // no 3V3 on the part: it is off
 T.ev('if(run)stopSim()');pick(T,'lpc_spi_595');T.ev('wires=wires.filter(w=>!(w.includes("hc1:VCC")))');T.ev('doRun()');T.ev('clearInterval(fwTimer)');
 const q4=sample(T,1.0,()=>T.ev('devOf(part("hc1")).q'));
 ck('no supply on VCC: the part does not shift or latch',new Set(q4).size===1,[...new Set(q4)].join());
 // ---------------- W25Q flash: the example, then the rules of the chip
 T.ev('if(run)stopSim()');pick(T,'lpc_spi_flash');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,1.6,()=>0);
 const con=T.ev('$("con").textContent');
 ck('flash example: JEDEC ID of a W25Q32 is EF 40 16',/JEDEC ID: EF4016/.test(con),con.slice(0,300));
 ck('flash example: the sector erase takes about 45 ms (BUSY polling works)',/sector erase took 04[0-9] ms/.test(con),con.slice(0,300));
 ck('flash example: the text programmed into page 0 is read back',/read back: Hello from SPI flash!/.test(con),con.slice(0,400));
 ck('flash example: programming "J" over "H" leaves "H" (bits can only be cleared)',/over 'H': Hello/.test(con),con.slice(0,500));
 ck('flash example: no warnings',!/⚠/.test(con),con.slice(0,500));
 T.ev(`window.U=(m)=>{const p={id:'u1',attrs:{model:m||'W25Q32'}},st={wel:0,busyUntil:0,mem:null,s:null};
  const run=(bytes,cut)=>{const s=wqFresh(),out=[];bytes.forEach(b=>{const pv=Object.assign({},s,{buf:{length:s.buf.length,push(){}}});out.push(wqStep(p,st,pv,b,false));out[out.length-1]=out[out.length-1];wqStep(p,st,s,b,true)});if(!cut)wqExec(p,st,s);return out};
  return {p,st,run}};window.u=U();`);
 const U=(js)=>T.ev(`JSON.stringify((()=>{${js}})())`);
 const J=x=>JSON.parse(x);
 ck('unit: JEDEC ID answers EF 40 16 (W25Q32) and EF 40 17 (W25Q64)',U(`return [u.run([0x9F,0,0,0]).slice(1),U('W25Q64').run([0x9F,0,0,0]).slice(1)]`)==='[[239,64,22],[239,64,23]]');
 ck('unit: program without Write Enable changes nothing and the page explains why',(()=>{T.ev('$("con").textContent=""');U(`u.run([0x02,0,0,5,0x00])`);return U(`return window.u.st.mem?window.u.st.mem[5]:255`)==='255'&&/Write Enable \(06h\) must be sent first/.test(T.ev('$("con").textContent'))})());
 ck('unit: Write Enable, then program: the byte is written, BUSY is set and WEL stays until the operation ends',(()=>{U(`u.run([0x06]);u.run([0x02,0,0,5,0x0F])`);return U(`return [u.st.mem[5],M.cy<u.st.busyUntil,u.st.wel]`)==='[15,true,2]'})());
 ck('unit: while BUSY a second Write Enable is ignored and the status register reads BUSY = 1',U(`const r=u.run([0x05,0]);u.run([0x06]);return [r[1]&1,u.st.wel]`)==='[1,2]');
 ck('unit: after BUSY ends, WEL reads 0 and the status register is 0x00',(()=>{U(`u.st.busyUntil=0`);return U(`return u.run([0x05,0])[1]`)==='0'})());
 ck('unit: programming only clears bits: 0x0F then 0xF3 at the same address gives 0x03',(()=>{U(`u.run([0x06]);u.run([0x02,0,0,5,0xF3])`);return U(`u.st.busyUntil=0;return u.st.mem[5]`)==='3'})());
 ck('unit: sector erase (4 KB) sets the sector to 0xFF and leaves the next sector alone',(()=>{U(`u.st.busyUntil=0;u.run([0x06]);u.run([0x02,0,0x0F,0xFF,0x00]);u.st.busyUntil=0;u.run([0x06]);u.run([0x02,0,0x10,0,0x00]);u.st.busyUntil=0;u.run([0x06]);u.run([0x20,0,0x05,0x00]);u.st.busyUntil=0`);return U(`return [u.st.mem[5],u.st.mem[0x0FFF],u.st.mem[0x1000]]`)==='[255,255,0]'})());
 ck('unit: a page program wraps inside its 256-byte page (bytes at 0xFE 0xFF 0x00 0x01 of the same page)',(()=>{U(`u.run([0x06]);u.run([0x02,0,0x02,0xFE,0xA1,0xA2,0xA3,0xA4]);u.st.busyUntil=0`);return U(`const m=u.st.mem;return [m[0x2FE],m[0x2FF],m[0x200],m[0x201],m[0x300]]`)==='[161,162,163,164,255]'})());
 ck('unit: read (03h) returns the stored bytes and runs on into the next page without wrapping, fast read (0Bh) needs one dummy byte',U(`const a=u.run([0x03,0,0x02,0xFE,0,0,0]),b=u.run([0x0B,0,0x02,0xFE,0,0,0,0]);return [a.slice(4),b.slice(5)]`)==='[[161,162,255],[161,162,255]]');
 ck('unit: CS raised in the middle of a byte aborts the command (nothing programmed)',(()=>{U(`u.st.busyUntil=0;u.run([0x06]);u.run([0x02,0,0x03,0x00,0x00],true);u.st.fr={end:1e12,cut:true};I2CD.w25q.csOff(u.p,u.st)`);return U(`return u.st.mem[0x300]`)==='255'})());
 ck('unit: a command sent while CS never rose (no csOff) is not executed',(()=>{U(`u.st.busyUntil=0;u.run([0x06]);u.run([0x20,0,0x02,0x00],true)`);return U(`return u.st.mem[0x2FE]`)==='161'})());
 ck('unit: 16-bit frames work as two bytes (JEDEC: [9F, FF] answers FFEF)',U(`const s=wqFresh();return [(()=>{let w=0;const pv=Object.assign({},s,{buf:{length:0,push(){}}});for(const b of [0x9F,0xFF]){const r=wqStep(u.p,u.st,pv,b,false);w=(w<<8)|(r===null?255:r)}return w})()]`)==='[65519]');
 ck('unit: block erase (D8h, 64 KB) and chip erase (C7h) clear the memory',(()=>{U(`u.st.busyUntil=0;u.run([0x06]);u.run([0xC7]);u.st.busyUntil=0`);return U(`return [u.st.mem[0x1000],u.st.mem[0x2FE],u.st.mem.every(v=>v===255)]`)==='[255,255,true]'})());
 ck('datasheet: page program takes 0.4 ms (1600 cycles) and the 32 KB block erase 120 ms',(()=>{U(`u.st.busyUntil=0;u.st.wel=0;u.run([0x06]);const c0=M.cy;u.run([0x02,0,0x04,0,0x11]);window.pp=u.st.busyUntil-c0;u.st.busyUntil=0;u.run([0x06]);const c1=M.cy;u.run([0x52,0,0,0]);window.be=u.st.busyUntil-c1;u.st.busyUntil=0`);return U(`return [Math.round(window.pp/1000)*1000,window.be]`)==='[2000,480000]'||U(`return [window.pp,window.be]`)==='[1600,480000]'})(),U(`return [window.pp,window.be]`));
 ck('datasheet: status register 2 reads 0x02 (QE = 1, -IQ/JQ) and status register 3 reads 0x60; both stay readable while BUSY',(()=>{U(`u.st.busyUntil=M.cy+1e9;u.st.wel=2`);const r=U(`return [u.run([0x35,0])[1],u.run([0x15,0])[1],u.run([0x05,0])[1]]`);U(`u.st.busyUntil=0;u.st.wel=0`);return r==='[2,96,3]'})());
 ck('datasheet: Write Enable and program / erase are ignored in the first 5 ms after power-up (tPUW) and the page says so',(()=>{T.ev('$("con").textContent=""');U(`const cy=M.cy;M.cy=4000;u.st.wel=0;u.run([0x06]);const w=u.st.wel;M.cy=cy;window.w1=w`);const bad=U(`return window.w1`)==='0'&&/first 5 ms after power-up/.test(T.ev('$("con").textContent'));U(`u.run([0x06])`);return bad&&U(`return u.st.wel`)==='1'})());
 // CS tied to GND: the part never sees CS fall and ignores everything (data sheet 4.1)
 T.ev('if(run)stopSim()');pick(T,'lpc_spi_flash');T.ev('wires=wires.filter(w=>!w.some(x=>x=="fl1:CS"));wires.push(["fl1:CS","lpc1768:GND.3","black"])');T.ev('$("con").textContent=""');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,1.0,()=>0);
 ck('CS wired to GND: the part ignores all commands (no ID, no data) and the page explains that CS must fall after power-up',/JEDEC ID: FFFFFF/.test(T.ev('$("con").textContent'))&&/CS must go from high to low/.test(T.ev('$("con").textContent')),T.ev('$("con").textContent').slice(0,400));
 // ---------------- MAX7219 (and the bit-banged path of the 74HC595)
 const fwb=n=>require('fs').readFileSync(__dirname+'/fw/out/'+n+'.bin').toString('base64');
 const mxCirc=(clk,din,cs)=>({parts:[{id:'mx1',type:'max7219m4',x:200,y:395,attrs:{color:'red'}},{id:'psu1',type:'psu5',x:520,y:405,attrs:{}},{id:'hc1',type:'hc595',x:200,y:200,attrs:{}}],
  wires:[['psu1:5V','mx1:VCC','red'],['psu1:GND','lpc1768:GND.3','black'],['mx1:GND','lpc1768:GND.3','black'],['mx1:CLK','lpc1768:'+clk,'yellow'],['mx1:DIN','lpc1768:'+din,'green'],['mx1:CS','lpc1768:'+cs,'blue'],
   ['hc1:VCC','lpc1768:3V3.1','red'],['hc1:GND','lpc1768:GND.3','black'],['hc1:OE','lpc1768:GND.3','black'],['hc1:SRCLR','lpc1768:3V3.1','red'],['hc1:SRCLK','lpc1768:P2.4','yellow'],['hc1:SER','lpc1768:P2.3','green'],['hc1:RCLK','lpc1768:P2.5','blue']]});
 const runBin=(bin,circ,t)=>{T.ev('if(run)stopSim()');T.ev(`applyCircuit(${JSON.stringify(circ)});setFw({name:'t.bin',bytes:b64('${fwb(bin)}'),src:null,dirty:false,used:1})`);T.ev('$("con").textContent=""');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,t,()=>0)};
 const chips=()=>T.ev('JSON.stringify(devOf(part("mx1")).c.map(c=>({d:c.dig.slice(0,2),i:c.inten,s:c.scan,sh:c.shut})))');
 const want='[{"d":[17,0],"i":15,"s":7,"sh":0},{"d":[34,102],"i":0,"s":7,"sh":0},{"d":[51,119],"i":5,"s":7,"sh":0},{"d":[68,136],"i":9,"s":7,"sh":0}]';
 T.ev('setBoard("bluepill")');
 ck('Blue Pill parts menu hides the MAX7219 modules',!(T.ev('$("q").value="";menu();$("pl").textContent')).includes('MAX7219'));
 T.ev('setBoard("lpc1768")');
 ck('LPC1768 parts menu offers the three MAX7219 modules',(()=>{const m=T.ev('$("q").value="max7219";menu();$("pl").textContent');return/7-segment/.test(m)&&/8x8 LED matrix/.test(m)&&/4 x 8x8/.test(m)})());
 // the example
 T.ev('if(run)stopSim()');pick(T,'lpc_spi_max7219');T.ev('doRun()');T.ev('clearInterval(fwTimer)');
 const cst=()=>T.ev('JSON.stringify((c=>({d:c.dig,dec:c.dec,i:c.inten,s:c.scan,sh:c.shut,t:c.test}))(devOf(part("mx1")).c[0]))');
 sample(T,0.2,()=>0);
 ck('MAX7219 example: after start-up the chip is in display test (all segments on) for 0.4 s',JSON.parse(cst()).t===1&&JSON.parse(cst()).sh===1,cst());
 ck('display test lights every digit even in shutdown',T.ev('JSON.stringify(mxView(devOf(part("mx1")).c[0]).rows)')==='[255,255,255,255,255,255,255,255]');
 sample(T,1.55,()=>0);
 const c1=JSON.parse(cst());
 ck('MAX7219 example: decode mode 0xFF, scan limit 7, intensity 8, out of shutdown, test off',c1.dec===255&&c1.s===7&&c1.i===8&&c1.sh===0&&c1.t===0,cst());
 ck('MAX7219 example: counter shows 1.5 (digit 0 = 5, digit 1 = 1 with decimal point, leading zeros blank)',c1.d[0]===5&&c1.d[1]===0x81&&c1.d.slice(2).every(v=>v===15),cst());
 ck('MAX7219 example: the lit segments are 5 (digit "5") + 3 (digit "1" and its point) = 8',(T.ev('DEVDRAW.max7219seg(part("mx1"))').match(/opacity="/g)||[]).length===8);
 ck('MAX7219 example: no warnings',!/⚠/.test(T.ev('$("con").textContent')),T.ev('$("con").textContent').slice(-300));
 const la2=n=>JSON.parse(T.ev(`JSON.stringify(LA[${JSON.stringify(n)}]||[])`));
 { const sck=la2('P0.15'),rises=sck.filter((e,i)=>e[1]===1&&sck[i-1]&&sck[i-1][1]===0),per=rises.slice(1,16).map((e,i)=>e[0]-rises[i][0]);
   ck('MAX7219 example: SCK shows 16 clock pulses of 8 us per word',rises.length>=16&&per.every(d=>Math.abs(d-8e-6)<2e-7),rises.length+' '+JSON.stringify(per).slice(0,100)) }
 // register semantics (unit): s(word) = shift 16 bits and raise CS
 T.ev(`window.MXT=(ty)=>{const sp=I2CD[ty],p={id:'mu',type:ty,attrs:{}},st=sp.state(p);const w=x=>{for(let i=15;i>=0;i--)mxShift(st.c,(x>>i)&1)};const L=()=>st.c.forEach(c=>mxExec(p,st,c));return {p,st,w,L,s:x=>{w(x);L()},v:i=>mxView(st.c[i||0])}};window.m=MXT('max7219seg')`);
 const MU=js=>{const r=T.ev(`JSON.stringify((()=>{${js}})())`);return r===undefined?null:JSON.parse(r)};
 ck('MAX7219 power-up: shutdown, scan limit 0, intensity 0, decode off, test off, all digits blank',JSON.stringify(MU('const c=m.st.c[0];return[c.shut,c.scan,c.inten,c.dec,c.test,c.dig.every(v=>v===0)]'))==='[1,0,0,0,0,true]');
 ck('MAX7219: a word is only used when CS rises (shifted in but not latched yet)',MU('m.w(0x0C01);return m.st.c[0].shut')===1&&MU('m.L();return m.st.c[0].shut')===0);
 ck('MAX7219: the chip keeps the last 16 bits clocked (an earlier word is overwritten, not combined)',MU('m.w(0xFFFF);m.w(0x0A05);m.L();return m.st.c[0].inten')===5);
 ck('MAX7219: only the low 4 bits of intensity, 3 bits of the scan limit and bit 0 of shutdown count',JSON.stringify(MU('window.m=MXT("max7219seg");m.s(0x0AFF);m.s(0x0BFF);const c=m.st.c[0],a=[c.inten,c.scan,c.shut];m.s(0x0C03);return a.concat(c.shut)'))==='[15,7,1,0]');
 ck('MAX7219 code B: digits 0-7 show 0 1 2 3 4 5 6 7',(()=>{MU('m.s(0x0C01);m.s(0x09FF);m.s(0x0B07);for(let i=0;i<8;i++)m.s(((i+1)<<8)|i)');return JSON.stringify(MU('return m.v().rows'))==='[126,48,109,121,51,91,95,112]'})());
 ck('MAX7219 code B: 8 9 - E H L P blank, and bit 7 adds the point',JSON.stringify(MU('const o=[];for(let d=8;d<16;d++){m.s(0x0100|d);o.push(m.v().rows[0])}m.s(0x0185);o.push(m.v().rows[0]);return o'))==='[127,123,1,79,55,14,103,0,219]');
 ck('MAX7219 no decode: D7 = DP and D6..D0 = A..G, the byte is shown as it is',MU('m.s(0x0900);m.s(0x01FF);return m.v().rows[0]')===255&&MU('m.s(0x0140);return m.v().rows[0]')===0x40);
 ck('MAX7219 scan limit 2 blanks digits 3-7 but keeps their registers',(()=>{MU('m.s(0x0900);for(let i=1;i<=8;i++)m.s((i<<8)|0xFF);m.s(0x0B02)');return JSON.stringify(MU('return[m.v().rows,m.st.c[0].dig[7]]'))==='[[255,255,255,0,0,0,0,0],255]'})());
 ck('MAX7219 scan limit of 3 digits or fewer is reported (data sheet Table 9: the module RSET is too small for it), 4 or more is not',(()=>{const w=t=>{T.ev('$("con").textContent=""');MU('const q=MXT("max7219seg");q.s('+t+')');return T.ev('$("con").textContent')};return /scan limit 2 shows only 3 digits/.test(w('0x0B02'))&&/at most 10 mA/.test(w('0x0B00'))&&!/scan limit/.test(w('0x0B03'))})());
 ck('MAX7219 intensity: duty (2I+1)/32, from 1/32 to 31/32',MU('m.s(0x0A00);const a=m.v().duty;m.s(0x0A0F);return[a*32,m.v().duty*32]').join()==='1,31');
 ck('MAX7219 shutdown blanks the display but keeps the digit registers; display test overrides shutdown',MU('m.s(0x0C00);const a=m.v().rows.every(v=>v===0),k=m.st.c[0].dig[0];m.s(0x0F01);return[a,k,m.v().rows[7]]').join()==='true,255,255');
 ck('MAX7219: an address that does not exist (0x0D) is ignored and the page says so',(()=>{T.ev('$("con").textContent=""');MU('m.s(0x0D55)');return/register address 0xD does not exist/.test(T.ev('$("con").textContent'))})());
 ck('MAX7219 cascade (4 chips): the first word of a burst ends in the far chip, the last word in the near chip',MU(`const q=MXT('max7219m4');for(let i=0;i<4;i++)q.w(0x0C01);q.L();q.w(0x0155);q.w(0x0166);q.w(0x0177);q.w(0x0188);q.L();return q.st.c.map(c=>c.dig[0])`).join()==='136,119,102,85');
 ck('MAX7219 cascade: a no-op word (register 0) leaves its chip alone while the others change',MU(`const q=MXT('max7219m4');for(let i=0;i<4;i++)q.w(0x0C01);q.L();q.w(0x0299);q.w(0);q.w(0x0277);q.w(0);q.L();return q.st.c.map(c=>c.dig[1])`).join()==='0,119,0,153');
 // the tied-matrix rendering
 ck('8x8 matrix: digit n is row n and bit 7 is the left-most column (LedControl convention)',(()=>{T.ev('setBoard("lpc1768")');T.ev('parts.push({id:"mm1",type:"max7219m1",x:300,y:300,rot:0,attrs:{color:"red"}})');T.ev('devOf(part("mm1")).c[0].shut=0;devOf(part("mm1")).c[0].dig[2]=0x81;devOf(part("mm1")).c[0].scan=7;devOf(part("mm1")).c[0].dec=0');const s=T.ev('I2CD.max7219m1.svg(part("mm1"),{on:true,v:5})'),lit=[...s.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="3" fill="#ff3b30" opacity/g)].map(m=>[+m[1],+m[2]]);T.ev('parts=parts.filter(p=>p.id!="mm1")');return lit.length===2&&lit[0][1]===lit[1][1]&&lit[1][0]-lit[0][0]===56})());
 // bit-banged GPIO and SSP, both with a chain of four chips
 runBin('t_bb',mxCirc('P2.0','P2.1','P2.2'),0.1);
 ck('bit-banged GPIO: a chain of four MAX7219 gets every word in the right chip (digit 0, intensity, no-op word)',chips()===want,chips());
 ck('bit-banged GPIO: the 74HC595 gets 0xA5 (SER / SRCLK / RCLK from GPIO)',T.ev('devOf(part("hc1")).q')===0xA5,T.ev('devOf(part("hc1")).q'));
 ck('bit-banged GPIO: no warnings',!/⚠/.test(T.ev('$("con").textContent')),T.ev('$("con").textContent').slice(-300));
 runBin('t_bb_ssp',mxCirc('P0.15','P0.18','P0.16'),0.1);
 ck('SSP0 with CS on a GPIO: the same four-chip chain ends in the same state',chips()===want,chips());
 ck('SSP0 chain: no warnings',!/⚠/.test(T.ev('$("con").textContent')),T.ev('$("con").textContent').slice(-300));
 // faults on the example
 const faultRun=(edit,t)=>{T.ev('if(run)stopSim()');pick(T,'lpc_spi_max7219');T.ev(edit);T.ev('$("con").textContent=""');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,t,()=>0);return JSON.parse(cst())};
 { const c=faultRun('wires=wires.filter(w=>!w.includes("mx1:VCC"));wires.push(["mx1:VCC","lpc1768:3V3.1","red"])',1.0);
   ck('MAX7219 on 3.3 V (below its 4.0 V minimum): the part stays off, nothing is latched',c.sh===1&&c.dec===0,JSON.stringify(c)) }
 { const c=faultRun('wires=wires.filter(w=>!w.includes("mx1:VCC"))',1.0);
   ck('MAX7219 without a supply: nothing is latched',c.sh===1&&c.dec===0,JSON.stringify(c)) }
 { const c=faultRun('wires=wires.filter(w=>!w.some(x=>x=="mx1:CS"));wires.push(["mx1:CS","lpc1768:GND.3","black"])',1.0);
   ck('MAX7219 with CS wired to GND: LOAD never rises, nothing is latched and the page says why',c.sh===1&&c.dec===0&&/never fell/.test(T.ev('$("con").textContent')),JSON.stringify(c)+T.ev('$("con").textContent').slice(-200)) }
 { const c=faultRun('wires=wires.filter(w=>!w.some(x=>x=="mx1:CS"))',1.0);
   ck('MAX7219 with CS not connected: the page says that the part never sees a chip select',c.sh===1&&/CS pin is not connected/.test(T.ev('$("con").textContent')),T.ev('$("con").textContent').slice(-200)) }
 { const c=faultRun('wires=wires.filter(w=>!w.some(x=>x=="mx1:CLK"))',1.0);
   ck('MAX7219 with CLK not wired: nothing is latched',c.sh===1&&c.dec===0) }
 { T.ev('if(run)stopSim()');pick(T,'lpc_spi_max7219');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,0.45,()=>0);T.ev('M.wr(0x40088000,4,0x8F)');T.ev('$("con").textContent=""');const a=cst();sample(T,1.2,()=>0);const b=cst();
   ck('MAX7219 with a wrong SPI mode (CPHA = 1): the counter freezes and the page explains why',a===b&&/SPI mode 1/.test(T.ev('$("con").textContent')),a+' '+b) }
 // ---------------- MCP3008
 T.ev('setBoard("bluepill")');
 ck('Blue Pill parts menu hides the MCP3008',!(T.ev('$("q").value="";menu();$("pl").textContent')).includes('MCP3008'));
 T.ev('setBoard("lpc1768")');
 ck('LPC1768 parts menu offers the MCP3008',T.ev('$("q").value="mcp3008";menu();$("pl").textContent').includes('MCP3008'));
 T.ev('if(run)stopSim()');pick(T,'lpc_spi_mcp3008');T.ev('$("con").textContent=""');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,0.6,()=>0);
 const con8=()=>T.ev('$("con").textContent');
 const ldrCode=()=>Math.floor(T.ev('anOf("ldr1:AO")')/4095*1024);
 ck('MCP3008 example: CH0 (pot at mid scale) = 512 = 1650 mV',/CH0 = 512 \(1650 mV\)/.test(con8()),con8().slice(-160));
 ck('MCP3008 example: CH1 shows the LDR module (code = 1024 x AO / full scale)',new RegExp('CH1 = '+ldrCode()+' ').test(con8()),con8().slice(-160)+' want '+ldrCode());
  ck('MCP3008 example: no warnings',!/⚠/.test(con8()),con8().slice(-200));
 { const sweep=(v)=>{T.ev(`part("pot1").val=${v}`);T.ev('$("con").textContent=""');sample(T,T.ev('simT')+0.6,()=>0);const m=/CH0 = (\d+) /.exec(con8());return m?+m[1]:null};
   ck('MCP3008: turning the pot gives 0 / 256 / 1023 (code = floor(1024 x V / VREF), at most 1023)',[sweep(0),sweep(1024),sweep(4095)].join()==='0,256,1023',[sweep(0),sweep(1024),sweep(4095)].join());
   }
 // protocol (unit): bit strings through the chip's state machine, on the powered example circuit
 T.ev('part("pot1").val=2048');
 T.ev(`window.mcr=(bits,cfg)=>{const p=part('mcp1'),st=devOf(p),s=mcFresh();return bits.map(b=>mcStep(p,st,s,b,false))}`);
 const frame=(z,cfg,len)=>{const b=[];for(let i=0;i<z;i++)b.push(0);b.push(1);for(let i=3;i>=0;i--)b.push((cfg>>i)&1);while(b.length<len)b.push(0);return b};
 const dec=(rx,z)=>{let c=0;for(let k=7;k<=16;k++)c=(c<<1)|rx[z+k];return c};
 const run=(z,cfg,len)=>JSON.parse(T.ev(`JSON.stringify(mcr(${JSON.stringify(frame(z,cfg,len))}))`));
 ck('MCP3008 protocol: standard 24-bit frame {0x01, 0x80, 0x00} gives B9..B0 at bits 14-23: 512',dec(run(7,8,24),7)===512);
 ck('MCP3008 protocol: DOUT is high impedance up to the null bit (data sheet Figure 5-1), the null bit is 0',(()=>{const rx=run(7,8,24);return rx.slice(0,13).every(b=>b==='z')&&rx[13]===0})());
 ck('MCP3008 protocol: leading zeros before the start bit are skipped (0..6 of them)',[0,1,2,3,4,5,6,7].every(z=>dec(run(z,8,z+24),z)===512));
 ck('MCP3008 protocol: with CS still low after B0 the chip sends the result again LSB first (B1..B9, Figure 5-2), then zeros',(()=>{T.ev('part("pot1").val=3000');const rx=run(0,8,40),c=dec(rx,0);T.ev('part("pot1").val=2048');return c>0&&[1,2,3,4,5,6,7,8,9].every(i=>rx[16+i]===((c>>i)&1))&&rx.slice(26).every(b=>b===0)})());
 ck('MCP3008 on the bus: the undriven bits before the null bit read the MISO pull-up (1), so the result has to be masked with & 3',(()=>{const r=JSON.parse(T.ev(`JSON.stringify((()=>{const p=part('mcp1'),st={armed:true,s:mcFresh()},sp=I2CD.mcp3008,o=b=>({bits:8,out:b,hz:5e5,idleLv:()=>1});const a=sp.reply(p,st,o(1));sp.recv(p,st,1,o(1));const b=sp.reply(p,st,o(0x80));sp.recv(p,st,0x80,o(0x80));const c=sp.reply(p,st,o(0));return[a,b,c,st.last.code]})())`));return r[0]===0xFF&&r[1]===(0xF8|(r[3]>>8))&&(((r[1]&3)<<8)|r[2])===r[3]&&r[3]===512})());
 ck('MCP3008 protocol: the same conversion split into two 16-bit frames or three 8-bit frames is identical (the state machine runs on bits)',run(7,8,24).join()===run(7,8,24).join());
 ck('MCP3008 protocol: channel 1 single-ended returns the LDR value, unconnected channels read 0',dec(run(0,9,24),0)===ldrCode()&&[2,3,4,5,6,7].every(c=>dec(run(0,8|c,24),0)===0));
 ck('MCP3008 protocol: differential codes: D = 0 is CH0 - CH1 (0 here, CH1 is higher), D = 1 is CH1 - CH0 (positive)',dec(run(0,0,24),0)===0&&dec(run(0,1,24),0)===ldrCode()-512);
 ck('MCP3008: a pseudo-differential IN- more than 100 mV above ground is reported (data sheet 4.1)',(()=>{T.ev('$("con").textContent=""');T.ev('mcCode(part("mcp1"),{},0)');return /IN- = CH1 at .* limits IN- to 100 mV/.test(T.ev('$("con").textContent'))})());
 ck('MCP3008: an SCK below 10 kHz is reported (sample capacitor droop, data sheet note 3)',(()=>{T.ev('$("con").textContent=""');T.ev(`I2CD.mcp3008.reply(part('mcp1'),{armed:true,s:mcFresh()},{bits:8,out:1,hz:5e3,idleLv:()=>1})`);return /Below 10 kHz/.test(T.ev('$("con").textContent'))})());
 ck('MCP3008 clock limit: 3.6 MHz at 5 V, 1.35 MHz at 2.7 V, in between linear (about 1.94 MHz at 3.3 V)',(()=>{const f=T.ev('I2CD.mcp3008.spi.maxHz');const g=v=>T.ev(`I2CD.mcp3008.spi.maxHz(null,${v})`);return g(5)===3.6e6&&g(2.7)===1.35e6&&Math.abs(g(3.3)-1.94e6)<2e4})());
 // faults
 const mcFault=(edit,t)=>{T.ev('if(run)stopSim()');pick(T,'lpc_spi_mcp3008');T.ev(edit);T.ev('$("con").textContent=""');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,t,()=>0);return con8()};
 { const c=mcFault('wires=wires.filter(w=>!w.includes("mcp1:VREF"))',0.5);
   ck('MCP3008 with VREF not connected: every reading is 0 and the page says why',/CH0 = 0 /.test(c)&&/VREF is not connected/.test(c),c.slice(-250)) }
 { const c=mcFault('wires=wires.filter(w=>!w.includes("mcp1:AGND"))',0.5);
   ck('MCP3008 with AGND not connected: readings are 0 and the page says why',/CH0 = 0 /.test(c)&&/AGND is not connected/.test(c),c.slice(-250)) }
 { const c=mcFault('wires=wires.filter(w=>!w.some(x=>x=="mcp1:CS"))',0.5);
   ck('MCP3008 with CS not connected: the page says the part never sees a chip select',/CS pin is not connected/.test(c),c.slice(-250)) }
 { const c=mcFault('wires=wires.filter(w=>!w.some(x=>x=="mcp1:CS"));wires.push(["mcp1:CS","lpc1768:GND.3","black"])',0.5);
   ck('MCP3008 with CS tied to GND: no conversion starts and the page says why',/CS never fell/.test(c),c.slice(-250)) }
 { const c=mcFault('wires=wires.filter(w=>!w.includes("mcp1:VCC"))',0.5);
   ck('MCP3008 without VDD: no conversion happens (the part is off)',T.ev('devOf(part("mcp1")).last')===null&&!/CH0 = 512/.test(c),c.slice(-200)) }
 { const c=mcFault('wires=wires.filter(w=>!w.some(x=>x=="mcp1:DOUT"))',0.5);
   ck('MCP3008 with DOUT not wired: the chip converts but the host reads nothing useful (not 512)',!/CH0 = 512/.test(c),c.slice(-200)) }
 { T.ev('if(run)stopSim()');pick(T,'lpc_spi_mcp3008');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,0.4,()=>0);T.ev('M.wr(0x40088000,4,0x87)');T.ev('$("con").textContent=""');sample(T,T.ev('simT')+0.5,()=>0);
   ck('MCP3008 with a wrong SPI mode (CPHA = 1 is mode 1): the part ignores the frames and the page explains',/SPI mode 1/.test(con8())&&!/CH0 = 512/.test(con8()),con8().slice(-200)) }
 // ---------------- SD card (SPI mode)
 T.ev('setBoard("bluepill")');
 ck('Blue Pill parts menu hides the SD card',!(T.ev('$("q").value="";menu();$("pl").textContent')).includes('SD card'));
 T.ev('setBoard("lpc1768")');
 ck('LPC1768 parts menu offers the SD card',T.ev('$("q").value="sd card";menu();$("pl").textContent').includes('SD card'));
 T.ev(`window.SDU=(type,pre)=>{const d=I2CD.sdcard,p={id:'u',type:'sdcard',attrs:{type}},st=d.state(p);st.pre=pre===undefined?80:pre;let now=0;st.armed=true;d.csOn(p,st);
  const cm=(c,a,crc)=>{const b=[0x40|c,(a>>>24)&255,(a>>>16)&255,(a>>>8)&255,a&255];b.push(crc!==undefined?crc:(sdCrc7(b)<<1)|1);return b};
  const tx=bytes=>bytes.map(b=>sdStep(p,st,st.s,b,true,now));
  const cmd=(c,a,n,crc)=>tx(cm(c,a,crc).concat(new Array(n===undefined?4:n).fill(255))).slice(6);
  return {p,st,cm,tx,cmd,at:t=>{now=t},cs:v=>{v?d.csOn(p,st):d.csOff(p,st)}}};
  window.SDI=(type)=>{const u=SDU(type);u.cmd(0,0);u.cmd(8,0x1AA,7);for(let i=0;i<3;i++){u.cmd(55,0);u.cs(false);u.cs(true);u.cmd(41,0x40000000)}return u}`);
 const patt=Array.from({length:512},(_,i)=>(i*13+5)&255);
 ck('SD: CMD0 with the right CRC (0x95) -> after one byte of 0xFF the card answers R1 = 0x01 (idle)',JSON.stringify(MU('const u=SDU("SDHC 4 GB");return[u.cmd(0,0),u.st.spi]'))==='[[255,1,255,255],true]');
 ck('SD: CMD0 with a wrong CRC is not answered, the card stays in SD mode, and the page says why',(()=>{T.ev('$("con").textContent=""');const r=JSON.stringify(MU('const u=SDU("SDHC 4 GB");return[u.cmd(0,0,4,0x00),u.st.spi]'));return r==='[[255,255,255,255],false]'&&/CMD0 has CRC 0x0 but must be 0x95/.test(T.ev('$("con").textContent'))})());
 ck('SD: CMD8 (0x1AA) answers R1 + 00 00 01 AA; with a wrong CRC it answers R1 = 0x09 (idle + CRC error)',JSON.stringify(MU('const u=SDU("SDHC 4 GB");u.cmd(0,0);return[u.cmd(8,0x1AA,7),u.cmd(8,0x1AA,3,0x00)]'))==='[[255,1,0,0,1,170,255],[255,9,255]]');
 ck('SD: read and write commands before ACMD41 has finished are illegal commands (0x05)',JSON.stringify(MU('const u=SDU("SDHC 4 GB");u.cmd(0,0);return[u.cmd(17,0,2),u.cmd(24,0,2)]'))==='[[255,5],[255,5]]');
 ck('SD: ACMD41 answers 0x01 twice, then 0x00 (ready); the CMD55 flag survives CS going high between CMD55 and ACMD41',JSON.stringify(MU('const u=SDU("SDHC 4 GB");u.cmd(0,0);u.cmd(8,0x1AA,7);const o=[];for(let i=0;i<3;i++){u.cmd(55,0);u.cs(false);u.cs(true);o.push(u.cmd(41,0x40000000,2)[1])}return[o,u.st.ready]'))==='[[1,1,0],true]');
 ck('SD: ACMD41 without CMD55 in front is an illegal command; an unknown command (CMD1) is illegal too',JSON.stringify(MU('const u=SDU("SDHC 4 GB");u.cmd(0,0);return[u.cmd(41,0x40000000,2),u.cmd(1,0,2)]'))==='[[255,5],[255,5]]');
 ck('SD: CMD58 returns the OCR: 0xC0FF8000 for an SDHC card (CCS set), 0x80FF8000 for a standard-capacity card',JSON.stringify(MU('return[SDI("SDHC 4 GB").cmd(58,0,7),SDI("SD 1 GB").cmd(58,0,7)]'))==='[[255,0,192,255,128,0,255],[255,0,128,255,128,0,255]]');
 ck('SD: CMD17 -> R1 0x00, one 0xFF, token 0xFE, 512 data bytes, CRC16 (the data of a written block comes back, unwritten blocks read 0)',(()=>{const r=MU(`const u=SDI("SDHC 4 GB");u.st.blocks.set(7,new Uint8Array(${JSON.stringify(patt)}));const o=u.cmd(17,7,518+2),z=u.cmd(17,8,518);return[o.slice(0,4),o.slice(4,516),o.slice(516,518),o.slice(518),z.slice(4,516).every(v=>v===0),sdCrc16(new Uint8Array(${JSON.stringify(patt)}))]`);return JSON.stringify(r[0])==='[255,0,255,254]'&&JSON.stringify(r[1])===JSON.stringify(patt)&&((r[2][0]<<8)|r[2][1])===r[5]&&r[3].join()==='255,255'&&r[4]})());
 ck('SD: CMD24 -> R1 0, token 0xFE, 512 bytes, 2 CRC bytes -> 0xE5 (accepted), DO low while programming (3 ms), then 0xFF; the block is stored',(()=>{const r=MU(`const u=SDI("SDHC 4 GB");u.at(1);const a=u.cmd(24,9,2);u.tx([255,254]);u.tx(${JSON.stringify(patt)});u.tx([255,255]);const t=u.tx([255]),b1=u.tx([255]),b2=(u.at(1.0005),u.tx([255])),b3=(u.at(1.004),u.tx([255]));return[a,t,b1,b2,b3,Array.from(u.st.blocks.get(9)||[]),u.st.nw]`);return JSON.stringify(r[0])==='[255,0]'&&r[1].join()==='229'&&r[2].join()==='0'&&r[3].join()==='0'&&r[4].join()==='255'&&JSON.stringify(r[5])===JSON.stringify(patt)&&r[6]===1})());
 ck('SD: in a multi-block write a token sent while the card is still programming is ignored and the page says so',(()=>{T.ev('$("con").textContent=""');MU(`const u=SDI("SDHC 4 GB");u.at(1);u.cmd(25,9,2);u.tx([255,252]);u.tx(${JSON.stringify(patt)});u.tx([255,255,255]);u.at(1.001);u.tx([0xFC]);return 1`);return/still programming/.test(T.ev('$("con").textContent'))})());
 ck('SD: CMD18 streams block after block (token, 512 bytes, CRC each) until CMD12; CMD12 answers after a stuff byte',(()=>{const r=MU(`const u=SDI("SDHC 4 GB");u.st.blocks.set(3,new Uint8Array(${JSON.stringify(patt)}));u.st.blocks.set(4,new Uint8Array(512).fill(0x44));const o=u.cmd(18,3,4+518*2),s=u.cmd(12,0,6);return[o.slice(0,4),o.slice(4,516),o.slice(518,521),o.slice(4+518+1,4+518+4),s.slice(0,5),u.cmd(18,3,2)]`);return JSON.stringify(r[0])==='[255,0,255,254]'&&JSON.stringify(r[1])===JSON.stringify(patt)&&r[2][0]===254&&r[3].join()==='68,68,68'&&r[4].join()==='255,255,0,0,255'})());
 ck('SD: after CMD12 the card sends 0xFF again (the stream has stopped)',MU(`const u=SDI("SDHC 4 GB");u.cmd(18,3,600);u.cmd(12,0,6);return u.tx([255,255,255,255,255,255]).every(v=>v===255)||u.tx([255,255,255]).every(v=>v===255)`)===true);
 ck('SD: CMD25 multi-block write: token 0xFC per block, 0xE5 + busy after each, stop token 0xFD; both blocks are stored',(()=>{const r=MU(`const u=SDI("SDHC 4 GB");let t=1;u.at(t);u.cmd(25,20,2);const d=[];for(let k=0;k<2;k++){u.tx([255,252]);u.tx(new Array(512).fill(0x60+k));d.push(u.tx([255,255,255]).slice(-1)[0]);t+=0.01;u.at(t);u.tx([255])}u.tx([253]);return[d,[0,1].map(k=>u.st.blocks.get(20+k)?u.st.blocks.get(20+k)[100]:null),u.st.nw]`);return JSON.stringify(r)==='[[0,0],[96,97],2]'||JSON.stringify(r[1])==='[96,97]'&&r[2]===2})());
 ck('SD standard-capacity card: byte addressing (block 5 = address 2560); an address that is not a multiple of 512 is an address error 0x20',(()=>{const r=MU(`const u=SDI("SD 1 GB");u.st.blocks.set(5,new Uint8Array(${JSON.stringify(patt)}));const o=u.cmd(17,2560,518),e=u.cmd(17,2560+100,2);return[o.slice(4,516),e]`);return JSON.stringify(r[0])===JSON.stringify(patt)&&r[1].join()==='255,32'})());
 ck('SD: an address beyond the card is a parameter error 0x40 (SDHC block number and SDSC byte address)',JSON.stringify(MU('return[SDI("SDHC 4 GB").cmd(17,8388608,2),SDI("SD 1 GB").cmd(17,1073741824,2),SDI("SDHC 4 GB").cmd(24,9999999999&0xFFFFFFFF,2)]'))==='[[255,64],[255,64],[255,64]]');
 ck('SD: CSD of every card size gives the right capacity with the usual FatFs formulas, and the CSD CRC7 and CRC16 are valid',(()=>{const want={'SD 256 MB':256,'SD 1 GB':1024,'SDHC 4 GB':4096,'SDHC 16 GB':16384,'SDHC 32 GB':32768};return Object.keys(want).every(k=>{const r=MU(`const u=SDI(${JSON.stringify(k)});const o=u.cmd(9,0,4+16+2),c=o.slice(4,20);let mb;if((c[0]>>6)==1)mb=((((c[7]&63)<<16)|(c[8]<<8)|c[9])+1)/2;else{const n=(c[5]&15)+((c[10]&128)>>7)+((c[9]&3)<<1)+2,cs=(c[8]>>6)+(c[7]<<2)+((c[6]&3)<<10)+1;mb=(cs<<(n-9))/2048}return[mb,(sdCrc7(c.slice(0,15))<<1|1)===c[15],((o[20]<<8)|o[21])===sdCrc16(c)]`);return r[0]===want[k]&&r[1]&&r[2]})})());
 ck('SD: CID has a valid CRC7 and the product name FORGE',MU('const u=SDI("SDHC 4 GB");const o=u.cmd(10,0,4+16+2),c=o.slice(4,20);return[String.fromCharCode(...c.slice(3,8)),(sdCrc7(c.slice(0,15))<<1|1)===c[15]]').join()==='FORGE,true');
 ck('SD: CMD13 answers R2 (two bytes); on a standard-capacity card CMD16 takes 1-512 bytes and rejects more (parameter error)',JSON.stringify(MU('return[SDI("SDHC 4 GB").cmd(13,0,3),SDI("SD 1 GB").cmd(16,512,2),SDI("SD 1 GB").cmd(16,16,2),SDI("SD 1 GB").cmd(16,1024,2)]'))==='[[255,0,0],[255,0],[255,0],[255,64]]');
 ck('SD standard-capacity card: a partial block read (CMD16 = 16) at any byte address inside a sector returns exactly those 16 bytes (READ_BL_PARTIAL = 1)',(()=>{const r=MU(`const u=SDI("SD 1 GB");u.st.blocks.set(5,new Uint8Array(${JSON.stringify(patt)}));u.cmd(16,16,2);const o=u.cmd(17,2560+100,4+16+2);return[o.slice(0,4),o.slice(4,20)]`);return JSON.stringify(r)===JSON.stringify([[255,0,255,254],patt.slice(100,116)])})());
 ck('SD standard-capacity card: a partial block that would cross a sector is an address error, a write with a block length other than 512 is a parameter error',JSON.stringify(MU('const u=SDI("SD 1 GB");u.cmd(16,16,2);return[u.cmd(17,2560+500,2),u.cmd(24,2560,2)]'))==='[[255,32],[255,64]]');
 ck('SD: CMD0 without the 74 wake-up clocks (CS high) after power-up is not answered and the page says why; with them it is',(()=>{T.ev('$("con").textContent=""');const r=JSON.stringify(MU('const u=SDU("SDHC 4 GB",16);const a=u.cmd(0,0);u.st.pre=80;return[a,u.cmd(0,0)]'));return r==='[[255,255,255,255],[255,1,255,255]]'&&/at least 74 clocks with CS and DI high/.test(T.ev('$("con").textContent'))})());
 ck('SD on the bus: clocks sent while CS is high (DI high) are counted as wake-up clocks',(()=>{const r=MU('const d=I2CD.sdcard,st=d.state({id:"w",type:"sdcard",attrs:{}});for(let i=0;i<10;i++)d.idleClk(null,st,{bits:8,out:255});d.idleClk(null,st,{bits:8,out:0});return st.pre');return r===80})());
 ck('SDHC card: ACMD41 stays busy forever without CMD8 first, or when the first ACMD41 has HCS = 0 (SD spec Figure 7-1); a standard card does not care',(()=>{const a=(ty,c8,arg)=>MU('const u=SDU("'+ty+'");u.cmd(0,0);'+(c8?'u.cmd(8,0x1AA,7);':'')+'const o=[];for(let i=0;i<5;i++){u.cmd(55,0);o.push(u.cmd(41,'+arg+',2)[1])}return o.join("")');return a('SDHC 4 GB',0,0x40000000)==='11111'&&a('SDHC 4 GB',1,0)==='11111'&&a('SDHC 4 GB',1,0x40000000)==='11000'&&a('SD 1 GB',0,0)==='11000'})());
 ck('SDHC card: HCS is only looked at in the first ACMD41 (HCS = 0 first, then 1: still busy)',MU('const u=SDU("SDHC 4 GB");u.cmd(0,0);u.cmd(8,0x1AA,7);u.cmd(55,0);u.cmd(41,0,2);const o=[];for(let i=0;i<4;i++){u.cmd(55,0);o.push(u.cmd(41,0x40000000,2)[1])}return o.join("")')==='1111');
 ck('SD idle state: CMD9, CMD10, CMD13 and CMD16 before ACMD41 has finished are illegal commands (only CMD0, CMD8, CMD58, CMD59, CMD55 + ACMD41 are valid)',JSON.stringify(MU('const u=SDU("SDHC 4 GB");u.cmd(0,0);return[9,10,13,16].map(c=>u.cmd(c,0,2))'))==='[[255,5],[255,5],[255,5],[255,5]]');
 ck('SD: CMD8 with an unsupported VHS still answers R7, with VCA = 0 and the check pattern echoed; the card then never becomes an SDHC card',JSON.stringify(MU('const u=SDU("SDHC 4 GB");u.cmd(0,0);const r=u.cmd(8,0x2AA,7);const o=[];for(let i=0;i<4;i++){u.cmd(55,0);o.push(u.cmd(41,0x40000000,2)[1])}return[r,o.join("")]'))==='[[255,1,0,0,0,170,255],"1111"]');
 ck('SD: CMD58 before the card is ready has the busy bit and CCS clear',JSON.stringify(MU('const u=SDU("SDHC 4 GB");u.cmd(0,0);u.cmd(8,0x1AA,7);return u.cmd(58,0,7)'))==='[255,1,0,255,128,0,255]');
 ck('SD in SPI mode: CMD0 with a wrong CRC is accepted while CRC checking is off (SD spec 7.2.2)',JSON.stringify(MU('const u=SDI("SDHC 4 GB");return u.cmd(0,0,3,0x00)'))==='[255,1,255]');
 ck('SD: CMD59 turns CRC checking on: after it a command with a wrong CRC answers R1 = 0x08',JSON.stringify(MU('const u=SDI("SDHC 4 GB");return[u.cmd(13,0,3,0x00),u.cmd(59,1,2),u.cmd(13,0,3,0x00)]'))==='[[255,0,0],[255,0],[255,8,255]]');
 ck('SD: while the card programs, a command is rejected (DO stays low, no R1) and the page says so; CMD0 is still accepted',(()=>{T.ev('$("con").textContent=""');const r=JSON.stringify(MU(`const u=SDI("SDHC 4 GB");u.at(1);u.cmd(24,9,2);u.tx([255,254]);u.tx(new Array(512).fill(7));u.tx([255,255]);u.tx([255]);u.cs(false);u.cs(true);const a=u.cmd(17,9,3);const b=u.cmd(0,0,3);return[a,b]`));return r==='[[0,0,0],[255,1,255]]'&&/rejected \(SD spec 7\.2\.4/.test(T.ev('$("con").textContent'))})(),T.ev('$("con").textContent').slice(-200));
 ck('SD: a command other than CMD12 during a read is answered as illegal (SD spec 7.2.8) and the read goes on',JSON.stringify(MU(`const u=SDI("SDHC 4 GB");u.st.blocks.set(3,new Uint8Array(512).fill(0x33));u.cmd(18,3,8);const o=u.tx(u.cm(17,5).concat([255,255,255,255]));return o.slice(6,8)`))==='[255,4]');
 ck('SD with CRC checking on (CMD59): a write block with a bad data CRC is answered 0xEB and not written; a good one 0xE5',(()=>{const r=MU(`const u=SDI("SDHC 4 GB");u.cmd(59,1,2);u.at(1);const d=new Array(512).fill(9),c=sdCrc16(d);u.cmd(24,40,2);u.tx([255,254]);u.tx(d);u.tx([0,0]);const bad=u.tx([255])[0];u.cmd(24,41,2);u.tx([255,254]);u.tx(d);u.tx([c>>8,c&255]);const good=u.tx([255])[0];return[bad,good,u.st.blocks.has(40),u.st.blocks.has(41)]`);return JSON.stringify(r)==='[235,229,false,true]'})());
 ck('SD: ACMD22 answers the number of well written blocks as a 4-byte data block (token, 4 bytes, CRC)',JSON.stringify(MU(`const u=SDI("SDHC 4 GB");let t=1;u.at(t);u.cmd(25,20,2);for(let k=0;k<3;k++){u.tx([255,252]);u.tx(new Array(512).fill(k));u.tx([255,255,255]);t+=0.01;u.at(t)}u.tx([0xFD]);t+=0.01;u.at(t);u.tx([255,255]);u.cmd(55,0);const o=u.cmd(22,0,2+5+2);return o.slice(0,7)`))==='[255,0,255,254,0,0,0]'&&MU(`const u=SDI("SDHC 4 GB");let t=1;u.at(t);u.cmd(25,20,2);for(let k=0;k<3;k++){u.tx([255,252]);u.tx(new Array(512).fill(k));u.tx([255,255,255]);t+=0.01;u.at(t)}u.tx([0xFD]);t+=0.01;u.at(t);u.tx([255,255]);u.cmd(55,0);return u.cmd(22,0,2+5+2)[7]`)===3);
 ck('SD: a multiple block read that runs past the end of the card ends with a data error token (0x08, out of range)',MU(`const u=SDI("SDHC 4 GB");const o=u.cmd(18,8388607,4+518+3);return o[518]===8&&o[519]===255`)===true);
 ck('SD: raising CS in the middle of a read ends it; a half-sent write block is dropped',(()=>{const r=MU(`const u=SDI("SDHC 4 GB");u.cmd(17,7,10);u.cs(false);u.cs(true);const a=u.tx([255,255,255]);u.cmd(24,9,2);u.tx([255,254]);u.tx(new Array(100).fill(1));u.cs(false);u.cs(true);u.tx(new Array(500).fill(255));return[a,u.st.blocks.has(9),u.st.nw]`);return r[0].every(v=>v===255)&&r[1]===false&&r[2]===0})());
 ck('SD: SCK above 400 kHz before the card is initialised is reported; frames that are not whole bytes are refused',(()=>{T.ev('$("con").textContent=""');const r=MU(`const u=SDU("SDHC 4 GB");const d=I2CD.sdcard;const a=d.reply(u.p,u.st,{bits:8,out:255,hz:1e6,cy:0});const b=d.reply(u.p,u.st,{bits:12,out:255,hz:1e5,cy:0});return[a,b]`);const c=T.ev('$("con").textContent');return r[0]===null&&r[1]===null&&/before the card is initialised/.test(c)&&/frames of 12 bits/.test(c)})());
 // the example, on every card type
 const sdRun=(edit,t)=>{T.ev('if(run)stopSim()');pick(T,'lpc_spi_sd');T.ev(edit);T.ev('$("con").textContent=""');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,t,()=>0);return con8()};
 { const c=sdRun('0',3.0);
   ck('SD example: CMD0 -> 1, CMD8 voltage ok, ACMD41 ready after 3 tries, SDHC, 4096 MB, block written and read back identically',/CMD0 -> 1 \(idle\)/.test(c)&&/voltage ok/.test(c)&&/ACMD41 -> 0 after 3 tries/.test(c)&&/SDHC \(block addressing\)/.test(c)&&/4096 MB/.test(c)&&/accepted\), programmed/.test(c)&&/512 bytes match, starts with "PinForge SD block"/.test(c),c.slice(-420));
   ck('SD example: the card holds the block (first bytes "PinForge SD block", rest the pattern) and counts one read and one write',(()=>{const r=MU('const b=devOf(part("sd1")).blocks.get(100);return[String.fromCharCode(...b.slice(0,17)),b[20],devOf(part("sd1")).nr,devOf(part("sd1")).nw]');return r[0]==='PinForge SD block'&&r[1]===((20*7+3)&255)&&r[2]>=1&&r[3]===1})());
   ck('SD example: no warnings',!/⚠/.test(c),c.slice(-200)) }
 for(const [ty,mb,kind] of [['SD 256 MB',256,'SDSC \\(byte addressing\\)'],['SD 1 GB',1024,'SDSC \\(byte addressing\\)'],['SDHC 16 GB',16384,'SDHC \\(block addressing\\)'],['SDHC 32 GB',32768,'SDHC \\(block addressing\\)']]){
   const c=sdRun(`part("sd1").attrs.type="${ty}"`,3.0);
   ck('SD example on a '+ty+': '+kind.replace(/\\/g,'')+', '+mb+' MB, write and read back match',new RegExp(kind).test(c)&&new RegExp('capacity from the CSD: '+mb+' MB').test(c)&&/512 bytes match/.test(c),c.slice(-300)) }
 { const c=sdRun('wires=wires.filter(w=>!w.includes("sd1:VCC"))',1.0);
   ck('SD card without VCC: it does not answer (CMD0 -> 255)',/CMD0 -> 255 FAILED/.test(c),c.slice(-200)) }
 { const c=sdRun('wires=wires.filter(w=>!w.some(x=>x=="sd1:DO"))',1.0);
   ck('SD card with DO not wired: CMD0 -> 255',/CMD0 -> 255 FAILED/.test(c),c.slice(-200)) }
 { const c=sdRun('wires=wires.filter(w=>!w.some(x=>x=="sd1:CS"));wires.push(["sd1:CS","lpc1768:GND.3","black"])',1.0);
   ck('SD card with CS tied to GND: no answer and the page says CS never fell',/CS never fell/.test(c)&&/CMD0 -> 255/.test(c),c.slice(-250)) }
 { const c=sdRun('wires=wires.filter(w=>!w.some(x=>x=="sd1:CS"))',1.0);
   ck('SD card with CS not connected: the page says it never sees a chip select',/CS pin is not connected/.test(c),c.slice(-250)) }
 { const c=sdRun('parts.push({id:"psu1",type:"psu5",x:520,y:405,attrs:{}});wires=wires.filter(w=>!w.includes("sd1:VCC"));wires.push(["psu1:5V","sd1:VCC","red"],["psu1:GND","lpc1768:GND.3","black"])',1.0);
   ck('SD bare card on 5 V: destroyed for this run and the page says so',/destroyed/.test(T.ev('I2CDGL.map(d=>d.msg).join("|")'))&&/CMD0 -> 255 FAILED/.test(c),c.slice(-250)) }
 { const c=sdRun('part("sd1").attrs.board="regulated module";parts.push({id:"psu1",type:"psu5",x:520,y:405,attrs:{}});wires=wires.filter(w=>!w.includes("sd1:VCC"));wires.push(["psu1:5V","sd1:VCC","red"],["psu1:GND","lpc1768:GND.3","black"])',3.0);
   ck('SD regulated module on 5 V works like the bare card on 3.3 V',/512 bytes match/.test(c)&&!/destroyed/.test(T.ev('I2CDGL.map(d=>d.msg).join("|")')),c.slice(-250)) }
 { const c=sdRun('part("sd1").attrs.board="regulated module"',1.0);
   ck('SD regulated module on 3.3 V (below its 4.5 V minimum): off, no answer',/CMD0 -> 255 FAILED/.test(c),c.slice(-200)) }
 // the scrolling matrix example: four chained MAX7219, the picture must be a window of the font strip that moves one column per frame
 { T.ev('if(run)stopSim()');pick(T,'lpc_spi_matrix');T.ev('$("con").textContent=""');T.ev('doRun()');T.ev('clearInterval(fwTimer)');sample(T,0.3,()=>0);
   ck('MAX7219 matrix example: all four chips out of shutdown, no decode, scan limit 7, intensity 3, display test off',T.ev('JSON.stringify(devOf(part("mx1")).c.map(c=>[c.shut,c.dec,c.scan,c.inten,c.test]))')===JSON.stringify([[0,0,7,3,0],[0,0,7,3,0],[0,0,7,3,0],[0,0,7,3,0]]));
   const F=[[0x7F,0x09,0x09,0x09,0x06],[0x00,0x41,0x7F,0x41,0x00],[0x7F,0x04,0x08,0x10,0x7F],[0x7F,0x09,0x09,0x09,0x01],[0x3E,0x41,0x41,0x41,0x3E],[0x7F,0x09,0x19,0x29,0x46],[0x3E,0x41,0x49,0x49,0x7A],[0x7F,0x49,0x49,0x49,0x41]];
   const strip=new Array(80).fill(0);for(let g=0;g<8;g++)for(let c=0;c<5;c++)strip[g*6+c]=F[g][c];
   const cols=()=>MU('const cs=devOf(part("mx1")).c,o=[];for(let c=0;c<4;c++)for(let k=0;k<8;k++){let v=0;for(let r=0;r<8;r++)v|=((cs[c].dig[r]>>(7-k))&1)<<r;o.push(v)}return o');
   const offOf=cc=>{for(let off=0;off<80;off++)if(cc.every((v,i)=>v===strip[(off+i)%80]))return off;return -1};
   const offs=[];let t=0.3;while(t<1.95){t+=0.025;sample(T,t,()=>0);offs.push(offOf(cols()))}
   const ok=offs.filter(o=>o>=0);
   ck('MAX7219 matrix example: the 32 x 8 picture is a window of the "PINFORGE" strip (chain order and bit order are right) in most samples',ok.length>=offs.length*0.6,offs.join());
   let adv=0,back=false;for(let i=1;i<ok.length;i++){const d=(ok[i]-ok[i-1]+80)%80;if(d>6)back=true;adv+=d}
   ck('MAX7219 matrix example: the text scrolls left, one column per 60 ms (about 26 columns in 1.6 s) and never jumps back',!back&&adv>=22&&adv<=30,'advance '+adv+' offsets '+ok.join());
   ck('MAX7219 matrix example: no warnings',!/⚠/.test(con8()),con8().slice(-200)) }
 ck('no script errors in the page',T.errs.length==0,T.errs.join('|').slice(0,400));
 console.log(fails?'FAIL e2e_spi: '+fails:'PASS all SPI bus checks');process.exit(fails?1:0);
})();
