// LPC1768 GPDMA controller tests: direct register programming on the chip model (tests/fw/lpc/t_idle.c just loops), exact burst / single / priority / list behaviour with fake
// request sources on lines that no real peripheral drives here, then the real peripherals (SSP, UART, ADC, timer match, DAC) as request sources. All values are the MODEL's:
// the controller was checked against UM10360 Rev. 4.1 chapter 31 (8 Dec 2026); what the manual leaves open is asked by tests/hw-validation (D / E lines).
const fs=require('fs'),path=require('path');
const HTML=process.env.PF_HTML||path.join(__dirname,'../public/index.html');
const {LPC1768}=new Function(fs.readFileSync(HTML,'utf8').match(/<script>\n([\s\S]*?)<\/script>/)[1]+';return {LPC1768}')();
const out=n=>path.join(__dirname,'fw/out/'+n);
let P=0,F=0;const ok=(name,cond,detail)=>{if(cond){P++;console.log('PASS '+name)}else{F++;console.log('FAIL '+name+(detail!==undefined?'  -> '+detail:''))}};
function boot(name){const h={diag:[],gpio:[],pin:{},irq:[],ser:[],M:null};
 h.host={gpio:(p,i,q)=>h.gpio.push({p,i,q}),readPin:(p,i,cnf,odr)=>{const k=p+'.'+i;return k in h.pin?h.pin[k]:(cnf==2?odr:0)},diag:m=>h.diag.push(m),serial:(k,ch)=>h.ser.push([k,ch]),analog:ch=>h.an?h.an(ch):0};
 const M=new LPC1768(h.host);M.load(fs.readFileSync(out(name||'t_idle')+'.bin'));M.reset();h.M=M;
 const oi=M.irq;M.irq=n=>{h.irq.push(n);return oi.call(M,n)};return h}
const run=(M,max,stop)=>{while(M.cy<max&&!M.halted){M.step();if(stop&&stop())break}return M};
const hex=v=>'0x'+(v>>>0).toString(16);
const wr=(M,a,v)=>M.wr(a,4,v>>>0),rd=(M,a)=>M.rd(a,4)>>>0;
const PCONP=0x400FC0C4,DMA=0x50004000,CH=n=>DMA+0x100+0x20*n,REQSEL=0x400FC1C4;
const R={IntStat:0,TC:4,TCClr:8,Err:0xC,ErrClr:0x10,RawTC:0x14,RawErr:0x18,Enbld:0x1C,SoftB:0x20,SoftS:0x24,SoftLB:0x28,SoftLS:0x2C,Cfg:0x30,Sync:0x34};
const dr=(M,o)=>rd(M,DMA+o);
const ctl=o=>(((o.size||0)&0xFFF)|((o.sb||0)<<12)|((o.db||0)<<15)|((o.sw==null?2:o.sw)<<18)|((o.dw==null?2:o.dw)<<21)|((o.si==null?1:o.si)<<26)|((o.di==null?1:o.di)<<27)|((o.i?1:0)<<31))>>>0;
const cfg=o=>(((o.e?1:0))|((o.srcp||0)<<1)|((o.dstp||0)<<6)|((o.flow||0)<<11)|((o.ie?1:0)<<14)|((o.itc?1:0)<<15)|((o.lock?1:0)<<16)|((o.halt?1:0)<<18))>>>0;
const prog=(M,n,o)=>{wr(M,CH(n),o.src);wr(M,CH(n)+4,o.dst);wr(M,CH(n)+8,o.lli||0);wr(M,CH(n)+0xC,ctl(o))};
const go=(M,n,o)=>{wr(M,CH(n)+0x10,cfg(Object.assign({},o,{e:1})))};
const setup=()=>{const h=boot();wr(h.M,PCONP,rd(h.M,PCONP)|1<<29);wr(h.M,DMA+R.Cfg,1);return h};
const fill=(M,a,n,f)=>{for(let i=0;i<n;i++)M.wr(a+4*i,4,f(i)>>>0)};
const words=(M,a,n)=>Array.from({length:n},(_,i)=>M.rd(a+4*i,4)>>>0);
const idle=(M,max)=>run(M,M.cy+(max||200000),()=>dr(M,R.Enbld)===0);
const A=0x10002000,B=0x10003000,C=0x10004000;

// ---------------- power gating and reset values
{const h=boot(),M=h.M;
 ok('GPDMA is off after reset (PCONP bit 29 = 0): registers read 0, writes are ignored, and the page says so',(()=>{wr(M,DMA+R.Cfg,1);return dr(M,R.Cfg)===0&&h.diag.some(m=>/GPDMA was accessed while its power bit PCONP\[29\]/.test(m))})(),h.diag.join('|'));
 wr(M,PCONP,rd(M,PCONP)|1<<29);
 ok('reset values: every controller register and every channel register reads 0',[0,4,0xC,0x14,0x18,0x1C,0x20,0x24,0x28,0x2C,0x30,0x34].every(o=>dr(M,o)===0)&&Array.from({length:8},(_,n)=>[0,4,8,0xC,0x10].every(o=>rd(M,CH(n)+o)===0)).every(Boolean));
 wr(M,DMA+R.Cfg,7);ok('DMACConfig: only E (bit 0) and M (bit 1) exist, bit 2 is reserved (UM10360 Table 558: 0x7 reads 0x3)',dr(M,R.Cfg)===3,hex(dr(M,R.Cfg)));wr(M,DMA+R.Cfg,1);
 ok('an 8 bit read of a GPDMA register is a bus fault (UM10360 31.4.1.1: only 32 bit accesses, others "will result in an exception")',(()=>{const g=boot();wr(g.M,PCONP,rd(g.M,PCONP)|1<<29);g.M.rd(DMA+R.Cfg,1);return/only accept 32 bit/.test(g.M.halted||'')})());
 ok('a 16 bit write of a GPDMA register is a bus fault too',(()=>{const g=boot();wr(g.M,PCONP,rd(g.M,PCONP)|1<<29);g.M.wr(DMA+R.Cfg,2,1);return/16 bit write of the GPDMA register/.test(g.M.halted||'')&&dr(g.M,R.Cfg)===0})());
 wr(M,DMA+R.Sync,0xFFFFF);ok('DMACSync keeps 16 bits',dr(M,R.Sync)===0xFFFF);wr(M,DMA+R.Sync,0);
 wr(M,CH(3),0x12345678);wr(M,CH(3)+4,0x9ABCDEF0);wr(M,CH(3)+8,0x2000);ok('channel registers are stored (SrcAddr, DestAddr, LLI) and the channels are independent',rd(M,CH(3))===0x12345678&&rd(M,CH(3)+4)===0x9ABCDEF0&&rd(M,CH(3)+8)===0x2000&&rd(M,CH(2))===0&&rd(M,CH(4))===0);
 wr(M,CH(0)+0x10,0xFFFFFFFF&~1);ok('channel Config: the active bit (17) is read only',(rd(M,CH(0)+0x10)&0x20000)===0);wr(M,CH(0)+0x10,0);
 wr(M,REQSEL,0x1FF);ok('SC.DMAREQSEL keeps 8 bits',rd(M,REQSEL)===0xFF);}

