// ===== Pin-timing sensors: HC-SR04 ultrasonic, DHT11 / DHT22, PIR (HC-SR501), LDR module, NTC module, and a 5 V supply =====
// They use the I2CD part framework (attributes, inspector, power check, drawing, pin drive) but have no I2C pins, so D[type].i2c is 0 and the bus code ignores them.
// Pin changes are scheduled on the emulator's event queue (sAt) at exact CPU cycles: edge timing is cycle-accurate and nothing is polled ("evt" tells bootFw so).
const usCy=us=>Math.max(1,Math.round(us*1e-6*M.sysclk()));
function sAt(us,f){if(!M)return;M.sched(M.cy+usCy(us),()=>{f();ver++;if(M.setPin)M.setPin();scSample();rdraw()})}
// level of a net as set by the MCU and by other parts, WITHOUT the sensor's own drive (null = floating)
const lvlMcu=node=>{const a=NC,b=NCv;NCv=-1;drvBusy=true;let v;try{v=lvl(node)}finally{drvBusy=false;NC=a;NCv=b}return v};
const swarn=(st,k,msg)=>{const w=st.w||(st.w={});if(!w[k]){w[k]=1;log('⚠ '+msg)}};
const msSince=(st,key)=>(M.cy-st[key])/M.sysclk()*1e3;
function anOf(m){const i=m.lastIndexOf(':'),t=part(m.slice(0,i));if(!t)return null;const pin=m.slice(i+1);if(t.type=='pot'&&pin=='SIG')return t.val??2048;const s=I2CD[t.type];return s&&s.analog?s.analog(t,pin):null}
function regSensor(ty,sp){sp.nobus=1;I2CD[ty]=sp;D[ty]={t:sp.wk,i2c:0,lblb:1,pins:sp.pins,box:sp.box};CAT.push([ty,sp.cat,sp.group||'Sensors']);DEVDRAW[ty]=t=>sp.svg(t,devPower(t));if(sp.tick)DEVT[ty]=(p,st,t)=>sp.tick(p,st,t);DEVPOS[ty]=sp.pos||[420,140]}
const sensDark=pw=>pw.on?'':' opacity=".55"';

