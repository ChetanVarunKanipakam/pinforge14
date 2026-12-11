// GPDMA in the page (LPC1768): the DMA examples as real compiled firmware, the DMA tab, the DAC on the oscilloscope. See t_dma.js for the controller itself.
const {load}=require('./harness');
let fails=0;const ck=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':'   got '+x));if(!c)fails++};
const exIdx=(T,id)=>T.ev(`EXS.findIndex(e=>e.id=="${id}")`);
const pick=(T,id)=>T.ev(`$('ex').value=${exIdx(T,id)};$('ex').onchange()`);
const sample=(T,tEnd)=>{for(let i=0;i<400000&&T.ev('simT')<tEnd&&!T.ev('M.halted');i++)T.ev('fwTick()')};
(async()=>{
 const T=await load();T.ev('HTMLCanvasElement.prototype.getContext=function(){return null}');T.ev('TFTCV=undefined');
 const con=()=>T.ev('$("con").textContent');
 const start=(id,pre)=>{T.ev('if(run)stopSim()');pick(T,id);if(pre)T.ev(pre);T.ev('$("con").textContent=""');T.ev('doRun()');T.ev('clearInterval(fwTimer)')};
 const tab=()=>{T.ev('setDock("dma")');T.ev('dmaDraw()');return T.ev('$("dmamon").textContent')};
 T.ev('setBoard("bluepill")');
 ck('the DMA tab belongs to the LPC1768: hidden on the Blue Pill',T.ev('$("dmaTab").style.display')==='none');
 T.ev('setBoard("lpc1768")');
 ck('the DMA tab is offered on the LPC1768',T.ev('$("dmaTab").style.display')==='');
 ck('the DMA examples are in the list (memcpy, lli, uart, adc, gpio, dac, tft)',['lpc_dma_memcpy','lpc_dma_lli','lpc_dma_uart','lpc_dma_adc','lpc_dma_gpio','lpc_dma_dac','lpc_dma_tft'].every(id=>exIdx(T,id)>=0));
 // ---- memory to memory
 start('lpc_dma_memcpy');sample(T,0.5);let c=con();
 const m=/DMA (\d+) us, CPU (\d+) us, data identical/.exec(c);
 ck('memcpy example: 1 KB copied by DMA and by the CPU, the data is identical, and the DMA is more than 3 times faster',!!m&&+m[1]>0&&+m[2]>3*+m[1],c.slice(-300));
 ck('memcpy example: the constant fill (SI = 0) is correct',/fill 1024 bytes with 0xA5A5A5A5: ok/.test(c));
 ck('memcpy example: a copy to an unmapped address is a bus error: the error interrupt fires, the channel is disabled, the CPU is not hurt',/bus error flagged, channel disabled/.test(c)&&!T.ev('M.halted'),c.slice(-200));
 ck('memcpy example: no page warnings',!/⚠/.test(c),c.slice(-300));
 let t=tab();
 ck('DMA tab: shows the controller state, the channels, the burst size, and the channel that was stopped by a bus error',/power \(PCONP\[29\]\) on/.test(t)&&/controller \(DMACConfig\.E\) on/.test(t)&&/NVIC IRQ 26 enabled/.test(t)&&/CH0 /.test(t)&&/burst 16 x 4 byte/.test(t)&&/STOPPED by a bus error \(write to 0x60000000\)/.test(t),t.slice(0,700));
 ck('CPU registers tab: the GPDMA line is there',(()=>{T.ev('setDock("regs")');T.ev('regsDraw()');return/GPDMA  Config 0x00000001/.test(T.ev('$("regs").textContent'))})());
 // ---- linked list
 start('lpc_dma_lli');sample(T,0.3);c=con();
 ck('lli example: one channel builds the frame from three pieces (5A A5 01 12 | HELLO, DMA!! | 0D 0A) and the interrupt fired once per item (3)',/5A A5 01 12\|48 45 4C 4C 4F 2C 20 44 4D 41 21 21\|0D 0A/.test(c)&&/items completed \(interrupts\): 3/.test(c),c.slice(-250));
 ck('lli example: no page warnings',!/⚠/.test(c),c);
 // ---- UART both ways
 start('lpc_dma_uart');sample(T,0.12);c=con();
 ck('uart example: the banner is sent by DMA and the program waits for 8 characters (the CPU was free: thousands of loop turns)',/UART0 by DMA: this text is sent without the CPU\./.test(c)&&/Type 8 characters: /.test(c),c);
 for(const ch of 'dmaWorks')T.ev(`M.rxByte(0,${ch.charCodeAt(0)})`);sample(T,0.4);c=con();
 const sp=/while the banner was sent: (\d+)/.exec(c);
 ck('uart example: 8 typed characters are received by DMA and echoed by DMA ("you typed: dmaWorks")',/you typed: dmaWorks/.test(c),c.slice(-200));
 ck('uart example: the CPU got more than 5000 loop turns while the DMA sent the banner (it is really free)',!!sp&&+sp[1]>5000,sp&&sp[1]);
 ck('uart example: no page warnings',!/⚠/.test(c),c.slice(-300));
 // ---- ADC
 start('lpc_dma_adc','part("pot1").val=1000');sample(T,0.1);c=con();
 ck('adc example: 64 conversions by DMA, with the pot at 1000 counts: min = max = mean = 1000',/min 1000 max 1000 mean 1000 /.test(c),c.slice(-200));
 start('lpc_dma_adc','part("pot1").val=3000');sample(T,0.1);ck('adc example follows the pot (3000)',/mean 3000 /.test(con()),con().slice(-120));
 // ---- timer paced LED pattern
 start('lpc_dma_gpio');{const seen=[];let last=-1;for(let i=0;i<60000&&T.ev('simT')<1.5&&!T.ev('M.halted');i++){T.ev('fwTick()');const v=T.ev('M.rd(0x2009C054,4)&0x3FF');if(v!==last){last=v;seen.push([v,T.ev('simT')])}}
  const vals=seen.map(x=>x[0]).filter(v=>v);
  ck('gpio example: the LED pattern sweeps 1, 2, 4 ... 512, then back 256 ... 1, then forward again, driven by DMA only',vals.slice(0,10).join()==='1,2,4,8,16,32,64,128,256,512'&&vals.slice(10,19).join()==='256,128,64,32,16,8,4,2,1'&&vals[19]===2,vals.join());
  const times=T.ev('(()=>{const s=new Set();for(let i=0;i<10;i++)for(const e of (LA["P2."+i]||[]))if(e[0]>0.01)s.add(Math.round(e[0]*1e6));return Array.from(s).sort((a,b)=>a-b)})()');
  const gaps=times.slice(1).map((x,i)=>(x-times[i])/1e6);
  ck('gpio example: one step per timer period: the logic analyzer shows the LED pattern changing every 60 ms (Timer0 MR0 + 1 microseconds), exactly',gaps.length>15&&gaps.every(g=>Math.abs(g-0.06)<0.0001),gaps.slice(0,6).map(g=>g.toFixed(5)).join()+' n='+gaps.length) }
 t=tab();
 ck('DMA tab: the pattern channel waits for the Timer0 match request, shows the GPIO address (not the request line) as its destination, and a list item that points at itself',/waiting for Timer0 match MR0/.test(t)&&/0x2009C054 FIO \(GPIO\)  \[Timer0 match MR0 request\]/.test(t)&&/next list item 0x1000/.test(t),t.slice(0,600));
 ck('gpio example: no page warnings',!/⚠/.test(con()),con());
 ck('gpio example: the CPU only sleeps (WFI): switching DMAREQSEL back to the UART stops the pattern (the timer no longer paces it)',(()=>{T.ev('M.wr(0x400FC1C4,4,0)');const a=T.ev('M.rd(0x2009C054,4)&0x3FF');sample(T,T.ev('simT')+0.3);return T.ev('M.rd(0x2009C054,4)&0x3FF')===a})());
 // ---- DAC sine on the scope, read back by the ADC
 start('lpc_dma_dac');sample(T,0.12);c=con();
 const mm=/ADC min (\d+) max (\d+)/.exec(c);
 ck('dac example: a sine from a table by DMA, read back through the AOUT -> ADC wire: it swings from about 0 to full scale',!!mm&&+mm[1]<60&&+mm[2]>4030,c.slice(-200));
 const sv=T.ev('(()=>{const k=Object.keys(SC).find(x=>/CH1/.test(x));if(!k)return null;const v=SC[k].v.filter(x=>!Number.isNaN(x));return {n:v.length,min:Math.min(...v),max:Math.max(...v)}})()');
 ck('dac example: the oscilloscope probe on P0.26 recorded thousands of samples between 0 V and 3.3 V',!!sv&&sv.n>2000&&sv.min<0.05&&sv.max>3.25,JSON.stringify(sv));
 ck('dac example: the sine period is 32 samples x 30 PCLK_DAC cycles = 960 us in the model (the manual may count one more clock per sample: a hardware answer to collect)',(()=>{const per=T.ev('(()=>{const k=Object.keys(SC).find(x=>/CH1/.test(x));const t=SC[k].t,v=SC[k].v;let up=[];for(let i=1;i<v.length;i++)if(v[i-1]<1.65&&v[i]>=1.65)up.push(t[i]);const d=up.slice(1).map((x,i)=>x-up[i]);return d.length?d.reduce((a,b)=>a+b,0)/d.length:0})()');return Math.abs(per-0.00096)<0.00003})());
 t=tab();
 ck('DMA tab: the DAC channel is moving data to DACR (request line DAC) and the DAC line shows the output',/moving|waiting for DAC/.test(t)&&/0x4008C000 APB peripheral  \[DAC request\]/.test(t)&&/DAC     DACR VALUE \d+/.test(t),t.slice(0,800));
 ck('dac example: no page warnings',!/⚠/.test(con()),con());
 // ---- TFT filled by SSP DMA
 start('lpc_dma_tft');
 const fb=()=>T.ev('(()=>{const f=devOf(part("tft1")).fb;return [f[0],f[80*128+64],f[159*128+127]].join()})()');
 sample(T,1.1);const r1=fb();sample(T,2.3);const r2=fb();
 ck('tft example: the screen is filled red, then green by DMA (every pixel of the corner / centre / last pixel)',r1==='63488,63488,63488'&&r2==='2016,2016,2016',r1+' | '+r2);
 c=con();const ft=/red: 40960 bytes by DMA in (\d+) ms, CPU free loop turns (\d+)/.exec(c);
 ck('tft example: 40960 bytes in about 235 ms (SCK 2 MHz) while the CPU gets tens of thousands of free loop turns',!!ft&&+ft[1]>150&&+ft[1]<320&&+ft[2]>20000,c.slice(-260));
 ck('tft example: no page warnings (the TFT part sees no DC / mode problems)',!/⚠/.test(c),c.slice(-300));
 ck('no script errors in the page',T.errs.length===0,T.errs.slice(0,2).join('|'));
 console.log(fails?'FAILED '+fails:'PASS all page DMA checks');process.exit(fails?1:0)})();