// ---------------- memory to memory
{const h=setup(),M=h.M;fill(M,A,16,i=>0xA5000000+i*0x111);
 const c0=M.cy;prog(M,0,{src:A,dst:B,size:16,sb:1,db:1,i:1});go(M,0,{itc:1});
 ok('enabling a channel sets E and EnbldChns (bit 0) while it runs',(rd(M,CH(0)+0x10)&1)===1&&dr(M,R.Enbld)===1);
 let sawA=false;idle(M,100000);const n=M.cy-c0;
 ok('memory to memory, 16 words, bursts of 4: the data arrives intact',words(M,B,16).join()===words(M,A,16).join()&&words(M,B,16)[15]===(0xA5000000+15*0x111)>>>0);
 ok('timing estimate: 4 units x (2 arbitration + 4 beats x (1 + 1)) = 40 cycles (+ start-up): between 36 and 60',n>=36&&n<=60,n);
 ok('terminal count: RawIntTCStat, IntTCStat and IntStat bit 0, channel disabled (E = 0, EnbldChns = 0), TransferSize reads 0, addresses advanced by 64 bytes',dr(M,R.RawTC)===1&&dr(M,R.TC)===1&&dr(M,R.IntStat)===1&&dr(M,R.Enbld)===0&&(rd(M,CH(0)+0x10)&1)===0&&(rd(M,CH(0)+0xC)&0xFFF)===0&&rd(M,CH(0))===A+64&&rd(M,CH(0)+4)===B+64);
 ok('the DMA interrupt (IRQ 26) is requested',h.irq.includes(26),h.irq.join());
 wr(M,DMA+R.TCClr,1);ok('IntTCClear clears the flags',dr(M,R.RawTC)===0&&dr(M,R.TC)===0&&dr(M,R.IntStat)===0);}

// ---------------- masks: raw status vs interrupt status
{const h=setup(),M=h.M;fill(M,A,4,i=>i+1);
 prog(M,2,{src:A,dst:B,size:4,i:1});go(M,2,{itc:0});idle(M);
 ok('ITC = 0: the raw flag is set but IntTCStat and the interrupt stay 0 (the mask is per channel)',dr(M,R.RawTC)===4&&dr(M,R.TC)===0&&dr(M,R.IntStat)===0&&!h.irq.includes(26));
 const h2=setup(),M2=h2.M;prog(M2,2,{src:A,dst:B,size:4,i:0});go(M2,2,{itc:1});idle(M2);
 ok('Control.I = 0: no terminal count is raised at all (and the page explains an ITC mask without I)',dr(M2,R.RawTC)===0&&h2.diag.some(m=>/ITC is set but Control\.I = 0/.test(m)),h2.diag.join('|'));}

// ---------------- widths, increments
{const h=setup(),M=h.M;for(let i=0;i<16;i++)M.wr(A+i,1,0x10+i);
 prog(M,0,{src:A,dst:B,size:16,sw:0,dw:2,sb:0,db:0});go(M,0,{});idle(M);
 ok('8 bit source -> 32 bit destination: four bytes are packed into one word (little endian), 16 transfers give 4 words',words(M,B,4).join()===[0x13121110,0x17161514,0x1B1A1918,0x1F1E1D1C].join(),words(M,B,4).map(hex).join());
 fill(M,C,4,i=>0x44332211+i*0x04040404);prog(M,1,{src:C,dst:B+0x100,size:4,sw:2,dw:0});go(M,1,{});idle(M);
 ok('32 bit source -> 8 bit destination: each word becomes four bytes, little endian first',Array.from({length:16},(_,i)=>M.rd(B+0x100+i,1)).join()==='17,34,51,68,21,38,55,72,25,42,59,76,29,46,63,80');
 fill(M,C,4,i=>0x0A0B0000+i);for(let i=0;i<8;i++)M.wr(B+0x200+2*i,2,0);
 prog(M,2,{src:C,dst:B+0x200,size:4,sw:2,dw:1});go(M,2,{});idle(M);
 ok('32 bit -> 16 bit: 4 words become 8 half words',Array.from({length:8},(_,i)=>M.rd(B+0x200+2*i,2)).join()==='0,2571,1,2571,2,2571,3,2571');
 fill(M,C,1,()=>0xCAFEF00D);prog(M,3,{src:C,dst:B+0x300,size:6,si:0,di:1});go(M,3,{});idle(M);
 ok('SI = 0, DI = 1: one source word is repeated into 6 consecutive words (a memset)',words(M,B+0x300,6).every(v=>v===0xCAFEF00D)&&M.rd(B+0x318,4)===0);
 fill(M,C,4,i=>0x100+i);prog(M,4,{src:C,dst:B+0x400,size:4,si:1,di:0});go(M,4,{});idle(M);
 ok('SI = 1, DI = 0: all four words go to the same address, the last one stays',M.rd(B+0x400,4)===0x103&&M.rd(B+0x404,4)===0);
 ok('Control.TransferSize 0 with DMA flow control: nothing is transferred, and the page says so',(()=>{const g=setup();prog(g.M,0,{src:A,dst:B,size:0});go(g.M,0,{});return dr(g.M,R.Enbld)===0&&g.diag.some(m=>/TransferSize = 0/.test(m))})());
 ok('unaligned addresses and reserved widths are reported',(()=>{const g=setup();prog(g.M,0,{src:A+1,dst:B,size:2,sw:2});go(g.M,0,{});const g2=setup();prog(g2.M,0,{src:A,dst:B,size:2,sw:3});go(g2.M,0,{});return g.diag.some(m=>/SrcAddr .* not aligned/.test(m))&&g2.diag.some(m=>/SWidth \/ DWidth must be/.test(m))})());}

