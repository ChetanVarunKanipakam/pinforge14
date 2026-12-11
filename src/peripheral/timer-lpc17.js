/* LPC17xx Timer0-3 (32-bit timer/counter with prescaler, 4 match registers). Timer mode only.
   cfg: {base:[..], irq:[..], on:k=>bool (PCONP gate, reports use of an unpowered block), div:k=>PCLK divider}
   External match outputs: EMR (EM bits + EMC actions none / clear / set / toggle on a match) drive the MATk.n pins when the pin function selects them.
   cfg.mat[k][n] = list of [port, pin, function] of MATk.n.
   DMA requests: a match of MR0 / MR1 (see below). Not modelled yet: capture inputs (CAP pins, CCR/CR0/CR1), counter mode (CTCR). */
function TimerLpc17(T,c){
 const fresh=()=>({dreq:0,ir:0,tcr:0,tc:0,pr:0,pc:0,mcr:0,mr:[0,0,0,0],ccr:0,cr:[0,0],emr:0,ctcr:0,acc:0,rst:false});
 T.tmr=c.base.map(fresh);
 const kOf=a=>c.base.findIndex(b=>a>=b&&a<b+0x1000);
 // DMA request lines (UM10360 21.6.12): every match of MR0 / MR1 sets a DMA request flag (no MCR bit needed, not tied to EMR) that the GPDMA sees when SC.DMAREQSEL selects the timer for that line.
 // Burst requests only (Table 544). The flag is cleared when the GPDMA acts on it and also by writing 1 to the IR bit of that match ("clearing an interrupt for a timer match also clears any corresponding DMA request").
 if(c.dma&&T.dmaPut)c.dma.forEach(([l0,l1],k)=>[l0,l1].forEach((ln,m)=>T.dmaPut(ln,{name:'Timer'+k+' match MR'+m,hint:'Set the bit for this line in SC->DMAREQSEL (1 = timer match instead of UART), enable the timer and set MR'+m+' so that it matches (TCR = 1).',
  b:()=>((T.tmr[k].dreq>>m)&1)!=0,s:()=>false,ack(){T.tmr[k].dreq&=~(1<<m)}},1)));
 const sent={};   // last level sent to the host per pin, so that a pin function change can re-send the level
 const emit=(k,n,force)=>{if(!T.host.pwmEdge||!c.mat)return;const lv=(T.tmr[k].emr>>n)&1;
  for(const [p,i,f] of c.mat[k][n]){if(T.pinFn(p,i)!=f)continue;const key=p+'.'+i;if(!force&&sent[key]===lv)continue;sent[key]=lv;T.host.pwmEdge(p,i,lv)}};
 T.afLv.push((p,i,f)=>{if(!c.mat)return null;for(let k=0;k<T.tmr.length;k++)for(let n=0;n<4;n++)for(const [pp,ii,ff] of c.mat[k][n])if(pp==p&&ii==i&&ff==f)return (T.tmr[k].emr>>n)&1;return null});
 T.matSync=()=>{for(let k=0;k<T.tmr.length;k++)for(let n=0;n<4;n++){if(!c.mat)return;for(const [p,i,f] of c.mat[k][n])if(T.pinFn(p,i)!=f)delete sent[p+'.'+i];emit(k,n)}};
 const match=(k,t)=>{const prev=t.ir;for(let i=0;i<4;i++)if(t.tc===(t.mr[i]>>>0)){if(i<2){t.dreq|=1<<i;if(T.dmaKick)T.dmaKick()}const m=(t.mcr>>(3*i))&7;if(m&1)t.ir|=1<<i;if(m&2)t.rst=true;if(m&4)t.tcr&=~1;
   const e=(t.emr>>(4+2*i))&3;if(e){const was=(t.emr>>i)&1,now=e==1?0:e==2?1:was^1;if(now!=was){t.emr=(t.emr&~(1<<i))|now<<i;emit(k,i)}}}
  if(t.ir&~prev)T.irq(c.irq[k])};   // edge only: a still-set flag re-pends on exception return (T.level), not while the handler runs
 // TC only changes when the prescaler wraps; a pending reset (MCR.MRnR) is applied on that same boundary, so the period is (MR+1) x (PR+1) PCLK cycles.
 // (To be confirmed on silicon: tests/hw-validation, question H1.)
 const step=(k,t)=>{if(t.pc>=t.pr){t.pc=0;if(t.rst){t.rst=false;t.tc=0}else{t.tc=(t.tc+1)>>>0;match(k,t)}}else t.pc++};/* a reset to 0 does not re-trigger a match (confirmed on a real board: MR0 = 0 with reset gives no periodic flags) */
 return{name:'timer',regions:c.base.map(b=>[b,b+0x1000]),
  rd(a){const k=kOf(a);if(!c.on(k))return 0;const t=T.tmr[k],o=a-c.base[k];
   return o==0?t.ir:o==4?t.tcr:o==8?t.tc:o==0xC?t.pr:o==0x10?t.pc:o==0x14?t.mcr:o>=0x18&&o<=0x24?t.mr[(o-0x18)>>2]>>>0:o==0x28?t.ccr:o==0x2C?t.cr[0]:o==0x30?t.cr[1]:o==0x3C?t.emr:o==0x70?t.ctcr:0},
  wr(a,n,v){const k=kOf(a);if(!c.on(k))return;const t=T.tmr[k],o=a-c.base[k];
   if(o==0){t.ir&=~v;t.dreq&=~(v&3)}else if(o==4){const was=t.tcr&1;t.tcr=v&3;if(v&2){t.tc=0;t.pc=0;t.acc=0;t.rst=false}else if((v&1)&&!was)match(k,t)}/* the comparator also sees TC == MRn at the moment counting starts */else if(o==8)t.tc=v>>>0;else if(o==0xC)t.pr=v>>>0;else if(o==0x10)t.pc=v>>>0;
   else if(o==0x14)t.mcr=v&0xFFF;else if(o>=0x18&&o<=0x24)t.mr[(o-0x18)>>2]=v>>>0;else if(o==0x28)t.ccr=v&0x3F;else if(o==0x3C){const old=t.emr;t.emr=v&0xFFF;for(let n=0;n<4;n++)if(((old^t.emr)>>n)&1)emit(k,n)}
   else if(o==0x70){t.ctcr=v&0xF;if(t.ctcr&3)T.diag('tmrctr'+k,'Timer'+k+' counter mode (CTCR) is not modelled yet: the timer will not count')}
   T.level()},
  reset(){T.tmr.forEach((t,k)=>Object.assign(t,fresh()));for(const key in sent)delete sent[key]},
  tick(cy){for(let k=0;k<T.tmr.length;k++){const t=T.tmr[k];if((t.tcr&3)!==1||(t.ctcr&3))continue;if(!((T.pconp()>>c.pbit[k])&1))continue;
    t.acc+=cy;const d=c.div(k);while(t.acc>=d){t.acc-=d;step(k,t)}}},
  level(){for(let k=0;k<T.tmr.length;k++)if(T.tmr[k].ir)T.irq(c.irq[k])}}}
