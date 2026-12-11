// ===== SPI parts (see spi-bus.js for the framework): 74HC595 =====
const svT=(x,y,t,sz,a)=>`<text x="${x}" y="${y}" fill="#e8f1fb" font-size="${sz||6}" text-anchor="${a||'middle'}" font-family="monospace">${t}</text>`;

// ---------- 74HC595 8-bit shift register: data on SER is shifted in on every rising edge of SRCLK (MSB first from SPI), RCLK rising copies it to the outputs, OE high = outputs off (high impedance), SRCLR low clears the shift register.
// Works from the SSP (SER = MOSI, SRCLK = SCK) and from bit-banged GPIO. QH (Q7') is the serial output for daisy chains and does not depend on OE.
regSpi('hc595',{drives:1,name:'74HC595 shift register',vmin:2,vmax:6,attrs:{},group:'SPI devices',
 spi:{sck:'SRCLK',mosi:'SER',miso:'QH',cs:null,latch:'RCLK',modes:[0,3]},
 state:()=>({sr:0,q:0,clk:undefined}),
 reply:(p,st,o)=>(((st.sr<<o.bits)|o.out)>>>8)&((1<<o.bits)-1),   // bits that leave through QH: the old register first, then the bits just sent
 recv:(p,st,w,o)=>{if(spiLv(p,'SRCLR')===0)return;for(let i=o.bits-1;i>=0;i--)st.sr=((st.sr<<1)|((w>>i)&1))&255},
 tick:(p,st)=>{const c=spiLv(p,'SRCLK');
  if(spiLv(p,'SRCLR')===0)st.sr=0;
  if(st.clk===0&&c===1)st.sr=((st.sr<<1)|(spiLv(p,'SER')===1?1:0))&255;
  st.clk=c},
 onLatch:(p,st)=>{st.q=st.sr;spiTouch()},
 drive:(p,st,pin)=>{if(!devPower(p).on)return null;if(pin=='QH')return(st.sr>>7)&1;const m=/^Q(\d)$/.exec(pin);if(!m)return null;return spiLv(p,'OE')===0?((st.q>>+m[1])&1):null},
 ins:()=>`<span>SPI: SER = MOSI, SRCLK = SCK, RCLK = a GPIO pin you pulse after the last frame (the outputs only change on its rising edge). Tie OE to GND and SRCLR to 3V3. Several chips chain through QH to the next SER.</span>`,
 svg:(p,pw)=>{const st=devOf(p),top=['VCC','GND','SER','SRCLK','RCLK','OE','SRCLR','QH'],bot=['Q0','Q1','Q2','Q3','Q4','Q5','Q6','Q7'];
  return `<rect x="-10" y="-12" width="170" height="104" rx="5" fill="#1d2430" stroke="#4a5568"/><rect x="2" y="26" width="146" height="36" rx="3" fill="#14181f" stroke="#3a4352"/>`
   +svT(75,48,'74HC595',9)+`<g${sensDark(pw)}>`+top.map((n,i)=>svT(i*20,12,n==='QH'?"QH'":n,5)).join('')+bot.map((n,i)=>svT(i*20,82,n,5.5)).join('')
   +bot.map((n,i)=>`<circle cx="${i*20}" cy="70" r="3" fill="${pw.on&&((st.q>>i)&1)?'#ffd54a':'#2f3846'}" stroke="#555"/>`).join('')+'</g>'},
 box:[-10,-12,170,104],pins:{VCC:[0,0],GND:[20,0],SER:[40,0],SRCLK:[60,0],RCLK:[80,0],OE:[100,0],SRCLR:[120,0],QH:[140,0],Q0:[0,92],Q1:[20,92],Q2:[40,92],Q3:[60,92],Q4:[80,92],Q5:[100,92],Q6:[120,92],Q7:[140,92]},cat:'74HC595 shift register (SPI)',wk:'wokwi-74hc595'});

// ---------- Winbond W25Q16 / 32 / 64 / 128 SPI NOR flash (standard SPI commands). CHECKED against the W25Q32JV data sheet (Rev G, 2018): JEDEC ID EF 40 16 / device ID 15h (-IQ/JQ), supply 2.7-3.6 V, SPI modes 0 and 3, page program 0.4 ms typ (3 ms max),
// 4 KB sector erase 45 ms (400), 32 KB block erase 120 ms (1.6 s), 64 KB block erase 150 ms (2 s), chip erase 10 s (50 s); the other densities (ID bytes, chip erase 5 / 20 / 40 s) follow the same family pattern and are NOT checked.
// Rules kept from the data sheet: erased bytes read 0xFF and programming can only clear bits (new = old AND data); program / erase need Write Enable (WEL) first and WEL stays set until the operation has finished; a program / erase / write command is executed
// only when CS goes high on a byte boundary (a cut byte aborts it); while BUSY only the status register reads are accepted; a page program wraps inside its 256-byte page (more than 256 bytes: the last 256 stay); after power-up /CS must go from high to low
// before the first instruction is accepted (tied-low CS never works) and Write Enable / program / erase are ignored for the first 5 ms (tPUW); the -IQ/JQ part comes with QE = 1, so WP and HOLD are IO2 / IO3 and do not act as write protect / hold.
// Commands: 9F JEDEC ID, 90 / AB device ID, 05 / 35 / 15 status registers, 06 / 04 write enable / disable, 03 read, 0B fast read, 02 page program, 20 sector erase, 52 / D8 block erase, C7 / 60 chip erase.
// Not modelled: status register writes (block protect, lock bits), suspend / resume, power-down, reset, security registers, SFDP, unique ID, dual and quad commands, the clock limits (50 MHz for 03h, 104 / 133 MHz otherwise: never reached with PCLK / 2 at 100 MHz).
const WQ={W25Q16:[0x14,2<<20,5],W25Q32:[0x15,4<<20,10],W25Q64:[0x16,8<<20,20],W25Q128:[0x17,16<<20,40]};
const wqSz=p=>WQ[(p.attrs||{}).model]||WQ.W25Q32;
const wqFresh=()=>({cmd:-1,n:0,addr:0,buf:[],ok:true});
const wqCy=ms=>Math.round(ms*1e-3*M.sysclk());
function wqSync(st){if(st.wel===2&&M.cy>=st.busyUntil)st.wel=0}
const wqBusy=st=>M.cy<(st.busyUntil||0);
// one byte through the command state machine; commit = false predicts the answer without changing anything
function wqStep(p,st,s,b,commit){const sz=wqSz(p),mem=commit?(st.mem||(st.mem=new Uint8Array(sz[1]).fill(255))):null;
 if(s.cmd==-1){s.n=0;s.addr=0;wqSync(st);
  if(wqBusy(st)&&![0x05,0x35,0x15].includes(b)){s.cmd=-2;return null}
  s.cmd=b;return null}
 if(s.cmd==-2)return null;
 const n=s.n++,c=s.cmd;
 switch(c){
  case 0x9F:return[0xEF,0x40,sz[0]+1][n%3];
  case 0x90:if(n<3)return null;return[0xEF,sz[0]][(n-3)%2];
  case 0xAB:if(n<3)return null;return sz[0];
  case 0x05:wqSync(st);return(wqBusy(st)?1:0)|(st.wel?2:0);
  case 0x35:return 0x02;   /* SR2: QE = 1 in the -IQ/JQ part */
  case 0x15:return 0x60;   /* SR3: output driver strength 25 % (DRV1, DRV0 = 1, 1), WPS = 0 */
  case 0x03:case 0x0B:{if(n<3){s.addr=(s.addr<<8)|b;return null}if(c==0x0B&&n==3)return null;
   const a=s.addr%sz[1];s.addr=(s.addr+1)%sz[1];return commit?mem[a]:(st.mem?st.mem[a]:255)}
  case 0x02:case 0x20:case 0x52:case 0xD8:if(n<3){s.addr=(s.addr<<8)|b;return null}if(c==0x02)s.buf.push(b);else s.extra=1;return null;
  default:return null}}
function wqExec(p,st,s){const sz=wqSz(p);if(s.cmd<0)return;wqSync(st);
 if([0x06,0x02,0x20,0x52,0xD8,0xC7,0x60].includes(s.cmd)&&M.cy<wqCy(5)){swarn(st,'puw','W25Q command 0x'+hex2(s.cmd)+' ignored: the part ignores Write Enable, program and erase for the first 5 ms after power-up (tPUW). Wait 5 ms after start-up.');return}
 const mem=st.mem||(st.mem=new Uint8Array(sz[1]).fill(255)),need=()=>{if(!st.wel){swarn(st,'wel','W25Q command 0x'+hex2(s.cmd)+' ignored: Write Enable (06h) must be sent first, in its own CS low-high pulse, and WEL is cleared again after every program / erase');return false}return true};
 const go=ms=>{st.wel=2;st.busyUntil=M.cy+wqCy(ms)};
 switch(s.cmd){
  case 0x06:if(!wqBusy(st))st.wel=1;break;
  case 0x04:if(!wqBusy(st))st.wel=0;break;
  case 0x02:if(s.n<4){swarn(st,'pp','W25Q Page Program (02h) got no data bytes: nothing is programmed');break}
   if(!need())break;{const pg=s.addr&~255,lat=new Array(256).fill(255),used=new Set();
    for(let i=0;i<s.buf.length;i++){const o=((s.addr&255)+i)&255;lat[o]=s.buf[i];used.add(o)}   /* the page buffer wraps: later bytes replace earlier ones */
    used.forEach(o=>{mem[(pg+o)%sz[1]]&=lat[o]});go(.4)}break;
  case 0x20:if(s.n<3||!need())break;mem.fill(255,(s.addr&~0xFFF)%sz[1],((s.addr&~0xFFF)%sz[1])+0x1000);go(45);break;
  case 0x52:if(s.n<3||!need())break;mem.fill(255,(s.addr&~0x7FFF)%sz[1],((s.addr&~0x7FFF)%sz[1])+0x8000);go(120);break;
  case 0xD8:if(s.n<3||!need())break;mem.fill(255,(s.addr&~0xFFFF)%sz[1],((s.addr&~0xFFFF)%sz[1])+0x10000);go(150);break;
  case 0xC7:case 0x60:if(!need())break;mem.fill(255);go(sz[2]*1000);break}}
