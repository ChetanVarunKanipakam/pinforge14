// LPC1768 SSP0 / SSP1 model tests: real firmware (tests/fw/lpc/t_ssp.c) plus direct register tests with exact cycle timing.
const fs=require('fs'),path=require('path');
const HTML=process.env.PF_HTML||path.join(__dirname,'../public/index.html');
const {LPC1768}=new Function(fs.readFileSync(HTML,'utf8').match(/<script>\n([\s\S]*?)<\/script>/)[1]+';return {LPC1768}')();
const cp=require('child_process');
const out=n=>path.join(__dirname,'fw/out/'+n);
const sym=(n,name)=>{const m=cp.execSync('arm-none-eabi-nm '+out(n)+'.elf').toString().match(new RegExp('^([0-9a-f]+) \\w '+name+'$','m'));return m?parseInt(m[1],16):null};
let P=0,F=0;const ok=(name,cond,detail)=>{if(cond){P++;console.log('PASS '+name)}else{F++;console.log('FAIL '+name+(detail!==undefined?'  -> '+detail:''))}};
function boot(name,xfer){const h={diag:[],gpio:[],pin:{},xf:[],end:[],irq:[],M:null};
 h.host={gpio:(p,i,q)=>h.gpio.push({p,i,q}),readPin:(p,i,cnf,odr)=>{const k=p+'.'+i;return k in h.pin?h.pin[k]:(cnf==2?odr:0)},diag:m=>h.diag.push(m),serial(){},
  spiXfer:(k,o)=>{h.xf.push(Object.assign({k},o));return xfer?xfer(k,o):undefined},spiEnd:(k,o)=>h.end.push(o.cy)};
 const M=new LPC1768(h.host);M.load(fs.readFileSync(out(name)+'.bin'));M.reset();h.M=M;
 const oi=M.irq;M.irq=n=>{h.irq.push(n);return oi.call(M,n)};
 try{const ra=sym(name,'res')-0x10000000;M.res=i=>(M.ram[ra+4*i]|M.ram[ra+4*i+1]<<8|M.ram[ra+4*i+2]<<16|M.ram[ra+4*i+3]<<24)>>>0}catch(e){}
 return h}
const run=(M,max,stop)=>{while(M.cy<max&&!M.halted){M.step();if(stop&&stop())break}return M};
const hex=v=>'0x'+(v>>>0).toString(16);
const PCONP=0x400FC0C4,PCSEL1=0x400FC1AC,PCSEL0=0x400FC1A8,PINSEL0=0x4002C000,PINSEL1=0x4002C004;
const S0=0x40088000,CR0=S0,CR1=S0+4,DR=S0+8,SR=S0+0xC,CPSR=S0+0x10,IMSC=S0+0x14,RIS=S0+0x18,MIS=S0+0x1C,ICR=S0+0x20;
const wr=(M,a,v)=>M.wr(a,4,v),rd=(M,a)=>M.rd(a,4)>>>0;
const pw=M=>wr(M,PCONP,rd(M,PCONP)|1<<21);
const pins0=M=>{wr(M,PINSEL0,rd(M,PINSEL0)|2<<30);wr(M,PINSEL1,rd(M,PINSEL1)|0x2A)};   // P0.15 SCK0, P0.16 SSEL0, P0.17 MISO0, P0.18 MOSI0
// advance until the RX FIFO of SSP0 holds n frames; returns the cycles used
const until=(h,n,max)=>{const t0=h.M.cy;run(h.M,t0+(max||200000),()=>h.M.ssp[0].rx.length>=n);return h.M.cy-t0};

