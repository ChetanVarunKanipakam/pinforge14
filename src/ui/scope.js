// ===== Oscilloscopes: a digital storage oscilloscope (DSO, 4 channels, measurements, cursors) and an analog-style CRO (2 channels, phosphor, X-Y) =====
// One engine, two front panels. Each channel probes a net; its voltage is recorded as a step series at the exact simulated time of every GPIO / device event
// (scSample, called wherever the logic analyzer is sampled and from the sensors' event queue). PWM, UART and I2C pins reuse the logic analyzer's synthesized
// waveforms (LA). Rendering draws min / max per pixel column, so a 12 us pulse is visible at 1 ms/div. Trigger: edge, level, auto / normal / single.
const SC_COL=['#ffd84a','#4de1ff','#ff6bd6','#7dff7a'],SC_TD=[1e-6,2e-6,5e-6,1e-5,2e-5,5e-5,1e-4,2e-4,5e-4,1e-3,2e-3,5e-3,1e-2,2e-2,5e-2,.1,.2,.5,1,2],SC_VD=[.01,.02,.05,.1,.2,.5,1,2,5,10];
let SC={},SCALIAS={},SCC={},SCS={},scLast=0;
const scParts=()=>parts.filter(p=>p.type=='dso'||p.type=='cro'),scN=p=>p.type=='dso'?4:2;
const scWired=(p,k)=>wires.some(w=>w[0]==p.id+':CH'+(k+1)||w[1]==p.id+':CH'+(k+1));
const scKey=(p,k)=>p.id+':CH'+(k+1);
const scFmtT=s=>{const a=Math.abs(s);return a>=1?+s.toFixed(3)+' s':a>=1e-3?+(s*1e3).toFixed(3)+' ms':a>=1e-6?+(s*1e6).toFixed(3)+' µs':+(s*1e9).toFixed(1)+' ns'};
const scFmtV=v=>{const a=Math.abs(v);return a>=1?+v.toFixed(2)+' V':+(v*1e3).toFixed(0)+' mV'};
const scFmtF=f=>f>=1e6?+(f/1e6).toFixed(3)+' MHz':f>=1e3?+(f/1e3).toFixed(3)+' kHz':+f.toFixed(2)+' Hz';
// ---- voltage of a probed net: 0 when pulled low, the rail / driver supply when high, a count-based voltage for analog sources, null when floating
function scDriverV(f,r,nd){for(const q of parts){const d=I2CD[q.type];if(!d||!d.drive||!D[q.type])continue;for(const pin of Object.keys(D[q.type].pins)){if(f(q.id+':'+pin)!==r)continue;if(d.drive(q,devOf(q),pin,simNow())===1){const pw=devPower(q);return pw.v||3.3}}}return 0}
function scVolt(f,key,nd){const r=f(key),o=sense(f,key);
 if(o.lo)return 0;if(o.an!=null)return o.an/4095*3.3;
 if(o.hi){const v=railV(f,key);return v>0?v:(scDriverV(f,r,nd)||3.3)}
 for(const m of nd){if(f(m)!=r||!m.startsWith(BID+':'))continue;const q=S[base(m.slice(BID.length+1))];if(q&&q.m=='INPUT_PULLUP')return 3.3;if(q&&q.pd)return 0}
 return NaN}
function scRec(key,t,v){const s=SC[key]||(SC[key]={t:[],v:[]}),n=s.t.length;if(n){const a=s.v[n-1];if((Number.isNaN(a)&&Number.isNaN(v))||Math.abs(a-v)<5e-4)return;if(t<s.t[n-1])t=s.t[n-1]}
 s.t.push(t);s.v.push(v);if(s.t.length>120000){s.t.splice(0,40000);s.v.splice(0,40000)}}
// a probe on a pin whose waveform the UI synthesizes (PWM, UART TX, I2C) reads the logic analyzer's series: which pin that is can only be known once the peripheral is active
function scAlias(p,k){const f=netf(true),r=f(scKey(p,k));for(const m of nodes()){if(f(m)!=r||!m.startsWith(BID+':'))continue;const l=base(m.slice(BID.length+1));if(PWMON[l]||UARTON[l]||I2CON[l]||SPION[l])return l}return null}
function scSample(){const ps=scParts();if(!ps.length||(!run&&!M))return;const t=simNow(),f=netf(),nd=nodes();
 for(const p of ps)for(let k=0;k<scN(p);k++){if(!scWired(p,k))continue;const key=scKey(p,k),alias=scAlias(p,k);
  if(alias){SCALIAS[key]=alias;continue}SCALIAS[key]=null;
  if(!netHasGnd(f,p.id+':GND')){scRec(key,t,NaN);continue}
  scRec(key,t,scVolt(f,key,nd))}}
