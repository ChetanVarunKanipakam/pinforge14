// ---------- wires: right-angle routing, bend points the user places (as in Wokwi), and no wire running on top of another
// A wire is [from, to, colour]; w.pts (optional) = its bend points [[x, y], ...] in circuit units, placed by clicking empty spots while drawing it, or by dragging a segment.
// Each end leaves its pin straight for one grid step (the stub, G = 20). Everything else is horizontal / vertical.
// THE RULE: wires may CROSS, but no segment may lie on top of a segment of another wire (same line, overlapping or touching end to end).
//   The one exception: two wires on the same pin may share a path (they are one connection there, and any number of wires on one pin cannot all reach it separately).
//   A wire also never passes over a pin it is not connected to (it would look connected).
// Routing: every pin stub and every user-placed bend chain is an obstacle first; then the wires are routed in list order around everything placed so far
//   (where that leaves a wire red, the red ones are routed first and the best of up to 4 orders is kept).
//   Without bend points a wire takes the cheapest free straight / L / Z / U shape; if none is free, a grid search (bends cost extra) finds a way round,
//   first on the 20 px lanes, then also on the 10 px half-lanes between pins (e.g. through a pin header).
//   With bend points, the segments between them stay where the user put them; only the legs from the stubs to the first / last bend are routed.
// A wire that cannot be placed without an overlap is drawn with red dashes, and editing steps that would create a new one are refused.
// diagram.json carries Wokwi's route instructions ("h20", "v-40", "*" then the target-side moves) for wires with bend points.
const WEPS=0.5,WB=30;   // WB: what one bend costs, in pixels of wire length
const wSnap=v=>Math.round(v/(G/2))*(G/2);   // bend points and dragged segments snap to half the grid (10 px), so a wire can pass between two pins
let pendPts=[],pendN=[],bendTry=null,hoverPin=null,wMsg='',wMsgT=0;   // the wire being drawn: its bend points, how many points each click added
const ptEq=(a,b)=>Math.abs(a[0]-b[0])<WEPS&&Math.abs(a[1]-b[1])<WEPS;
const wAl=(a,b)=>Math.abs(a[0]-b[0])<WEPS||Math.abs(a[1]-b[1])<WEPS;            // on one horizontal or vertical line
const wStubEnd=e=>[e.p[0]+e.d[0]*G,e.p[1]+e.d[1]*G];
const wDir=v=>v[0]>WEPS?0:v[0]<-WEPS?1:v[1]>WEPS?2:v[1]<-WEPS?3:null;            // 0 right, 1 left, 2 down, 3 up
const wDir2=(p,q)=>wDir([q[0]-p[0],q[1]-p[1]]);
const wLen=pts=>{let l=0;for(let k=0;k+1<pts.length;k++)l+=Math.abs(pts[k][0]-pts[k+1][0])+Math.abs(pts[k][1]-pts[k+1][1]);return l};
const pathOf=pts=>'M'+pts.map(p=>(+p[0].toFixed(2))+' '+(+p[1].toFixed(2))).join('L');
// drop repeated points and points in the middle of a straight run
function wSimplify(pts){const o=[];for(const p of pts){const l=o[o.length-1];if(l&&ptEq(l,p))continue;o.push(p)}
 for(let i=o.length-2;i>0;i--){const a=o[i-1],b=o[i],c=o[i+1];if((Math.abs(a[0]-b[0])<WEPS&&Math.abs(b[0]-c[0])<WEPS)||(Math.abs(a[1]-b[1])<WEPS&&Math.abs(b[1]-c[1])<WEPS))o.splice(i,1)}return o}
// the same between the stub ends A and B, which always stay (segment dragging needs them)
function wTidy(A,I,B){const v=[A,...I.map(p=>p.slice()),B];for(let i=1;i<v.length-1;){const a=v[i-1],b=v[i],c=v[i+1];
  if(ptEq(a,b)||ptEq(b,c)||(Math.abs(a[0]-b[0])<WEPS&&Math.abs(b[0]-c[0])<WEPS)||(Math.abs(a[1]-b[1])<WEPS&&Math.abs(b[1]-c[1])<WEPS)){v.splice(i,1);if(i>1)i--}else i++}return v}