// ---------------- firmware: loopback frames, polled
for(const v of [['t_ssp','SSP0'],['t_ssp1','SSP1']]){
 const h=boot(v[0]),M=h.M;run(M,3e6,()=>M.res(15)==1);
 ok(v[1]+' firmware: runs to the end',M.res(15)===1&&!M.halted,M.halted);
 ok(v[1]+' reset: SR = 0x03 (TFE, TNF), RIS = 0x08 (TXRIS), CR0 = CR1 = CPSR = IMSC = 0',M.res(0)===3&&M.res(1)===8&&M.res(2)===0,hex(M.res(0))+' '+hex(M.res(1))+' '+hex(M.res(2)));
 ok(v[1]+' loopback 8-bit: 0x55, 0xA3, 0xFF come back unchanged',M.res(3)===0x55&&M.res(4)===0xA3&&M.res(5)===0xFF,[3,4,5].map(i=>hex(M.res(i))).join(' '));
 ok(v[1]+' loopback 16-bit: 0xBEEF comes back unchanged',M.res(6)===0xBEEF,hex(M.res(6)));
 ok(v[1]+' loopback 4-bit (DSS = 3): the frame is cut to 4 bits (0xFF -> 0xF, 0x5 -> 0x5)',M.res(7)===0xF&&M.res(8)===5,hex(M.res(7))+' '+hex(M.res(8)));
 ok(v[1]+' queued frames: SR after four frames = RNE | TNF | TFE (0x07), read back in order 1 2 3 4, SR after reading = 0x03',M.res(9)===7&&[10,11,12,13].map(i=>M.res(i)).join()==='1,2,3,4'&&M.res(14)===3,hex(M.res(9))+' '+[10,11,12,13].map(i=>M.res(i)).join()+' '+hex(M.res(14)));
 ok(v[1]+' firmware: no diagnostics for correct use',h.diag.length===0,h.diag.join('|'));
}
// ---------------- timing and the host bus call
{const h=boot('t_hdr',(k,o)=>0xA5),M=h.M;pw(M);pins0(M);wr(M,CR0,0x0007);wr(M,CPSR,8);wr(M,CR1,2);const t0=M.cy;wr(M,DR,0x5A);
 ok('timing: bit clock = PCLK/4 (reset) x CPSDVSR 8 x (SCR+1) = 32 CPU cycles per bit; the host is called when the frame starts',h.xf.length===1&&h.xf[0].bc===32&&h.xf[0].bits===8&&h.xf[0].out===0x5A&&h.xf[0].k===0,JSON.stringify(h.xf));
 const n=until(h,1);ok('timing: an 8-bit frame takes 8 x 32 = 256 cycles',Math.abs(n-256)<=6,n);
 ok('host bus: the frame the part answers (0xA5) is received',rd(M,DR)===0xA5);}
{const h=boot('t_hdr',(k,o)=>0xFFFF),M=h.M;pw(M);pins0(M);wr(M,CR0,0x0307);wr(M,CPSR,8);wr(M,CR1,2);wr(M,DR,1);
 ok('timing: SCR = 3 -> 4 x slower (128 cycles per bit)',h.xf[0]&&h.xf[0].bc===128,h.xf[0]&&h.xf[0].bc);
 ok('host bus: an answer wider than the frame is cut to DSS bits (0xFFFF -> 0xFF for 8-bit frames)',(until(h,1,5e5),rd(M,DR))===0xFF);}
{const h=boot('t_hdr',()=>0),M=h.M;pw(M);pins0(M);wr(M,PCSEL1,1<<10);wr(M,CR0,0x00C7);wr(M,CPSR,2);wr(M,CR1,2);wr(M,DR,1);
 ok('timing: PCLKSEL1[11:10] = 01 selects PCLK = CCLK for SSP0 (CPSDVSR 2 -> 2 cycles per bit)',h.xf[0]&&h.xf[0].bc===2,h.xf[0]&&h.xf[0].bc);
 ok('host bus: CPOL and CPHA are passed on (CR0 = 0xC7 -> CPOL = 1, CPHA = 1, SPI)',h.xf[0].cpol===1&&h.xf[0].cpha===1&&h.xf[0].frf===0,JSON.stringify(h.xf[0]));}
{const h=boot('t_hdr'),M=h.M;pw(M);pins0(M);wr(M,CR0,7);wr(M,CPSR,8);wr(M,CR1,2);wr(M,DR,1);until(h,1);
 ok('no part on the bus: MISO pin with its reset pull-up reads 1 -> 0xFF received',rd(M,DR)===0xFF);
 h.pin['0.17']=0;wr(M,DR,1);until(h,1);ok('no part on the bus: MISO pulled low by the circuit -> 0x00 received',rd(M,DR)===0);}