regSpi('w25q',{name:'W25Q SPI flash',vmin:2.7,vmax:3.6,attrs:{model:'W25Q32'},group:'SPI devices',
 spi:{sck:'CLK',mosi:'DI',miso:'DO',cs:'CS',csActive:0,modes:[0,3]},
 state:()=>({s:wqFresh(),wel:0,busyUntil:0,mem:null,armed:false}),
 csOn:(p,st)=>{st.s=wqFresh();st.armed=true},
 csOff:(p,st)=>{const s=st.s;st.s=wqFresh();if(!s||st.fr&&st.fr.cut)return;spiTouch0(p,st,s);},
 reply:(p,st,o)=>{if(!st.armed){swarn(st,'arm',p.id+' (W25Q): ignores all commands: after power-up CS must go from high to low before the first instruction (data sheet 4.1). CS is tied low or was never seen falling; drive it from a GPIO pin');return null}
  if(o.bits%8){swarn(st,'bits',p.id+' (W25Q): frames of '+o.bits+' bits: the part works in bytes, use DSS = 7 (8-bit frames) or 15 (16-bit frames)');return null}
  const s=Object.assign({},st.s||wqFresh(),{buf:{length:(st.s||wqFresh()).buf.length,push(){}}});
  let w=0,any=false;for(let i=o.bits/8-1;i>=0;i--){const b=(o.out>>(8*i))&255,r=wqStep(p,st,s,b,false);if(r!==null)any=true;w=(w<<8)|(r===null?255:r)}return any?w>>>0:null},
 recv:(p,st,w,o)=>{if(!st.armed||o.bits%8)return;if(!st.s)st.s=wqFresh();for(let i=o.bits/8-1;i>=0;i--)wqStep(p,st,st.s,(w>>(8*i))&255,true)},
 ins:(p,a,dis,sel)=>`<span>model</span>${sel('model',Object.keys(WQ))}<span>2.7-3.6 V part. CS must go high after the last byte of a command: Write Enable (06h) as its own CS pulse, then the program / erase command; wait for BUSY (status bit 0) to clear. Bits can only be cleared by programming; erase sets them to 1.</span>`,
 svg:(p,pw)=>{const m=(p.attrs||{}).model||'W25Q32',pn=['VCC','GND','CLK','DI','DO','CS','WP','HOLD'];
  return `<rect x="-10" y="-12" width="170" height="70" rx="5" fill="#1d2430" stroke="#4a5568"/><rect x="4" y="22" width="142" height="26" rx="3" fill="#14181f" stroke="#3a4352"/><circle cx="12" cy="30" r="2.5" fill="#556"/>`
   +svT(80,40,m+' SPI flash',7.5)+`<g${sensDark(pw)}>`+pn.map((n,i)=>svT(i*20,12,n,5)).join('')+'</g>'},
 box:[-10,-12,170,70],pins:{VCC:[0,0],GND:[20,0],CLK:[40,0],DI:[60,0],DO:[80,0],CS:[100,0],WP:[120,0],HOLD:[140,0]},cat:'W25Q SPI flash (Winbond)',wk:'wokwi-w25q'});
function spiTouch0(p,st,s){wqExec(p,st,s);spiTouch()}

// ---------- MAX7219 LED display driver (8 digits of 7 segments, or an 8 x 8 matrix) with cascading.
// CHECKED against the MAX7219/MAX7221 data sheet 19-4452 Rev 4 (8 Dec 2026). Confirmed there: data shifts in on every rising CLK edge whatever LOAD does, the last 16 bits latch on LOAD rising (LOAD must rise
// with or after the 16th rising edge and before the next one), DOUT = DIN 16.5 clocks later (first word of a chain reaches the far chip), registers, Code B font, intensity duty (2I+1)/32, display test = all
// LEDs at 31/32 also in shutdown, power-up = control registers reset + shutdown, 4.0-5.5 V, 10 MHz, VIH 3.5 V. The data sheet does not define the digit registers at power-up (blank here) and says to program the
// driver before use. A 3.3 V host is below VIH (3.5 V) but is NOT punished here (most modules work with it); scan limits of 3 digits or fewer need a larger RSET (Table 9) and are reported.
// 16-bit frames, MSB first: D15-D12 ignored, D11-D8 register address, D7-D0 data; bits are shifted in on the rising edge of CLK (SPI modes 0 and 3, 10 MHz max) and the LAST 16 bits are copied
// into the register file when LOAD (= CS here) rises. Several chips chain: DOUT of one chip feeds DIN of the next, so the first word of a 2n-word burst ends up in the far chip.
// Registers: 0 no-op, 1-8 digits 0-7, 9 decode mode (bit n = BCD code B for digit n), A intensity (4 bits, duty (2I+1)/32), B scan limit (digits 0..N shown), C shutdown (bit 0: 1 = normal), F display test (bit 0).
// Power-up: decode off, intensity 0, scan limit 0, SHUTDOWN, display test off, digits blank. Supply 4.0-5.5 V (the data sheet VIH is 3.5 V, so a 3.3 V host is out of spec although most modules work with it: not modelled).
// Code B: 0-9, 0xA '-', 0xB E, 0xC H, 0xD L, 0xE P, 0xF blank; bit 7 of the data = decimal point. No decode: D7 = DP, D6..D0 = A B C D E F G.
// Display test lights everything, also in shutdown (duty taken as 31/32: unchecked). Matrix modules: digit n = row n, bit 7 = left-most column (LedControl convention; other module makers mirror or rotate it).
// The chip is shared by all modules: each type only has another face. Not modelled: DOUT pin, MAX7221 differences (blanking, slew limit, EMI), the 800 Hz scan.
const MXB=[0x7E,0x30,0x6D,0x79,0x33,0x5B,0x5F,0x70,0x7F,0x7B,0x01,0x4F,0x37,0x0E,0x67,0x00];
const mxChip=()=>({dig:[0,0,0,0,0,0,0,0],dec:0,inten:0,scan:0,shut:1,test:0,sr:0});
function mxShift(cs,bit){let b=bit;for(const c of cs){const o=(c.sr>>15)&1;c.sr=((c.sr<<1)|b)&0xFFFF;b=o}return b}
function mxExec(p,st,c){const a=(c.sr>>8)&15,d=c.sr&255;
 if(a==0)return;
 if(a<=8){c.dig[a-1]=d;return}
 switch(a){case 9:c.dec=d;break;case 10:c.inten=d&15;break;case 11:c.scan=d&7;if(c.scan<=2)swarn(st,'scan',p.id+' (MAX7219): scan limit '+c.scan+' shows only '+(c.scan+1)+' digit'+(c.scan?'s':'')+'. The data sheet (Table 9) then allows at most '+[10,20,30][c.scan]+' mA per segment, but a module sets about 40 mA with its RSET (about 10 kOhm): the digit drivers dissipate too much. Scan all 8 digits (0x0B07) and blank the unused ones instead (the data sheet also says not to use the scan limit for blanking)');break;case 12:c.shut=(d&1)?0:1;break;case 15:c.test=d&1;break;
  default:swarn(st,'adr'+a,p.id+' (MAX7219): register address 0x'+a.toString(16).toUpperCase()+' does not exist (valid: 0 no-op, 1-8 digits, 9 decode mode, A intensity, B scan limit, C shutdown, F display test); the word is ignored')}}
// what is lit: rows[i] = segment byte of digit i (bit 7 = DP, bit 6 = A ... bit 0 = G), duty = share of the time the LEDs are on
function mxView(c){if(c.test)return{rows:[255,255,255,255,255,255,255,255],duty:31/32,note:'DISPLAY TEST'};
 if(c.shut)return{rows:[0,0,0,0,0,0,0,0],duty:0,note:'SHUTDOWN'};
 const rows=c.dig.map((d,i)=>i>c.scan?0:((c.dec>>i)&1)?(MXB[d&15]|(d&128)):d);
 return{rows,duty:(2*c.inten+1)/32,note:'I='+c.inten+' digits 0-'+c.scan}}
