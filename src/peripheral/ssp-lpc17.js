/* LPC17xx SSP0 / SSP1 (ARM PrimeCell PL022 style synchronous serial port): SPI, TI synchronous serial and Microwire frame formats, 8-frame x 16-bit FIFOs.
   Master clock: bit rate = PCLK / (CPSDVSR x (SCR + 1)); CPSDVSR is even, 2..254 (bit 0 reads 0). A frame is DSS+1 bits (4..16), MSB first.
   Registers (UM10360 chapter 18): CR0 (DSS, FRF, CPOL, CPHA, SCR), CR1 (LBM, SSE, MS, SOD), DR, SR (TFE, TNF, RNE, RFF, BSY), CPSR, IMSC, RIS, MIS, ICR, DMACR.
   Master mode: while SSE = 1 and the TX FIFO holds a word, the word is shifted out and one frame is shifted in at the same time; the received frame goes into the RX FIFO when the
   last bit has been clocked. RX FIFO full at that moment -> RORRIS (overrun), the new frame is lost. Loopback mode (CR1.LBM) feeds MOSI back to MISO inside the chip.
   Interrupt sources: RORRIS (overrun), RTRIS (RX FIFO not empty and nothing received for 32 bit times), RXRIS (RX FIFO half full or more, >= 4 frames), TXRIS (TX FIFO half empty or less, <= 4 frames).
   Host interface (optional): host.spiXfer(k, {cy, cpol, cpha, frf, bits, bc, out}) is called when a master frame starts and returns the frame that the bus presents on MISO
   (a number), or undefined when no part answers: the chip then reads the MISO pin level, 0 or all ones (pull-up). bc = CPU cycles per SPI bit. Pin edges for the scope and the logic analyzer
   are synthesized by the UI from the same call. T.sspSlave(k, word) lets a bus master that is not the chip clock a frame into an SSP in slave mode (CR1.MS = 1) and returns the frame the chip shifts out.
   A frame only reaches the bus if SCK and MOSI are selected in PINSEL (the chip reports it otherwise, like the real chip silently does nothing useful); loopback works without pins.
   cfg: {base:[..], irq:[..], pbit:[..], div:k=>PCLK divider, on:(k,quiet)=>bool, sck, ssel, miso, mosi: [[[port,pin,function]..]..] (per SSP, one entry per pin option)}
   CHECKED AGAINST UM10360 Rev 2 chapter 18 (30 Nov 2026): register map and reset values, PCONP bits 21 / 10 (both SSPs are powered after reset), PCLKSEL fields, pin table incl. the P1.x alternates, 8 x 16-bit FIFOs, DSS / FRF / CPOL / CPHA / SCR,
   CPSR bit 0 always reads 0, RXRIS / TXRIS = at least half full / half empty, receive timeout = 32 bit times, MS only writable while SSE = 0, FRF = 11 not supported, loopback, slave clock <= PCLK / 12.
   SPI master frame as drawn in the manual (figures 77-80): SSEL falls at the start, the first capture edge is one SCK period later, the last bit is captured n SCK periods after the start and SSEL rises one more SCK period later.
   CPHA = 0 pulses SSEL high between back-to-back words (so every word takes n + 1 periods); CPHA = 1 holds SSEL low between words (n periods per word, one extra period at the end of the burst).
   Microwire: 8-bit control word, one wait clock, then the 4-16 bit response (13-25 clocks), CS released one clock after the last bit. TI: one clock of frame sync, then the data.
   NOT YET CHECKED ON A REAL BOARD (the manual does not say; do not read as measured): the delay from the DR write to SSEL falling, when exactly the received frame appears in the RX FIFO and BSY clears relative to the last capture, what DR returns when the RX FIFO is empty,
   which frame is lost on a receive overrun (the manual only says the ARM spec "implies" the old frame is overwritten; this model drops the new one), FIOPIN of the SSP pins, MISO level when its pin is not selected, TI frame details.
   DMA requests: see below (DMACR.TXDMAE / RXDMAE). Not modelled: the slave clock limit (needs a bus master part), MOSI / SCK tri-state timing. */