// ---------------- FIFOs, flags, overrun
{const h=boot('t_hdr'),M=h.M;pw(M);pins0(M);wr(M,CR0,7);wr(M,CPSR,8);
 for(let i=1;i<=9;i++)wr(M,DR,i);
 ok('TX FIFO holds 8 frames while SSE = 0: SR = BSY (FIFO not empty) only (0x10), the 9th write is ignored',rd(M,SR)===0x10&&M.ssp[0].tx.length===8,hex(rd(M,SR)));
 wr(M,CR1,3);ok('SSE = 1 starts sending at once: the first word leaves the FIFO and BSY = 1',M.ssp[0].tx.length===7&&(rd(M,SR)&0x10)!==0&&(rd(M,SR)&2)!==0);
 run(M,M.cy+256*9+200);ok('all 8 frames are shifted out and received in order (loopback)',M.ssp[0].rx.length===8&&M.ssp[0].rx.join()==='1,2,3,4,5,6,7,8',M.ssp[0].rx.join());
 ok('RX FIFO full: SR = RFF | RNE | TNF | TFE (0x0F), RIS = RXRIS | TXRIS (0x0C)',rd(M,SR)===0x0F&&rd(M,RIS)===0x0C,hex(rd(M,SR))+' '+hex(rd(M,RIS)));
 wr(M,DR,9);run(M,M.cy+400);ok('a frame arriving at a full RX FIFO sets RORRIS and is lost',(rd(M,RIS)&1)===1&&M.ssp[0].rx.join()==='1,2,3,4,5,6,7,8',hex(rd(M,RIS)));
 wr(M,ICR,1);ok('ICR bit 0 clears RORRIS',(rd(M,RIS)&1)===0);
 let r=[];for(let i=0;i<8;i++)r.push(rd(M,DR));ok('reading DR returns the frames in order and empties the FIFO (SR = 0x03)',r.join()==='1,2,3,4,5,6,7,8'&&rd(M,SR)===3,r.join()+' '+hex(rd(M,SR)));}
// ---------------- interrupts
{const h=boot('t_hdr'),M=h.M;pw(M);pins0(M);wr(M,IMSC,8);M.irq(0);h.irq.length=0;M.level();
 ok('IMSC.TXIM = 1 with an empty TX FIFO raises the SSP0 interrupt (IRQ 14) at once',h.irq.includes(14),h.irq.join());
 ok('MIS = RIS & IMSC',rd(M,MIS)===8&&rd(M,RIS)===8);
 wr(M,IMSC,4);h.irq.length=0;M.level();ok('RXIM does not fire with an empty RX FIFO',!h.irq.includes(14));
 wr(M,CR0,7);wr(M,CPSR,2);wr(M,CR1,3);for(let i=0;i<4;i++)wr(M,DR,i+1);
 h.irq.length=0;until(h,3);M.level();ok('RXIM does not fire with 3 frames in the RX FIFO',!h.irq.includes(14)&&(rd(M,RIS)&4)===0);
 until(h,4);ok('RXIM fires when the RX FIFO is half full (4 frames)',h.irq.includes(14)&&(rd(M,MIS)&4)===4,h.irq.join()+' '+hex(rd(M,MIS)));}
{const h=boot('t_hdr'),M=h.M;pw(M);pins0(M);wr(M,CR0,7);wr(M,CPSR,2);
 for(let i=0;i<5;i++)wr(M,DR,i);ok('TXRIS clears when the TX FIFO holds more than 4 frames',(rd(M,RIS)&8)===0);
 wr(M,CR1,3);ok('TXRIS sets again when the first word moves to the shift register (4 frames left)',(rd(M,RIS)&8)!==0);}
{const h=boot('t_hdr'),M=h.M;pw(M);pins0(M);wr(M,CR0,7);wr(M,CPSR,2);wr(M,CR1,3);wr(M,DR,0x42);until(h,1);
 ok('receive timeout: no RTRIS right after the frame',(rd(M,RIS)&2)===0);
 run(M,M.cy+32*8+20);ok('receive timeout: RTRIS after 32 bit times with data in the RX FIFO',(rd(M,RIS)&2)!==0,hex(rd(M,RIS)));
 rd(M,DR);ok('receive timeout: reading the FIFO empty clears RTRIS',(rd(M,RIS)&2)===0);}