const mxSegPts=(o,x,y,l,x0,y0,sc)=>{const t=7,q=o=='h'?[[x+3,y],[x+l-3,y],[x+l,y+t/2],[x+l-3,y+t],[x+3,y+t],[x,y+t/2]]:[[x+t/2,y],[x+t,y+3],[x+t,y+l-3],[x+t/2,y+l],[x,y+l-3],[x,y+3]];return q.map(a=>(x0+a[0]*sc).toFixed(1)+','+(y0+a[1]*sc).toFixed(1)).join(' ')};
function mxDigit(val,x0,y0,sc,col,duty){let h='';const bit={A:0x40,B:0x20,C:0x10,D:0x08,E:0x04,F:0x02,G:0x01};
 for(const s in SEGP){const on=val&bit[s],[o,x,y,l]=SEGP[s];h+=`<polygon points="${mxSegPts(o,x,y,l,x0,y0,sc)}" fill="${on?col:'#2a2a2a'}"${on?` opacity="${(.3+.7*duty).toFixed(2)}"`:''}/>`}
 const on=val&128;return h+`<circle cx="${x0+53*sc}" cy="${y0+76*sc}" r="${3.6*sc}" fill="${on?col:'#2a2a2a'}"${on?` opacity="${(.3+.7*duty).toFixed(2)}"`:''}/>`}
function mxFace(kind,n){const W=kind=='seg'?250:Math.max(100,74*n+26),H=kind=='seg'?104:116,pn=['VCC','GND','DIN','CS','CLK'];
 return{box:[-10,-12,W,H],pins:{VCC:[0,0],GND:[20,0],DIN:[40,0],CS:[60,0],CLK:[80,0]},
  svg:(p,pw)=>{const st=devOf(p),col=SEGC[(p.attrs||{}).color]||SEGC.red;
   let h=`<rect x="-10" y="-12" width="${W}" height="${H}" rx="5" fill="${kind=='seg'?'#17325a':'#7a1d24'}" stroke="#4a5568"/>`+`<g${sensDark(pw)}>`+pn.map((s,i)=>svT(i*20,12,s,5)).join('');
   const vs=st.c.map(c=>pw.on?mxView(c):{rows:[0,0,0,0,0,0,0,0],duty:0,note:'no power'});
   if(kind=='seg'){h+=`<rect x="-4" y="22" width="238" height="48" rx="3" fill="#080808"/>`;for(let i=0;i<8;i++)h+=mxDigit(vs[0].rows[i],-1+(7-i)*29,26,.52,col,vs[0].duty)}
   else for(let m=0;m<n;m++){const x0=(n==1?8:2)+m*74;h+=`<rect x="${x0-3}" y="21" width="70" height="70" rx="3" fill="#080808"/>`;
    for(let r=0;r<8;r++)for(let k=0;k<8;k++){const on=(vs[m].rows[r]>>(7-k))&1;h+=`<circle cx="${x0+4+k*8}" cy="${28+r*8}" r="3" fill="${on?col:'#2a2a2a'}"${on?` opacity="${(.3+.7*vs[m].duty).toFixed(2)}"`:''}/>`}}
   return h+svT(kind=='seg'?115:W/2-10,kind=='seg'?86:104,vs.map(v=>v.note).join(' | '),5.5)+'</g>'}}}
function mxReg(ty,name,kind,n,cat){const f=mxFace(kind,n);
 regSpi(ty,{name,vmin:4,vmax:5.5,attrs:{color:'red'},group:'SPI devices',
  spi:{sck:'CLK',mosi:'DIN',miso:null,cs:'CS',csActive:0,modes:[0,3],maxHz:()=>10e6},
  state:()=>({c:Array.from({length:n},mxChip),armed:false,clk:undefined}),
  csOn:(p,st)=>{st.armed=true},
  csOff:(p,st)=>{if(st.fr&&st.fr.cut){swarn(st,'cut',p.id+' (MAX7219): CS was raised before the frame was clocked out completely; nothing is latched');return}st.c.forEach(c=>mxExec(p,st,c));spiShow()},
  recv:(p,st,w,o)=>{if(!st.armed)swarn(st,'arm',p.id+' (MAX7219): CS (LOAD) never fell, so it can never rise: the bits are shifted in but nothing is ever latched. Drive CS from a GPIO pin and raise it after each frame');for(let i=o.bits-1;i>=0;i--)mxShift(st.c,(w>>i)&1)},
  tick:(p,st)=>{const c=spiLv(p,'CLK');if(st.clk===0&&c===1)mxShift(st.c,spiLv(p,'DIN')===1?1:0);st.clk=c},
  ins:(p,a,dis,sel)=>`<span>colour</span>${sel('color',Object.keys(SEGC))}<span>Needs 4.0-5.5 V on VCC (use the 5 V supply part); a 3.3 V host drives it out of spec like on a real board. DIN = MOSI, CLK = SCK, CS (LOAD) = a GPIO pin: raise it after every 16-bit word, the word is only used when CS rises. Start-up state is SHUTDOWN with scan limit 0, no decode and minimum intensity: program those, write all 8 digit registers (the data sheet does not define them at power-up), then 0x0C = 1. ${n>1?'Modules are chained: send one word per module, the first word reaches the last module, use register 0 (no-op) for modules that must keep their state.':''}</span>`,
  svg:f.svg,box:f.box,pins:f.pins,cat,wk:'board-max7219'})}
mxReg('max7219seg','MAX7219 8-digit 7-segment','seg',1,'MAX7219 8-digit 7-segment (SPI)');
mxReg('max7219m1','MAX7219 8x8 LED matrix','mat',1,'MAX7219 8x8 LED matrix (SPI)');
mxReg('max7219m4','MAX7219 4 x 8x8 matrix (FC-16)','mat',4,'MAX7219 4 x 8x8 matrix, chained (SPI)');

// ---------- MCP3008 10-bit 8-channel ADC (Microchip), SPI modes 0 and 3.
// CHECKED against the MCP3004/3008 data sheet DS21295D (8 Dec 2026).
// Bit-level protocol, so it works with 3 x 8-bit frames, 2 x 16-bit frames or any other split: after CS falls the chip waits for the first 1 on DIN (start bit), then clocks in SGL/DIFF, D2, D1, D0;
// sampling starts on the 4th rising edge after the start bit and ends with the 5th clock, the NEXT clock gives a null bit (0), then B9..B0 come out MSB first on DOUT (falling clock edges). If CS stays low
// the chip then sends the result again LSB first (B1..B9, Figure 5-2) and after that zeros. DOUT is high impedance up to the null bit: those bits read whatever the MISO line floats to (the LPC1768 pull-up
// makes them 1), so the result must be masked: ((rx[1] & 3) << 8) | rx[2] with the usual bytes {0x01, (8|ch) << 4, 0x00}.
// SGL/DIFF = 1: single-ended CHn; = 0: pseudo-differential pairs CH0+ CH1- (D = 0), CH0- CH1+ (D = 1), CH2+ CH3- ...; IN+ at or below IN- reads 0; IN- must stay within 100 mV of ground (reported otherwise).
// Code = floor(1024 * Vin / VREF), at most 1023. Supply 2.7-5.5 V; the clock may be at most 3.6 MHz at 5 V and 1.35 MHz at 2.7 V (linear in between here), and below 10 kHz the sample capacitor droops (reported,
// the value is not changed). AGND and DGND (pin GND) must both be grounded and VREF connected; a chip powered with CS low only starts after CS has been high once.
// Analog inputs come from any analog part (pot, LDR, NTC ...) or a digital level (0 V / the rail). Not modelled: the droop itself, source impedance, input leakage, the 200 ksps limit, INL / DNL.
const mcFresh=()=>({n:0,st:-1,cfg:0,code:0});
function mcV(p,n){const f=netf(),nd=p.id+':CH'+n,o=sense(f,nd);if(o.an!=null)return o.an/4095*3.3;if(o.hi){const r=railV(f,nd);return r>0?r:3.3}return 0}
function mcCode(p,st,cfg){const f=netf(),vr=railV(f,p.id+':VREF');
 if(!netHasGnd(f,p.id+':AGND')){swarn(st,'agnd',p.id+' (MCP3008): AGND is not connected to ground, the conversion has no reference and reads 0. Connect AGND and GND (DGND)');return 0}
 if(!vr){swarn(st,'vref',p.id+' (MCP3008): VREF is not connected to a supply (3.3 V or 5 V), the conversion reads 0 (code = 1024 x Vin / VREF)');return 0}
 const sgl=(cfg>>3)&1,ch=cfg&7;let v;
 if(sgl)v=mcV(p,ch);else{const pr=ch>>1,hi=ch&1?2*pr:2*pr+1,pl=ch&1?2*pr+1:2*pr,vm=mcV(p,hi);v=mcV(p,pl)-vm;
  if(vm>0.1)swarn(st,'inm',p.id+' (MCP3008): pseudo-differential CH'+pl+'+ / CH'+hi+'- with IN- = CH'+hi+' at '+vm.toFixed(2)+' V. The data sheet limits IN- to 100 mV around ground (section 4.1): the result is not specified. Use IN- only for a ground-level reference, or read both channels single-ended')}
 return Math.max(0,Math.min(1023,Math.floor(v/vr*1024)))}
// one clock: returns the DOUT bit, or 'z' while DOUT is high impedance (before the null bit)
function mcStep(p,st,s,bit,commit){const n=s.n++;
 if(s.st<0){if(bit)s.st=n;return'z'}
 const k=n-s.st;
 if(k>=1&&k<=4){s.cfg=(s.cfg<<1)|bit;if(k==4){s.code=mcCode(p,st,s.cfg);if(commit)st.last={cfg:s.cfg,code:s.code}}return'z'}
 if(k==5)return'z';
 if(k>=7&&k<=16)return(s.code>>(16-k))&1;
 if(k>=17&&k<=25)return(s.code>>(k-16))&1;   // CS still low: the result again, LSB first (B1..B9)
 return 0}