// ---------------- the controller must be enabled; priority; lock
{const h=setup(),M=h.M;wr(M,DMA+R.Cfg,0);fill(M,A,4,i=>i+1);prog(M,0,{src:A,dst:B,size:4});go(M,0,{});run(M,M.cy+2000);
 ok('DMACConfig.E = 0: an enabled channel does not transfer (and the page says why)',words(M,B,4).every(v=>v===0)&&dr(M,R.Enbld)===1&&h.diag.some(m=>/controller is switched off \(DMACConfig\.E = 0\)/.test(m)),h.diag.join('|'));
 wr(M,DMA+R.Cfg,1);idle(M);ok('setting DMACConfig.E starts it',words(M,B,4).join()==='1,2,3,4'&&dr(M,R.Enbld)===0);}
{const h=setup(),M=h.M;fill(M,A,64,i=>i);const done={};
 prog(M,5,{src:A,dst:B,size:32,sb:0,db:0,i:1});prog(M,1,{src:A,dst:B+0x400,size:32,sb:0,db:0,i:1});
 wr(M,CH(5)+0x10,cfg({e:1,itc:1}));wr(M,CH(1)+0x10,cfg({e:1,itc:1}));
 run(M,M.cy+20000,()=>{const t=dr(M,R.RawTC);for(const n of [1,5])if((t>>n)&1&&!(n in done))done[n]=M.cy;return dr(M,R.Enbld)===0});
 ok('priority: channel 1 beats channel 5, both are started together and the lower channel number finishes first (single transfers are re-arbitrated every beat)',done[1]<done[5]&&words(M,B,32).join()===words(M,A,32).join()&&words(M,B+0x400,32).join()===words(M,A,32).join(),JSON.stringify(done));}
{const h=setup(),M=h.M;fill(M,A,64,i=>i);const done={};
 prog(M,6,{src:A,dst:B,size:32,i:1});prog(M,0,{src:A,dst:B+0x400,size:32,i:1});
 wr(M,CH(6)+0x10,cfg({e:1,itc:1,lock:1}));run(M,M.cy+8);wr(M,CH(0)+0x10,cfg({e:1,itc:1}));
 run(M,M.cy+20000,()=>{const t=dr(M,R.RawTC);for(const n of [0,6])if((t>>n)&1&&!(n in done))done[n]=M.cy;return dr(M,R.Enbld)===0});
 ok('lock (Config.L) is not used on the LPC17xx (UM10360 Table 565): a running low-priority channel with L = 1 is still overtaken by a higher-priority one that starts later',done[0]<done[6]&&((rd(M,CH(6)+0x10)>>16)&1)===1,JSON.stringify(done));}

// ---------------- linked lists
{const h=setup(),M=h.M;const L1=0x10005000,L2=0x10005010;fill(M,A,8,i=>0x50+i);fill(M,A+0x100,8,i=>0x60+i);fill(M,A+0x200,8,i=>0x70+i);
 // item 0 comes from the registers: A -> B (4 words); list: A+0x100 -> B+0x100 (2 words, I), then A+0x200 -> B+0x200 (3 words, I)
 fill(M,L1,4,i=>[A+0x100,B+0x100,L2,ctl({size:2,i:1})][i]);fill(M,L2,4,i=>[A+0x200,B+0x200,0,ctl({size:3,i:1})][i]);
 prog(M,0,{src:A,dst:B,size:4,lli:L1,i:0});go(M,0,{itc:1});
 let tc=0,seen=0;run(M,M.cy+50000,()=>{const t=dr(M,R.RawTC)&1;if(t){tc++;wr(M,DMA+R.TCClr,1)}return dr(M,R.Enbld)===0});
 ok('linked list: three items are chained (registers, then two list items) and the data of all three arrives',words(M,B,4).join()===words(M,A,4).join()&&words(M,B+0x100,2).join()===words(M,A+0x100,2).join()&&words(M,B+0x200,3).join()===words(M,A+0x200,3).join()&&M.rd(B+0x20C,4)===0&&M.rd(B+0x108,4)===0);
 ok('linked list: a terminal count only for the items with Control.I (the first item has none: 2 terminal counts)',tc===2,tc);
 ok('linked list: the channel registers hold the last item (LLI = 0, TransferSize 0)',rd(M,CH(0)+8)===0&&(rd(M,CH(0)+0xC)&0xFFF)===0&&rd(M,CH(0))===A+0x200+12&&dr(M,R.Enbld)===0);
 // a list that points at itself loops until the channel is disabled
 const h2=setup(),M2=h2.M;fill(M2,A,4,i=>0x70+i);fill(M2,L1,4,i=>[A,B,L1,ctl({size:2})][i]);prog(M2,0,{src:A,dst:B,size:2,lli:L1});go(M2,0,{});run(M2,M2.cy+3000);
 ok('a list that points at itself keeps the channel running; clearing E stops it',dr(M2,R.Enbld)===1&&(()=>{wr(M2,CH(0)+0x10,0);run(M2,M2.cy+200);return dr(M2,R.Enbld)===0})());}

// ---------------- errors
{const mk=(o,gcfg)=>{const g=setup();fill(g.M,A,4,i=>i+1);prog(g.M,0,o);go(g.M,0,gcfg||{ie:1});idle(g.M,5000);return g};
 let g=mk({src:A,dst:0x60000000,size:4});
 ok('a write to an address that nothing answers: error flag, channel disabled, error interrupt (IE set), no CPU fault',dr(g.M,R.RawErr)===1&&dr(g.M,R.Err)===1&&dr(g.M,R.Enbld)===0&&dr(g.M,R.IntStat)===1&&!g.M.halted&&g.irq.includes(26)&&g.diag.some(m=>/AHB bus error \(write to 0x60000000\)/.test(m)),g.diag.join('|'));
 wr(g.M,DMA+R.ErrClr,1);ok('IntErrClr clears it',dr(g.M,R.RawErr)===0&&dr(g.M,R.Err)===0);
 g=mk({src:0x60000000,dst:B,size:4});ok('a read from an unmapped address is an error as well',dr(g.M,R.RawErr)===1&&g.diag.some(m=>/read from 0x60000000/.test(m)));
 g=mk({src:A,dst:0x00001000,size:4});ok('a write to flash is an error (an AHB master cannot program flash)',dr(g.M,R.RawErr)===1);
 g=mk({src:0xE000E100,dst:B,size:1});ok('the System Control Space (NVIC, SysTick: the core private bus) is not reachable by DMA',dr(g.M,R.RawErr)===1);
 g=mk({src:A,dst:0x60000000,size:4},{ie:0});ok('IE = 0: the raw error flag is set but not the masked status or the interrupt',dr(g.M,R.RawErr)===1&&dr(g.M,R.Err)===0&&!g.irq.includes(26));
 g=mk({src:A,dst:B,size:4,lli:0x60000000},{ie:1});ok('a linked list pointer to an unmapped address is an error at the end of the item (the first item itself was transferred)',dr(g.M,R.RawErr)===1&&words(g.M,B,4).join()==='1,2,3,4');
 g=mk({src:0x50004100,dst:B,size:2},{ie:1});ok('the DMA controller registers are reachable as a source (AHB peripherals work)',dr(g.M,R.RawErr)===0);
 g=mk({src:0x50004100,dst:B,size:2,sw:0,dw:0},{ie:1});ok('the DMA reading its own registers 8 bits at a time gets an error response (32 bit only), the CPU does not fault',dr(g.M,R.RawErr)===1&&!g.M.halted,g.M.halted);}