// ---------------- rules punished like on silicon
{const h=boot('t_hdr'),M=h.M;ok('PCONP: SSP0 and SSP1 are powered after reset (PCONP = 0x042887DE has bits 21 and 10), no report',(rd(M,PCONP)&(1<<21))!==0&&(rd(M,PCONP)&(1<<10))!==0&&(wr(M,CR0,7),rd(M,CR0)===7)&&h.diag.length===0,h.diag.join('|'));
 wr(M,PCONP,rd(M,PCONP)&~(1<<21));wr(M,CR0,5);ok('PCONP: with bit 21 cleared SSP0 reads 0, ignores writes and the access is reported',rd(M,CR0)===0&&h.diag.some(d=>/PCONP\[21\]/.test(d)),h.diag.join('|'));
 wr(M,PCONP,rd(M,PCONP)|(1<<21));ok('PCONP: after setting bit 21 again the register block answers (CR0 reads 7 as written before)',rd(M,CR0)===7,rd(M,CR0));
 const h1=boot('t_hdr'),M1=h1.M;wr(M1,PCONP,rd(M1,PCONP)&~(1<<10));rd(M1,0x40030000);ok('PCONP: SSP1 is gated by PCONP[10]',h1.diag.some(d=>/PCONP\[10\]/.test(d)),h1.diag.join('|'));}
{const h=boot('t_hdr'),M=h.M;pw(M);wr(M,CR0,7);wr(M,CR1,2);wr(M,DR,1);run(M,M.cy+500);
 ok('CPSDVSR = 0: nothing is sent and the chip reports the stopped clock',M.ssp[0].tx.length===1&&h.diag.some(d=>/CPSDVSR/.test(d)),h.diag.join('|'));
 wr(M,CPSR,1);ok('CPSR bit 0 is not part of the divider: CPSDVSR = 1 is still a stopped clock',M.ssp[0].tx.length===1&&M.ssp[0].busy===false);}
{const h=boot('t_hdr'),M=h.M;pw(M);wr(M,CR0,7);wr(M,CPSR,8);wr(M,CR1,2);wr(M,DR,1);
 ok('no SCK / MOSI / MISO pin selected: three separate reports with the pins to choose',['SCK0','MOSI0','MISO0'].every(n=>h.diag.some(d=>d.includes(n+' pin is selected')))&&h.diag.some(d=>/P0\.15 function 2/.test(d)),h.diag.join('|'));
 const hl=boot('t_hdr'),ML=hl.M;pw(ML);wr(ML,CR0,7);wr(ML,CPSR,8);wr(ML,CR1,3);wr(ML,DR,1);ok('loopback needs no pins and no report',hl.diag.length===0&&hl.xf.length===0);}
{const h=boot('t_hdr'),M=h.M;pw(M);wr(M,CR0,0xF);wr(M,CR1,3);wr(M,CPSR,2);wr(M,DR,1);
 ok('DSS = 2 (reserved) is reported',(()=>{const g=boot('t_hdr'),N=g.M;pw(N);wr(N,CR0,2);wr(N,CR1,3);wr(N,CPSR,2);wr(N,DR,1);return g.diag.some(d=>/DSS/.test(d))})());}