regSpi('mcp3008',{name:'MCP3008 10-bit ADC',vmin:2.7,vmax:5.5,attrs:{},group:'SPI devices',
 spi:{sck:'CLK',mosi:'DIN',miso:'DOUT',cs:'CS',csActive:0,modes:[0,3],maxHz:(p,v)=>v>=5?3.6e6:v<=2.7?1.35e6:1.35e6+(v-2.7)/2.3*2.25e6},
 state:()=>({s:null,armed:false,last:null}),
 csOn:(p,st)=>{st.s=mcFresh();st.armed=true},
 csOff:(p,st)=>{st.s=null;spiShow()},
 reply:(p,st,o)=>{if(!st.armed){swarn(st,'arm',p.id+' (MCP3008): CS never fell, so the chip never starts a conversion (it needs CS high -> low). Drive CS from a GPIO pin');return null}
  if(o.hz&&o.hz<10e3)swarn(st,'slow',p.id+' (MCP3008): SCK is '+(o.hz/1e3).toFixed(1)+' kHz. Below 10 kHz the sample capacitor loses charge and the linearity suffers (data sheet note 3 and section 6.2): clock it faster');
  const s=Object.assign({},st.s||mcFresh());let w=0,z=null;for(let i=o.bits-1;i>=0;i--){let b=mcStep(p,st,s,(o.out>>i)&1,false);if(b==='z'){if(z===null)z=o.idleLv?o.idleLv():1;b=z}w=(w<<1)|b}return w>>>0},
 recv:(p,st,w,o)=>{if(!st.armed)return;if(!st.s)st.s=mcFresh();for(let i=o.bits-1;i>=0;i--)mcStep(p,st,st.s,(w>>i)&1,true)},
 ins:()=>`<span>2.7-5.5 V on VCC (VDD). Wire VCC, VREF (a supply, the full scale), AGND and GND, CLK = SCK, DIN = MOSI, DOUT = MISO, CS = a GPIO pin. One conversion = CS low, three bytes {0x01, (8 | channel) << 4, 0}, CS high; result = ((byte2 & 3) << 8) | byte3 (mask it: the bits before the null bit are not driven). Pseudo-differential mode needs IN- within 100 mV of ground. Inputs CH0-CH7 take pots, LDR or NTC modules.</span>`,
 svg:(p,pw)=>{const st=devOf(p),top=['CH0','CH1','CH2','CH3','CH4','CH5','CH6','CH7'],bot=['VDD','VREF','AGND','CLK','DOUT','DIN','CS','DGND'],l=st.last;
  return `<rect x="-10" y="-12" width="170" height="92" rx="5" fill="#1d2430" stroke="#4a5568"/><rect x="2" y="22" width="146" height="34" rx="3" fill="#14181f" stroke="#3a4352"/><circle cx="10" cy="30" r="2.5" fill="#556"/>`
   +`<g${sensDark(pw)}>`+svT(75,36,'MCP3008 10-bit ADC',7.5)+svT(75,50,pw.on?(l?((l.cfg&8?'CH'+(l.cfg&7):'diff '+(l.cfg&7))+' = '+l.code):'idle'):'no power',7)
   +top.map((n,i)=>svT(i*20,12,n,5)).join('')+bot.map((n,i)=>svT(i*20,76,n,5)).join('')+'</g>'},
 box:[-10,-12,170,92],pins:{CH0:[0,0],CH1:[20,0],CH2:[40,0],CH3:[60,0],CH4:[80,0],CH5:[100,0],CH6:[120,0],CH7:[140,0],VCC:[0,68],VREF:[20,68],AGND:[40,68],CLK:[60,68],DOUT:[80,68],DIN:[100,68],CS:[120,68],GND:[140,68]},cat:'MCP3008 10-bit ADC (SPI)',wk:'board-mcp3008'});

// ---------- SD / SDHC card in SPI mode (bare card or a breakout board with regulator and level shifter), SPI mode 0 (3 works too), 25 MHz, 400 kHz until the card is initialised.
// CHECKED against the SD Physical Layer Simplified Specification Version 9.10 (chapter 7, SPI mode; 6.4 power-up) on 8 Dec 2026.
// Byte protocol. Command = 6 bytes {0x40 | cmd, arg[31:24], arg[23:16], arg[15:8], arg[7:0], crc7 << 1 | 1}; the card answers after NCR = 1 byte of 0xFF (the spec allows 1-8) with R1 (bit 7 = 0):
// bit 0 idle, 2 illegal command, 3 CRC error, 5 address error, 6 parameter error. Commands with an illegal-command or CRC error get only the R1 byte.
// Power-up (6.4.1): the host gives at least 74 clocks with CS high (and DI high) before the first command; CMD0 must come first and with CS low it switches the card to SPI mode. Without the 74 clocks the card
// does not answer here (and the page says so). CMD0 needs CRC 0x95 while the card is still in SD mode; after that CRCs are only checked after CMD59 turned them on, except CMD8, which is always checked (7.2.2).
// Idle state (7.2.7): only CMD0, CMD8, CMD58, CMD59 and CMD55 + ACMD41 are valid, everything else is an illegal command (0x05). CMD8 always answers R7: VHS = 0001 (2.7-3.6 V) is echoed, any other VHS gets VCA = 0
// (the card does not accept it). ACMD41 (here ready on the 3rd call) never finishes on an SDHC card when CMD8 was not accepted first or when the FIRST ACMD41 had HCS (bit 30) = 0 (Figure 7-1 note 1); an SDSC
// card ignores HCS. CMD58 -> R1 + OCR: bit 31 = initialisation done, bit 30 = CCS (only valid after it), 0xFF8000 = 2.7-3.6 V. CMD1 is illegal (a thin card right after power-on).
// CMD9 / CMD10: CSD / CID as a 16-byte data block, CMD13 -> R2, CMD59 CRC on/off, CMD17 / CMD18 read one / many blocks (R1, then 0xFF until the token 0xFE, the data, 2 CRC bytes; CMD12 stops CMD18 after a stuff byte;
// running past the end of the card or across a sector with a partial block length ends the stream with a data error token), CMD24 / CMD25 write: R1, host sends 0xFE (0xFC for each block of CMD25), 512 bytes,
// 2 CRC bytes; the card answers 0xE5 (accepted; 0xEB = CRC error when CRC checking is on, the block is not written), holds DO low while it programs (3 ms here) and the host polls for 0xFF; CMD25 ends with the
// token 0xFD (+ busy). While the card is busy, raising CS does not stop the programming and every command except CMD0 is rejected (7.2.4); a command during a read other than CMD12 is answered as illegal (7.2.8).
// Address: SDHC = block number (512-byte blocks, CMD16 does not matter); SDSC = byte address with the block length of CMD16 (1-512, default 512): a read may start anywhere but must stay inside one 512-byte
// sector (READ_BL_PARTIAL = 1, READ_BLK_MISALIGN = 0 in our CSD) or it is an address error 0x20; writes need block length 512 at a 512-byte boundary (WRITE_BL_PARTIAL = 0); beyond the card: parameter error 0x40.
// ACMD22 answers the number of well written blocks of the last write as a 4-byte data block, ACMD23 / ACMD42 are accepted. Unwritten blocks read as 0x00 (storage is sparse, a 32 GB card costs nothing).
// Not modelled: the 1 ms power-up time, erase commands, SCR (ACMD51) and SD status (ACMD13), locked or write-protected cards, CMD6 switch function, speed classes.
const SDM={'SD 256 MB':{hc:0,blocks:524288},'SD 1 GB':{hc:0,blocks:2097152},'SDHC 4 GB':{hc:1,blocks:8388608},'SDHC 16 GB':{hc:1,blocks:33554432},'SDHC 32 GB':{hc:1,blocks:67108864}};
function sdCrc7(a){let c=0;for(const x of a)for(let i=7;i>=0;i--){const fb=((c>>6)&1)^((x>>i)&1);c=(c<<1)&0x7F;if(fb)c^=0x09}return c}
const sdCrcB=(c,x)=>{c^=x<<8;for(let i=0;i<8;i++)c=(c&0x8000)?((c<<1)^0x1021)&0xFFFF:(c<<1)&0xFFFF;return c};
function sdCrc16(a){let c=0;for(let k=0;k<a.length;k++)c=sdCrcB(c,a[k]);return c}
function sdCsd(m){const b=[0,0x0E,0,0x32,0x5B,0x59,0,0,0,0,0,0,0x0A,0x40,0,0];
 if(m.hc){const c=m.blocks/1024-1;b[0]=0x40;b[7]=(c>>16)&0x3F;b[8]=(c>>8)&255;b[9]=c&255;b[10]=0x7F;b[11]=0x80}
 else{const c=m.blocks/512-1;b[6]=0x80|((c>>10)&3);b[7]=(c>>2)&255;b[8]=(c&3)<<6;b[9]=0x03;b[10]=0xFF;b[11]=0x80}
 b[15]=(sdCrc7(b.slice(0,15))<<1)|1;return b}
