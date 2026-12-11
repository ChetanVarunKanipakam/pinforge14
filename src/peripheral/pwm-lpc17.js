/* LPC17xx PWM1: one 32-bit counter with prescaler, seven match registers (MR0 = period) and six outputs PWM1.1-PWM1.6.
   PWM mode (TCR.PWMEN): the outputs go high at the start of a cycle (unless their match value is 0) and low when their match value is reached;
   a match value above MR0 keeps the output high. Channels 2-6 can be double edge controlled (PCR.PWMSELn): high at the match of MR(n-1), low at the match of MRn.
   The match registers are shadowed: a write goes to a shadow register and reaches the live match register only after LER bit n has been set
   and the counter has been reset by an MR0 match (MCR.MR0R). Output enable is PCR.PWMENAn; the pin function (PINSEL) decides whether it reaches a pin.
   cfg: {base, irq, pbit (PCONP bit), on:()=>bool (PCONP gate, reports use of an unpowered block), div:()=>PCLK divider, pins:{n:[[port,pin,function],..]} for n = 1..6}
   Not modelled yet: capture inputs (CAP pins, CCR, CR0-3), counter mode (CTCR).
   Measured on a real LPC1768 (tests/hw-validation/board6-9.txt, lines W, X, V): reading MRn returns the last value written; the period is MR0 ticks (MR0 = 99 at PR = 99: 39590 cycles = 99 ticks),
   so a match value equal to MR0 keeps the output high; pending LER values are live when the counter is started (TCR = 9) and at every reset; the first cycle after the start is one tick longer.
   Resetting the counter (TCR = 2) does not change the outputs and starting it does not set them: an output keeps its level until the first reset (first MR0 match) sets it, and its low
   pulses (MRn matches) only start after that first set. So after a normal start from low the first cycle is low (W9 = 333 per mille, V lines: rise at 100 ticks), while an output that was
   already high stays high through the first cycle (X lines). */
