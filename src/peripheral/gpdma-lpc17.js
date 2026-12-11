/* LPC17xx General Purpose DMA controller (UM10360 chapter 31; an ARM PrimeCell PL080 style core): 8 channels, one AHB master, 16 peripheral request lines.
   CHECKED against UM10360 Rev. 4.1 (19 Dec 2016) chapter 31 on 8 Dec 2026. What the manual settles is modelled as written there; what it leaves open is marked "board" and asked by tests/hw-validation (D / E lines).

   Registers (base 0x50004000, 32-bit accesses only: an 8 or 16 bit access is an exception on the chip, 31.4.1.1): IntStat, IntTCStat, IntTCClear, IntErrStat, IntErrClr, RawIntTCStat, RawIntErrStat, EnbldChns,
   SoftBReq, SoftSReq, SoftLBReq, SoftLSReq, Config (E [0], M [1] = AHB master endianness; bits 31:2 reserved), Sync; per channel n at 0x100 + 0x20 n: SrcAddr, DestAddr, LLI, Control, Config.
   Control: TransferSize [11:0], SBSize [14:12], DBSize [17:15] (1, 4, 8, 16, 32, 64, 128, 256 transfers), SWidth [20:18], DWidth [23:21] (8, 16, 32 bit), SI [26], DI [27], Prot [30:28] (not used on the LPC17xx), I [31].
   Config: E [0], SrcPeripheral [5:1], DestPeripheral [10:6], TransferType [13:11] (000 mem-mem, 001 mem-periph, 010 periph-mem, 011 periph-periph, 100-111 reserved), IE [14], ITC [15],
   L [16] (lock: "not used in the LPC176x/5x"), A [17] (active, read only), H [18] (halt: further source requests are ignored).
   Request lines (Table 544): 0 SSP0 TX, 1 SSP0 RX, 2 SSP1 TX, 3 SSP1 RX, 4 ADC, 5 / 6 I2S (not modelled), 7 DAC, 8-15 UARTn TX / RX or Timer MATn.0 / MATn.1 (SC.DMAREQSEL bit n - 8: 0 = UART, 1 = timer match).
   Only the SSPs drive single requests; the ADC (29.6.4), DAC, UARTs, timer matches and I2S only make BURST requests, so their burst size decides how much one request moves (use 1 for a UART or the DAC).
   A source is an object {name, hint, b() burst request, s() single request, ack(kind)} put on a line with T.dmaPut(line, source[, alt]) by the peripheral (see ssp / uart / adc / timer / dac); a peripheral that changes a request
   line only has to call T.level() (all of them already do for their interrupts) or T.dmaKick().

   What is modelled: fixed channel priority (0 highest) arbitrated at every burst / single transfer; bursts and single transfers by request (a burst request moves one burst, a single request one transfer, the last
   transfers of a block (fewer than a burst) are moved when a burst request is seen); memory to memory runs at once; the DMA controller is always the flow controller (TransferSize counts down); width conversion
   (8 / 16 / 32 bit on both sides, packed and unpacked little endian as in Table 543); SI / DI address increment; linked list items (SrcAddr, DestAddr, LLI, Control, loaded when TransferSize reaches 0; Config is not
   part of an item); terminal count (per item when Control.I = 1) and error interrupts with the ITC / IE masks, IRQ 26; bus errors (an address nothing answers, the System Control Space, a write to flash) set the error
   flag and disable the channel; Halt, Active; enabling and disabling while running; software requests; PCONP.PCGPDMA gating (the block is off after reset); DMACConfig.E; diagnostics for the mistakes the manual warns about.
   Timing: a unit (burst or single) takes 2 cycles of arbitration plus, per transfer, the access cost of source and destination (RAM / flash 1, fast GPIO and AHB peripherals 2, APB peripherals 4 cycles) = an ESTIMATE,
   to be calibrated with tests/hw-validation (E lines). The data of a unit is moved at its start and the completion (terminal count, next list item) happens at its end. The CPU is not slowed down by DMA traffic.
   Open questions for the board (the manual does not settle them): TransferSize read back while running ("the number of transfers completed on the destination bus" in Table 564, although it counts down to 0),
   whether a DMACSoftBReq / SoftSReq read also shows hardware requests (31.5.9: "Reading the register indicates which sources are requesting"), the cost constants.
   Simplified: on the chip a higher priority channel can take over after at most 4 words of a long burst (31.4.1.8), here only after the whole burst (timing only); peripheral to peripheral needs both requests at the same
   time here (the chip fills its 4 word FIFO from the source and drains it on the destination request); disabling a running channel loses the data in its FIFO on the chip, here the started unit is delivered;
   re-enabling a channel without re-programming it is "unpredictable" on the chip (Table 565), here it continues from the registers and the page warns. Not modelled: big endian mode (M is stored), the Sync logic
   delay (DMACSync is stored), Prot and L (stored, not used on the LPC17xx), burst splitting at address boundaries (31.6.4, timing only), I2S. */