// bend points -> an axis-parallel chain (a corner is added where two points are not on one line; horizontal first)
function wExpand(c){const o=[];c.forEach(p=>{const l=o[o.length-1];if(l&&!wAl(l,p))o.push([p[0],l[1]]);o.push(p.slice())});return o}
// polyline -> segments {h, c (the y of a horizontal / the x of a vertical one), a..b (its extent), w (wire index), e (the wire's two ends)}
function wSegs(pts,wi,ends){const s=[];for(let k=0;k+1<pts.length;k++){const p=pts[k],q=pts[k+1];if(ptEq(p,q))continue;const h=Math.abs(p[1]-q[1])<WEPS,ax=h?0:1;
  s.push({h,c:h?p[1]:p[0],a:Math.min(p[ax],q[ax]),b:Math.max(p[ax],q[ax]),w:wi,e:ends||[]})}return s}
const wSharePin=(s,t)=>s.e.some(e=>t.e.some(f=>f.n===e.n));
// every pin on the canvas (board and parts), by row and by column
let WPK='',WP=null;
function wPins(){const k=BID+'|'+parts.map(t=>t.id+':'+t.type+'@'+t.x+','+t.y+','+(t.rot||0)).join(';');if(k===WPK)return WP;const rows=new Map(),cols=new Map();
 const add=(n,p)=>{const ky=p[1].toFixed(1),kx=p[0].toFixed(1);if(!rows.has(ky))rows.set(ky,[]);if(!cols.has(kx))cols.set(kx,[]);rows.get(ky).push({v:p[0],n});cols.get(kx).push({v:p[1],n})};
 BN.forEach(b=>add(BID+':'+b.id,[b.x,b.y]));parts.forEach(t=>Object.keys(D[t.type].pins).forEach(q=>{const g=pinGeo(t.id+':'+q);if(g)add(t.id+':'+q,g.p)}));WPK=k;WP={rows,cols};return WP}
// does a segment pass over (or end on) a pin that is not one of its own wire's ends?
function wOverPin(s){const L=(s.h?wPins().rows:wPins().cols).get(s.c.toFixed(1));return!!L&&L.some(q=>q.v>=s.a-WEPS&&q.v<=s.b+WEPS&&!s.e.some(e=>e.n===q.n))}
// do two segments of DIFFERENT wires lie on top of each other (overlapping or touching end to end on one line)? Wires on a common pin may.
const wClash=(s,t)=>s.h===t.h&&Math.abs(s.c-t.c)<WEPS&&Math.min(s.b,t.b)-Math.max(s.a,t.a)>=-WEPS&&!wSharePin(s,t);
// does a segment run back over another segment of the SAME wire?
const wSelf=(s,t)=>s.h===t.h&&Math.abs(s.c-t.c)<WEPS&&Math.min(s.b,t.b)-Math.max(s.a,t.a)>WEPS;
function wSelfAny(sg){for(let i=0;i<sg.length;i++)for(let j=i+1;j<sg.length;j++)if(wSelf(sg[i],sg[j]))return true;return false}
const wFree=(sg,occ,own)=>!wSelfAny(sg)&&!sg.some(s=>wOverPin(s)||occ.some(t=>wClash(s,t))||own.some(t=>wSelf(s,t)));
// candidate corner lists from X to Y: straight, both L shapes, Z / U shapes on every grid lane near them
function wLegs(X,Y){const o=[];if(wAl(X,Y))o.push([]);o.push([[Y[0],X[1]]],[[X[0],Y[1]]]);
 const lanes=(a,b)=>{const L=new Set([a,b]);for(let v=snap(Math.min(a,b))-6*G;v<=snap(Math.max(a,b))+6*G;v+=G)L.add(v);return[...L]};
 for(const x of lanes(X[0],Y[0]))o.push([[x,X[1]],[x,Y[1]]]);for(const y of lanes(X[1],Y[1]))o.push([[X[0],y],[Y[0],y]]);return o}
