// Renders the DSO / CRO screens of a shipped example to PNG files with node-canvas (needs `npm i --no-save jsdom canvas`).
// usage: node tools/render-scope.js <example-id> <out.png> [width] [height] [simulated-seconds] ['{"xy":"1"}' part attributes to set]
const {load}=require('../tests/harness');const {createCanvas}=require('canvas');const fs=require('fs');
(async()=>{
 const [id,out,W=800,H=400,secs=0.3,at]=process.argv.slice(2);
 const T=await load();T.ev('HTMLCanvasElement.prototype.getContext=function(){return null}');
 const i=T.ev(`EXS.findIndex(e=>e.id=="${id}")`);if(i<0){console.error('no such example');process.exit(1)}
 const bd=T.ev(`EXS[${i}].board||'bluepill'`);if(bd!='bluepill')T.ev(`setBoard("${bd}")`);
 T.ev(`$('ex').value=${i};$('ex').onchange()`);T.ev('doRun()');T.ev('clearInterval(fwTimer)');
 for(let k=0;k<200000&&T.ev('simT')<+secs&&!T.ev('M.halted');k++)T.ev('fwTick()');
 if(at)T.ev(`Object.assign(scParts()[0].attrs,${at})`);
 const c=createCanvas(+W,+H),x=c.getContext('2d');
 T.w.eval('scSample()');T.w.scRender(x,+W,+H,T.ev('scParts()[0]'));
 fs.writeFileSync(out,c.toBuffer('image/png'));console.log('wrote',out,T.ev('scParts()[0].type'),'t='+T.ev('simT').toFixed(3));process.exit(0);
})();