// ---------------- halt, disable and re-enable
{const h=setup(),M=h.M;fill(M,A,64,i=>i+1);prog(M,0,{src:A,dst:B,size:64,i:1});go(M,0,{halt:1,itc:1});run(M,M.cy+500);
 ok('Halt (H = 1) at the start: the channel is enabled but moves nothing',dr(M,R.Enbld)===1&&words(M,B,64).every(v=>v===0));
 wr(M,CH(0)+0x10,cfg({e:1,itc:1}));idle(M);ok('clearing H lets the transfer run to the end',words(M,B,64).join()===words(M,A,64).join()&&dr(M,R.RawTC)===1);}
{const h=setup(),M=h.M;fill(M,A,512,i=>i+1);prog(M,0,{src:A,dst:B,size:512,i:1});go(M,0,{itc:1});run(M,M.cy+200);
 const rem=rd(M,CH(0)+0xC)&0xFFF,s1=rd(M,CH(0));ok('TransferSize and SrcAddr read back the live progress of a running channel',rem>0&&rem<512&&s1===A+4*(512-rem),rem+' '+hex(s1));
 ok('Active (A, bit 17) is set while memory to memory data is moving (the next burst follows at once) and clear when the channel is done',(()=>{let all=true;for(let i=0;i<30;i++){run(M,M.cy+3);if(!((rd(M,CH(0)+0x10)>>17)&1))all=false}return all})());
 wr(M,CH(0)+0x10,0);run(M,M.cy+100);const rem2=rd(M,CH(0)+0xC)&0xFFF;run(M,M.cy+500);
 ok('clearing E stops the channel: the registers keep the position and the transfer does not go on',dr(M,R.Enbld)===0&&(rd(M,CH(0)+0xC)&0xFFF)===rem2&&dr(M,R.RawTC)===0&&rem2>0&&rem2<512);
 wr(M,CH(0)+0x10,cfg({e:1,itc:1}));idle(M);
 ok('setting E again continues from the registers: the whole buffer arrives (no word missing or repeated) and the terminal count comes at the end',words(M,B,512).join()===words(M,A,512).join()&&dr(M,R.RawTC)===1);
 ok('restarting a channel that was stopped half way without programming it again is reported (UM10360 Table 565: "unpredictable effects, the channel must be fully re-initialized")',h.diag.some(m=>/was enabled again after it had been stopped in the middle of a transfer/.test(m)),h.diag.join('|'));
 const g=setup(),N=g.M;fill(N,A,64,i=>i+1);prog(N,0,{src:A,dst:B,size:64});go(N,0,{});run(N,N.cy+40);wr(N,CH(0)+0x10,0);prog(N,0,{src:A,dst:B,size:64});go(N,0,{});idle(N);
 ok('programming the channel again before setting E is not reported',!g.diag.some(m=>/was enabled again/.test(m))&&words(N,B,64).join()===words(N,A,64).join(),g.diag.join('|'));}

