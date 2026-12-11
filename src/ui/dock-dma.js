// ---------- DMA tab (LPC1768): the GPDMA controller and its eight channels
function dmaName(p){const s=M.dmaSrc[p],e=p>=8?(s&&s[(M.sc.dmareqsel>>(p-8))&1]):s;return e?e.name:'line '+p+(p==5||p==6?' (I2S, not modelled)':'')}
function dmaWhere(a,pl){const h=x=>'0x'+(x>>>0).toString(16).toUpperCase().padStart(8,'0'),r=a>>>0;
 const k=r<0x80000?'flash':r>=0x10000000&&r<0x10008000?'RAM':r>=0x2007C000&&r<0x20084000?'AHB SRAM':r>=0x2009C000&&r<0x2009C0A0?'FIO (GPIO)':r>=0x40000000&&r<0x50000000?'APB peripheral':r>=0x50000000&&r<0x60000000?'AHB peripheral':'(nothing there)';
 return h(r)+' '+k+(pl>=0?'  ['+dmaName(pl)+' request]':'')}
function dmaDraw(){if(dockT!='dma')return;const el=$('dmamon');if(!el)return;
 if(!M||BRD.id!='lpc1768'){el.textContent=BRD.id=='lpc1768'?'Not running. Press Run to see the DMA controller.':'The GPDMA controller belongs to the LPC1768 board.';return}
 const g=M.dma,sc=M.sc,pw=((sc.pconp>>29)&1)!=0,nv=(M.nvEn[0]>>>26)&1;let t='GPDMA   power (PCONP[29]) '+(pw?'on':'OFF: registers read 0')+'   controller (DMACConfig.E) '+(g.en?'on':'OFF: no channel transfers')+'   NVIC IRQ 26 '+(nv?'enabled':'disabled')+'\n';
 const hx8=v=>'0x'+(v>>>0).toString(16).padStart(2,'0');
 t+='        IntTCStat '+hx8(M.rd(0x50004004,4))+'  IntErrStat '+hx8(M.rd(0x5000400C,4))+'  RawTC '+hx8(g.rawTC)+'  RawErr '+hx8(g.rawErr)+'  EnbldChns '+hx8(M.rd(0x5000401C,4))+'  DMAREQSEL '+hx8(sc.dmareqsel)+'\n\n';
 const KIND=['mem -> mem','mem -> periph','periph -> mem','periph -> periph','periph -> periph (dest ctl)','mem -> periph (periph ctl)','periph -> mem (periph ctl)','periph -> periph (src ctl)'];let any=false;
 for(let i=0;i<8;i++){const h=g.ch[i],f=(h.cfg>>11)&7,k=f==0?'mm':(f==1||f==5)?'mp':(f==2||f==6)?'pm':'pp',sp=(k=='pm'||k=='pp')?(h.cfg>>1)&31:-1,dp=(k=='mp'||k=='pp')?(h.cfg>>6)&31:-1;
  const used=h.en||h.src||h.dst||h.ctl||h.cfg||h.lli;if(!used)continue;any=true;
  let st;if(!h.en)st=(g.rawErr>>i&1)||h.err?'STOPPED by a bus error ('+h.err+')':(g.rawTC>>i&1)?'done, terminal count':h.units?'finished':'idle';
  else if(h.halt)st='halted';else if(h.act)st='moving';else if(sp>=0||dp>=0)st='waiting for '+dmaName(sp>=0?sp:dp);else st='starting';
  const done=h.size0?h.size0-Math.max(0,h.rem):0,pct=h.size0?Math.round(100*done/h.size0):0;
  t+='CH'+i+'  '+st.padEnd(34)+KIND[f]+'\n'+'     '+dmaWhere(h.src,sp)+'  ->  '+dmaWhere(h.dst,dp)+'\n';
  t+='     '+(h.en||h.rem?done+' of '+h.size0+' transfers ('+pct+' %)   ':'')+'burst '+[1,4,8,16,32,64,128,256][((k=='mp'?h.ctl>>15:h.ctl>>12)&7)]+' x '+[1,2,4,4][(h.ctl>>(k=='mp'?21:18))&3]+' byte   SI '+((h.ctl>>26)&1)+' DI '+((h.ctl>>27)&1)+'   TC int '+((h.ctl>>>31)?'on':'off')+(h.lli?'   next list item '+hx(h.lli):'')+(h.lock?'   locked':'')+'   bursts served '+h.units+'\n\n'}
 if(!any)t+='No channel is programmed yet.\n\n';
 t+='Recent transfers:\n';if(!g.log.length)t+='  (none)\n';else g.log.slice(-8).forEach(l=>{t+='  '+(l.t/M.sysclk()*1000).toFixed(3).padStart(9)+' ms  CH'+l.ch+'  '+l.what+'  '+hx(l.src)+' -> '+hx(l.dst)+'  '+l.beats+' transfers\n'});
 if(M.dac&&(M.dac.ctrl||M.dac.out)){const d=M.dac;t+='\nDAC     DACR VALUE '+((d.out>>6)&1023)+' ('+(((d.out>>6)&1023)/1024*3.3).toFixed(3)+' V)   CNTVAL '+d.cnt+'   CTRL '+hx8(d.ctrl)+(d.ctrl&8?'  DMA':'')+(d.ctrl&4?'  counter':'')+(d.ctrl&2?'  double buffer':'')+'\n'}
 el.textContent=t}