// ---------- HC-SR04: TRIG >= 10 us -> ~300 us later ECHO goes high for 2 x distance / 343 m/s (58.3 us per cm); no object (> 4 m): ECHO high for ~38 ms
regSensor('hcsr04',{name:'HC-SR04 ultrasonic',vmin:4.5,vmax:5.5,evt:1,attrs:{distance:'100',model:'HC-SR04'},
 vminOf:p=>(p.attrs||{}).model=='HC-SR04P'?3.0:4.5,
 state:()=>({tr:0,trAt:0,busy:false,echo:0}),
 tick(p,st,t){const pw=devPower(p);if(!pw.on||!M){st.tr=0;return}
  const v=lvl(p.id+':TRIG')===1?1:0;
  if(v&&!st.tr){st.tr=1;st.trAt=M.cy}
  else if(!v&&st.tr){st.tr=0;const w=msSince(st,'trAt')*1e3;
   if(w<9){swarn(st,'short',p.id+' (HC-SR04): the TRIG pulse is only '+w.toFixed(1)+' us long; the datasheet needs at least 10 us, a real sensor may ignore it');return}
   if(st.busy){swarn(st,'busy',p.id+' (HC-SR04): TRIG while the previous measurement is still running is ignored; wait for ECHO to fall (60 ms between measurements is recommended)');return}
   const d=sv(p,'distance',100),us=(d>=400||d<=0)?38000:Math.max(d,2)*58.31;
   st.busy=true;sAt(300,()=>{st.echo=1});sAt(300+us,()=>{st.echo=0;st.busy=false})}},
 drive:(p,st,pin)=>pin=='ECHO'&&devPower(p).on?(st.echo?1:0):null,
 ins:(p,a,dis,sel)=>numIn(p,'distance','distance',2,450,1,100,'cm')+`<span>model</span>${sel('model',['HC-SR04','HC-SR04P'])}<span>HC-SR04 needs 4.5-5.5 V (and its ECHO output is 5 V: a divider is needed on pins that are not 5 V tolerant); HC-SR04P works from 3 V. TRIG needs a pulse of at least 10 us; ECHO is high for 58.3 us per cm. Beyond 400 cm there is no echo and ECHO stays high for about 38 ms.</span>`,
 svg:(p,pw)=>{const st=devOf(p),a=st.echo?1:.18;return svPcb(p.id,-10,-12,180,100,'#2f6fb5','#1d4a82')+svHole(-2,80)+svHole(162,80)
  +[30,130].map(x=>`<circle cx="${x}" cy="50" r="30" fill="#c9ced6" stroke="#5a6068" stroke-width="2"/><circle cx="${x}" cy="50" r="24" fill="#2a2d33" stroke="#8a919b"/><circle cx="${x}" cy="50" r="16" fill="#3b3f47"/><circle cx="${x}" cy="50" r="8" fill="#23262b"/>`).join('')
  +`<rect x="64" y="48" width="32" height="14" rx="7" fill="#aeb4bd" stroke="#6e7782"/><text x="80" y="75" fill="#d5e6fa" font-size="7" text-anchor="middle" font-family="monospace">HC-SR04</text>`
  +`<g fill="none" stroke="#7fe6ff" stroke-width="2" opacity="${a}"><path d="M-6 38a14 14 0 010 24"/><path d="M-12 32a22 22 0 010 36"/></g><g${sensDark(pw)}><text x="50" y="14" fill="#e8f1fb" font-size="6.5" text-anchor="middle" font-family="monospace">Vcc</text><text x="70" y="14" fill="#e8f1fb" font-size="6.5" text-anchor="middle" font-family="monospace">Trig</text><text x="90" y="14" fill="#e8f1fb" font-size="6.5" text-anchor="middle" font-family="monospace">Echo</text><text x="110" y="14" fill="#e8f1fb" font-size="6.5" text-anchor="middle" font-family="monospace">Gnd</text></g>`},
 box:[-10,-12,180,100],pins:{VCC:[50,0],TRIG:[70,0],ECHO:[90,0],GND:[110,0]},cat:'HC-SR04 ultrasonic distance',wk:'wokwi-hc-sr04'});

// ---------- DHT11 / DHT22: MCU pulls the line low (>= 18 ms for DHT11, >= 1 ms for DHT22), releases; 30 us later the sensor answers 80 us low + 80 us high, then 40 bits
// (50 us low, then 26 us high = 0 or 70 us high = 1) and a final 50 us low. The sensor only ever pulls the line low; the high levels come from the pull-up.
const dhtBytes=(ty,p)=>{const T=sv(p,'temperature',24),H=sv(p,'humidity',50);let b;
 if(ty=='dht11')b=[clamp(Math.round(H),0,100),0,clamp(Math.round(T),0,50),0];
 else{const h=clamp(Math.round(H*10),0,1000),t=Math.round(Math.abs(clamp(T,-40,80))*10);b=[h>>8,h&255,(t>>8)|(T<0?0x80:0),t&255]}
 b.push((b[0]+b[1]+b[2]+b[3])&255);return b};
function dhtFrame(bytes){const ev=[[30,0],[110,1],[190,0]];let s=190;
 for(let i=0;i<40;i++){const bit=(bytes[i>>3]>>(7-(i&7)))&1;ev.push([s+50,1]);s+=50+(bit?70:26);if(i<39)ev.push([s,0])}
 ev.push([s,0]);ev.push([s+50,1]);return ev}
