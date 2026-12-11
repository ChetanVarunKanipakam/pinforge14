/* LPC17xx 10-bit DAC on P0.26 (AOUT), UM10360 chapter 30. CHECKED against UM10360 Rev. 4.1 (19 Dec 2016) on 8 Dec 2026.
   Registers: DACR (0x4008C000): VALUE [15:6], BIAS [16] (0 = 1 us settling, 700 uA, up to 1 MHz; 1 = 2.5 us, 350 uA, up to 400 kHz); DACCTRL (+4): INT_DMA_REQ [0] (set by hardware at a time-out, cleared by any
   write to DACR), DBLBUF_ENA [1], CNT_ENA [2], DMA_ENA [3] ("DMA Burst Request Input 7"); DACCNTVAL (+8): 16 bit reload value of the time-out counter.
   Access: the DAC has no PCONP bit; "the DAC must be enabled [by selecting AOUT on P0.26 in PINSEL1] prior to accessing any DAC registers" (30.4). Here the registers read 0 and ignore writes until PINSEL1
   bits 21:20 = 10, and the page says so (the board answers D73 / D74 whether the chip really ignores them).
   Output = VALUE / 1024 x VREF (3.3 V here). A write to DACR updates the output at once; with DBLBUF_ENA and CNT_ENA it only loads the pre-buffer, which is copied to DACR when the time-out counter reaches 0
   (a steady sample clock). Reading DACR returns DACR itself, never the pre-buffer (30.5.2).
   The time-out counter counts down at PCLK_DAC (PCLKSEL0 bits 23:22, reset CCLK / 4) from DACCNTVAL; at 0 it is reloaded and INT_DMA_REQ is set. The manual does not say whether a period is DACCNTVAL or
   DACCNTVAL + 1 clocks: modelled as DACCNTVAL (board line E16 decides).
   DMA request (GPDMA line 7): a burst request while DMA_ENA = 1 and INT_DMA_REQ = 1 (no single request, Table 544). The output only reaches the pin when PINSEL1 selects AOUT (function 2) for P0.26.
   The level is offered to the circuit through T.afAn (a 12 bit count of 0-3.3 V, like the ADC reads) so a wire from AOUT to an ADC input works.
   Not modelled: the settling itself (the output jumps; a sample period shorter than the settling time is reported), the analog output impedance and load. cfg: {base, dma: GPDMA line, div:()=>PCLK divider} */
function DacLpc17(T,c){
 const d=T.dac={ctrl:0,cnt:0,val:0,pre:0,out:0,req:false,acc:0};
 const changed=o=>{if(d.out!==o&&T.host.aout)T.host.aout()};
 const count=()=>Math.min(4095,Math.round(((d.out>>6)&1023)*4095/1024));
 const aout=()=>T.pinFn(0,26)==2;
 const gate=what=>{if(aout())return true;T.diag('dacpin','A DAC register was '+what+' while P0.26 is not switched to AOUT (PINSEL1 bits 21:20 = 10). UM10360 30.4: the DAC has no PCONP bit and "must be enabled in this manner prior to accessing any DAC registers". The access is ignored here: select AOUT first.');return false};
 if(T.afAn)T.afAn.push((p,i)=>p==0&&i==26&&aout()?count():null);
 if(c.dma!=null&&T.dmaPut)T.dmaPut(c.dma,{name:'DAC',hint:'The DAC asks for data when its time-out counter reaches 0: select AOUT on P0.26, set DACCNTVAL, DACCTRL.CNT_ENA (bit 2) and DACCTRL.DMA_ENA (bit 3); a write to DACR (the DMA does it) clears the request.',
  b:()=>(d.ctrl&8)!=0&&d.req,s:()=>false,ack(){}});
 const timeout=()=>{const o=d.out;d.req=true;if((d.ctrl&2))d.out=d.pre;changed(o);
  if(d.ctrl&0xA){const per=d.cnt*c.div()/T.cclk(),bias=(d.out>>16)&1,need=bias?2.5e-6:1e-6;
   if(per<need)T.diag('dacfast','The DAC sample period is '+(per*1e6).toFixed(2)+' us (DACCNTVAL = '+d.cnt+') but with BIAS = '+bias+' the output needs '+(need*1e6)+' us to settle (UM10360 Table 540: at most '+(bias?'400 kHz':'1 MHz')+'): the real output will not reach the programmed values. Raise DACCNTVAL'+(bias?' or clear BIAS':'')+'.')}
  T.level()};
 return{name:'dac',regions:[[c.base,c.base+0x1000]],
  rd(a){const o=a-c.base;if(!gate('read'))return 0;return o==0?d.out:o==4?(d.ctrl|(d.req?1:0)):o==8?d.cnt:0},
  wr(a,n,v){const o=a-c.base;if(!gate('written'))return;
   if(o==0){const w=v&0x1FFC0;d.req=false;
    if(T.pinMode(0,26)!==2)T.diag('dacpull','P0.26 is the DAC output but its pull resistor is enabled: set its PINMODE bits to 10 (neither pull-up nor pull-down) or the level is wrong.');
    const o=d.out;if((d.ctrl&6)==6)d.pre=w;else{d.out=w;d.pre=w}changed(o);T.level()}
   else if(o==4){const was=d.ctrl;d.ctrl=v&0xE;if((d.ctrl&4)&&!(was&4)){d.val=d.cnt;d.acc=0}T.level()}
   else if(o==8){d.cnt=v&0xFFFF}},
  reset(){Object.assign(d,{ctrl:0,cnt:0,val:0,pre:0,out:0,req:false,acc:0})},
  tick(cy){if(!(d.ctrl&4)||!d.cnt)return;d.acc+=cy;const dv=c.div();while(d.acc>=dv){d.acc-=dv;if(--d.val<=0){d.val=d.cnt;timeout()}}}}}