function sdCid(){const b=[0x03,0x50,0x46,0x46,0x4F,0x52,0x47,0x45,0x10,0x12,0x34,0x56,0x78,0x01,0xAC,0];b[15]=(sdCrc7(b.slice(0,15))<<1)|1;return b}
const sdFresh=st=>({cb:[],out:[],rd:null,wr:null,busyUntil:st.busyUntil||0,wrAbort:false});
const sdClone=s=>Object.assign({},s,{cb:s.cb.slice(),out:s.out.slice(),rd:s.rd?Object.assign({},s.rd):null,wr:s.wr?Object.assign({},s.wr):null});
const sdBlk=(st,l)=>st.blocks.get(l)||new Uint8Array(512);
const sdBytes=(st,addr,len)=>{const sec=Math.floor(addr/512),o=addr%512,b=sdBlk(st,sec);return o===0&&len===512?b:b.slice(o,o+len)};
function sdModel(p){return SDM[(p.attrs||{}).type]||SDM['SDHC 4 GB']}
// next byte of a running read: gap (0xFF), token 0xFE, data, crc16 hi / lo; multi-block reads go on with the next block (or end with a data error token)
function sdRdNext(p,st,s,commit){const r=s.rd;
 if(r.gap>0){r.gap--;return 0xFF}
 if(r.pos===-1){if(r.err){const e=r.err;s.rd=null;return e}r.pos=0;r.data=r.data||sdBytes(st,r.addr,r.len);r.crc=sdCrc16(r.data);return 0xFE}
 if(r.pos<r.data.length){return r.data[r.pos++]}
 if(r.pos===r.data.length){r.pos++;return r.crc>>8}
 const lo=r.crc&255;
 if(r.multi){const m=sdModel(p),na=r.addr+r.len;r.addr=na;r.data=null;r.pos=-1;r.gap=0;if(commit)st.nr++;
  if(na+r.len>m.blocks*512){r.err=0x08;if(commit)swarn(st,'eoc',p.id+' (SD card): the multiple block read ran past the end of the card: the card sends a data error token (0x08, out of range). Stop with CMD12 in time')}
  else if((na%512)+r.len>512){r.err=0x01;if(commit)swarn(st,'mis',p.id+' (SD card): with a block length of '+r.len+' the next block would cross a 512-byte sector, which this card does not allow (READ_BLK_MISALIGN = 0): the card sends a data error token')}}
 else{s.rd=null;if(commit)st.nr+=r.reg?0:1}
 return lo}
// run the 6 bytes of a command (commit = false only computes the bytes the card will send, nothing in the card changes)
function sdExec(p,st,s,commit,now){const cb=s.cb;s.cb=[];const cmd=cb[0]&63,arg=((cb[1]<<24)|(cb[2]<<16)|(cb[3]<<8)|cb[4])>>>0,m=sdModel(p),idle=st.ready?0:1,app=!!st.app;if(commit)st.app=false;
 const hex=x=>'0x'+x.toString(16).toUpperCase();
 const crcBad=((cb[5]>>1)!==sdCrc7(cb.slice(0,5)))||!(cb[5]&1);
 if(commit)st.last=(app?'ACMD':'CMD')+cmd;
 if(cmd===0&&!app&&!st.spi){
  if((st.pre||0)<74){if(commit)swarn(st,'pre74',p.id+' (SD card): CMD0 came after only '+(st.pre||0)+' clocks with CS high since power-up. The card needs at least 74 clocks with CS and DI high first (SD spec 6.4.1: send ten bytes of 0xFF with CS high), so it does not answer.');return}
  if(crcBad){swarn(st,'crc0',p.id+' (SD card): CMD0 has CRC '+hex(cb[5])+' but must be 0x95: the card is still in SD mode, checks the CRC and ignores the command (no answer)');return}}
 if(!st.spi&&cmd!==0)return;
 const R1=(r,extra)=>{s.out=[0xFF,r].concat(extra||[])};
 if(crcBad&&(cmd===8||st.crc)){swarn(st,'crc'+cmd,p.id+' (SD card): command '+cmd+' has CRC '+hex(cb[5])+' but the card needs '+hex((sdCrc7(cb.slice(0,5))<<1)|1)+' for it (CMD8 is always checked, the others after CMD59 turned CRC on)');return R1(idle|0x08)}
 if(cmd===0&&!app){if(commit){st.spi=true;st.ready=false;st.n41=0;st.crc=false;st.got8=false;st.hcs=null;st.blen=512}s.out=[0xFF,0x01];s.rd=null;s.wr=null;s.wrAbort=false;s.busyUntil=0;return}
 if(s.rd&&cmd!==12){if(commit)swarn(st,'rdcmd',p.id+' (SD card): CMD'+cmd+' was sent during a read: only CMD12 is legal then (SD spec 7.2.8); the card answers "illegal command" in the middle of the data');return R1(idle|0x04)}
 if(app){
  if(cmd===41){if(st.hcs==null&&commit)st.hcs=((arg>>>30)&1)===1;const hcs=st.hcs==null?((arg>>>30)&1)===1:st.hcs;
   if(m.hc&&(!st.got8||!hcs)){if(commit){st.n41++;swarn(st,'hcs',p.id+' (SD card): this is an SDHC card and ACMD41 stays busy (R1 = 0x01) because '+(!st.got8?'CMD8 was not accepted before the first ACMD41 (send CMD8 with 0x1AA and CRC 0x87 right after CMD0)':'the first ACMD41 had HCS (bit 30) = 0 (use the argument 0x40000000)')+'. SD spec Figure 7-1 note 1: a high capacity card never becomes ready then; only CMD0 starts over.')}return R1(1)}
   const n=(commit?++st.n41:st.n41+1);if(commit&&n>=3)st.ready=true;return R1(n>=3?0:1)}
  if(!st.ready)return R1(idle|0x04);
  if(cmd===22){const v=st.nwb>>>0;s.rd={reg:1,data:[(v>>>24)&255,(v>>16)&255,(v>>8)&255,v&255],pos:-1,gap:1,multi:false,addr:0,len:4};return R1(0)}
  if(cmd===23||cmd===42)return R1(0);
  return R1(idle|0x04)}
 if(!st.ready&&![8,55,58,59].includes(cmd)){if(commit&&[9,10,13,16,17,18,24,25].includes(cmd))swarn(st,'idle'+cmd,p.id+' (SD card): CMD'+cmd+' was sent before ACMD41 finished. In the idle state only CMD0, CMD8, CMD58, CMD59 and CMD55 + ACMD41 are valid (SD spec 7.2.7): illegal command');return R1(idle|0x04)}
 switch(cmd){
  case 55:if(commit)st.app=true;return R1(idle);
  case 8:{const vhs=(arg>>8)&15,ok=vhs===1;if(commit&&ok)st.got8=true;if(commit&&!ok)swarn(st,'vhs',p.id+' (SD card): CMD8 asked for VHS = '+vhs+' (bits 11:8); the card supports only 0001 (2.7-3.6 V) and answers VCA = 0: it cannot be used that way');return R1(idle,[0,0,ok?vhs:0,arg&255])}
  case 58:return R1(idle,st.ready?[m.hc&&st.got8?0xC0:0x80,0xFF,0x80,0]:[0,0xFF,0x80,0]);
  case 59:if(commit)st.crc=!!(arg&1);return R1(idle);
  case 16:if(m.hc)return R1(0);if(arg<1||arg>512){if(commit)swarn(st,'blen',p.id+' (SD card): CMD16 with a block length of '+arg+': a standard-capacity card takes 1-512 bytes');return R1(0x40)}if(commit)st.blen=arg;return R1(0);
  case 13:return R1(idle,[0]);
  case 9:case 10:{s.rd={reg:1,data:cmd===9?sdCsd(m):sdCid(),pos:-1,gap:1,multi:false,addr:0,len:16};return R1(idle)}
  case 12:{const was=s.rd&&s.rd.multi;s.rd=null;if(was){s.out=[0xFF,0xFF,0x00,0x00,0xFF];return}if(s.wrAbort){s.wrAbort=false;s.out=[0xFF,0x00,0xFF];return}return R1(idle|0x04)}
  case 17:case 18:case 24:case 25:{
   const rd=cmd===17||cmd===18,len=m.hc?512:(rd?(st.blen||512):512);let addr;
   if(m.hc){if(arg>=m.blocks)return R1(0x40);addr=arg*512}
   else{if(!rd&&(st.blen||512)!==512){if(commit)swarn(st,'wbl',p.id+' (SD card): a write with a block length of '+st.blen+': this card only writes whole 512-byte blocks (WRITE_BL_PARTIAL = 0). Set CMD16 back to 512');return R1(0x40)}
    if(arg+len>m.blocks*512)return R1(0x40);
    if(rd?((arg%512)+len>512):(arg%512)){if(commit)swarn(st,'adr',p.id+' (SD card): byte address '+arg+(rd?' with a block length of '+len+' would cross a 512-byte sector':' is not on a 512-byte boundary')+' (address error 0x20). A standard-capacity card uses byte addresses: block n = n x 512');return R1(0x20)}
    addr=arg}
   if(commit){st.last+=' blk '+Math.floor(addr/512);if(!rd)st.nwb=0}
   if(rd){s.rd={addr,len,pos:-1,gap:1,multi:cmd===18,data:null};return R1(0)}
   s.wr={lba:addr/512,multi:cmd===25,stage:'tok',cnt:0,buf:null,crc:0,rx:0};return R1(0)}
  default:return R1(idle|0x04)}}