function dhtSensor(ty,o){return {name:o.name,vmin:o.vmin,vmax:o.vmax,evt:1,attrs:{temperature:o.t0,humidity:o.h0,pullup:'on'},
 state:()=>({lo:0,mlow:0,lowAt:0,busy:false,pAt:null}),
 tick(p,st,t){const pw=devPower(p);if(!pw.on||!M){st.pAt=null;st.mlow=0;st.lo=0;return}
  if(st.pAt==null)st.pAt=t;
  const low=lvlMcu(p.id+':SDA')===0;
  if(low&&!st.mlow){st.mlow=1;st.lowAt=M.cy}
  else if(!low&&st.mlow){st.mlow=0;if(st.busy)return;const ms=msSince(st,'lowAt');
   if(t-st.pAt<1){swarn(st,'pow',p.id+' ('+o.name+'): the sensor ignores requests during the first second after power-up: wait at least 1 s before the first read');return}
   if(ms<o.minLow){swarn(st,'start',p.id+' ('+o.name+'): the start signal was only '+ms.toFixed(1)+' ms low; the sensor needs at least '+o.minLow+' ms, so it does not answer');return}
   st.busy=true;const fr=dhtFrame(dhtBytes(ty,p));
   fr.forEach(([us,lv],i)=>sAt(us,()=>{st.lo=lv===0?1:0;if(i==fr.length-1)st.busy=false}))}},
 drive:(p,st,pin)=>{if(pin!='SDA'||!devPower(p).on)return null;if(st.lo)return 0;return(p.attrs||{}).pullup=='off'?null:1},
 ins:(p,a,dis,sel)=>numIn(p,'temperature','temperature',o.tmin,o.tmax,o.tstep,o.t0,'°C')+numIn(p,'humidity','humidity',o.hmin,o.hmax,o.hstep,o.h0,'%')+`<span>on-board pull-up</span>${sel('pullup',['on','off'])}<span>${o.info}</span>`,
 svg:(p,pw)=>{const bl=ty=='dht11';return `<rect x="-14" y="-12" width="88" height="112" rx="6" fill="${bl?'#2c80c8':'#e9e9ea'}" stroke="#0007" stroke-width="1.5"/><rect x="-14" y="-12" width="88" height="112" rx="6" fill="url(#sh${p.id})" opacity=".0"/>`
  +Array.from({length:7},(_,i)=>`<rect x="-4" y="${24+i*8}" width="68" height="3.6" rx="1.8" fill="${bl?'#17517f':'#b7b8ba'}"/>`).join('')
  +`<text x="30" y="92" fill="${bl?'#e6f2fb':'#55575c'}" font-size="9" text-anchor="middle" font-family="monospace" font-weight="700">${ty.toUpperCase()}</text><g${sensDark(pw)}>`
  +['VCC','SDA','NC','GND'].map((n,i)=>`<text x="${i*20}" y="14" fill="${bl?'#e6f2fb':'#55575c'}" font-size="5.5" text-anchor="middle" font-family="monospace">${n=='SDA'?'DATA':n}</text>`).join('')+'</g>'},
 box:[-14,-12,88,112],pins:{VCC:[0,0],SDA:[20,0],NC:[40,0],GND:[60,0]},cat:o.cat,wk:o.wk}}
regSensor('dht11',dhtSensor('dht11',{name:'DHT11',vmin:3.0,vmax:5.5,t0:'24',h0:'50',tmin:0,tmax:50,tstep:1,hmin:20,hmax:90,hstep:1,minLow:15,cat:'DHT11 temperature + humidity',wk:'board-dht11',
 info:'One wire. The MCU pulls DATA low for at least 18 ms, releases it, and the sensor answers with 40 bits: humidity and temperature (integers), checksum. Needs a pull-up (10 k on the module). 1 s after power-up, 1 s between reads.'}));
regSensor('dht22',dhtSensor('dht22',{name:'DHT22',vmin:3.3,vmax:6.0,t0:'24.0',h0:'50.0',tmin:-40,tmax:80,tstep:.1,hmin:0,hmax:100,hstep:.1,minLow:.8,cat:'DHT22 temperature + humidity',wk:'wokwi-dht22',
 info:'One wire, like the DHT11 but with 0.1 resolution (16-bit values, sign bit on the temperature) and a start signal of at least 1 ms. 1 s after power-up, 2 s between reads.'}));