// one leg from X to Y that overlaps nothing in occ and does not run back over the wire's own segments; dIn / dOut = how the wire arrives at X / continues from Y
function wLeg(X,Y,occ,own,wi,ends,dIn,dOut){
 const turn=p=>{if(p.length<2)return 0;const d0=wDir2(p[0],p[1]),d1=wDir2(p[p.length-2],p[p.length-1]);return(dIn!=null&&d0!==dIn?1:0)+(dOut!=null&&d1!==dOut?1:0)};
 const cs=wLegs(X,Y).map(c=>{const p=wSimplify([X,...c,Y]);return{c,cost:wLen(p)+WB*(p.length-2+turn(p))}}).sort((a,b)=>a.cost-b.cost);
 for(const k of cs)if(wFree(wSegs([X,...k.c,Y],wi,ends),occ,own))return{c:k.c};
 const g=wGrid(X,Y,occ,own,ends,dIn,dOut,false,G)||wGrid(X,Y,occ,own,ends,dIn,dOut,false,G/2);if(g)return{c:g};
 // no free way: take the one with the least overlap that at least does not fold back over itself (drawn red)
 const s=wGrid(X,Y,occ,own,ends,dIn,dOut,true,G/2)||(cs.find(k=>wFree(wSegs([X,...k.c,Y],wi,ends),[],own))||cs[0]).c;return{c:s,bad:true}}
// grid search (Dijkstra over grid points and directions, a bend costs WB): the way round when no simple shape is free; soft = other wires only cost extra (least overlap)
// The lines are the grid (step = 20 px, or 10 px for the half-lanes) plus the lines through X and Y, so parts that sit off the grid are handled too.
function wGrid(X,Y,occ,own,ends,dIn,dOut,soft,step){const M=12*G,lines=(a,b)=>{const L=[a,b];for(let v=snap(Math.min(a,b))-M;v<=snap(Math.max(a,b))+M;v+=step)L.push(v);L.sort((p,q)=>p-q);return L.filter((v,k)=>!k||v-L[k-1]>=WEPS)};
 const xs=lines(X[0],Y[0]),ys=lines(X[1],Y[1]),nx=xs.length,ny=ys.length,idx=(L,v)=>{let lo=0,hi=L.length-1;while(lo<hi){const m=(lo+hi)>>1;if(L[m]<v-WEPS)lo=m+1;else hi=m}return Math.abs(L[lo]-v)<WEPS?lo:-1};
 const H=new Uint8Array(nx*ny),V=new Uint8Array(nx*ny);   // edge marks: H[j*nx+i] = (i,j)-(i+1,j), V[j*nx+i] = (i,j)-(i,j+1); 1 = another wire, 2 = this wire itself
 const mark=(h,c,a,b,strict)=>{const l=idx(h?ys:xs,c);if(l<0)return;const L=h?xs:ys,A=h?H:V;
  for(let i=0;i<L.length-1;i++){const ov=Math.min(L[i+1],b)-Math.max(L[i],a);if(strict?ov>WEPS:ov>=-WEPS){const x=h?l*nx+i:i*nx+l;A[x]=Math.max(A[x],strict?2:1)}}};
 const me={e:ends};for(const t of occ)if(!wSharePin(t,me))mark(t.h,t.c,t.a,t.b,false);
 for(const t of own)mark(t.h,t.c,t.a,t.b,true);
 const P=wPins(),pin=(M,L,A,o,h)=>{for(const[k,Q]of M){const l=idx(L,+k);if(l<0)continue;for(const q of Q){if(ends.some(e=>e.n===q.n))continue;for(let i=0;i<A.length-1;i++)if(A[i]-WEPS<=q.v&&q.v<=A[i+1]+WEPS){const x=h?l*nx+i:i*nx+l;o[x]=Math.max(o[x],1)}}}};
 pin(P.rows,ys,xs,H,true);pin(P.cols,xs,ys,V,false);   // the grid lines through other pins are closed at those pins
 const N=nx*ny,dist=new Float64Array(N*4).fill(Infinity),prev=new Int32Array(N*4).fill(-1),DX=[1,-1,0,0],DY=[0,0,1,-1],REV=[1,0,3,2];
 const hp=[],push=(c,s)=>{hp.push([c,s]);let k=hp.length-1;while(k){const p=(k-1)>>1;if(hp[p][0]<=hp[k][0])break;[hp[p],hp[k]]=[hp[k],hp[p]];k=p}},
  pop=()=>{const top=hp[0],l=hp.pop();if(hp.length){hp[0]=l;let k=0;for(;;){const a=2*k+1,b=a+1;let m=k;if(a<hp.length&&hp[a][0]<hp[m][0])m=a;if(b<hp.length&&hp[b][0]<hp[m][0])m=b;if(m==k)break;[hp[m],hp[k]]=[hp[k],hp[m]];k=m}}return top};
 const xi=idx(xs,X[0]),xj=idx(ys,X[1]),yi=idx(xs,Y[0]),yj=idx(ys,Y[1]);
 for(const d of dIn==null?[0,1,2,3]:[dIn]){const s=(xj*nx+xi)*4+d;dist[s]=0;push(0,s)}
 let best=-1,bestC=Infinity;
 while(hp.length){const[c,s]=pop();if(c>dist[s])continue;if(c>=bestC)break;const n=s>>2,d=s&3,i=n%nx,j=(n/nx)|0;
  if(i===yi&&j===yj){const cc=c+(dOut!=null&&d!==dOut?WB:0);if(cc<bestC){bestC=cc;best=s}continue}
  for(let nd=0;nd<4;nd++){if(nd===REV[d])continue;const ni=i+DX[nd],nj=j+DY[nd];if(ni<0||nj<0||ni>=nx||nj>=ny)continue;
   const blk=nd<2?H[j*nx+Math.min(i,ni)]:V[Math.min(j,nj)*nx+i];if(blk>1||(blk&&!soft))continue;
   const half=nd<2?Math.abs(ys[j]/G-Math.round(ys[j]/G))>0.01:Math.abs(xs[i]/G-Math.round(xs[i]/G))>0.01;   // running along a half-lane costs a little extra
   const s2=(nj*nx+ni)*4+nd,c2=c+Math.abs(xs[ni]-xs[i])+Math.abs(ys[nj]-ys[j])+(nd!==d?WB:0)+(blk?2000:0)+(half?3:0);if(c2<dist[s2]){dist[s2]=c2;prev[s2]=s;push(c2,s2)}}}
 if(best<0)return null;const path=[];for(let s=best;s>=0;s=prev[s]){const n=s>>2;path.push([xs[n%nx],ys[(n/nx)|0]])}path.reverse();
 return wSimplify(path).slice(1,-1)}