function sdStep(p,st,s,b,commit,now){let o=0xFF;
 if(s.out.length)o=s.out.shift();
 else if(s.rd)o=sdRdNext(p,st,s,commit);
 else if(now<s.busyUntil)o=0x00;
 const w=s.wr;
 if(w){
  if(now<s.busyUntil){if(b!==0xFF&&commit)swarn(st,'busy',p.id+' (SD card): data was sent while the card is still programming (DO is low). Poll until it reads 0xFF before the next token or command');return o}
  if(w.stage==='tok'){if(w.multi&&b===0xFD){s.wr=null;s.busyUntil=now+0.002;return o}if(b===(w.multi?0xFC:0xFE)){w.stage='data';w.cnt=0;w.crc=0;if(commit)w.buf=new Uint8Array(512)}return o}
  if(w.stage==='data'){if(commit&&w.buf)w.buf[w.cnt]=b;w.crc=sdCrcB(w.crc,b);if(++w.cnt===512){w.stage='crc';w.cnt=0;w.rx=0}return o}
  if(w.stage==='crc'){w.rx=(w.rx<<8)|b;if(++w.cnt===2){
    if(st.crc&&w.rx!==w.crc){s.out=[0xEB];if(commit)swarn(st,'dcrc',p.id+' (SD card): the data CRC of a written block is '+w.rx.toString(16)+' but the data gives '+w.crc.toString(16)+'; CRC checking is on (CMD59), so the card answers 0xEB (CRC error) and does not write the block'+(w.multi?'; stop the multiple block write with CMD12':''));if(w.multi)s.wrAbort=true;s.wr=null;return o}
    s.out=[0xE5];s.busyUntil=now+0.003;if(commit){st.blocks.set(w.lba,w.buf);st.nw++;st.nwb=(st.nwb||0)+1;st.last='write blk '+w.lba}if(w.multi){w.lba++;w.stage='tok'}else s.wr=null}return o}}
 if(now<s.busyUntil&&!s.cb.length&&(b&0xC0)===0x40){if(b===0x40){s.busyUntil=now}else{if(commit)swarn(st,'busycmd',p.id+' (SD card): a command was sent while the card is still programming: it is rejected (SD spec 7.2.4, DO stays low). Poll until DO reads 0xFF first');return o}}
 if(s.cb.length||(b&0xC0)===0x40){if(s.cb.length||!s.wr){s.cb.push(b);if(s.cb.length===6)sdExec(p,st,s,commit,now)}}
 return o}
regSpi('sdcard',{name:'SD card (SPI mode)',vmin:2.7,vmax:3.6,attrs:{type:'SDHC 4 GB',board:'bare card'},group:'SPI devices',
 vminOf:p=>(p.attrs||{}).board==='regulated module'?4.5:2.7,vmaxOf:p=>(p.attrs||{}).board==='regulated module'?5.5:3.6,
 spi:{sck:'CLK',mosi:'DI',miso:'DO',cs:'CS',csActive:0,modes:[0,3],maxHz:()=>25e6},
 state:()=>({s:null,armed:false,spi:false,ready:false,app:false,n41:0,crc:false,got8:false,hcs:null,blen:512,pre:0,nwb:0,blocks:new Map(),busyUntil:0,nr:0,nw:0,last:'-'}),
 idleClk:(p,st,o)=>{const m=(1<<o.bits)-1;if(!st.spi&&(o.out&m)===m)st.pre=(st.pre||0)+o.bits},
 csOn:(p,st)=>{st.s=sdFresh(st);st.armed=true},
 csOff:(p,st)=>{if(st.s)st.busyUntil=st.s.busyUntil;st.s=null;spiShow()},
 reply:(p,st,o)=>{if(!st.armed){swarn(st,'arm',p.id+' (SD card): CS never fell, the card ignores the bus (it needs CS high -> low before CMD0). Drive CS from a GPIO pin');return null}
  if(o.bits%8){swarn(st,'bits',p.id+' (SD card): frames of '+o.bits+' bits: the card works in bytes, use DSS = 7 (8-bit frames) or 15 (16-bit frames)');return null}
  if(!st.ready&&o.hz>4.1e5)swarn(st,'init400',p.id+' (SD card): SCK is '+(o.hz/1e3).toFixed(0)+' kHz before the card is initialised; the specification allows at most 400 kHz until ACMD41 has finished (some cards cope, many do not). Slow SCK down for the start-up and speed up afterwards');
  if(!st.spi)return null;   // before CMD0 the card is in SD mode: DO is not driven, the host reads the pull-up
  const s=sdClone(st.s||sdFresh(st)),now=devNow();let w=0;for(let i=o.bits/8-1;i>=0;i--)w=(w<<8)|sdStep(p,st,s,(o.out>>(8*i))&255,false,now);return w>>>0},
 recv:(p,st,w,o)=>{if(!st.armed||o.bits%8)return;if(!st.s)st.s=sdFresh(st);const now=devNow();for(let i=o.bits/8-1;i>=0;i--)sdStep(p,st,st.s,(w>>(8*i))&255,true,now);st.busyUntil=st.s.busyUntil},
 ins:(p,a,dis,sel)=>`<span>card</span>${sel('type',Object.keys(SDM))}<span>board</span>${sel('board',['bare card','regulated module'])}<span>A bare card needs 2.7-3.6 V (5 V destroys it); a regulated module (regulator + level shifters) takes 4.5-5.5 V. CLK = SCK, DI = MOSI, DO = MISO, CS = a GPIO pin. Start-up: slow SCK (at most 400 kHz), ten bytes of 0xFF with CS high (74+ clocks), CS low, CMD0 (CRC 0x95), CMD8 0x1AA (CRC 0x87), CMD55 + ACMD41 0x40000000 until R1 = 0, CMD58. SDHC addresses blocks, SDSC bytes. Wait for 0xFF (busy) after a write.</span>`,
 svg:(p,pw)=>{const st=devOf(p),t=(p.attrs||{}).type||'SDHC 4 GB',pn=['VCC','GND','CLK','DI','DO','CS'];
  return `<rect x="-10" y="-12" width="140" height="96" rx="5" fill="#1d2430" stroke="#4a5568"/><path d="M6 22h92l10 10v44h-102z" fill="#2b3a55" stroke="#6b7fa3"/><rect x="14" y="26" width="16" height="6" fill="#c9a227"/><rect x="34" y="26" width="16" height="6" fill="#c9a227"/><rect x="54" y="26" width="16" height="6" fill="#c9a227"/>`
   +`<g${sensDark(pw)}>`+pn.map((n,i)=>svT(i*20,12,n,5)).join('')+svT(54,52,t,7)+svT(54,64,pw.on?(st.ready?'ready':st.spi?'idle (init)':'SD mode'):'no power',6)+svT(54,75,'R '+st.nr+'  W '+st.nw+'  '+st.last,5)+'</g>'},
 box:[-10,-12,140,96],pins:{VCC:[0,0],GND:[20,0],CLK:[40,0],DI:[60,0],DO:[80,0],CS:[100,0]},cat:'SD card (SPI mode)',wk:'board-sdcard'});