function SspLpc17(T,c){
 const NK=c.base.length;
 const mk=()=>({cr0:0,cr1:0,cpsr:0,imsc:0,ror:false,rt:false,dmacr:0,tx:[],rx:[],busy:false,sel:false,gen:0,rdGen:0});
 T.ssp=c.base.map(mk);
 const kOf=a=>c.base.findIndex(b=>a>=b&&a<b+0x1000);
 // DMA request lines (GPDMA): TX asks while the TX FIFO has room (single: not full, burst: half empty or less = at most 4 frames), RX asks while frames wait (single: not empty, burst: half full or more); they need DMACR.TXDMAE / RXDMAE
 if(c.dma&&T.dmaPut)c.dma.forEach(([tl,rl],k)=>{const s=()=>T.ssp[k],pw=()=>c.on(k,true);
  T.dmaPut(tl,{name:'SSP'+k+' TX',hint:'Set LPC_SSP'+k+'->DMACR bit 1 (TXDMAE). The request comes while the TX FIFO has room (burst request: 4 or fewer frames in it), so the SSP must be powered (PCONP) and the FIFO not full of old data.',
   b:()=>pw()&&(s().dmacr&2)!=0&&s().tx.length<=4,s:()=>pw()&&(s().dmacr&2)!=0&&s().tx.length<8,ack(){}});
  T.dmaPut(rl,{name:'SSP'+k+' RX',hint:'Set LPC_SSP'+k+'->DMACR bit 0 (RXDMAE). The request comes when a frame has been received (burst request: 4 or more frames in the RX FIFO); a master only receives while it sends, so something must also fill the TX FIFO (a second DMA channel or the CPU).',
   b:()=>pw()&&(s().dmacr&1)!=0&&s().rx.length>=4,s:()=>pw()&&(s().dmacr&1)!=0&&s().rx.length>=1,ack(){}})});
 const bitsOf=s=>{const d=s.cr0&15;return(d<3?3:d)+1};
 const mask=s=>(1<<bitsOf(s))-1;
 const ssE=s=>(s.cr1&2)!=0,ms=s=>(s.cr1&4)!=0,lbm=s=>(s.cr1&1)!=0;
 const bitCycles=(k,s)=>{const sd=s.cpsr&254;return sd?c.div(k)*sd*(((s.cr0>>8)&255)+1):0};
 const pinOk=(list,k)=>list[k].some(([p,i,f])=>T.pinFn(p,i)===f);
 const nm=['SCK','SSEL','MISO','MOSI'],lists=[c.sck,c.ssel,c.miso,c.mosi];
 const pinNames=(l,k)=>l[k].map(([p,i,f])=>'P'+p+'.'+i+' function '+f).join(' or ');
 // pin directions seen by the circuit: master drives SCK / MOSI / SSEL, slave drives MISO (unless SOD)
 const setDirs=k=>{const s=T.ssp[k],m=!ms(s);let ch=false;
  [[c.sck,m],[c.ssel,m],[c.mosi,m],[c.miso,!m&&!(s.cr1&8)]].forEach(([l,out])=>l[k].forEach(([p,i,f])=>{const key=p+'.'+i+'.'+f,has=T.afOut.has(key);if(out&&!has){T.afOut.set(key,2);ch=true}else if(!out&&has){T.afOut.delete(key);ch=true}}));
  if(ch)for(let p=0;p<5;p++)T.gpioSync(p)};
 // FIOPIN of a pin driven by the SSP shows the level the SSP drives: SCK idles at CPOL (SPI) or low (TI, Microwire); SSEL idles high (SPI, Microwire) and is low while a frame is selected. Data pins come from the circuit.
 T.afLv.push((p,i,f)=>{for(let k=0;k<NK;k++){const s=T.ssp[k];if(!ms(s)){const fr=(s.cr0>>4)&3;
   if(c.sck[k].some(([pp,ii,ff])=>pp==p&&ii==i&&ff==f))return fr==0?(s.cr0>>6)&1:0;
   if(c.ssel[k].some(([pp,ii,ff])=>pp==p&&ii==i&&ff==f))return fr==1?0:(s.sel?0:1)}}return null});
const pull=(p,i)=>{const m=T.pinMode(p,i);return T.host.readPin?T.host.readPin(p,i,m==0||m==3?2:1,m==0?1:0):0};   // PINMODE: 0 pull-up, 3 pull-down, else floating
 const misoLevel=k=>{for(const [p,i,f] of c.miso[k])if(T.pinFn(p,i)===f)return pull(p,i);return 0};
 // ---- FIFOs / flags
 const rise=s=>{let v=0;if(s.ror)v|=1;if(s.rt)v|=2;if(s.rx.length>=4)v|=4;if(s.tx.length<=4)v|=8;return v};
 const rtArm=(k,s)=>{const g=++s.rdGen,bc=bitCycles(k,s)||1;T.sched(T.cy+32*bc,()=>{if(s.rdGen===g&&s.rx.length){s.rt=true;T.level()}})};   // receive timeout: 32 bit times (manual)
 const fmt=s=>(s.cr0>>4)&3;
 // the last bit has been captured: the frame goes into the RX FIFO; CPHA = 1 SPI and Microwire keep SSEL low for a following word, otherwise SSEL is released one bit time later
 const cap=(k,s,g,w)=>{if(s.gen!==g)return;
  if(s.rx.length>=8)s.ror=true;else s.rx.push(w&mask(s));
  rtArm(k,s);const f=fmt(s),hold=ssE(s)&&!ms(s)&&s.tx.length&&((f==0&&((s.cr0>>7)&1))||f==2);
  T.level();
  if(f==1){rel(k,s,g);return}
  if(hold){s.busy=false;pump(k,s,true);return}
  T.sched(T.cy+(bitCycles(k,s)||1),()=>rel(k,s,g))};
 const rel=(k,s,g)=>{if(s.gen!==g)return;s.sel=false;s.busy=false;if(T.host.spiEnd)T.host.spiEnd(k,{cy:T.cy});pump(k,s,false);T.level()};
 const pump=(k,s,cont)=>{if(s.busy||!ssE(s)||ms(s)||!s.tx.length)return;
  const bc=bitCycles(k,s);
  if(!bc){T.diag('sspclk'+k,'SSP'+k+' has CPSR.CPSDVSR = 0 (or 1, which reads as 0): the bit clock is stopped and nothing is sent. Write an even value from 2 to 254 to CPSR.');return}
  if((s.cr0&15)<3)T.diag('sspdss'+k,'SSP'+k+' CR0.DSS = '+(s.cr0&15)+' is not supported: use 3 (4-bit frames) to 15 (16-bit frames).');
  const frf=fmt(s);if(frf==3)T.diag('sspfrf'+k,'SSP'+k+' CR0.FRF = 3 is not supported: 0 = SPI, 1 = TI, 2 = Microwire.');
  const bits=bitsOf(s),raw=s.tx.shift()&0xFFFF,w=raw&mask(s),lb=lbm(s);
  if(!lb){
   if(!pinOk(c.sck,k))T.diag('ssp'+k+'sck','SSP'+k+' is sending but no SCK'+k+' pin is selected in PINSEL (e.g. '+pinNames(c.sck,k)+'): no clock appears on a pin.');
   if(!pinOk(c.mosi,k))T.diag('ssp'+k+'mosi','SSP'+k+' is sending but no MOSI'+k+' pin is selected in PINSEL (e.g. '+pinNames(c.mosi,k)+'): the data does not reach a pin.');
   if(!pinOk(c.miso,k))T.diag('ssp'+k+'miso','SSP'+k+' is reading but no MISO'+k+' pin is selected in PINSEL (e.g. '+pinNames(c.miso,k)+'): the chip does not see the device.')}
  const cpol=(s.cr0>>6)&1,cpha=(s.cr0>>7)&1,ctl=frf==2?raw&255:w;
  let inw;
  if(lb)inw=frf==2?w:w;
  else{let r;if(T.host.spiXfer)r=T.host.spiXfer(k,{cy:T.cy,cpol,cpha,frf,bits,bc,out:ctl,cont:!!cont});
   inw=r===undefined||r===null?(misoLevel(k)?mask(s):0):r&mask(s)}
  s.busy=true;s.sel=true;const g=s.gen,len=(frf==1?bits+1:frf==2?8+1+bits:bits)*bc;
  T.sched(T.cy+len,()=>cap(k,s,g,inw));T.level()};
 T.sspSlave=function(k,w){const s=T.ssp[k];if(!c.on(k,true)||!ssE(s)||!ms(s))return 0;
  const o=s.tx.length?s.tx.shift():0;if(s.rx.length>=8)s.ror=true;else s.rx.push(w&mask(s));rtArm(k,s);T.level();return o&mask(s)};
 const clearRt=s=>{s.rt=false;s.rdGen++};
 return{name:'ssp',regions:c.base.map(b=>[b,b+0x1000]),
  rd(a){const k=kOf(a);if(!c.on(k))return 0;const s=T.ssp[k],o=a-c.base[k];
   switch(o){
    case 0x00:return s.cr0;case 0x04:return s.cr1;
    case 0x08:{if(!s.rx.length)return 0;const v=s.rx.shift();if(!s.rx.length)clearRt(s);else rtArm(k,s);T.level();return v}
    case 0x0C:return(s.tx.length==0?1:0)|(s.tx.length<8?2:0)|(s.rx.length?4:0)|(s.rx.length>=8?8:0)|((s.busy||s.tx.length)?0x10:0);
    case 0x10:return s.cpsr;case 0x14:return s.imsc;case 0x18:return rise(s);case 0x1C:return rise(s)&s.imsc;case 0x24:return s.dmacr}
   return 0},
  wr(a,n,v){const k=kOf(a);if(!c.on(k))return;const s=T.ssp[k],o=a-c.base[k];
   switch(o){
    case 0x00:s.cr0=v&0xFFFF;break;
    case 0x04:{const was=s.cr1;let nv=v&15;if((was&2)&&((nv^was)&4)){nv=(nv&~4)|(was&4);T.diag('sspms'+k,'SSP'+k+' CR1.MS can only be changed while SSE = 0: the write to MS was ignored. Clear SSE first, then set MS (and SSE again).')}s.cr1=nv;if((s.cr1^was)&12)setDirs(k);if(!(was&2)&&(s.cr1&2))pump(k,s);break}
    case 0x08:if(s.tx.length<8){s.tx.push(v&0xFFFF);pump(k,s)}break;
    case 0x10:s.cpsr=v&254;pump(k,s);break;
    case 0x14:s.imsc=v&15;break;
    case 0x20:if(v&1)s.ror=false;if(v&2)clearRt(s);break;
    case 0x24:s.dmacr=v&3;break}
   T.level()},
  reset(){T.ssp.forEach((s,k)=>{s.gen++;s.rdGen++;Object.assign(s,mk(),{gen:s.gen,rdGen:s.rdGen})});for(let k=0;k<NK;k++)[c.sck,c.ssel,c.miso,c.mosi].forEach(l=>l[k].forEach(([p,i,f])=>T.afOut.delete(p+'.'+i+'.'+f)))},
  post(){for(let k=0;k<NK;k++)setDirs(k)},
  level(){for(let k=0;k<NK;k++){const s=T.ssp[k];if(((T.pconp()>>c.pbit[k])&1)&&(rise(s)&s.imsc))T.irq(c.irq[k])}}}}