function GpdmaLpc17(T,c){
 const NCH=8,WID=[1,2,4,4],BURST=[1,4,8,16,32,64,128,256],ARB=2,COST_MEM=1,COST_AHB=2,COST_APB=4;
 const mkch=()=>({stale:false,size0:0,src:0,dst:0,lli:0,ctl:0,cfg:0,en:false,halt:false,lock:false,rem:0,fifo:[],act:false,gen:0,units:0,beats:0,since:0,total:0,lastReq:''});
 const g=T.dma={en:false,m1:false,sync:0,rawTC:0,rawErr:0,softB:0,softS:0,softLB:0,softLS:0,busy:-1,ch:Array.from({length:NCH},mkch),log:[],selfKick:false};
 if(!T.dmaSrc){T.dmaSrc=Array.from({length:16},(_,i)=>i<8?null:[null,null]);T.dmaPut=(line,src,alt)=>{if(line<8)T.dmaSrc[line]=src;else T.dmaSrc[line][alt||0]=src}}
 const L=n=>{if(n<0||n>15)return null;const e=T.dmaSrc[n];return n>=8?(e?e[(c.sel()>>(n-8))&1]:null):e};
 const fc=h=>(h.cfg>>11)&7;
 // which peripheral lines a channel uses: source side for periph -> mem and periph -> periph, destination side for mem -> periph and periph -> periph
 const kind=h=>{const f=fc(h);return f==0?'mm':(f==1||f==5)?'mp':(f==2||f==6)?'pm':'pp'};
 const spOf=h=>{const k=kind(h);return(k=='pm'||k=='pp')?(h.cfg>>1)&31:-1};
 const dpOf=h=>{const k=kind(h);return(k=='mp'||k=='pp')?(h.cfg>>6)&31:-1};
 const pctl=h=>fc(h)>=4;                       // flow control by a peripheral: the transfer length is not known to the DMAC
 const bsz=h=>BURST[((kind(h)=='mp'?h.ctl>>15:h.ctl>>12)&7)];
 const sw=h=>WID[(h.ctl>>18)&3],dw=h=>WID[(h.ctl>>21)&3];
 const cost=a=>a>=0x40000000&&a<0x50000000?COST_APB:(a>=0x50000000||(a>=0x2009C000&&a<0x2009C0A0))?COST_AHB:COST_MEM;
 const hx=v=>'0x'+(v>>>0).toString(16).toUpperCase();
 const diag=(key,msg)=>T.diag(key,msg);
 const intTC=()=>{let v=0;for(let i=0;i<NCH;i++)if((g.ch[i].cfg>>15)&1)v|=1<<i;return g.rawTC&v};
 const intErr=()=>{let v=0;for(let i=0;i<NCH;i++)if((g.ch[i].cfg>>14)&1)v|=1<<i;return g.rawErr&v};
 const enabled=()=>{let v=0;for(let i=0;i<NCH;i++)if(g.ch[i].en)v|=1<<i;return v};
 const anyEn=()=>enabled()!=0;
 // request state of a line as the DMAC sees it: [burst, single (a burst request also counts as a single one)], hardware request or software request register
 const req=n=>{const s=L(n);let b=false,sg=false;if(s){try{b=!!s.b();sg=b||!!s.s()}catch(e){b=sg=false}}
  if((g.softB>>n)&1)b=sg=true;else if((g.softS>>n)&1)sg=true;return[b,sg]};
 // number of beats the channel can move now (0 = nothing: waiting for a request)
 const ready=h=>{if(!h.en||h.halt)return 0;const lim=pctl(h)?1e9:h.rem;if(lim<=0)return 0;const bs=bsz(h),sp=spOf(h),dp=dpOf(h);
  if(sp<0&&dp<0)return Math.min(lim,bs);
  let rb=true,rs=true;for(const p of [sp,dp]){if(p<0)continue;const[b,s]=req(p);rb=rb&&b;rs=rs&&s}
  return rb?Math.min(lim,bs):rs?1:0};
 const fail=(i,why)=>{const h=g.ch[i];h.err=why;g.rawErr|=1<<i;h.en=false;h.gen++;h.fifo.length=0;
  diag('dmaerr'+i,'DMA channel '+i+': AHB bus error ('+why+'): the channel is disabled and DMACRawIntErrStat bit '+i+' is set. A DMA master gets an error response from an address that nothing answers, from the System Control Space and from flash writes.');T.level()};
 const note=(i,h,what)=>{g.log.push({ch:i,t:T.cy,what,src:h.src>>>0,dst:h.dst>>>0,beats:h.total});if(g.log.length>24)g.log.shift()};
 let kickPend=false;
 const kick=()=>{if(kickPend||g.busy>=0||!g.en||!anyEn())return;kickPend=true;T.sched(T.cy+1,()=>{kickPend=false;run()})};
 T.dmaKick=kick;
 // ---- the engine: pick the highest priority channel that can move something, move one burst (or single), come back when its time is up
 const run=()=>{if(g.busy>=0||!g.en||!c.on(true))return;
  for(let i=0;i<NCH;i++){const n=ready(g.ch[i]);if(n){exec(i,n);return}}};
 const exec=(i,n)=>{const h=g.ch[i],s=sw(h),d=dw(h),sp=spOf(h),dp=dpOf(h);g.busy=i;h.act=true;h.units++;let cy=ARB;
  h.lastReq=sp>=0||dp>=0?'line '+(sp>=0?sp:dp):'memory';
  g.inExec=true;try{for(let k=0;k<n;k++){
   const v=T.mrd(h.src,s);cy+=cost(h.src);if(T.merr){fail(i,'read from '+hx(h.src));g.busy=-1;h.act=false;return}
   for(let b=0;b<s;b++)h.fifo.push((v>>>(8*b))&255);
   if((h.ctl>>26)&1)h.src=(h.src+s)>>>0;
   if(!pctl(h))h.rem--;h.beats++;h.total++;
   while(h.fifo.length>=d){let w=0;for(let b=0;b<d;b++)w|=h.fifo[b]<<(8*b);h.fifo.splice(0,d);
    T.mwr(h.dst,d,w>>>0);cy+=cost(h.dst);if(T.merr){fail(i,'write to '+hx(h.dst));g.busy=-1;h.act=false;return}
    if((h.ctl>>27)&1)h.dst=(h.dst+d)>>>0}}}finally{g.inExec=false}
  if(!pctl(h))h.ctl=((h.ctl&~0xFFF)|(h.rem&0xFFF))>>>0;
  // serving a request: the software request is used up, a hardware source is told (a timer match is a pulse that stays until acknowledged)
  for(const p of [sp,dp]){if(p<0)continue;const sr=L(p);g.softB&=~(1<<p);g.softS&=~(1<<p);if(sr&&sr.ack)sr.ack(n>1?'b':'s',n)}
  const gen=h.gen;T.sched(T.cy+cy,()=>done(i,gen))};
 const done=(i,gen)=>{const h=g.ch[i];if(g.busy===i)g.busy=-1;h.act=false;if(h.gen!==gen){run();return}
  if(!pctl(h)&&h.rem<=0)finishItem(i);
  T.level();run()};
 // transfer size reached 0: terminal count interrupt (when Control.I), then the next list item or the end of the channel
 const finishItem=i=>{const h=g.ch[i];
  if(h.fifo.length){diag('dmaleft'+i,'DMA channel '+i+': '+h.fifo.length+' byte(s) are left over because TransferSize x SWidth is not a multiple of DWidth: they cannot form a destination transfer and are dropped.');h.fifo.length=0}
  note(i,h,(h.lli&~3)?'item':'end');
  if((h.ctl>>>31)&1)g.rawTC|=1<<i;
  const nx=h.lli&~3;
  if(nx){const w=[0,4,8,12].map(o=>T.mrd(nx+o,4));if(T.merr){fail(i,'read of the linked list item at '+hx(nx));return}
   h.src=w[0]>>>0;h.dst=w[1]>>>0;h.lli=w[2]>>>0;h.ctl=w[3]>>>0;h.rem=h.ctl&0xFFF;h.size0=h.rem;h.total=0;
   if(!pctl(h)&&h.rem==0)diag('dmazero'+i,'DMA channel '+i+': the linked list item at '+hx(nx)+' has TransferSize = 0.');
   g.busy=i;T.sched(T.cy+6+4*COST_MEM,()=>{if(g.busy===i)g.busy=-1;run()})}
  else{h.en=false;h.cfg&=~1;h.gen++}};
 // a channel that waits for a request that never comes is nearly always a peripheral that is not configured to make one: say which and how
 const watch=i=>{const h=g.ch[i],gen=h.gen,u0=h.units;
  T.sched(T.cy+Math.round(T.cclk()*0.05),()=>{if(!h.en||h.gen!==gen||h.units!==u0||!g.en||h.halt)return;
   if(ready(h))return;const sp=spOf(h),dp=dpOf(h);if(sp<0&&dp<0)return;
   const ln=sp>=0?sp:dp,s=L(ln);
   diag('dmastall'+i,'DMA channel '+i+' has been enabled for 50 ms and has not moved anything: it waits for a request on line '+ln+' ('+(s?s.name:'no source on this line: I2S is not modelled')+') and none arrives. '+(s&&s.hint?s.hint:'Check the peripheral that is meant to make the request (and DMAREQSEL for lines 8-15).'))})};
 const enable=i=>{const h=g.ch[i],f=fc(h),k=kind(h),sp=spOf(h),dp=dpOf(h);
  if(h.stale)diag('dmarestart'+i,'DMA channel '+i+' was enabled again after it had been stopped in the middle of a transfer (E cleared) without writing SrcAddr, DestAddr, LLI and Control again. UM10360 Table 565: restarting a channel this way "has unpredictable effects, the channel must be fully re-initialized". The simulator continues from the registers; the chip may not. Program the channel again before setting E.');h.stale=false;
  h.err=null;h.en=true;h.halt=!!((h.cfg>>18)&1);h.lock=!!((h.cfg>>16)&1);h.gen++;h.fifo.length=0;h.units=0;h.beats=0;h.total=0;h.rem=h.ctl&0xFFF;h.size0=h.rem;h.since=T.cy;
  if(!g.en)diag('dmaoff','DMA channel '+i+' was enabled but the controller is switched off (DMACConfig.E = 0): nothing is transferred until DMACConfig is set to 1.');
  if(((h.ctl>>18)&7)>2||((h.ctl>>21)&7)>2)diag('dmawid'+i,'DMA channel '+i+': SWidth / DWidth must be 000 (8 bit), 001 (16 bit) or 010 (32 bit).');
  if(sw(h)>1&&(h.src&(sw(h)-1)))diag('dmaal'+i,'DMA channel '+i+': SrcAddr '+hx(h.src)+' is not aligned to the source width ('+sw(h)+' bytes).');
  if(dw(h)>1&&(h.dst&(dw(h)-1)))diag('dmaal'+i,'DMA channel '+i+': DestAddr '+hx(h.dst)+' is not aligned to the destination width ('+dw(h)+' bytes).');
  if(sp>=0&&((h.ctl>>26)&1))diag('dmasi'+i,'DMA channel '+i+': the source is a peripheral (line '+sp+') but Control.SI = 1: after the first transfer the source address moves on to the next register. Clear SI for a peripheral data register.');
  if(dp>=0&&((h.ctl>>27)&1))diag('dmadi'+i,'DMA channel '+i+': the destination is a peripheral (line '+dp+') but Control.DI = 1: after the first transfer the destination address moves on to the next register. Clear DI for a peripheral data register.');
  for(const p of [sp,dp])if(p>=0&&!L(p))diag('dmasrc'+i,'DMA channel '+i+': request line '+p+' has no source here'+(p==5||p==6?' (lines 5 and 6 are I2S, which is not modelled)':p>15?' (the lines are numbered 0-15)':'')+': the channel waits for a request that cannot come.');
  if(pctl(h))diag('dmaflow'+i,'DMA channel '+i+': TransferType (Config bits 13:11) = '+f+' is reserved on the LPC17xx (UM10360 Table 566: only 000-011 exist, the DMA controller is always the flow controller): the transfer never ends here and is undefined on the chip. Use 0 (memory to memory), 1 (memory to peripheral), 2 (peripheral to memory) or 3 (peripheral to peripheral).');
  else if(!(h.ctl&0xFFF))diag('dmazero'+i,'DMA channel '+i+' was enabled with TransferSize = 0: nothing is transferred.');
  if(((h.cfg>>15)&1)&&!((h.ctl>>>31)&1))diag('dmaitc'+i,'DMA channel '+i+': the terminal count mask ITC is set but Control.I = 0, so this transfer never raises a terminal count interrupt.');
  if(!pctl(h)&&!(h.ctl&0xFFF)){h.en=false;h.cfg&=~1;return}
  watch(i);kick()};
 const disable=i=>{const h=g.ch[i];if(!pctl(h)&&h.rem>0)h.stale=true;h.en=false;h.gen++;h.fifo.length=0;h.lock=false;if(g.busy===i){/* the unit that was started is delivered; the completion is dropped */}};
 let irqNote=false;
 const wide=(a,n,what)=>'Bus fault: '+(n*8)+' bit '+what+' of the GPDMA register at '+hx(a)+'. The GPDMA registers only accept 32 bit (word) accesses (UM10360 31.4.1.1: 8 and 16 bit accesses "will result in an exception"). Use a uint32_t access.';
 return{name:'gpdma',regions:[[c.base,c.base+0x1000]],
  rd(a,n){if(n!=4&&n!=null){if(g.inExec){T.merr=true;return 0}T.fault(wide(a,n,'read'));return 0}if(!c.on())return 0;const o=a-c.base;
   switch(o){case 0x000:return(intTC()|intErr())>>>0;case 0x004:return intTC();case 0x00C:return intErr();case 0x014:return g.rawTC;case 0x018:return g.rawErr;case 0x01C:return enabled();
    case 0x020:return g.softB;case 0x024:return g.softS;case 0x028:return g.softLB;case 0x02C:return g.softLS;
    case 0x030:return(g.en?1:0)|(g.m1?2:0);case 0x034:return g.sync}
   if(o>=0x100&&o<0x100+0x20*NCH){const i=(o-0x100)>>5,h=g.ch[i];
    switch(o&0x1F){case 0:return h.src>>>0;case 4:return h.dst>>>0;case 8:return h.lli>>>0;case 0xC:return h.ctl>>>0;
     case 0x10:return((h.cfg&0x5FFFE)|(h.en?1:0)|((h.act||(h.en&&h.fifo.length))?0x20000:0))>>>0}}
   return 0},
  wr(a,n,v){if(n!=4&&n!=null){if(g.inExec){T.merr=true;return}T.fault(wide(a,n,'write'));return}if(!c.on())return;const o=a-c.base;v>>>=0;
   switch(o){
    case 0x008:g.rawTC&=~v;T.level();return;case 0x010:g.rawErr&=~v;T.level();return;
    case 0x020:g.softB|=v&0xFFFF;kick();return;case 0x024:g.softS|=v&0xFFFF;kick();return;case 0x028:g.softLB|=v&0xFFFF;return;case 0x02C:g.softLS|=v&0xFFFF;return;
    case 0x030:{const was=g.en;g.en=!!(v&1);g.m1=!!(v&2);if(g.en&&!was)kick();return}
    case 0x034:g.sync=v&0xFFFF;return}
   if(o>=0x100&&o<0x100+0x20*NCH){const i=(o-0x100)>>5,h=g.ch[i],r=o&0x1F;
    if(r<=0xC&&h.en&&r!=0xC)diag('dmawrite'+i,'DMA channel '+i+': a channel register was written while the channel is enabled: the new value is used by the next list item or the next enable, not by the running transfer. Disable the channel first.');
    if(r<=0xC)h.stale=false;
    switch(r){case 0:h.src=v;break;case 4:h.dst=v;break;case 8:h.lli=v;break;case 0xC:h.ctl=v;break;
     case 0x10:{const was=h.en;h.cfg=(v&0x5FFFF)>>>0;h.halt=!!((v>>18)&1);h.lock=!!((v>>16)&1);
      if((v&1)&&!was)enable(i);else if(!(v&1)&&was)disable(i);else if(h.en)kick();break}}
    T.level()}},
  reset(){g.en=g.m1=false;g.sync=0;g.rawTC=g.rawErr=g.softB=g.softS=g.softLB=g.softLS=0;g.busy=-1;g.log.length=0;g.ch.forEach(h=>{h.gen++;Object.assign(h,mkch(),{gen:h.gen})});kickPend=false;irqNote=false},
  level(){if(!c.on(true))return;if(g.en&&anyEn())kick();
   const st=intTC()|intErr();if(st){T.irq(c.irq);if(!irqNote&&!((T.nvEn[0]>>>c.irq)&1)){irqNote=true;T.sched(T.cy+Math.round(T.cclk()*0.001),()=>{if((intTC()|intErr())&&!((T.nvEn[0]>>>c.irq)&1))diag('dmanvic','The DMA controller has a terminal count / error interrupt pending (DMACIntStat = '+hx(intTC()|intErr())+') but IRQ '+c.irq+' (DMA) is not enabled in the NVIC: call NVIC_EnableIRQ(DMA_IRQn) or poll DMACIntTCStat instead.')})}}}}}