// ---------- TFT displays on SPI with a D/C line: ST7735 (1.8", 128 x 160) and ILI9341 (2.8", 240 x 320), 4-wire SPI mode 0.
// CHECKED against the ST7735S data sheet V1.1 (2011-11) and the ILI9341 data sheet V1.11 on 8 Dec 2026 (command set, reset defaults, wait times, pixel formats).
// DC low = the byte is a command, DC high = a parameter or pixel byte. Modelled commands: 01 SWRESET, 10 / 11 sleep in / out, 20 / 21 inversion off / on, 28 / 29 display off / on, 2A CASET, 2B RASET, 2C RAMWR (pointer back to the window start),
// 36 MADCTL (MY, MX, MV change how the window addresses map onto the panel memory, bit 3 = BGR order), 3A COLMOD (16 bit RGB565 = 0x05 / 0x55, 18 bit = 0x06 / 0x66: 3 bytes with 6 bits each, MSB first; the ST7735 also
// takes 12 bit = 0x03: 3 bytes carry 2 pixels R1G1 B1R2 G2B2); the long list of power / gamma / timing set-up commands of both chips (ST7735 B1-B4 C0-C5 E0 E1 ..., ILI9341 CB CF E8 EA ED F7 C0 C1 C5 C7 B1 B6 F2 26
// E0 E1 ...) is accepted and ignored. Unknown commands are reported once.
// Reset defaults (data sheet tables): power-on / RST = sleep in, display off, MADCTL 0, COLMOD 18 bit, window = whole panel, inversion off, frame memory RANDOM; SWRESET = the same except that MADCTL and COLMOD keep
// their values and the frame memory is untouched. Wait times: after SWRESET 120 ms (ST7735) / 5 ms (ILI9341), after SLPOUT and SLPIN 120 ms (ST7735) / 5 ms (ILI9341), after releasing RST 5 ms, and SLPOUT not
// within 120 ms of a reset (ILI9341: also SLPIN not within 120 ms of SLPOUT). A command or data byte sent inside such a window is IGNORED here and reported (the data sheets only say "it will be necessary to wait").
// RST low holds the controller in reset (floating is read as high), its rising edge resets the registers. LED = backlight: a pin that is low switches it off, a floating pin counts as on. DC changing while a byte is being clocked out is reported.
// MADCTL follows the data sheet description (MY bottom-to-top, MX right-to-left, MV row / column exchange); the panel offsets of the 132 x 162 RAM of some ST7735 modules are not modelled, the ST7735 "tab" variants are not distinguished.
// Not modelled: reading back (RDDID, RAMRD), the colour look-up table (RGBSET), partial / idle mode, scrolling, tearing line, gamma, the write cycle beyond the clock limit (15 MHz ST7735 = 66 ns, 10 MHz ILI9341 = 100 ns).
const TFTM={tft7735:{name:'ST7735 1.8" TFT 128x160',w:128,h:160,hz:15e6,sc:1,cat:'ST7735 1.8" TFT 128x160 (SPI)',colmod0:0x06,tRst:0.12,tSlp:0.12,f12:true},tft9341:{name:'ILI9341 2.8" TFT 240x320',w:240,h:320,hz:10e6,sc:.6,cat:'ILI9341 2.8" TFT 240x320 (SPI)',colmod0:0x66,tRst:0.005,tSlp:0.005,f12:false,ili:true}};
const TFTP={0x2A:4,0x2B:4,0x36:1,0x3A:1};
const TFTK=new Set([0x00,0x01,0x04,0x10,0x11,0x12,0x13,0x20,0x21,0x26,0x28,0x29,0x2A,0x2B,0x2C,0x30,0x34,0x35,0x36,0x37,0x38,0x39,0x3A,0x3C,0x51,0x53,0x55,0xB1,0xB2,0xB3,0xB4,0xB5,0xB6,0xB7,0xC0,0xC1,0xC2,0xC3,0xC4,0xC5,0xC7,0xCB,0xCF,0xE0,0xE1,0xE8,0xEA,0xED,0xF2,0xF6,0xF7,0xFC,0xFD]);
// hw = power-on or RST pin (MADCTL and COLMOD back to their defaults); SWRESET keeps both (data sheet default tables: "S/W Reset: No Change")
function tftReset(st,m,hw){if(hw){st.mad=0;st.colmod=m.colmod0}const mv=st.mad&0x20;st.xs=0;st.xe=(mv?m.h:m.w)-1;st.ys=0;st.ye=(mv?m.w:m.h)-1;st.inv=false;st.on=false;st.sleep=true;st.cmd=-1;st.pb=[];st.cx=0;st.cy=0}
function tftPut(st,m,c){const mv=st.mad&0x20,dw=mv?m.h:m.w,dh=mv?m.w:m.h;
 if(st.cx<dw&&st.cy<dh){const x=(st.mad&0x40)?dw-1-st.cx:st.cx,y=(st.mad&0x80)?dh-1-st.cy:st.cy,px=mv?y:x,py=mv?x:y;if(px<m.w&&py<m.h){st.fb[py*m.w+px]=c;st.ver++;st.px++}}
 if(mv){if(++st.cy>st.ye){st.cy=st.ys;if(++st.cx>st.xe)st.cx=st.xs}}else{if(++st.cx>st.xe){st.cx=st.xs;if(++st.cy>st.ye)st.cy=st.ys}}}
const tftMs=t=>Math.round(t*1000);
function tftByte(p,st,m,b,dc,now){
 if(st.busyUntil!=null&&now<st.busyUntil){swarn(st,'busy'+st.busyWhy,p.id+' ('+m.name+'): '+(dc?'data':'command 0x'+b.toString(16).toUpperCase().padStart(2,'0'))+' sent '+tftMs(now-st.busyFrom)+' ms after '+st.busyWhy+'; the data sheet requires '+tftMs(st.busyUntil-st.busyFrom)+' ms before the next command, so it is ignored here. Wait longer after '+st.busyWhy);return}
 if(!dc){st.cmd=b;st.pb=[];
  if(!TFTK.has(b)){swarn(st,'cmd'+b,p.id+' ('+m.name+'): command 0x'+b.toString(16).toUpperCase().padStart(2,'0')+' is not modelled and is ignored (its parameters are skipped)');return}
  const busy=(t,why)=>{st.busyFrom=now;st.busyUntil=now+t;st.busyWhy=why};
  switch(b){
   case 0x01:tftReset(st,m,false);st.tRst=now;busy(m.tRst,'SWRESET');break;
   case 0x10:if(m.ili&&st.tSlp!=null&&now-st.tSlp<0.12){swarn(st,'slpin',p.id+' ('+m.name+'): SLPIN only '+tftMs(now-st.tSlp)+' ms after SLPOUT; the ILI9341 needs 120 ms between them, the command is ignored');return}
    if(!st.sleep){st.sleep=true;busy(m.tSlp,'SLPIN')}break;
   case 0x11:{const r=Math.max(st.tRst!=null?st.tRst:-1,st.tHw!=null?st.tHw:-1);if(r>=0&&now-r<0.12){swarn(st,'slp120',p.id+' ('+m.name+'): SLPOUT only '+tftMs(now-r)+' ms after a reset; the data sheet does not allow SLPOUT within 120 ms of a reset, the command is ignored');return}
    if(st.sleep){st.sleep=false;st.tSlp=now;busy(m.tSlp,'SLPOUT')}break}
   case 0x20:st.inv=false;break;case 0x21:st.inv=true;break;
   case 0x28:st.on=false;break;
   case 0x29:if(st.sleep)swarn(st,'dispon',p.id+' ('+m.name+'): DISPON while the controller is still asleep: nothing is shown until SLPOUT (0x11) has been sent');st.on=true;break;
   case 0x2C:st.cx=st.xs;st.cy=st.ys;break}
  return}
 switch(st.cmd){
  case 0x2A:case 0x2B:st.pb.push(b);if(st.pb.length===4){const a=(st.pb[0]<<8)|st.pb[1],e=(st.pb[2]<<8)|st.pb[3],mv=st.mad&0x20,lim=st.cmd===0x2A?(mv?m.h:m.w):(mv?m.w:m.h);
   if(e<a||e>=lim)swarn(st,'win'+st.cmd,p.id+' ('+m.name+'): '+(st.cmd===0x2A?'CASET':'RASET')+' '+a+'..'+e+' is outside the '+lim+' '+(st.cmd===0x2A?'columns':'rows')+' of the panel (or end < start): pixels outside are lost');
   if(st.cmd===0x2A){st.xs=a;st.xe=e}else{st.ys=a;st.ye=e}st.pb=[]}break;
  case 0x36:st.mad=b;break;
  case 0x3A:{const f=b&7;if(f!==5&&f!==6&&!(f===3&&m.f12))swarn(st,'col'+b,p.id+' ('+m.name+'): COLMOD 0x'+b.toString(16).toUpperCase()+' is not a valid pixel format for this controller (16 bit = 0x05 / 0x55, 18 bit = 0x06 / 0x66'+(m.f12?', 12 bit = 0x03':'')+'); pixels are taken as 16 bit');st.colmod=b;break}
  case 0x2C:{const f=st.colmod&7;st.pb.push(b);
   if(f===6){if(st.pb.length===3){tftPut(st,m,((st.pb[0]>>3)<<11)|((st.pb[1]>>2)<<5)|(st.pb[2]>>3));st.pb=[]}}
   else if(f===3&&m.f12){if(st.pb.length===3){const q=st.pb,c4=(r,g,bb)=>(((r<<1)|(r>>3))<<11)|(((g<<2)|(g>>2))<<5)|((bb<<1)|(bb>>3));tftPut(st,m,c4(q[0]>>4,q[0]&15,q[1]>>4));tftPut(st,m,c4(q[1]&15,q[2]>>4,q[2]&15));st.pb=[]}}
   else if(st.pb.length===2){tftPut(st,m,(st.pb[0]<<8)|st.pb[1]);st.pb=[]}break}
  default:break}}