// the route of one wire; occ = the segments it must not lie on. V = [pin, A, ...corners, B, pin] (A / B = the stub ends, always present); pts = V simplified (drawn)
function wRouteOne(w,wi,occ){const a=pinGeo(w[0]),b=pinGeo(w[1]);if(!a||!b)return null;
 const ends=[{n:w[0],p:a.p,d:a.d},{n:w[1],p:b.p,d:b.d}],A=wStubEnd(ends[0]),B=wStubEnd(ends[1]),sA=wSegs([a.p,A],wi,ends),sB=wSegs([B,b.p],wi,ends);
 const ctrl=wExpand((w.pts||[]).filter(p=>!ptEq(p,A)&&!ptEq(p,B))),dA=wDir(a.d),dB=wDir([-b.d[0],-b.d[1]]);let I,bad=false;
 if(!ctrl.length){const r=wLeg(A,B,occ,sA.concat(sB),wi,ends,dA,dB);bad=!!r.bad;I=r.c}
 else{const n=ctrl.length,fx=wSegs(ctrl,wi,ends),r1=wLeg(A,ctrl[0],occ,sA.concat(sB,fx),wi,ends,dA,n>1?wDir2(ctrl[0],ctrl[1]):null),s1=wSegs([A,...r1.c,ctrl[0]],wi,ends);
  const r2=wLeg(ctrl[n-1],B,occ,sA.concat(sB,fx,s1),wi,ends,n>1?wDir2(ctrl[n-2],ctrl[n-1]):wDir2(r1.c.length?r1.c[r1.c.length-1]:A,ctrl[0]),dB);
  bad=!!(r1.bad||r2.bad);I=[...r1.c,...ctrl,...r2.c]}
 const V=[a.p,...wTidy(A,I,B),b.p],pts=wSimplify(V),segs=wSegs(pts,wi,ends);
 if(!bad&&(segs.some(s=>wOverPin(s)||occ.some(t=>wClash(s,t)))||wSelfAny(wSegs(V,wi,null))))bad=true;
 return{V,pts,segs,A,B,ends,bad}}
