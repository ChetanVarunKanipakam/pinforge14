// libgcc soft-float on the emulator (Blue Pill / Cortex-M3) against exact IEEE float32 results, plus IT-block flag handling of 16-bit shifts
const fs=require('fs'),cp=require('child_process'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const {CM3}=new Function(html.match(/<script>\n([\s\S]*?)<\/script>/)[1]+';return {CM3}')();
const elf=path.join(__dirname,'fw/out/t_float.elf'),bin=path.join(__dirname,'fw/out/t_float.bin');
const M=new CM3({gpio(){},readPin:()=>0,pwm(){},pwmEdge(){}});M.load(fs.readFileSync(bin));M.reset();
const ra=parseInt(cp.execSync('arm-none-eabi-nm '+elf).toString().match(/^([0-9a-f]+) \w res$/m)[1],16)-0x20000000;
for(let i=0;i<3e6&&!M.halted&&M.ram[ra+39*4]!=1;i++)M.step();
const r=i=>(M.ram[ra+4*i]|M.ram[ra+4*i+1]<<8|M.ram[ra+4*i+2]<<16|M.ram[ra+4*i+3]<<24)>>>0;
const f=v=>{const b=Buffer.alloc(4);b.writeFloatLE(v);return b.readUInt32LE()};const fr=Math.fround;
const fa=2093,fb=fr(4095-fa);
const T=[['int to float (ui2f)',f(fa)],['float subtract',f(fb)],['float add',f(fr(fa+fb))],['float multiply by 0.5',f(fr(fa*0.5))],['float divide 2093 / 2002',f(fr(fa/fb))],['float divide 1 / 3',f(fr(1/3))],
 ['float multiply 7 x 7',f(49)],['float divide 123456 / 7',f(fr(123456/7))],['float to int (f2iz)',Math.trunc(fr(fr(fa/fb)*1000))],['float greater-than (true)',1],['float less-than (false)',0],['int to float, negative',f(-5)],
 ['float divide 1 / 7',f(fr(1/7))],['float divide 4095 / 2002',f(fr(4095/fb))],['float divide 2002 / 2093',f(fr(fb/fa))],['float multiply x 10',f(fr(fa*10))]];
let P=0,F=0;const ok=(n,c,x)=>{if(c){P++;console.log('PASS '+n)}else{F++;console.log('FAIL '+n+'   got '+x)}};
ok('soft-float test program finishes',M.ram[ra+39*4]==1&&!M.halted,M.halted);
T.forEach(([n,w],i)=>ok('libgcc '+n,r(i)===(w>>>0),'0x'+r(i).toString(16)+' want 0x'+(w>>>0).toString(16)));
ok('16-bit shifts inside an IT block leave the flags alone (NZCV stays 0110)',r(16)===6,r(16).toString(2));
console.log(F?'FAIL float: '+F:'PASS all '+P+' soft-float / IT-flag checks');process.exit(F?1:0);