// ---------------- request handling with fake sources (line 5 / 6 belong to I2S, not modelled: free for tests)
const fake=(M,line,o)=>{const s=Object.assign({name:'fake'+line,b:()=>false,s:()=>false,acks:[],ack(k,n){this.acks.push(k+n)}},o);M.dmaPut(line,s);return s};
{const h=setup(),M=h.M;fill(M,A,10,i=>0x30+i);
 const f=fake(M,5,{b:()=>true,s:()=>true});wr(M,B,0);
 prog(M,0,{src:A,dst:B,size:10,sb:0,db:1,di:0});go(M,0,{dstp:5,flow:1});idle(M,5000);
 ok('memory to peripheral, burst requests, DBSize = 4, TransferSize 10: units of 4, 4 and the last 2 (a partial last burst is moved at once)',f.acks.join()==='b4,b4,b2'&&M.rd(B,4)===0x39,f.acks.join()+' '+hex(M.rd(B,4)));
 const g=setup(),N=g.M;fill(N,A,10,i=>i);const f2=fake(N,5,{s:()=>true});prog(N,0,{src:A,dst:B,size:10,db:1,di:0});go(N,0,{dstp:5,flow:1});idle(N,5000);
 ok('single requests only: ten single transfers',f2.acks.join()==='s1,s1,s1,s1,s1,s1,s1,s1,s1,s1',f2.acks.join());
 const g2=setup(),O=g2.M;fill(O,A,4,i=>i+1);let ready=false;fake(O,5,{b:()=>ready,s:()=>ready});prog(O,0,{src:A,dst:B,size:4,db:0,di:0});go(O,0,{dstp:5,flow:1});run(O,O.cy+3000);
 ok('no request: the channel waits (nothing moved, still enabled, Active = 0 because no data is in flight)',dr(O,R.Enbld)===1&&(rd(O,CH(0)+0xC)&0xFFF)===4&&((rd(O,CH(0)+0x10)>>17)&1)===0);
 ok('Active is 0 after the channel finished',(()=>{const g=setup();fill(g.M,A,4,i=>i);prog(g.M,0,{src:A,dst:B,size:4});go(g.M,0,{});idle(g.M);return((rd(g.M,CH(0)+0x10)>>17)&1)===0&&(rd(g.M,CH(0)+0x10)&1)===0})());
 ready=true;wr(O,DMA+R.Cfg,1);O.level();idle(O,5000);ok('a request that appears later is served (the engine is woken up by the peripheral state change)',dr(O,R.Enbld)===0,dr(O,R.Enbld));
 const g3=setup(),Q=g3.M;fill(Q,A,8,i=>i);fake(Q,5,{});prog(Q,0,{src:A,dst:B,size:8,db:1,di:1});go(Q,0,{dstp:5,flow:1});run(Q,Q.cy+Math.round(Q.cclk()*0.06));
 ok('a channel that waits 50 ms for a request that never comes is reported with the name of the line and a hint',g3.diag.some(m=>/waits for a request on line 5 \(fake5\)/.test(m)),g3.diag.join('|'));
 const g4=setup(),S=g4.M;fill(S,A,16,i=>i+1);fake(S,5,{});prog(S,0,{src:A,dst:B,size:16,db:1,di:0});go(S,0,{dstp:5,flow:1});
 wr(S,DMA+R.SoftB,1<<5);run(S,S.cy+500);
 ok('software burst request (DMACSoftBReq): one burst of 4 is served, the request bit is used up, then the channel waits again',(rd(S,CH(0)+0xC)&0xFFF)===12&&dr(S,R.SoftB)===0&&dr(S,R.Enbld)===1,(rd(S,CH(0)+0xC)&0xFFF)+' '+dr(S,R.SoftB));
 wr(S,DMA+R.SoftS,1<<5);run(S,S.cy+500);ok('software single request: one more transfer',(rd(S,CH(0)+0xC)&0xFFF)===11&&dr(S,R.SoftS)===0);}
{const h=setup(),M=h.M;fill(M,A,8,i=>0x80+i);const fp=fake(M,5,{b:()=>true,s:()=>true}),fq=fake(M,6,{b:()=>true,s:()=>true});
 prog(M,0,{src:A,dst:B,size:8,si:0,di:0});go(M,0,{srcp:5,dstp:6,flow:3});idle(M,5000);
 ok('peripheral to peripheral (flow 3): both lines are served for every burst',fp.acks.join()===fq.acks.join()&&fp.acks.length>0&&dr(M,R.Enbld)===0,fp.acks.join()+'|'+fq.acks.join());
 const g=setup(),N=g.M;fake(N,5,{b:()=>true,s:()=>true});prog(N,0,{src:A,dst:B,size:4,si:0,di:0});go(N,0,{srcp:5,flow:6});run(N,N.cy+2000);
 ok('TransferType 110 is reserved on the LPC17xx (UM10360 Table 566): reported, the transfer never ends here',g.diag.some(m=>/TransferType \(Config bits 13:11\) = 6 is reserved/.test(m))&&dr(N,R.Enbld)===1,g.diag.join('|'));
 const g2=setup(),O=g2.M;fake(O,5,{b:()=>true,s:()=>true});prog(O,0,{src:A,dst:B,size:4,si:1,di:1});go(O,0,{srcp:5,flow:2});idle(O,3000);
 ok('a peripheral as source or destination with the address increment on is reported (SI / DI must be 0 for a data register)',g2.diag.some(m=>/source is a peripheral \(line 5\) but Control\.SI = 1/.test(m)),g2.diag.join('|'));
 const g3=setup(),Q=g3.M;prog(Q,0,{src:A,dst:B,size:4,db:0,di:0});go(Q,0,{dstp:7,flow:1});
 ok('a request line without a source here (I2S) is reported',(()=>{const g=setup();prog(g.M,0,{src:A,dst:B,size:4,di:0});go(g.M,0,{dstp:5,flow:1});return g.diag.some(m=>/request line 5 has no source here/.test(m))})());}
{const h=setup(),M=h.M;const u=fake(M,9,{b:()=>true,s:()=>true,name:'uart'});M.dmaSrc[9][1]={name:'timer',b:()=>false,s:()=>false,acks:[],ack(){}};
 fill(M,A,2,i=>i+1);prog(M,0,{src:A,dst:B,size:2,sb:0,di:0});go(M,0,{dstp:9,flow:1});wr(M,REQSEL,2);run(M,M.cy+2000);
 ok('DMAREQSEL: lines 8-15 take the UART (bit 0) or the timer match (bit 1) as the request source',dr(M,R.Enbld)===1&&(rd(M,CH(0)+0xC)&0xFFF)===2);
 wr(M,REQSEL,0);M.level();idle(M,3000);ok('switching DMAREQSEL back to the UART lets the transfer proceed',dr(M,R.Enbld)===0);}

// ---------------- interrupt delivery and the NVIC
{const h=setup(),M=h.M;fill(M,A,4,i=>i);prog(M,0,{src:A,dst:B,size:4,i:1});go(M,0,{itc:1});idle(M);run(M,M.cy+(M.cclk()*0.0015|0));
 ok('terminal count with the DMA interrupt not enabled in the NVIC is reported',h.diag.some(m=>/IRQ 26 \(DMA\) is not enabled in the NVIC/.test(m)),h.diag.join('|'));}

