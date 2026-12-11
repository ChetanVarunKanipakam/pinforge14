// ---------- board: PinForge LPC1768 development board (NXP LPC1768FBD100, two 2 x 19 headers, layout from board-lpc1768-art.js)
BOARDS.lpc1768=(()=>{
 // function 1 | 2 | 3 of each header pin (PINSEL = 01 / 10 / 11), from the LPC176x pin tables. Only GPIO, UART TXD/RXD and EINT0-3 are simulated; the rest is informational.
 const ALT={};'P0.0:RD1|TXD3|SDA1;P0.1:TD1|RXD3|SCL1;P0.2:TXD0|AD0.7|;P0.3:RXD0|AD0.6|;P0.4:I2SRX_CLK|RD2|CAP2.0;P0.5:I2SRX_WS|TD2|CAP2.1;P0.6:I2SRX_SDA|SSEL1|MAT2.0;P0.7:I2STX_CLK|SCK1|MAT2.1;P0.8:I2STX_WS|MISO1|MAT2.2;P0.9:I2STX_SDA|MOSI1|MAT2.3;P0.10:TXD2|SDA2|MAT3.0;P0.11:RXD2|SCL2|MAT3.1;P0.15:TXD1|SCK0|SCK;P0.16:RXD1|SSEL0|SSEL;P0.17:CTS1|MISO0|MISO;P0.18:DCD1|MOSI0|MOSI;P0.19:DSR1||SDA1;P0.20:DTR1||SCL1;P0.21:RI1||RD1;P0.22:RTS1||TD1;P0.23:AD0.0|I2SRX_CLK|CAP3.0;P0.24:AD0.1|I2SRX_WS|CAP3.1;P0.25:AD0.2|I2SRX_SDA|TXD3;P0.26:AD0.3|AOUT|RXD3;P0.27:SDA0|USB_SDA|;P0.28:SCL0|USB_SCL|;P0.29:USB_D+||;P0.30:USB_D-||;P1.0:ENET_TXD0||;P1.1:ENET_TXD1||;P1.4:ENET_TX_EN||;P1.8:ENET_CRS||;P1.9:ENET_RXD0||;P1.10:ENET_RXD1||;P1.14:ENET_RX_ER||;P1.15:ENET_REF_CLK||;P1.16:ENET_MDC||;P1.17:ENET_MDIO||;P1.18:USB_UP_LED|PWM1.1|CAP1.0;P1.19:MCOA0|USB_PPWR|CAP1.1;P1.20:MCFB0|PWM1.2|SCK0;P1.21:MCABORT|PWM1.3|SSEL0;P1.22:MCOB0|USB_PWRD|MAT1.0;P1.23:MCFB1|PWM1.4|MISO0;P1.24:MCFB2|PWM1.5|MOSI0;P1.25:MCOA1||MAT1.1;P1.26:MCOB1|PWM1.6|CAP0.0;P1.27:CLKOUT|USB_OVRCR|CAP0.1;P1.28:MCOA2|PCAP1.0|MAT0.0;P1.29:MCOB2|PCAP1.1|MAT0.1;P1.30:VBUS||AD0.4;P1.31:|SCK1|AD0.5;P2.0:PWM1.1|TXD1|;P2.1:PWM1.2|RXD1|;P2.2:PWM1.3|CTS1|;P2.3:PWM1.4|DCD1|;P2.4:PWM1.5|DSR1|;P2.5:PWM1.6|DTR1|;P2.6:PCAP1.0|RI1|;P2.7:RD2|RTS1|;P2.8:TD2|TXD2|;P2.9:USB_CONNECT|RXD2|;P2.10:EINT0|NMI|;P2.11:EINT1|I2STX_CLK|;P2.12:EINT2|I2STX_WS|;P2.13:EINT3|I2STX_SDA|;P3.25:|MAT0.0|PWM1.2;P3.26:STCLK|MAT0.1|PWM1.3;P4.28:RX_MCLK|MAT2.0|TXD3;P4.29:TX_MCLK|MAT2.1|RXD3'.split(';').forEach(s=>{const[k,v]=s.split(':');ALT[k]=v.split('|')});
 const R=LPC_ROWS,P=20,X0=60;
 const p=makePins([{ls:R.T1,x:X0,y:60,dx:P,d:[0,-1]},{ls:R.T2,x:X0,y:80,dx:P,d:[0,1]},{ls:R.B1,x:X0,y:280,dx:P,d:[0,-1]},{ls:R.B2,x:X0,y:300,dx:P,d:[0,1]}],
  l=>ALT[l]?l+' · GPIO'+ALT[l].filter(Boolean).map(a=>' / '+a).join(''):l=='3V3'||l=='GND'?l+' (power)':null);
 return{id:'lpc1768',name:'PinForge LPC1768 board',...p,svg:()=>'',bg:LPC_BG,vb:'0 0 760 600',
  ports:5,npins:32,gpio:/^P[0-4]\.\d+$/,pn:(p,i)=>'P'+p+'.'+i,parse:l=>{const m=/^P([0-4])\.(\d+)$/.exec(l);return m?[+m[1],+m[2]]:null},
  utx:['P0.2','P0.15','P0.10','P0.0'],create:h=>new LPC1768(h),target:'lpc1768',flashBase:0,flashSize:0x80000,
  vecOk:(sp,rv)=>sp>=0x10000000&&sp<=0x10008000&&rv<0x80000,
  patchLoad:im=>{let s=0;for(let i=0;i<7;i++)s=(s+(im[4*i]|im[4*i+1]<<8|im[4*i+2]<<16|im[4*i+3]<<24))>>>0;const c=(0x100000000-s)>>>0;
   if(!(im[28]==(c&255)&&im[29]==(c>>8&255)&&im[30]==(c>>16&255)&&im[31]==(c>>>24))){im[28]=c&255;im[29]=c>>8&255;im[30]=c>>16&255;im[31]=c>>>24;return true}return false},
  status:'LPC1768 · 12 MHz crystal · 4 MHz IRC at reset',serialName:'UART0',diagType:'board-lpc1768',noParts:new Set([]),noI2C:false,i2c0:0,
  noSPI:false,spiPins:k=>{const O=[{sck:[['P0.15',0,15,2],['P1.20',1,20,3]],ssel:[['P0.16',0,16,2],['P1.21',1,21,3]],miso:[['P0.17',0,17,2],['P1.23',1,23,3]],mosi:[['P0.18',0,18,2],['P1.24',1,24,3]]},
   {sck:[['P0.7',0,7,2],['P1.31',1,31,2]],ssel:[['P0.6',0,6,2]],miso:[['P0.8',0,8,2]],mosi:[['P0.9',0,9,2]]}][k],o={};
   for(const s in O)o[s]=(O[s].find(([n,p,i,f])=>M&&M.pinFn(p,i)===f)||O[s][0])[0];return o},
  i2cPins:k=>k==0?['P0.28','P0.27']:k==1?((M&&M.pinFn(0,19)==3&&M.pinFn(0,20)==3)?['P0.20','P0.19']:['P0.1','P0.0']):['P0.11','P0.10'],adcPin:ch=>['P0.23','P0.24','P0.25','P0.26','P1.30','P1.31','P0.3','P0.2'][ch]||null,
  addPos:(ty,n)=>({lcd:[100,520],seg7:[300,370],seg4:[420,520],kp:[560,560],buzz:[470,430],rgb:[470,450],sw:[470,430],bar:[100,370]})[ty]||[60+(n%5)*110,370+(n%2)*70]}})();
useBoard(BOARDS.bluepill);   // the page starts on the Blue Pill; model.js needs BID / BN at load time