// all routes, cached by everything that shapes them (board, wires and their bend points, part positions)
const WRC=new Map();
function wireRoutes(){const k=BID+'|'+wires.map(w=>w[0]+'>'+w[1]+(w.pts?JSON.stringify(w.pts):'')).join(';')+'|'+parts.map(t=>t.id+':'+t.type+'@'+t.x+','+t.y+','+(t.rot||0)).join(';');
 let R=WRC.get(k);if(R)return R;const base=[];   // every pin stub and every user-placed bend chain is an obstacle from the start
 wires.forEach((w,i)=>{const a=pinGeo(w[0]),b=pinGeo(w[1]);if(!a||!b)return;const ends=[{n:w[0],p:a.p,d:a.d},{n:w[1],p:b.p,d:b.d}],A=wStubEnd(ends[0]),B=wStubEnd(ends[1]);
  base.push(...wSegs([a.p,A],i,ends),...wSegs([B,b.p],i,ends));const c=wExpand((w.pts||[]).filter(p=>!ptEq(p,A)&&!ptEq(p,B)));if(c.length>1)base.push(...wSegs(c,i,ends))});
 // route in list order; where wires are left red, route those first and try again (up to 4 orders, the one with the fewest red wires wins)
 const inOrder=ord=>{const done=[],out=[];for(const i of ord){const r=wRouteOne(wires[i],i,base.filter(s=>s.w!==i).concat(done));if(r)done.push(...r.segs);out[i]=r}return out};
 let ord=wires.map((_,i)=>i),best=null;
 for(let pass=0;pass<4;pass++){const T=inOrder(ord),bad=ord.filter(i=>T[i]&&T[i].bad);if(!best||bad.length<best.n)best={R:T,n:bad.length};if(!bad.length)break;ord=bad.concat(ord.filter(i=>!bad.includes(i)))}
 R=best.R;WRC.set(k,R);if(WRC.size>8)WRC.delete(WRC.keys().next().value);return R}
function wireRoute(w,i){return wireRoutes()[i]}
const wBadSet=()=>{const s=new Set();wireRoutes().forEach((r,i)=>{if(r&&r.bad)s.add(wires[i])});return s};
const wNewBad=before=>wireRoutes().some((r,i)=>r&&r.bad&&!before.has(wires[i]));
function wTry(t){wires.push(t);const R=wireRoutes();wires.pop();return R[R.length-1]}   // the route a new wire would get
// ----- drawing a wire: click a pin, click empty spots to bend it, click the target pin (Esc / right-click cancels, Backspace takes back the last bend)
function wStep(L,C,P){if(ptEq(L,C))return[];if(wAl(L,C))return[C.slice()];const dx=C[0]-L[0],dy=C[1]-L[1],px=L[0]-P[0],py=L[1]-P[1];let hf=Math.abs(dx)>=Math.abs(dy);
 if(hf&&Math.abs(py)<WEPS&&Math.abs(px)>=WEPS&&Math.sign(px)!==Math.sign(dx))hf=false;     // never turn straight back along the way we came
 else if(!hf&&Math.abs(px)<WEPS&&Math.abs(py)>=WEPS&&Math.sign(py)!==Math.sign(dy))hf=true;
 return[hf?[C[0],L[1]]:[L[0],C[1]],C.slice()]}
function wChainBad(ch,end){const sg=wSegs(ch,-1,[end]);return wSelfAny(sg)||sg.some(wOverPin)||wireRoutes().some(r=>r&&r.segs.some(t=>sg.some(s=>wClash(s,t))))}
function wStart(n){pend=n;pendPts=[];pendN=[];hoverPin=null}
function wCancel(){pend=null;pendPts=[];pendN=[];hoverPin=null;draw()}
function wUndoBend(){const n=pendN.pop()||0;pendPts.splice(pendPts.length-n,n);draw()}
function wAddBend(C){const g=pend&&pinGeo(pend);if(!g)return;const end={n:pend,p:g.p,d:g.d},ch=[g.p,wStubEnd(end),...pendPts],add=wStep(ch[ch.length-1],C,ch[ch.length-2]);if(!add.length)return;
 if(wChainBad(ch.concat(add),end)){wFlash('Not there: the wire would lie on top of a wire or pass over a pin (crossing a wire is fine)');draw();return}pendPts.push(...add);pendN.push(add.length);draw()}