function scSer(p,k){const key=scKey(p,k);let a=SCALIAS[key];if(!a&&scWired(p,k)){a=scAlias(p,k);if(a)SCALIAS[key]=a}
 if(a){const la=LA[a]||[],c=SCC[key];if(c&&c.n===la.length&&c.a===a)return c;const hi=3.3,t=[],v=[];
  const idle=UTX.includes(a)||I2CON[a];   // UART TX and I2C lines idle high: the analyzer's initial "floating" marker is the idle level
  if(idle&&la.length&&la[0][1]===0){t.push(la[0][0]-1);v.push(hi)}
  for(const e of la){t.push(e[0]);v.push(e[1]===1?hi:e[1]===0?0:idle?hi:NaN)}return SCC[key]={n:la.length,a,t,v}}
 return SC[key]||(SC[key]={t:[],v:[]})}
const scIdx=(T,t)=>{let lo=0,hi=T.length-1,r=-1;while(lo<=hi){const m=(lo+hi)>>1;if(T[m]<=t){r=m;lo=m+1}else hi=m-1}return r};
// piecewise-constant segments [ta, tb, v] of a series inside a window
function scSegs(s,t0,t1){const T=s.t,V=s.v,o=[];if(!T.length)return o;const i=scIdx(T,t0);let tc=t0,vc=i<0?V[0]:V[i];
 for(let j=i+1;j<T.length&&T[j]<t1;j++){if(T[j]>tc)o.push([tc,T[j],vc]);tc=T[j];vc=V[j]}if(t1>tc)o.push([tc,t1,vc]);return o}
// measurements over a window
function scMeasure(p,k,win){const segs=scSegs(scSer(p,k),win.t0,win.t1).filter(s=>!Number.isNaN(s[2]));if(!segs.length)return null;
 let vmax=-1e9,vmin=1e9,sum=0,sq=0,dur=0;for(const[a,b,v]of segs){vmax=Math.max(vmax,v);vmin=Math.min(vmin,v);sum+=v*(b-a);sq+=v*v*(b-a);dur+=b-a}
 const m={vmax,vmin,vpp:vmax-vmin,vavg:sum/dur,vrms:Math.sqrt(sq/dur),freq:null,period:null,duty:null},mid=(vmax+vmin)/2;
 if(m.vpp>0.02){const rise=[];for(let i=1;i<segs.length;i++)if(segs[i-1][2]<mid&&segs[i][2]>=mid)rise.push(segs[i][0]);
  if(rise.length>=2){m.period=(rise[rise.length-1]-rise[0])/(rise.length-1);m.freq=1/m.period;let hi=0;for(const[a,b,v]of segs){const lo=Math.max(a,rise[0]),up=Math.min(b,rise[rise.length-1]);if(up>lo&&v>=mid)hi+=up-lo}m.duty=hi/(rise[rise.length-1]-rise[0])*100}}
 return m}