const PNGT=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const pngCrc=(b,s,e)=>{let c=0xFFFFFFFF;for(let i=s;i<e;i++)c=PNGT[(c^b[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0};
// the framebuffer as a PNG (RGB, stored deflate blocks, no compression: needs no library), returned base64
function tftPng(st,m,bl){const W=m.w,H=m.h,rl=(3*W+1)*H,nb=Math.ceil(rl/65535),zl=2+rl+5*nb+4,tot=8+25+12+zl+12,b=new Uint8Array(tot),dv=new DataView(b.buffer),bgr=st.mad&8,inv=st.inv,k=bl?1:.18;
 b.set([137,80,78,71,13,10,26,10],0);
 dv.setUint32(8,13);b.set([73,72,68,82],12);dv.setUint32(16,W);dv.setUint32(20,H);b[24]=8;b[25]=2;dv.setUint32(29,pngCrc(b,12,29));
 dv.setUint32(33,zl);b.set([73,68,65,84],37);let o=41;b[o++]=0x78;b[o++]=0x01;
 const raw=new Uint8Array(rl);let q=0;
 for(let y=0;y<H;y++){raw[q++]=0;for(let x=0;x<W;x++){const c=st.fb[y*W+x];let r=(c>>11)&31,g=(c>>5)&63,bb=c&31;r=(r<<3)|(r>>2);g=(g<<2)|(g>>4);bb=(bb<<3)|(bb>>2);
  if(bgr){const t=r;r=bb;bb=t}if(inv){r=255-r;g=255-g;bb=255-bb}raw[q++]=r*k;raw[q++]=g*k;raw[q++]=bb*k}}
 let a=1,s2=0;for(let i=0;i<rl;i++){a=(a+raw[i])%65521;s2=(s2+a)%65521}
 for(let i=0;i<rl;i+=65535){const n=Math.min(65535,rl-i);b[o++]=i+n>=rl?1:0;b[o++]=n&255;b[o++]=n>>8;b[o++]=~n&255;b[o++]=(~n>>8)&255;b.set(raw.subarray(i,i+n),o);o+=n}
 dv.setUint32(o,((s2<<16)|a)>>>0);o+=4;dv.setUint32(o,pngCrc(b,37,o));o+=4;
 dv.setUint32(o,0);b.set([73,69,78,68],o+4);dv.setUint32(o+8,pngCrc(b,o+4,o+8));
 let s='';for(let i=0;i<tot;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s)}
let TFTCV;   // does this page have a working 2d canvas? (a test page without one falls back to the PNG picture)
function tftCanvasOk(){if(TFTCV===undefined){try{const c=document.createElement('canvas');TFTCV=!!(c.getContext&&c.getContext('2d'))}catch(e){TFTCV=false}}return TFTCV}
// When may the picture that is shown be replaced by the framebuffer? A real panel scans its RAM about 60 times a second, and a program that erases and redraws an object would look
// torn if every half-finished state were shown: so the new picture is taken at a quiet moment (no pixel traffic for 1 ms of simulated time) or at once when the simulation is paused.
// A long stream (a full-screen fill) never goes quiet: after 6 repaints in a row that had to wait (about 100 ms) the picture is replaced anyway, so progress stays visible.
// The limit counts repaints, not simulated time: repaints and simulated time are not in step, and a limit in simulated time once put a half-drawn frame on the screen.
function tftDue(st,now){const idle=typeof run==='undefined'||!run;return !st.shownK||idle||now-st.tAct>0.001||(st.defer||0)>=6}
const TFT5=Array.from({length:32},(_,i)=>(i<<3)|(i>>2)),TFT6=Array.from({length:64},(_,i)=>(i<<2)|(i>>4));
// framebuffer -> RGBA of the shown picture (BGR order, inversion and a dark backlight applied), one Uint32 per pixel
function tftRgba(st,m,bl){const n=m.w*m.h;if(!st.rgba||st.rgba.length!==n)st.rgba=new Uint32Array(n);const o=st.rgba,fb=st.fb,bgr=st.mad&8,inv=st.inv,k=bl?1:.18;
 for(let i=0;i<n;i++){const c=fb[i];let r=TFT5[(c>>11)&31],g=TFT6[(c>>5)&63],b=TFT5[c&31];if(bgr){const t=r;r=b;b=t}if(inv){r=255-r;g=255-g;b=255-b}if(k!==1){r=r*k|0;g=g*k|0;b=b*k|0}o[i]=0xFF000000|(b<<16)|(g<<8)|r}}
POSTDRAW.push(()=>{if(!tftCanvasOk())return;   // never allowed to throw: a broken canvas must not stop the page from redrawing
 document.querySelectorAll('#cvd canvas[data-tft]').forEach(cv=>{try{const p=part(cv.getAttribute('data-tft')),m=p&&TFTM[p.type],st=p&&devOf(p);if(!m||!st.rgba)return;
  const cx=cv.getContext('2d'),d8=new Uint8ClampedArray(st.rgba.buffer),id=typeof ImageData==='function'?new ImageData(d8,m.w,m.h):cx.createImageData(m.w,m.h);
  if(id){if(id.data&&id.data!==d8)id.data.set(d8);cx.putImageData(id,0,0)}}catch(e){}})});
function tftReg(ty,m){const SW=Math.round(m.w*m.sc),SH=Math.round(m.h*m.sc),BW=Math.max(150,SW+16);
 regSpi(ty,{name:m.name,vmin:2.7,vmax:3.6,attrs:{board:'bare 3.3 V'},group:'SPI devices',
  vminOf:p=>(p.attrs||{}).board==='regulated module'?4.5:2.7,vmaxOf:p=>(p.attrs||{}).board==='regulated module'?5.5:3.6,
  spi:{sck:'SCK',mosi:'MOSI',miso:null,cs:'CS',csActive:0,modes:[0,3],maxHz:()=>m.hz},
  state:()=>{const st={fb:new Uint16Array(m.w*m.h),ver:0,px:0,rst:undefined,dc:undefined,img:null,imgK:'',tDraw:0,tm:0,tSlp:null,tRst:null,tHw:null,busyUntil:null,tAct:-1,tPres:-1,shownK:'',rgba:null};tftReset(st,m,true);
   let r=0x2F6E2B1;for(let i=0;i<st.fb.length;i++){r^=r<<13;r^=r>>>17;r^=r<<5;st.fb[i]=r&0xFFFF}   // the frame memory powers up with random contents (both data sheets): clear the screen before DISPON
   return st},
  recv:(p,st,w,o)=>{const dc=spiLv(p,'DC');if(dc===null){swarn(st,'dc',p.id+' ('+m.name+'): DC is not connected, the controller cannot tell commands from data and ignores everything');return}
   if(st.rst===0)return;if(o.bits%8){swarn(st,'bits',p.id+' ('+m.name+'): frames of '+o.bits+' bits: the controller takes bytes, use DSS = 7 (8-bit frames) or 15 (16-bit frames)');return}
   const now=devNow();st.tAct=now;for(let i=o.bits/8-1;i>=0;i--)tftByte(p,st,m,(w>>(8*i))&255,dc,now)},
  tick:(p,st)=>{const r=spiLv(p,'RST'),dc=spiLv(p,'DC');
   if(st.rst===0&&r===1){const now=devNow();tftReset(st,m,true);st.tSlp=null;st.tRst=null;st.tHw=now;st.busyFrom=now;st.busyUntil=now+0.005;st.busyWhy='releasing RST';spiShow()}st.rst=r;
   if(st.dc!==undefined&&dc!==st.dc&&st.fr&&M&&M.cy<st.fr.end)swarn(st,'dcmid',p.id+' ('+m.name+'): DC changed while a byte was still being clocked out; the controller samples DC at the eighth clock, wait for SSP BSY = 0 before changing DC');
   st.dc=dc},
  ins:(p,a,dis,sel)=>`<span>board</span>${sel('board',['bare 3.3 V','regulated module'])}<span>${m.w} x ${m.h} pixels, SPI mode 0 up to ${m.hz/1e6} MHz. Wire VCC, GND, CS, RST, DC (A0), MOSI (SDA), SCK and LED (backlight, to 3.3 V). Start-up: RST low then high + wait, SWRESET (01) + wait ${m.tRst*1000} ms, SLPOUT (11) + wait 120 ms, COLMOD (3A, the default is 18 bit), MADCTL (36), clear the screen (it powers up with random contents), DISPON (29); then CASET (2A) + RASET (2B) + RAMWR (2C) and 2 bytes per pixel (RGB565) with DC high. Wait for SSP BSY = 0 before changing DC.</span>`,
  svg:(p,pw)=>{const st=devOf(p),pn=['VCC','GND','CS','RST','DC','MOSI','SCK','LED'],lv=spiLv(p,'LED'),bl=lv!==0,live=pw.on&&st.on&&!st.sleep&&st.rst!==0,now=devNow();
   let h=`<rect x="-10" y="-12" width="${BW}" height="${SH+52}" rx="5" fill="#1b1f2a" stroke="#4a5568"/><g${sensDark(pw)}>`+pn.map((s,i)=>svT(i*20,12,s,5)).join('');
   if(live){const k=st.ver+'|'+st.inv+'|'+(st.mad&8)+'|'+bl,cv=tftCanvasOk();
    if(st.shownK!==k){if(tftDue(st,now)){if(cv)tftRgba(st,m,bl);else{st.img=tftPng(st,m,bl)}st.shownK=k;st.tPres=now;st.defer=0}else{st.defer=(st.defer||0)+1;if(!st.tm)st.tm=setTimeout(()=>{st.tm=0;spiShow()},16)}}
    if(cv&&!st.rgba)tftRgba(st,m,bl);
    h+=cv?`<foreignObject x="${(BW-20-SW)/2}" y="24" width="${SW}" height="${SH}" style="pointer-events:none"><canvas data-tft="${p.id}" width="${m.w}" height="${m.h}" style="display:block;width:${SW}px;height:${SH}px;pointer-events:none"></canvas></foreignObject>`
      :`<image x="${(BW-20-SW)/2}" y="24" width="${SW}" height="${SH}" href="data:image/png;base64,${st.img}" preserveAspectRatio="none"/>`}
   else h+=`<rect x="${(BW-20-SW)/2}" y="24" width="${SW}" height="${SH}" fill="${pw.on&&bl?'#d8dde6':'#050505'}" opacity="${pw.on&&bl?.55:1}"/>`;
   return h+svT((BW-20)/2,SH+38,pw.on?(st.rst===0?'in reset':st.sleep?'sleep':st.on?m.w+'x'+m.h+' '+((st.colmod&7)==6?'18':(st.colmod&7)==3&&m.f12?'12':'16')+' bit':'display off'):'no power',6)+svT((BW-20)/2,SH+47,pw.on?'pixels written '+st.px:'',5)+'</g>'},
  box:[-10,-12,BW,SH+52],pins:{VCC:[0,0],GND:[20,0],CS:[40,0],RST:[60,0],DC:[80,0],MOSI:[100,0],SCK:[120,0],LED:[140,0]},cat:m.cat,wk:'board-'+ty})}
tftReg('tft7735',TFTM.tft7735);tftReg('tft9341',TFTM.tft9341);