// ---------------- pin directions and pin options
{const h=boot('t_hdr'),M=h.M;pw(M);pins0(M);const last=(p,i)=>{const l=h.gpio.filter(e=>e.p==p&&e.i==i);return l.length?l[l.length-1].q:null};
 ok('master: SCK0, MOSI0, SSEL0 are outputs and MISO0 an input once PINSEL selects them',[15,16,18].every(i=>last(0,i)&&last(0,i).mode===3)&&last(0,17)&&last(0,17).mode===0,JSON.stringify([15,16,17,18].map(i=>last(0,i))));
 wr(M,CR1,4);ok('slave (MS = 1): SCK0, MOSI0, SSEL0 become inputs and MISO0 an output',[15,16,18].every(i=>last(0,i).mode===0)&&last(0,17).mode===3,JSON.stringify([15,16,17,18].map(i=>last(0,i))));
 wr(M,CR1,12);ok('slave with SOD = 1: MISO0 is not driven',last(0,17).mode===0);}
{const h=boot('t_hdr'),M=h.M;pw(M);wr(M,CR0,7);wr(M,CR1,6);wr(M,DR,0x99);
 const o=M.sspSlave(0,0x3C);ok('slave: a frame clocked in by an outside master is received and the TX FIFO word is shifted out',o===0x99&&M.ssp[0].rx.join()==='60',o+' '+M.ssp[0].rx.join());
 ok('slave: the chip never starts a frame itself',h.xf.length===0&&M.ssp[0].busy===false);}
{const hh=boot('t_hdr'),MM=hh.M;const bad=(MM.sspSlave(0,1)===0);ok('slave call on a powered-off SSP does nothing',bad&&MM.ssp[0].rx.length===0)}
// ---------------- SSP1 register block and pins
{const h=boot('t_hdr',()=>0x3C),M=h.M;wr(M,PCONP,rd(M,PCONP)|1<<10);
 wr(M,PINSEL0,rd(M,PINSEL0)|(2<<12)|(2<<14)|(2<<16)|(2<<18));   // P0.6 SSEL1, P0.7 SCK1, P0.8 MISO1, P0.9 MOSI1
 wr(M,0x40030000,7);wr(M,0x40030010,8);wr(M,0x40030004,2);wr(M,0x40030008,0x11);
 ok('SSP1 on P0.6-P0.9: frame goes to the host with k = 1 and no diagnostics',h.xf.length===1&&h.xf[0].k===1&&h.diag.length===0,JSON.stringify(h.xf)+h.diag.join('|'));
 ok('SSP1 PCLK divider comes from PCLKSEL0[21:20] (reset /4: 4 x 8 = 32 cycles per bit)',h.xf[0].bc===32,h.xf[0].bc);}
// ---------------- frame timing as drawn in the manual (figures 77-80): SSEL falls, last capture n bit times later, SSEL rises one bit time after that
const FIO0PIN=0x2009C014;
const busyEnd=(h,max)=>{const t0=h.M.cy;run(h.M,t0+(max||400000),()=>(rd(h.M,SR)&0x10)==0&&h.M.ssp[0].tx.length==0&&!h.M.ssp[0].busy);return h.M.cy-t0};
{const h=boot('t_hdr',()=>0),M=h.M;pins0(M);wr(M,CR0,7);wr(M,CPSR,8);wr(M,CR1,2);const t0=M.cy;wr(M,DR,0x5A);
 const n=until(h,1);ok('SPI frame: the received frame is in the RX FIFO at the last capture (8 x 32 = 256 cycles) but BSY stays set while SSEL is released',Math.abs(n-256)<=6&&(rd(M,SR)&0x10)!==0,n+' '+hex(rd(M,SR)));
 const e=busyEnd(h);ok('SPI frame: SSEL is released one bit time (32 cycles) after the last capture: BSY clears after 9 x 32 = 288 cycles in total',Math.abs(n+e-288)<=6,(n+e)+'');
 ok('SPI frame: the host is told when SSEL is released (spiEnd), one bit time after the last capture',h.end.length===1&&Math.abs(h.end[0]-t0-288)<=6,JSON.stringify(h.end)+' '+t0);}