// pulse edges of a channel (for tests and cursors): [[t, v], ...]
const scEdges=(p,k)=>{const s=scSer(p,k);return s.t.map((t,i)=>[t,s.v[i]])};
// ---- trigger / frame
function scState(p){return SCS[p.id]||(SCS[p.id]={hold:false,win:null,trig:false})}
function scFrame(p){const st=scState(p);if(st.hold&&st.win)return st.win;
 const tdiv=sv(p,'tdiv',1e-3),W=10*tdiv,now=simNow(),k=Math.max(0,Math.min(scN(p)-1,sv(p,'tsrc',1)-1)),a=p.attrs||{},mode=a.tmode||'auto',s=scSer(p,k),lev=sv(p,'tlev',1.5),rise=(a.tslope||'rise')!='fall',off=.5*W+sv(p,'hpos',0)*tdiv;
 // Like a real scope: edges that cross the level trigger a sweep, then a hold-off of one sweep length ignores further edges; the newest complete sweep is shown.
 let ttr=null;
 if(s.t.length&&scWired(p,k)){const tmin=Math.max(st.armT||0,now-Math.max(40*W+1,3));let last=-1e9;
  for(let i=Math.max(1,scIdx(s.t,tmin)+1);i<s.t.length;i++){const t=s.t[i];if(t<tmin)continue;const x=s.v[i-1],y=s.v[i];
   if(Number.isNaN(x)||Number.isNaN(y)||!(rise?(x<lev&&y>=lev):(x>=lev&&y<lev)))continue;
   if(t<last+W)continue;last=t;if(t-off+W>now)break;ttr=t}}
 if(ttr!=null){st.win={t0:ttr-off,t1:ttr-off+W,ttr};st.trig=true;if(mode=='single'){st.hold=true;st.armT=0}}
 else{st.trig=false;if(mode=='auto'||!st.win)st.win={t0:now-W,t1:now,ttr:null}}
 return st.win}
// ---- autoset: vertical scale and position per active channel, time base for ~3 periods of the first active channel
function scAutoset(p){const n=scN(p),act=[];for(let k=0;k<n;k++)if(scWired(p,k)&&(p.attrs['e'+(k+1)]!='0'))act.push(k);if(!act.length)return;
 const now=simNow(),w={t0:Math.max(0,now-.3),t1:now},A=p.attrs;let per=null;
 act.forEach((k,i)=>{const m=scMeasure(p,k,w),band=8/act.length,vpp=m?Math.max(m.vpp,0.05):3.3;let vd=SC_VD[SC_VD.length-1];for(const c of SC_VD)if(vpp<=c*band*.8){vd=c;break}
  A['v'+(k+1)]=String(vd);A['p'+(k+1)]=String(+(4-band*(i+.5)-(m?m.vmin/vd:0)).toFixed(2));if(per==null&&m&&m.period)per=m.period});
 if(per){let td=SC_TD[SC_TD.length-1];for(const c of SC_TD)if(c*10>=per*3){td=c;break}A.tdiv=String(td)}
 const k0=act[0],m0=scMeasure(p,k0,w);A.tsrc=String(k0+1);if(m0){A.tlev=String(+((m0.vmax+m0.vmin)/2).toFixed(2));A.tslope='rise'}A.tmode='auto';scState(p).hold=false}