function wPreview(){const g=pend&&pinGeo(pend);if(!g)return null;const end={n:pend,p:g.p,d:g.d};
 if(hoverPin&&hoverPin!==pend&&pinGeo(hoverPin)){const t=[pend,hoverPin,'green'];if(pendPts.length)t.pts=pendPts.map(p=>p.slice());const r=wTry(t);
  if(r)return{pts:r.pts,bad:r.bad||wires.some(w=>(w[0]==pend&&w[1]==hoverPin)||(w[1]==pend&&w[0]==hoverPin))}}
 const ch=[g.p,wStubEnd(end),...pendPts],add=wStep(ch[ch.length-1],[wSnap(cur[0]),wSnap(cur[1])],ch[ch.length-2]);
 return{pts:wSimplify(ch.concat(add)),bad:add.length>0&&wChainBad(ch.concat(add),end)}}
// finish the wire from a to b (with the bend points clicked so far); false = refused, keep drawing
function wFinish(a,b){if(a==b)return false;if(wires.some(w=>(w[0]==a&&w[1]==b)||(w[0]==b&&w[1]==a))){wFlash('These two pins are already wired');return true}
 const w=[a,b,'green'];if(a==pend&&pendPts.length)w.pts=pendPts.map(p=>p.slice());const b0=wBadSet();wires.push(w);const r=wireRoutes()[wires.length-1];
 if(!r||r.bad||wNewBad(b0)){wires.pop();wFlash('No way there without lying on top of a wire or passing over a pin: click empty spots to lead it round');return false}
 pendPts=[];pendN=[];hoverPin=null;return true}
// ----- editing a selected wire: drag a segment sideways (the pin stubs stay; a jog is added next to a pin where needed)
function wHandles(r){const o=[];for(let k=1;k<=r.V.length-3;k++){const P=r.V[k],Q=r.V[k+1];if(ptEq(P,Q))continue;o.push({k,x:(P[0]+Q[0])/2,y:(P[1]+Q[1])/2,ax:Math.abs(P[1]-Q[1])<WEPS?1:0})}return o}
function wNearSeg(i,c){const r=wireRoute(wires[i],i);if(!r)return-1;let best=-1,bd=1e9;
 for(const q of wHandles(r)){const P=r.V[q.k],Q=r.V[q.k+1],x=Math.min(Math.max(c[0],Math.min(P[0],Q[0])),Math.max(P[0],Q[0])),y=Math.min(Math.max(c[1],Math.min(P[1],Q[1])),Math.max(P[1],Q[1])),dd=Math.hypot(c[0]-x,c[1]-y);if(dd<bd){bd=dd;best=q.k}}
 return bd<14?best:-1}
function wMoveSeg(V,k,v){if(k<1||k>V.length-3)return null;const P=V[k],Q=V[k+1],ax=Math.abs(P[1]-Q[1])<WEPS?1:0,P2=P.slice(),Q2=Q.slice();P2[ax]=v;Q2[ax]=v;
 const o=V.slice(0,k).map(p=>p.slice());if(k===1)o.push(V[1].slice());o.push(P2,Q2);if(k+1===V.length-2)o.push(V[k+1].slice());for(let m=k+2;m<V.length;m++)o.push(V[m].slice());return o}
const wBendsOf=(V,A,B)=>V.slice(1,-1).filter(p=>!ptEq(p,A)&&!ptEq(p,B)).map(p=>[+p[0].toFixed(2),+p[1].toFixed(2)]);
function wSegDragStart(i,k){const r=wireRoute(wires[i],i);if(!r||!wHandles(r).some(q=>q.k===k))return;const P=r.V[k],Q=r.V[k+1];
 dragH={w:wires[i],k,ax:Math.abs(P[1]-Q[1])<WEPS?1:0,V:r.V.map(p=>p.slice()),A:r.A,B:r.B,last:P[Math.abs(P[1]-Q[1])<WEPS?1:0],bad0:wBadSet()}}