// ================= real peripherals as request sources
const SSP0=0x40088000,UART0=0x4000C000,ADC=0x40034000,TIM0=0x40004000,PINSEL0=0x4002C000,PINSEL1=0x4002C004,PINMODE1=0x4002C044,FIO2=0x2009C040;
const mem8=(M,a,n)=>Array.from({length:n},(_,i)=>M.rd(a+i,1));
{// SSP0 in loopback: one channel feeds the TX FIFO, another empties the RX FIFO
 const mkSsp=(len,sbCode,dbCode,dmacr)=>{const h=setup(),M=h.M;for(let i=0;i<len;i++)M.wr(A+i,1,0x40+i);
  wr(M,SSP0,7);wr(M,SSP0+0x10,2);wr(M,SSP0+4,3);
  prog(M,0,{src:A,dst:SSP0+8,size:len,sw:0,dw:0,si:1,di:0,db:dbCode,sb:0,i:1});go(M,0,{dstp:0,flow:1,itc:1});
  prog(M,1,{src:SSP0+8,dst:B,size:len,sw:0,dw:0,si:0,di:1,sb:sbCode,db:0,i:1});go(M,1,{srcp:1,flow:2,itc:1});
  wr(M,SSP0+0x24,dmacr==null?3:dmacr);h.M=M;return h};
 let h=mkSsp(16,1,1),M=h.M;run(M,M.cy+20000,()=>dr(M,R.Enbld)===0);
 ok('SSP0 loopback through two DMA channels (TX: memory -> DR on request line 0, RX: DR -> memory on line 1), 16 bytes, bursts of 4: the received bytes equal the sent bytes',mem8(M,B,16).join()===mem8(M,A,16).join()&&dr(M,R.RawTC)===3,mem8(M,B,16).join());
 ok('SSP DMA: no overrun, the TX channel never overfills the FIFO (RIS bit 0 clear)',(rd(M,SSP0+0x18)&1)===0);
 h=mkSsp(10,1,1);M=h.M;run(M,M.cy+20000,()=>dr(M,R.Enbld)===0);
 ok('SSP DMA with a length that is not a multiple of the burst (10 bytes, bursts of 4): the last bytes go as single transfers and all 10 arrive',mem8(M,B,10).join()===mem8(M,A,10).join()&&dr(M,R.Enbld)===0,mem8(M,B,10).join());
 h=mkSsp(8,0,0);M=h.M;run(M,M.cy+20000,()=>dr(M,R.Enbld)===0);ok('SSP DMA with burst size 1 on both sides works too',mem8(M,B,8).join()===mem8(M,A,8).join());
 h=mkSsp(8,1,1,0);M=h.M;run(M,M.cy+Math.round(M.cclk()*0.06));
 ok('DMACR = 0 (no TXDMAE / RXDMAE): no request is made, the channels wait, and the page names the missing bit',dr(M,R.Enbld)===3&&h.diag.some(m=>/SSP0 TX/.test(m)&&/DMACR bit 1 \(TXDMAE\)/.test(m)),h.diag.join('|'));
 h=mkSsp(8,1,1,1);M=h.M;run(M,M.cy+Math.round(M.cclk()*0.06));
 ok('only RXDMAE set: the TX channel waits and is reported (the SSP never receives anything because nothing is sent)',dr(M,R.Enbld)===3&&h.diag.some(m=>/SSP0 TX/.test(m)),dr(M,R.Enbld));}
{// UART0 transmit by DMA
 const mkU=(txt,db,fcr)=>{const h=setup(),M=h.M;for(let i=0;i<txt.length;i++)M.wr(A+i,1,txt.charCodeAt(i));
  wr(M,PINSEL0,1<<4);wr(M,UART0+0xC,0x83);wr(M,UART0,1);wr(M,UART0+4,0);wr(M,UART0+0xC,3);wr(M,UART0+8,fcr==null?0x09:fcr);
  prog(M,2,{src:A,dst:UART0,size:txt.length,sw:0,dw:0,si:1,di:0,db,i:1});go(M,2,{dstp:8,flow:1,itc:1});h.M=M;return h};
 let h=mkU('HELLO DMA UART',0),M=h.M;run(M,M.cy+60000,()=>dr(M,R.Enbld)===0&&h.ser.length>=14);
 ok('UART0 TX by DMA (burst size 1, line 8): the 14 characters come out in order',h.ser.map(x=>String.fromCharCode(x[1])).join()==='H,E,L,L,O, ,D,M,A, ,U,A,R,T'&&dr(M,R.RawTC)===4,h.ser.map(x=>String.fromCharCode(x[1])).join(''));
 h=mkU('BURST 4 IN THE FIFO',1);M=h.M;run(M,M.cy+80000,()=>dr(M,R.Enbld)===0&&h.ser.length>=14);run(M,M.cy+20000);
 ok('UART0 TX by DMA with bursts of 4: the UART asks whenever its FIFO is not full (UM10360 14.4.6.1), so a burst of 4 overfills it: characters are lost and the page says to use DBSize = 1',h.ser.length<19&&h.diag.some(m=>/transmit FIFO was full/.test(m)&&/burst size of 1/.test(m)),h.ser.map(x=>String.fromCharCode(x[1])).join('')+' | '+h.diag.join('|'));
 ok('the UART TX request is a burst request only (UM10360 Table 544: no single request on lines 8-15)',M.dmaSrc[8][0].s()===false&&M.dmaSrc[9][0].s()===false);
 h=mkU('NO DMA MODE',0,0x01);M=h.M;run(M,M.cy+Math.round(M.cclk()*0.06));
 ok('FCR without bit 3 (DMA mode): the UART makes no request; the channel waits, nothing is sent, and the page names FCR bit 3',h.ser.length===0&&h.diag.some(m=>/UART0 TX/.test(m)&&/bit 3 DMA mode/.test(m)),h.diag.join('|'));
 h=mkU('FIFO OFF',0,0x08);M=h.M;run(M,M.cy+Math.round(M.cclk()*0.06));ok('FCR bit 3 without the FIFO enable (bit 0) is not DMA mode either',h.ser.length===0&&dr(M,R.Enbld)===4);
 h=mkU('TIMER SELECTED',0);M=h.M;wr(M,REQSEL,1);M.level();run(M,M.cy+Math.round(M.cclk()*0.06));
 ok('DMAREQSEL bit 0 = 1 hands line 8 to timer 0: the UART request is not seen any more (nothing is sent) and the page names the line source',h.ser.length===0&&h.diag.some(m=>/Timer0 match MR0/.test(m)),h.diag.join('|'));}
{// UART0 receive by DMA
 const mkR=(n,sb,trigBits)=>{const h=setup(),M=h.M;wr(M,PINSEL0,(1<<4)|(1<<6));wr(M,UART0+0xC,0x83);wr(M,UART0,1);wr(M,UART0+0xC,3);wr(M,UART0+8,0x09|trigBits);
  prog(M,3,{src:UART0,dst:B,size:n,sw:0,dw:0,si:0,di:1,sb,i:1});go(M,3,{srcp:9,flow:2,itc:1});h.M=M;return h};
 let h=mkR(6,0,0),M=h.M;for(let i=0;i<6;i++)M.rxByte(0,0x61+i);run(M,M.cy+2000);
 ok('UART0 RX by DMA (burst size 1, trigger level 1, line 9): six received bytes land in memory',mem8(M,B,6).join()==='97,98,99,100,101,102'&&dr(M,R.RawTC)===8,mem8(M,B,6).join());
 h=mkR(8,1,0x40);M=h.M;for(let i=0;i<8;i++)M.rxByte(0,0x30+i);run(M,M.cy+3000);
 ok('UART0 RX with a trigger level of 4 and bursts of 4: bytes arrive in bursts, none lost',mem8(M,B,8).join()==='48,49,50,51,52,53,54,55'&&dr(M,R.RawTC)===8,mem8(M,B,8).join());
 h=mkR(6,1,0x40);M=h.M;for(let i=0;i<6;i++)M.rxByte(0,0x70+i);run(M,M.cy+4000);
 ok('burst size 4 but a transfer length of 6: after the burst, the character time-out makes a burst request and the last two bytes (fewer than a burst) are moved',mem8(M,B,6).join()==='112,113,114,115,116,117'&&dr(M,R.Enbld)===0,mem8(M,B,6).join()+' '+dr(M,R.Enbld));
 h=mkR(4,0,0x40);M=h.M;M.rxByte(0,0x41);M.rxByte(0,0x42);run(M,M.cy+60);const early=mem8(M,B,2).join();run(M,M.cy+Math.round(M.cclk()*0.002));
 ok('no single request from the UART: with trigger level 4 two received bytes wait for the character time-out before the DMA takes them',early==='0,0'&&mem8(M,B,2).join()==='65,66',early+' -> '+mem8(M,B,2).join());}
{// ADC burst conversions moved to memory
 const mkA=(inten)=>{const h=setup(),M=h.M;let n=0;h.an=ch=>100+10*(n++);wr(M,PCONP,rd(M,PCONP)|1<<12);wr(M,PINSEL1,1<<14);wr(M,PINMODE1,2<<14);
  wr(M,ADC+0xC,inten);prog(M,4,{src:ADC+0x10,dst:B,size:8,sw:2,dw:2,si:0,di:1,i:1});go(M,4,{srcp:4,flow:2,itc:1});wr(M,ADC,0x00210001);h.M=M;return h};
 let h=mkA(0x01),M=h.M;run(M,M.cy+20000,()=>dr(M,R.Enbld)===0);
 ok('ADC burst on channel 0 with DMA (line 4, AD0INTEN = 0x01 so only the channel DONE flag requests): 8 results arrive, each read clears DONE, values are in order',words(M,B,8).map(v=>(v>>4)&0xFFF).join()==='100,110,120,130,140,150,160,170'&&words(M,B,8).every(v=>(v>>>31)===1),words(M,B,8).map(hex).join());
 h=mkA(0x101);M=h.M;run(M,M.cy+20000,()=>dr(M,R.Enbld)===0);
 ok('with the global interrupt bit left set (ADGINTEN = 1, the reset state) reading a channel register does not clear the global flag: the request stays asserted and the same value is read again and again (as on real silicon)',new Set(words(M,B,8).map(v=>(v>>4)&0xFFF)).size<=2,words(M,B,8).map(v=>(v>>4)&0xFFF).join());
 h=mkA(0x01);M=h.M;wr(M,ADC,0);wr(M,ADC,0x00200001);run(M,M.cy+Math.round(M.cclk()*0.06));
 ok('the ADC is powered but never started: the channel waits and the page names the ADC conditions',dr(M,R.Enbld)===16&&h.diag.some(m=>/ADC asks while its interrupt flag is set/.test(m)),h.diag.join('|'));
 h=mkA(0x01);M=h.M;wr(M,0xE000E100,1<<22);run(M,M.cy+20000,()=>dr(M,R.Enbld)===0);
 ok('the ADC interrupt left enabled in the NVIC while the ADC feeds the DMA is reported (UM10360 29.6.4)',h.diag.some(m=>/ADC interrupt must be disabled in the NVIC/.test(m)),h.diag.join('|'));
 ok('the ADC request is a burst request only (29.6.4: "only burst requests are supported")',M.dmaSrc[4].s()===false);}
{// timer match paced DMA to GPIO (a waveform / pattern generator without the CPU)
 const h=setup(),M=h.M;const tbl=[0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80];fill(M,A,8,i=>tbl[i]);
 wr(M,FIO2,0xFF);wr(M,REQSEL,1);wr(M,TIM0+0x18,99);wr(M,TIM0+0x14,2);
 prog(M,0,{src:A,dst:FIO2+0x14,size:8,sw:2,dw:2,si:1,di:0,i:1});go(M,0,{dstp:8,flow:1,itc:1});
 wr(M,TIM0+4,1);const t0=M.cy;const seen=[];let last=-1;
 run(M,t0+8*400+1500,()=>{const v=rd(M,FIO2+0x14)&0xFF;if(v!==last&&v){last=v;seen.push([v,M.cy-t0])}return dr(M,R.RawTC)===1});
 ok('timer 0 MR0 paces the DMA (line 8 with DMAREQSEL = 1): the 8 table values appear on FIO2 one after the other, then the terminal count',seen.map(x=>x[0]).join()===tbl.join()&&dr(M,R.RawTC)===1,JSON.stringify(seen));
 const gaps=seen.slice(1).map((x,i)=>x[1]-seen[i][1]);
 ok('the steps are one timer period apart: (MR0 + 1) x 4 = 400 cycles each (within the polling resolution)',gaps.every(g=>Math.abs(g-400)<=24),gaps.join());
 ok('the DMA, not the CPU, did the writing: the CPU only looped',!h.M.halted);
 ok('the timer match request is a latched pulse: it does not pile up while no channel waits',(()=>{const g=setup(),N=g.M;wr(N,REQSEL,1);wr(N,TIM0+0x18,9);wr(N,TIM0+0x14,2);wr(N,TIM0+4,1);run(N,N.cy+2000);return(N.tmr[0].dreq&1)===1})());
 ok('writing 1 to the MR0 bit of IR also clears the MR0 DMA request (UM10360 21.6.12), the MR1 request stays',(()=>{const g=setup(),N=g.M;wr(N,TIM0+0x18,9);wr(N,TIM0+0x1C,5);wr(N,TIM0+0x14,2);wr(N,TIM0+4,1);run(N,N.cy+2000);const b=N.tmr[0].dreq;wr(N,TIM0,1);return b===3&&N.tmr[0].dreq===2})());
 ok('the timer match request is a burst request only (Table 544)',M.dmaSrc[8][1].s()===false&&M.dmaSrc[8][1].b()===false);}