// ---- drawing (x = a CanvasRenderingContext2D, or anything that has the same calls)
function scRender(x,W,H,p){const cro=p.type=='cro',n=scN(p),a=p.attrs||{},fr=scFrame(p),tdiv=sv(p,'tdiv',1e-3),Wt=10*tdiv,t0=fr.t0,st=scState(p);
 const meas=!cro&&a.meas!='0',side=meas&&W>600?176:0,pad=cro?20:8,sw=W-2*pad-side,nAct=(()=>{let c=0;for(let k=0;k<n;k++)if(scWired(p,k)&&a['e'+(k+1)]!='0')c++;return c})(),cols=cro?2:Math.max(1,Math.min(nAct,Math.floor(sw/112))),lrows=Math.ceil(Math.max(1,nAct)/cols),curOn=!cro&&a.cur=='1',lines=cro?2:1+lrows+(curOn?1:0),below=16+14*(lines-1)+6,sh=Math.min(H-pad-below,sw*.8),L=pad,T=pad,dw=sw/10,dh=sh/8,cy=T+sh/2;
 x.fillStyle=cro?'#1b1f17':'#0b0e13';x.fillRect(0,0,W,H);
 if(cro){x.fillStyle='#0a0d08';x.fillRect(L-10,T-10,sw+20,sh+20)}
 const scrn=cro?'#031a0b':'#000';
 if(cro&&a.persist!='0'){x.fillStyle='rgba(3,26,11,.42)';x.fillRect(L,T,sw,sh)}else{x.fillStyle=scrn;x.fillRect(L,T,sw,sh)}
 x.save();x.beginPath();x.rect(L,T,sw,sh);x.clip();
 // graticule
 x.lineWidth=1;x.strokeStyle=cro?'rgba(80,200,120,.28)':'rgba(120,140,170,.28)';x.beginPath();
 for(let i=0;i<=10;i++){x.moveTo(L+i*dw,T);x.lineTo(L+i*dw,T+sh)}for(let j=0;j<=8;j++){x.moveTo(L,T+j*dh);x.lineTo(L+sw,T+j*dh)}x.stroke();
 x.strokeStyle=cro?'rgba(110,255,150,.5)':'rgba(170,190,220,.5)';x.beginPath();x.moveTo(L+5*dw,T);x.lineTo(L+5*dw,T+sh);x.moveTo(L,cy);x.lineTo(L+sw,cy);x.stroke();
 x.beginPath();for(let i=0;i<50;i++){const px=L+i*dw/5;x.moveTo(px,cy-3);x.lineTo(px,cy+3)}for(let j=0;j<40;j++){const py=T+j*dh/5;x.moveTo(L+5*dw-3,py);x.lineTo(L+5*dw+3,py)}x.stroke();
 // traces
 const vOf=(k)=>sv(p,'v'+(k+1),1),pos=k=>sv(p,'p'+(k+1),0),yOf=(k,v,dc)=>cy-((v-dc)/vOf(k)+pos(k))*dh,cp=a.xy=='1'&&cro;
 const act=[];for(let k=0;k<n;k++)if(scWired(p,k)&&a['e'+(k+1)]!='0')act.push(k);
 const dcOf=(k,s)=>{const c=a['c'+(k+1)]||'DC';if(c=='DC')return 0;const m=scMeasure(p,k,{t0,t1:t0+Wt});return c=='GND'?null:(m?m.vavg:0)};
 if(cp&&act.length>=2){const s0=scSer(p,0),s1=scSer(p,1);x.strokeStyle='#6dff8a';x.lineWidth=1.6;x.shadowColor='#6dff8a';x.shadowBlur=8;x.beginPath();
  for(let i=0;i<=800;i++){const t=t0+Wt*i/800,v0=scVoltAt(s0,t),v1=scVoltAt(s1,t);const px=L+sw/2+(v0/vOf(0)+pos(0))*dw*1,py=cy-(v1/vOf(1)+pos(1))*dh;if(i)x.lineTo(px,py);else x.moveTo(px,py)}x.stroke();x.shadowBlur=0}
 else act.forEach(k=>{const s=scSer(p,k),col=cro?'#6dff8a':SC_COL[k],dc=dcOf(k,s),gnd=dc===null,flt=!netHasGnd(netf(),p.id+':GND');
  x.strokeStyle=col;x.lineWidth=cro?1.7:1.4;if(cro){x.shadowColor=col;x.shadowBlur=7}x.beginPath();let first=true;const ym=v=>gnd?cy-pos(k)*dh:yOf(k,Number.isNaN(v)?0:v,dc||0);
  for(let c=0;c<=sw;c++){const ta=t0+Wt*c/sw,tb=t0+Wt*(c+1)/sw,i=scIdx(s.t,ta);let v0=i<0?(s.v[0]??0):s.v[i],lo=v0,hi=v0,vl=v0;
   for(let j=i+1;j<s.t.length&&s.t[j]<tb;j++){const v=s.v[j];if(!Number.isNaN(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}vl=v}
   if(first){x.moveTo(L+c,ym(v0));first=false}else x.lineTo(L+c,ym(v0));if(hi!==lo||vl!==v0){x.lineTo(L+c,ym(lo));x.lineTo(L+c,ym(hi));x.lineTo(L+c,ym(vl))}}
  x.stroke();x.shadowBlur=0});
 // trigger level / position marks
 const tk=Math.max(0,Math.min(n-1,sv(p,'tsrc',1)-1));if(act.includes(tk)&&!cp){const ty=yOf(tk,sv(p,'tlev',1.5),0);x.strokeStyle=cro?'rgba(110,255,150,.7)':'rgba(255,255,255,.55)';x.setLineDash&&x.setLineDash([4,4]);x.beginPath();x.moveTo(L,ty);x.lineTo(L+sw,ty);x.stroke();x.setLineDash&&x.setLineDash([])}
 // cursors (DSO)
 if(!cro&&a.cur=='1'){x.strokeStyle='#ffa94d';x.setLineDash&&x.setLineDash([6,4]);x.beginPath();for(const c of['x1','x2']){const px=L+(5+sv(p,c,0))*dw;x.moveTo(px,T);x.lineTo(px,T+sh)}for(const c of['y1','y2']){const py=cy-sv(p,c,0)*dh;x.moveTo(L,py);x.lineTo(L+sw,py)}x.stroke();x.setLineDash&&x.setLineDash([])}
 x.restore();
 // ground / channel markers at the left edge, trigger marker on top
 x.font='bold 10px monospace';x.textBaseline='middle';
 act.forEach(k=>{if(cp)return;const col=cro?'#6dff8a':SC_COL[k],py=cy-pos(k)*dh;x.fillStyle=col;x.beginPath();x.moveTo(L-1,py-5);x.lineTo(L-9,py);x.lineTo(L-1,py+5);x.fill();x.fillStyle='#000';x.fillText(String(k+1),L-8,py)});
 if(st.win&&st.win.ttr!=null){const px=L+(st.win.ttr-t0)/Wt*sw;x.fillStyle=cro?'#6dff8a':'#fff';x.beginPath();x.moveTo(px-5,T-1);x.lineTo(px+5,T-1);x.lineTo(px,T+7);x.fill()}
 // status line, scales
 x.textBaseline='alphabetic';x.font='11px monospace';const by=T+sh+16;
 if(cro){x.fillStyle='#7be39a';x.fillText('TIME/DIV '+scFmtT(tdiv)+(cp?'   X-Y':'   TRIG '+(a.tslope=='fall'?'−':'+')+' CH'+(tk+1)+(st.trig?' LOCK':' FREE')),L,by);act.forEach(k=>x.fillText('CH'+(k+1)+' '+scFmtV(vOf(k))+'/div '+(a['c'+(k+1)]||'DC'),L+(k?sw/2:0),by+14))}
 else{x.fillStyle=st.hold?'#ff6b6b':(st.trig?'#7dff7a':'#ffd84a');x.fillText(st.hold?'STOP':(st.trig?"TRIG'D":(a.tmode=='single'?'READY':a.tmode=='normal'?'WAIT':'AUTO')),L,by);x.fillStyle='#cfe0ff';x.fillText(scFmtT(tdiv)+'/div   trigger CH'+(tk+1)+' '+(a.tslope=='fall'?'falling':'rising')+' '+scFmtV(sv(p,'tlev',1.5)),L+54,by);
  act.forEach((k,i)=>{x.fillStyle=SC_COL[k];x.fillText('CH'+(k+1)+' '+scFmtV(vOf(k))+'/div'+((a['c'+(k+1)]||'DC')!='DC'?' '+a['c'+(k+1)]:''),L+(i%cols)*(sw/cols),by+14+Math.floor(i/cols)*14)});
  if(a.cur=='1'){const dt=(sv(p,'x2',0)-sv(p,'x1',0))*tdiv,dv=(sv(p,'y1',0)-sv(p,'y2',0))*vOf(act[0]||0);x.fillStyle='#ffa94d';x.fillText('Δt '+scFmtT(Math.abs(dt))+(dt?'  1/Δt '+scFmtF(1/Math.abs(dt)):'')+'   ΔV '+scFmtV(Math.abs(dv)),L,by+14*(1+lrows))}}
 // measurements panel (DSO)
 if(side){const mx=L+sw+14,nm=[8,4,2].find(c=>14+nAct*(12+c*11+6)<=sh)||2,keep=nm==8?null:nm==4?['Vpp','Vrms','Freq','Duty']:['Vpp','Freq'];x.fillStyle='#10151d';x.fillRect(mx-6,T,side-2,sh);x.font='10px monospace';let y=T+14;
  act.forEach(k=>{const m=scMeasure(p,k,{t0,t1:t0+Wt});x.fillStyle=SC_COL[k];x.fillText('CH'+(k+1),mx,y);y+=12;x.fillStyle='#cfe0ff';
   if(!m){x.fillText('floating / no data',mx,y);y+=16;return}
   [['Vpp',scFmtV(m.vpp)],['Vmax',scFmtV(m.vmax)],['Vmin',scFmtV(m.vmin)],['Vavg',scFmtV(m.vavg)],['Vrms',scFmtV(m.vrms)],['Freq',m.freq?scFmtF(m.freq):'–'],['Period',m.period?scFmtT(m.period):'–'],['Duty',m.duty!=null?m.duty.toFixed(1)+' %':'–']].filter(r=>!keep||keep.includes(r[0])).forEach(([a2,b])=>{x.fillText(a2.padEnd(7)+b,mx,y);y+=11});y+=6})}
 const miss=[];for(let k=0;k<n;k++)if(scWired(p,k)&&!netHasGnd(netf(),p.id+':GND'))miss.push(k);
 if(miss.length){x.fillStyle='#ff8a7a';x.font='11px monospace';x.fillText('probe GND is not connected to the circuit ground: connect the GND pin',L+8,T+16)}}
function scVoltAt(s,t){const i=scIdx(s.t,t);const v=i<0?s.v[0]:s.v[i];return Number.isNaN(v)||v===undefined?0:v}
// ---- the dock tab
let scSel=null;
const scCur=()=>{const ps=scParts();return ps.find(q=>q.id==scSel)||(sel&&sel.k=='p'&&ps.find(q=>q.id==sel.id))||ps[0]};
const scOpts=(list,cur,fmt)=>list.map(v=>`<option value="${v}"${Math.abs(v-cur)<=Math.abs(v)*1e-9?' selected':''}>${fmt(v)}</option>`).join('');
const scSelO=(list,cur)=>list.map(([v,l])=>`<option value="${v}"${v==cur?' selected':''}>${l}</option>`).join('');
function scCtl(p){const a=p.attrs,n=scN(p),cro=p.type=='cro',st=scState(p);let h='';
 const g=(t,b)=>`<div class="scg"><b>${t}</b>${b}</div>`,row=(l,c)=>`<label>${l}${c}</label>`,sl=(k,mn,mx,s)=>`<input type="range" data-k="${k}" min="${mn}" max="${mx}" step="${s}" value="${sv(p,k,0)}">`;
 h+=g('Run',`<button data-b="run" class="tb">${st.hold?'Run':'Stop'}</button><button data-b="single" class="tb">Single</button><button data-b="auto" class="tb">Autoset</button><button data-b="clear" class="tb">Clear</button>${cro?'':'<button data-b="png" class="tb">Save PNG</button>'}`);
 h+=g('Horizontal',row(cro?'TIME/DIV':'Time/div',`<select data-k="tdiv">${scOpts(SC_TD,sv(p,'tdiv',1e-3),scFmtT)}</select>`)+row('Position',sl('hpos',-5,5,.1))+(cro?row('X-Y',`<input type="checkbox" data-c="xy"${a.xy=='1'?' checked':''}>`)+row('Persistence',`<input type="checkbox" data-c="persist"${a.persist!='0'?' checked':''}>`):''));
 h+=g('Trigger',row('Source',`<select data-k="tsrc">${scSelO([...Array(n).keys()].map(k=>[k+1,'CH'+(k+1)]),sv(p,'tsrc',1))}</select>`)+row('Slope',`<select data-k="tslope">${scSelO([['rise','rising'],['fall','falling']],a.tslope||'rise')}</select>`)+row('Mode',`<select data-k="tmode">${scSelO([['auto','Auto'],['normal','Normal'],['single','Single']],a.tmode||'auto')}</select>`)+row('Level',sl('tlev',-12,12,.05)));
 for(let k=0;k<n;k++){const c=cro?'#6dff8a':SC_COL[k];h+=g(`<span style="color:${c}">CH${k+1}</span>`,row('On',`<input type="checkbox" data-c="e${k+1}"${a['e'+(k+1)]!='0'?' checked':''}>`)+row(cro?'VOLTS/DIV':'V/div',`<select data-k="v${k+1}">${scOpts(SC_VD,sv(p,'v'+(k+1),1),scFmtV)}</select>`)+row('Position',sl('p'+(k+1),-6,6,.1))+row('Coupling',`<select data-k="c${k+1}">${scSelO([['DC','DC'],['AC','AC'],['GND','GND']],a['c'+(k+1)]||'DC')}</select>`))}
 if(!cro)h+=g('Measure / cursors',row('Measurements',`<input type="checkbox" data-c="meas"${a.meas!='0'?' checked':''}>`)+row('Cursors',`<input type="checkbox" data-c="cur"${a.cur=='1'?' checked':''}>`)+row('T1',sl('x1',-5,5,.05))+row('T2',sl('x2',-5,5,.05))+row('V1',sl('y1',-4,4,.05))+row('V2',sl('y2',-4,4,.05)));
 return h}
function scDraw(force){if(dockT!='scope'||$('dock').classList.contains('min'))return;const now=performance.now();if(!force&&now-scLast<45)return;scLast=now;
 const p=scCur(),c=$('scope'),box=$('scBody'),cur=$('scCtl');if(!c)return;
 const sig=p?p.id+p.type:'';if(cur.dataset.sig!==sig){cur.dataset.sig=sig;cur.innerHTML=p?scCtl(p):'';$('scSel').innerHTML=scParts().map(q=>`<option value="${q.id}"${p&&q.id==p.id?' selected':''}>${q.id} (${q.type=='dso'?'digital oscilloscope':'CRO'})</option>`).join('')}
 if(!p){const x=c.getContext&&c.getContext('2d');if(x){c.width=c.clientWidth||400;c.height=c.clientHeight||200;x.fillStyle='#0b0e13';x.fillRect(0,0,c.width,c.height);x.fillStyle='#9fb0c7';x.font='13px sans-serif';x.fillText('Add an oscilloscope (DSO or CRO) from the parts menu, wire a probe to a signal and the GND pin to ground.',16,30)}return}
 const W=box.clientWidth||c.clientWidth||600,H=Math.max(260,box.clientHeight||320),dpr=devicePixelRatio||1,x=c.getContext&&c.getContext('2d');if(!x)return;
 if(c.width!=W*dpr||c.height!=H*dpr){c.width=W*dpr;c.height=H*dpr;c.style.width=W+'px';c.style.height=H+'px'}
 x.setTransform(dpr,0,0,dpr,0,0);scRender(x,W,H,p)}
$('scSel').addEventListener('change',e=>{scSel=e.target.value;$('scCtl').dataset.sig='';scDraw(true)});
$('scCtl').addEventListener('input',e=>{const p=scCur(),g=e.target;if(!p)return;if(g.dataset.k){p.attrs[g.dataset.k]=g.value;scDraw(true)}});
$('scCtl').addEventListener('change',e=>{const p=scCur(),g=e.target;if(!p)return;if(g.dataset.c){p.attrs[g.dataset.c]=g.checked?'1':'0';scDraw(true)}else if(g.dataset.k){p.attrs[g.dataset.k]=g.value;if(g.dataset.k=='tmode')scState(p).hold=false;scDraw(true)}});
$('scCtl').addEventListener('click',e=>{const b=e.target.closest('[data-b]'),p=scCur();if(!b||!p)return;const st=scState(p),k=b.dataset.b;
 if(k=='run'){if(st.hold){st.hold=false}else{scFrame(p);st.hold=true}}else if(k=='single'){p.attrs.tmode='single';st.hold=false;st.win=null;st.armT=simNow()}else if(k=='auto')scAutoset(p);else if(k=='clear'){for(const q of scParts())for(let i=0;i<scN(q);i++){delete SC[scKey(q,i)]}st.win=null}
 else if(k=='png'){const c=$('scope'),a=document.createElement('a');a.href=c.toDataURL('image/png');a.download='scope.png';a.click()}
 $('scCtl').dataset.sig='';scDraw(true)});
// the screen accepts the mouse wheel for the time base and a drag for the horizontal position (when stopped)
$('scope').addEventListener('wheel',e=>{const p=scCur();if(!p)return;e.preventDefault();const i=SC_TD.findIndex(v=>Math.abs(v-sv(p,'tdiv',1e-3))<1e-12),j=Math.max(0,Math.min(SC_TD.length-1,i+(e.deltaY>0?1:-1)));p.attrs.tdiv=String(SC_TD[j]);$('scCtl').dataset.sig='';scDraw(true)},{passive:false});
// ---- parts
const scPinTxt=(x,l,c)=>`<text x="${x}" y="14" fill="${c}" font-size="6" text-anchor="middle" font-family="monospace">${l}</text>`;
const scDef=()=>({tdiv:'0.001',hpos:'0',tmode:'auto',tsrc:'1',tslope:'rise',tlev:'1.5',v1:'2',v2:'2',v3:'2',v4:'2',p1:'2.2',p2:'0.7',p3:'-0.8',p4:'-2.3',e1:'1',e2:'1',e3:'1',e4:'1',c1:'DC',c2:'DC',c3:'DC',c4:'DC',meas:'1',cur:'0',x1:'-2',x2:'2',y1:'1',y2:'-1'});
regSensor('dso',{name:'Digital oscilloscope',vmin:0,vmax:999,group:'Instrument',attrs:scDef(),pos:[420,140],cat:'Digital oscilloscope (DSO, 4 channels)',wk:'board-dso',
 ins:()=>`<button data-sact="open" class="tb" style="padding:4px 10px">Open the oscilloscope</button><span>4 channels with trigger, auto-set, measurements (Vpp, frequency, duty ...) and cursors. Wire each CH pin to a signal and GND to the circuit ground. The screen is in the Oscilloscope tab of the bottom panel.</span>`,
 act(p,st,a){if(a=='open')setDock('scope')},
 svg:p=>`<rect x="-14" y="-12" width="134" height="104" rx="6" fill="#2b313c" stroke="#566074"/><rect x="-6" y="20" width="118" height="62" rx="3" fill="#050709" stroke="#3b4350"/>`
  +[1,2,3,4,5,6,7,8,9].map(i=>`<path d="M${-6+i*11.8} 20v62" stroke="#1d2530"/>`).join('')+[1,2,3,4,5,6,7].map(i=>`<path d="M-6 ${20+i*7.75}h118" stroke="#1d2530"/>`).join('')
  +`<path d="M-4 66h14v-26h20v26h20v-26h20v26h18" fill="none" stroke="#ffd84a" stroke-width="1.5"/><path d="M-4 50h22v14h22v-14h22v14h24" fill="none" stroke="#4de1ff" stroke-width="1.2"/>`
  +['CH1','CH2','CH3','CH4','GND'].map((l,i)=>scPinTxt(i*20,l,i<4?SC_COL[i]:'#cfd6df')).join('')+`<text x="53" y="90" fill="#9fb0c7" font-size="6" text-anchor="middle" font-family="monospace">DSO</text>`,
 box:[-14,-12,134,104],pins:{CH1:[0,0],CH2:[20,0],CH3:[40,0],CH4:[60,0],GND:[80,0]}});
regSensor('cro',{name:'Oscilloscope (CRO)',vmin:0,vmax:999,group:'Instrument',attrs:{...scDef(),v1:'1',v2:'1',p1:'1.5',p2:'-1.5',persist:'1',xy:'0'},pos:[420,140],cat:'CRO (analog oscilloscope, 2 channels)',wk:'board-cro',
 ins:()=>`<button data-sact="open" class="tb" style="padding:4px 10px">Open the CRO</button><span>Analog-style dual-trace oscilloscope with a phosphor screen, persistence and X-Y mode. Wire CH1 / CH2 to signals and GND to the circuit ground. The screen is in the Oscilloscope tab of the bottom panel.</span>`,
 act(p,st,a){if(a=='open')setDock('scope')},
 svg:p=>`<rect x="-14" y="-12" width="114" height="104" rx="8" fill="#6b705f" stroke="#3a3d33"/><circle cx="43" cy="44" r="30" fill="#0a0d08" stroke="#2c2f27" stroke-width="4"/><circle cx="43" cy="44" r="25" fill="#06190c"/>`
  +`<path d="M22 44h42M43 22v44" stroke="#14502a"/><path d="M20 52c8-18 14-18 22 0s14 18 22 0" fill="none" stroke="#6dff8a" stroke-width="1.6"/>`
  +[[-2,66],[86,66]].map(([x,y])=>`<circle cx="${x+6}" cy="${y+8}" r="7" fill="#c9cbbf" stroke="#2c2f27"/><path d="M${x+6} ${y+3}v5" stroke="#2c2f27" stroke-width="1.5"/>`).join('')
  +['CH1','CH2','GND'].map((l,i)=>scPinTxt(i*20,l,i<2?'#e6f3d9':'#f0f0e0')).join('')+`<text x="43" y="88" fill="#e9eedb" font-size="6" text-anchor="middle" font-family="monospace">CRO</text>`,
 box:[-14,-12,114,104],pins:{CH1:[0,0],CH2:[20,0],GND:[40,0]}});