// ---------- PIR (HC-SR501): OUT goes high when motion is seen and stays high for the hold time; re-triggers extend it; after it falls the sensor is blind for 2.5 s
regSensor('pir',{name:'PIR motion sensor (HC-SR501)',vmin:4.5,vmax:20,evt:1,attrs:{hold:'3',warmup:'5'},
 state:()=>({out:0,tok:0,pAt:null,block:0}),
 tick(p,st,t){const pw=devPower(p);if(!pw.on){st.pAt=null;st.out=0;st.tok++;return}if(st.pAt==null)st.pAt=t},
 act(p,st,a){if(a!='motion')return;const pw=devPower(p);if(!M||!pw.on){log('PIR: run the simulation and power the sensor (VCC 5 V + GND) first');return}
  const t=simNow(),warm=sv(p,'warmup',5);
  if(t-st.pAt<warm){log('PIR is still warming up ('+(warm-(t-st.pAt)).toFixed(1)+' s left): real sensors need 30-60 s after power-up and give random pulses meanwhile');return}
  if(!st.out&&t<st.block)return;
  st.out=1;const tok=++st.tok;ver++;M.setPin&&M.setPin();rdraw();
  sAt(sv(p,'hold',3)*1e6,()=>{if(st.tok===tok){st.out=0;st.block=simNow()+2.5}})},
 drive:(p,st,pin)=>pin=='OUT'&&devPower(p).on?(st.out?1:0):null,
 ins:p=>`<button data-sact="motion" class="tb" style="padding:4px 10px">Trigger motion</button>`+numIn(p,'hold','hold time',1,300,1,3,'s')+numIn(p,'warmup','warm-up',0,60,1,5,'s')+`<span>Needs 4.5-20 V (5 V on a Blue Pill); OUT is 3.3 V. Press the button while the simulation runs. Real parts need 30-60 s to warm up; the default here is 5 s.</span>`,
 svg:(p,pw)=>{const st=devOf(p);return svPcb(p.id,-30,-12,100,124,'#2a8a4d','#1c6236')+svHole(-20,104)+svHole(60,104)
  +`<circle cx="20" cy="62" r="34" fill="#f3f3ee" stroke="#9a9a92" stroke-width="2"/><circle cx="20" cy="62" r="26" fill="none" stroke="#cfcfc6"/><path d="M-6 62h52M20 36v52" stroke="#d5d5cc"/>`
  +`<circle cx="20" cy="62" r="6" fill="${st.out?'#ff5a4a':'#e4e4dc'}"/><g${sensDark(pw)}><text x="0" y="12" fill="#e9fff0" font-size="6" text-anchor="middle" font-family="monospace">VCC</text><text x="20" y="12" fill="#e9fff0" font-size="6" text-anchor="middle" font-family="monospace">OUT</text><text x="40" y="12" fill="#e9fff0" font-size="6" text-anchor="middle" font-family="monospace">GND</text></g>`},
 box:[-30,-12,100,124],pins:{VCC:[0,0],OUT:[20,0],GND:[40,0]},cat:'PIR motion sensor (HC-SR501)',wk:'wokwi-pir-motion-sensor'});

// ---------- LDR module: AO = VCC x 10k / (10k + R_ldr), R_ldr = 10k x (10 / lux)^0.7 (bright = high); DO is low above the threshold (LM393 comparator)
const ldrR=lux=>10000*Math.pow(10/Math.max(lux,0.1),0.7);
regSensor('ldr',{name:'LDR light sensor module',vmin:3.0,vmax:5.5,evt:1,attrs:{lux:'500',threshold:'200'},
 analog(p,pin){if(pin!='AO')return null;const pw=devPower(p);if(!pw.on)return null;const v=pw.v*10000/(10000+ldrR(sv(p,'lux',500)));return clamp(Math.round(v/3.3*4095),0,4095)},
 drive:(p,st,pin)=>pin=='DO'&&devPower(p).on?(sv(p,'lux',500)>sv(p,'threshold',200)?0:1):null,
 ins:p=>numIn(p,'lux','light',0.1,100000,1,500,'lux')+numIn(p,'threshold','DO threshold',1,100000,1,200,'lux')+`<span>AO = VCC x 10k / (10k + R_LDR) with R_LDR = 10k x (10 / lux)^0.7: brighter gives a higher voltage. DO is low when the light is above the threshold, high when it is darker.</span>`,
 svg:(p,pw)=>svPcb(p.id,-14,-12,88,100,'#2a63b8','#1c4482')+svHole(-6,80)+svHole(66,80)
  +`<circle cx="30" cy="40" r="17" fill="#c98a3a" stroke="#6b4a1a" stroke-width="1.5"/><path d="M18 30c8 0 8 7 16 7s8-7 12-7M16 38c8 0 8 7 16 7s8-7 14-7M18 46c8 0 8 7 16 7s6-5 10-5" fill="none" stroke="#4a2f0c" stroke-width="2"/>`
  +`<circle cx="52" cy="72" r="6" fill="#1d59c7" stroke="#0d2c63"/><text x="30" y="82" fill="#e3edfb" font-size="6" text-anchor="middle" font-family="monospace">LDR</text><g${sensDark(pw)}>`+['VCC','GND','DO','AO'].map((n,i)=>`<text x="${i*20}" y="14" fill="#e3edfb" font-size="5.5" text-anchor="middle" font-family="monospace">${n}</text>`).join('')+'</g>',
 box:[-14,-12,88,100],pins:{VCC:[0,0],GND:[20,0],DO:[40,0],AO:[60,0]},cat:'LDR light sensor (analog + digital)',wk:'wokwi-photoresistor-sensor'});