function PwmLpc17(T,c){
 const fresh=()=>({ir:0,tcr:0,tc:0,pr:0,pc:0,mcr:0,mr:[0,0,0,0,0,0,0],sh:[0,0,0,0,0,0,0],ler:0,pcr:0,ccr:0,ctcr:0,acc:0,hold:false,first:false,lv:[0,0,0,0,0,0,0]});
 const t=T.pwm=fresh(),sent={},ds={};
 const MROFF=[0x18,0x1C,0x20,0x24,0x40,0x44,0x48],idxOf=o=>MROFF.indexOf(o);
 const ena=n=>(t.pcr>>(8+n))&1,dbl=n=>n>=2&&((t.pcr>>n)&1)==1,on=()=>(t.tcr&8)!=0;
 const emit=(n,force)=>{if(!T.host.pwmEdge)return;for(const [p,i,f] of c.pins[n]){if(T.pinFn(p,i)!=f)continue;const key=p+'.'+i;if(!force&&sent[key]===t.lv[n])continue;sent[key]=t.lv[n];T.host.pwmEdge(p,i,t.lv[n])}};
 const upd=(n,v)=>{if(t.lv[n]!==v){t.lv[n]=v;emit(n)}};
 // duty (fraction of the period the output is high) for the host, or null when the pin is not driven by PWM
 const duty=n=>{if(!ena(n)||!on()||!(t.tcr&1))return null;const m0=t.mr[0];if(m0<=0)return null;let w;
  if(dbl(n)){const s=t.mr[n-1],e=t.mr[n];w=s<e?e-s:m0-s+e}else w=t.mr[n]>=t.mr[0]?m0:t.mr[n];return Math.max(0,Math.min(1,w/m0))};
 T.pwm1Sync=()=>{for(let n=1;n<=6;n++){for(const [p,i,f] of c.pins[n])if(T.pinFn(p,i)!=f)delete sent[p+'.'+i];
   if(T.host.pwm){const d=duty(n);for(const [p,i,f] of c.pins[n]){const v=T.pinFn(p,i)==f?d:null,key=p+'.'+i;if((ds[key]===undefined?null:ds[key])===v)continue;ds[key]=v;T.host.pwm(p,i,v)}}emit(n)}};   // only changes reach the host: it redraws on every call
 const latch=()=>{const any=t.ler!=0;for(let i=0;i<7;i++)if((t.ler>>i)&1)t.mr[i]=t.sh[i]>>>0;t.ler=0;return any};
 const cycleStart=()=>{if(!on())return;for(let n=1;n<=6;n++){if(!ena(n)){upd(n,0);continue}
   if(dbl(n)){const s=t.mr[n-1],e=t.mr[n];upd(n,s>e||(s==0&&e>0)?1:0)}else upd(n,t.mr[n]!=0?1:0)}};
 // A reset on a match (MCR.MRnR) takes effect at once: the counter goes to 0 on the tick of the match, so the period is MR0 ticks (measured: MR0 = 99 at PR = 99 gives 99 ticks), and a match value equal to MR0 never matches.
 // The first cycle after the counter is started is one tick longer (TC stays 0 for two ticks).
 const reset=()=>{t.tc=0;t.first=false;if(latch())T.pwm1Sync();cycleStart()};
 const match=()=>{const prev=t.ir;let rst=false;
  for(let i=0;i<7;i++)if(t.tc===(t.mr[i]>>>0)){const m=(t.mcr>>(3*i))&7;if(m&1)t.ir|=1<<(i<4?i:4+i);if(m&2)rst=true;if(m&4)t.tcr&=~1}
  if(rst)reset();
  else if(on())for(let n=1;n<=6;n++){if(!ena(n))continue;
   if(dbl(n)){if(t.tc===t.mr[n-1]>>>0)upd(n,1);if(t.tc===t.mr[n]>>>0)upd(n,0)}else if(!t.first&&t.tc!==0&&t.tc===t.mr[n]>>>0)upd(n,0)}
  if(t.ir&~prev)T.irq(c.irq)};
 const step=()=>{if(t.pc>=t.pr){t.pc=0;if(t.hold){t.hold=false;return}t.tc=(t.tc+1)>>>0;match()}else t.pc++};
 T.afLv.push((p,i,f)=>{for(let n=1;n<=6;n++)for(const [pp,ii,ff] of c.pins[n])if(pp==p&&ii==i&&ff==f)return t.lv[n]?1:0;return null});   // FIOPIN shows the level the output drives
 return{name:'pwm1',regions:[[c.base,c.base+0x1000]],
  rd(a){if(!c.on(0))return 0;const o=a-c.base,i=idxOf(o);
   if(i>=0)return t.sh[i]>>>0;   // reads return what was written (measured on a real board), the live value only drives the outputs
   return o==0?t.ir:o==4?t.tcr:o==8?t.tc:o==0xC?t.pr:o==0x10?t.pc:o==0x14?t.mcr:o==0x28?t.ccr:o==0x4C?t.pcr:o==0x50?t.ler:o==0x70?t.ctcr:0},
  wr(a,n,v){if(!c.on(0))return;const o=a-c.base,i=idxOf(o);
   if(i>=0)t.sh[i]=v>>>0;
   else if(o==0)t.ir&=~v;
   else if(o==4){const was=t.tcr&1,wasOn=on();t.tcr=v&0xB;
    if(v&2){t.tc=0;t.pc=0;t.acc=0;t.hold=false}   /* a counter reset does not touch the outputs: they keep their level (measured) */
    else if((v&1)&&!was){latch();t.hold=true;t.first=true;match()}   /* the outputs are set at the first reset (first MR0 match), not at the start (measured) */
    }
   else if(o==8)t.tc=v>>>0;else if(o==0xC)t.pr=v>>>0;else if(o==0x10)t.pc=v>>>0;
   else if(o==0x14)t.mcr=v&0x1FFFFF;
   else if(o==0x28){t.ccr=v&0x3F;if(t.ccr)T.diag('pwmcap','PWM1 capture (CCR) is not modelled yet: the capture registers will not be loaded')}
   else if(o==0x4C){t.pcr=v&0x7E7C;for(let k=1;k<=6;k++)if(!ena(k))upd(k,0)}
   else if(o==0x50)t.ler=v&0x7F;
   else if(o==0x70){t.ctcr=v&0xF;if(t.ctcr&3)T.diag('pwmctr','PWM1 counter mode (CTCR) is not modelled yet: the counter will not count')}
   T.pwm1Sync();T.level()},
  reset(){Object.assign(t,fresh());for(const k in sent)delete sent[k];for(const k in ds){if(ds[k]!==null&&T.host.pwm){const [p,i]=k.split('.');T.host.pwm(+p,+i,null)}delete ds[k]}},
  tick(cy){if((t.tcr&1)==0||(t.ctcr&3))return;if(!((T.pconp()>>c.pbit)&1))return;
   t.acc+=cy;const d=c.div();while(t.acc>=d){t.acc-=d;step()}},
  level(){if(t.ir)T.irq(c.irq)}}}