for(const [cpha,per,tail] of [[0,9*32,'CPHA = 0 pulses SSEL high between words: 9 bit times per word'],[1,8*32,'CPHA = 1 keeps SSEL low between words: 8 bit times per word']]){
 const h=boot('t_hdr',()=>0),M=h.M;pins0(M);wr(M,CR0,7|(cpha<<7));wr(M,CPSR,8);wr(M,CR1,2);const t0=M.cy;wr(M,DR,1);wr(M,DR,2);wr(M,DR,3);
 const e=busyEnd(h);const st=h.xf.map(x=>x.cy-t0);
 ok('back-to-back, '+tail+' (word starts '+st.join(', ')+' cycles)',h.xf.length===3&&Math.abs(st[1]-st[0]-per)<=6&&Math.abs(st[2]-st[1]-per)<=6,JSON.stringify(st));
 ok('back-to-back CPHA = '+cpha+': three words are done (BSY clear) after '+(cpha?'3 x 8 + 1':'3 x 9')+' bit times',Math.abs(e-(cpha?(3*8+1)*32:3*9*32))<=8,e);
 ok('back-to-back CPHA = '+cpha+': the host sees '+(cpha?'one SSEL assertion (cont = true on words 2 and 3)':'a new SSEL assertion for every word (cont = false)'),cpha?(!h.xf[0].cont&&h.xf[1].cont&&h.xf[2].cont):(!h.xf[0].cont&&!h.xf[1].cont&&!h.xf[2].cont),JSON.stringify(h.xf.map(x=>x.cont)));}
// pin levels the SSP drives
{const h=boot('t_hdr',()=>0),M=h.M;pins0(M);wr(M,CR0,7|(1<<6));wr(M,CPSR,8);wr(M,CR1,2);
 ok('SCK idles at CPOL = 1 (FIO0PIN bit 15 = 1) and SSEL idles high (bit 16 = 1)',((rd(M,FIO0PIN)>>15)&1)===1&&((rd(M,FIO0PIN)>>16)&1)===1,hex(rd(M,FIO0PIN)));
 wr(M,DR,1);run(M,M.cy+100);ok('SSEL reads low while a frame is in progress',((rd(M,FIO0PIN)>>16)&1)===0,hex(rd(M,FIO0PIN)));
 busyEnd(h);ok('SSEL is high again after the frame',((rd(M,FIO0PIN)>>16)&1)===1);}
// register rules from the manual
{const h=boot('t_hdr'),M=h.M;wr(M,CR1,2);wr(M,CR1,6);ok('CR1.MS can only be written while SSE = 0: the write is ignored and the chip says so',(rd(M,CR1)&4)===0&&h.diag.some(d=>/CR1\.MS can only be changed while SSE = 0/.test(d)),hex(rd(M,CR1))+h.diag.join('|'));
 wr(M,CR1,0);wr(M,CR1,6);ok('CR1 = SSE + MS written in one go from SSE = 0 sets slave mode',(rd(M,CR1)&6)===6,hex(rd(M,CR1)));}
{const h=boot('t_hdr'),M=h.M;wr(M,CR0,0x37);wr(M,CPSR,8);wr(M,CR1,3);wr(M,DR,1);ok('CR0.FRF = 3 is not supported: reported',h.diag.some(d=>/FRF = 3 is not supported/.test(d)),h.diag.join('|'));}
{const h=boot('t_hdr',()=>0x1234&0xFFF),M=h.M;pins0(M);wr(M,CR0,0x2B);wr(M,CPSR,8);wr(M,CR1,2);const t0=M.cy;wr(M,DR,0x9A);
 ok('Microwire: 8-bit control word + 1 wait clock + 12-bit response = 21 bit times; the host gets the control byte',Math.abs(until(h,1)-21*32)<=6&&h.xf[0].frf===2&&h.xf[0].out===0x9A&&h.xf[0].bits===12,JSON.stringify(h.xf[0]));
 ok('Microwire: the response (not the control word) is what is received',rd(M,DR)===0x234,hex(rd(M,DR)));}
{const h=boot('t_hdr',()=>0),M=h.M;pins0(M);wr(M,CR0,0x17);wr(M,CPSR,8);wr(M,CR1,2);wr(M,DR,0xA5);
 ok('TI frame: one frame-sync clock + 8 data bits = 9 bit times, no SSEL tail',Math.abs(until(h,1)-9*32)<=6&&h.xf[0].frf===1,JSON.stringify(h.xf[0]));}
console.log('\n'+P+' passed, '+F+' failed');process.exit(F?1:0);