// ---------- NTC module (10 k, B = 3950): OUT = VCC x R_ntc / (R_ntc + 10k), the same divider as the Wokwi / Arduino example (25 C = half of VCC)
const ntcR=T=>10000*Math.exp(3950*(1/(T+273.15)-1/298.15));
regSensor('ntc',{name:'NTC temperature module',vmin:3.0,vmax:5.5,evt:1,attrs:{temperature:'24'},
 analog(p,pin){if(pin!='OUT')return null;const pw=devPower(p);if(!pw.on)return null;const R=ntcR(sv(p,'temperature',24)),v=pw.v*R/(R+10000);return clamp(Math.round(v/3.3*4095),0,4095)},
 ins:p=>numIn(p,'temperature','temperature',-40,125,.5,24,'°C')+`<span>10 k NTC, B = 3950: T = 1 / (ln(R / 10k) / 3950 + 1 / 298.15) - 273.15 with R = 10k x ADC / (full scale - ADC). 25 °C reads half of full scale.</span>`,
 svg:(p,pw)=>svPcb(p.id,-14,-12,68,82,'#2a63b8','#1c4482')+svHole(-6,62)+svHole(46,62)
  +`<ellipse cx="20" cy="33" rx="11" ry="13" fill="#1a1a1c" stroke="#555"/><path d="M14 44v10M26 44v10" stroke="#bbb" stroke-width="1.6"/><text x="20" y="64" fill="#e3edfb" font-size="6" text-anchor="middle" font-family="monospace">NTC 10k</text><g${sensDark(pw)}>`+['GND','VCC','OUT'].map((n,i)=>`<text x="${i*20}" y="14" fill="#e3edfb" font-size="5.5" text-anchor="middle" font-family="monospace">${n}</text>`).join('')+'</g>',
 box:[-14,-12,68,82],pins:{GND:[0,0],VCC:[20,0],OUT:[40,0]},cat:'NTC temperature sensor (analog)',wk:'wokwi-ntc-temperature-sensor'});

// ---------- 5 V supply: the Blue Pill has a 5V pin, the LPC1768 board only 3V3, so 5 V parts (HC-SR04, PIR) need this
regSensor('psu5',{name:'5 V supply',vmin:0,vmax:99,group:'Power',attrs:{},pos:[460,420],
 svg:p=>`<rect x="-14" y="-12" width="48" height="66" rx="5" fill="#2b2f36" stroke="#555"/><rect x="-6" y="10" width="32" height="26" rx="3" fill="#d94a3a"/><text x="10" y="28" fill="#fff" font-size="12" text-anchor="middle" font-family="monospace" font-weight="700">5V</text><text x="0" y="48" fill="#cfd6df" font-size="6" text-anchor="middle" font-family="monospace">5V</text><text x="20" y="48" fill="#cfd6df" font-size="6" text-anchor="middle" font-family="monospace">GND</text>`,
 box:[-14,-12,48,66],pins:{'5V':[0,0],GND:[20,0]},cat:'5 V supply (for 5 V parts)',wk:'board-psu5'});