function wSegDragMove(c){const d=dragH,w=d.w,i=wires.indexOf(w);if(i<0)return;const v=wSnap(c[d.ax]);if(Math.abs(v-d.last)<WEPS)return;const nv=wMoveSeg(d.V,d.k,v);if(!nv)return;
 const old=w.pts;w.pts=wBendsOf(nv,d.A,d.B);if(!w.pts.length)delete w.pts;const r=wireRoutes()[i];
 // the wire must come out exactly as dragged (not re-routed round something) and no wire may turn red
 if(!r||pathOf(r.pts)!==pathOf(wSimplify(nv))||wNewBad(d.bad0)){if(old)w.pts=old;else delete w.pts;wFlash('Blocked: there it would lie on top of a wire or pass over a pin')}else{d.last=v;d.bad0=wBadSet()}draw()}
function wAutoRoute(w){if(!w||!w.pts)return;const old=w.pts,b0=wBadSet();delete w.pts;if(wNewBad(b0)){w.pts=old;wFlash('Auto route would put it on top of another wire')}draw()}
// ----- the hint line under the circuit
function wFlash(m){wMsg=m;const t=wMsgT=Date.now();setTimeout(()=>{if(wMsgT===t){wMsg='';wHint()}},3000);wHint()}
function wHint(){const el=$('hint');if(!el)return;if(!pend&&pendPts.length){pendPts=[];pendN=[]}let t,warn=false;
 if(wMsg){t=wMsg;warn=true}
 else if(pend)t='Click empty spots to bend the wire · click the target pin to finish · Backspace: undo bend · Esc: cancel';
 else{const n=wireRoutes().filter(r=>r&&r.bad).length;
  if(n){t=`⚠ ${n} wire${n>1?'s lie':' lies'} on top of another wire or over a pin (red dashes): drag a segment or move a part`;warn=true}
  else if(sel&&sel.k=='w')t='Drag a segment (or its square) sideways to move it · double-click a wire to delete it';
  else t='Click a pin to start a wire, click empty spots to bend it, click the target pin to finish'}
 el.textContent=t;el.classList.toggle('warn',warn)}
// Wokwi route instructions <-> bend points
function wToWokwi(r){if(!r)return[];const V=r.V,o=[],mv=(p,q)=>{const dx=+(q[0]-p[0]).toFixed(2),dy=+(q[1]-p[1]).toFixed(2);if(Math.abs(dx)>=WEPS)o.push('h'+dx);if(Math.abs(dy)>=WEPS)o.push('v'+dy)};
 for(let k=0;k<V.length-2;k++)mv(V[k],V[k+1]);o.push('*');mv(V[V.length-1],V[V.length-2]);return o}
function wFromWokwi(from,to,ins){if(!Array.isArray(ins)||!ins.length)return null;const a=pinGeo(from),b=pinGeo(to);if(!a||!b)return null;
 const star=ins.indexOf('*'),src=star<0?ins:ins.slice(0,star),dst=star<0?[]:ins.slice(star+1),mv=(p,s)=>{const m=/^([hv])(-?\d+(?:\.\d+)?)$/.exec(String(s).trim());if(!m)return p;return m[1]=='h'?[p[0]+(+m[2]),p[1]]:[p[0],p[1]+(+m[2])]};
 const S=[a.p];for(const s of src)S.push(mv(S[S.length-1],s));const T=[b.p];for(const s of dst.slice().reverse())T.push(mv(T[T.length-1],s));   // target moves: applied from the target pin, last one first
 const A=[a.p[0]+a.d[0]*G,a.p[1]+a.d[1]*G],B=[b.p[0]+b.d[0]*G,b.p[1]+b.d[1]*G];
 const v=wSimplify(S.slice(1).concat(T.slice(1).reverse())).filter(p=>!ptEq(p,A)&&!ptEq(p,B)&&!ptEq(p,a.p)&&!ptEq(p,b.p));return v.length?v.map(p=>[+p[0].toFixed(2),+p[1].toFixed(2)]):null}