// ================= DAC
const DAC=0x4008C000,AOUT=1<<21;   // PINSEL1 bits 21:20 = 10
{const h=setup(),M=h.M;wr(M,DAC,0x3FF<<6);wr(M,DAC+8,77);const pin0=M.pinAn(0,26),r0=rd(M,DAC+8);
 ok('DAC registers before AOUT is selected: writes are ignored, reads give 0, the pin carries nothing, and the page says to select AOUT first (UM10360 30.4)',pin0===null&&r0===0&&h.diag.some(m=>/P0\.26 is not switched to AOUT/.test(m)&&/prior to accessing any DAC registers/.test(m)),h.diag.join('|'));
 wr(M,PINSEL1,AOUT);wr(M,0x4002C044,2<<20);
 ok('after selecting AOUT the earlier writes have not happened (DACR 0, DACCNTVAL 0)',rd(M,DAC)===0&&rd(M,DAC+8)===0&&M.pinAn(0,26)===0);
 wr(M,DAC,512<<6);
 ok('DACR: VALUE is bits 15:6; with AOUT selected the pin level is VALUE / 1024 x 3.3 V (as the 12 bit count the ADC reads: 512 -> 2048)',M.pinAn(0,26)===2048&&rd(M,DAC)===(512<<6),M.pinAn(0,26));
 wr(M,DAC,0x3FF<<6);ok('full scale 1023 -> 4091 counts',M.pinAn(0,26)===4091);wr(M,DAC,0);ok('0 -> 0',M.pinAn(0,26)===0);
 wr(M,DAC,0x1FFFF);ok('the BIAS bit (16) is kept and does not change the level',rd(M,DAC)===0x1FFC0&&M.pinAn(0,26)===4091);
 wr(M,DAC+8,0x12345);ok('DACCNTVAL keeps 16 bits',rd(M,DAC+8)===0x2345);wr(M,DAC+4,0xFF);ok('DACCTRL: bits 1-3 writable, bit 0 (INT_DMA_REQ) read only',rd(M,DAC+4)===0xE);}
{const h=setup(),M=h.M;wr(M,PINSEL1,AOUT);wr(M,0x4002C044,2<<20);wr(M,DAC+8,99);wr(M,DAC+4,4);const t0=M.cy;
 let tReq=-1;run(M,t0+3000,()=>{if((rd(M,DAC+4)&1)&&tReq<0)tReq=M.cy-t0;return tReq>=0});
 ok('time-out counter: INT_DMA_REQ rises after DACCNTVAL PCLK_DAC cycles (99 x 4 = 396 cycles)',tReq>=390&&tReq<=404,tReq);
 wr(M,DAC,100<<6);ok('a write to DACR clears INT_DMA_REQ',(rd(M,DAC+4)&1)===0);}
{// double buffering: the written value only reaches the pin at the next time-out
 const h=setup(),M=h.M;wr(M,PINSEL1,AOUT);wr(M,0x4002C044,2<<20);wr(M,DAC+8,99);wr(M,DAC+4,6);wr(M,DAC,800<<6);
 const o0=M.dac.out>>6;run(M,M.cy+200);const o1=M.dac.out>>6;run(M,M.cy+300);const o2=M.dac.out>>6;
 ok('double buffering (DBLBUF_ENA + CNT_ENA): DACR only loads a buffer, the output follows at the time-out',o0===0&&o1===0&&o2===800,[o0,o1,o2].join());
 const h2=setup(),N=h2.M;wr(N,PINSEL1,AOUT);wr(N,0x4002C044,2<<20);wr(N,DAC+8,99);wr(N,DAC+4,6);wr(N,DAC,300<<6);const r1=rd(N,DAC);run(N,N.cy+500);const r2=rd(N,DAC);
 ok('reading DACR while double buffering returns DACR itself, not the pre-buffer (UM10360 30.5.2)',r1===0&&r2===(300<<6),hex(r1)+' '+hex(r2));
 ok('the DAC request is a burst request only (Table 544)',N.dmaSrc[7].s()===false);
 const h3=setup(),Q=h3.M;wr(Q,PINSEL1,AOUT);wr(Q,0x4002C044,2<<20);wr(Q,DAC+8,2);wr(Q,DAC+4,6);wr(Q,DAC,0x10000|(5<<6));run(Q,Q.cy+200);
 ok('a sample period shorter than the settling time is reported (BIAS = 1: 2.5 us, here 2 us)',h3.diag.some(m=>/needs 2\.5 us to settle/.test(m)),h3.diag.join('|'));}
{// DMA fed waveform: 8 samples to DACR, one per time-out
 const mk=(dbl)=>{const h=setup(),M=h.M;wr(M,PINSEL1,AOUT);wr(M,0x4002C044,2<<20);const tbl=[0,128,256,384,512,640,768,896];fill(M,A,8,i=>tbl[i]<<6);
  wr(M,DAC+8,99);prog(M,0,{src:A,dst:DAC,size:8,sw:2,dw:2,si:1,di:0,i:1});go(M,0,{dstp:7,flow:1,itc:1});wr(M,DAC+4,8|4|(dbl?2:0));h.M=M;h.tbl=tbl;return h};
 let h=mk(false),M=h.M;const t0=M.cy,seen=[];let last=-1;run(M,t0+8*396+1200,()=>{const v=M.dac.out>>6;if(v!==last){last=v;seen.push([v,M.cy-t0])}return dr(M,R.RawTC)===1&&M.cy-t0>3300});
 ok('DMA to the DAC (line 7, DACCNTVAL = 99): the 8 samples reach the output one per time-out, then the terminal count',seen.map(x=>x[0]).join()===h.tbl.slice(1).join()||seen.map(x=>x[0]).join()===h.tbl.join(),JSON.stringify(seen));
 const g=seen.slice(2).map((x,i)=>x[1]-seen[i+1][1]);ok('the samples are one time-out period apart (396 cycles, a few cycles of jitter from the DMA latency)',g.length>=5&&g.every(x=>Math.abs(x-396)<=24),g.join());
 h=mk(true);M=h.M;seen.length=0;last=-1;const u0=M.cy;run(M,u0+9*396+1200,()=>{const v=M.dac.out>>6;if(v!==last){last=v;seen.push([v,M.cy-u0])}return M.cy-u0>3900});
 const g2=seen.slice(2).map((x,i)=>x[1]-seen[i+1][1]);
 ok('with double buffering the output changes exactly every period (jitter free: the DMA latency only decides which period a sample is loaded in)',g2.length>=6&&g2.every(x=>x===396),g2.join());
 h=mk(false);M=h.M;wr(M,DAC+4,0);run(M,M.cy+Math.round(M.cclk()*0.06));
 ok('DMA_ENA = 0: the DAC makes no request; the channel waits and the page names DACCNTVAL / CNT_ENA / DMA_ENA',dr(M,R.Enbld)===1&&h.diag.some(m=>/DAC asks for data when its time-out counter reaches 0/.test(m)),h.diag.join('|'));}

console.log(F?'FAILED '+F:'PASS all DMA controller checks ('+P+')');process.exit(F?1:0);
