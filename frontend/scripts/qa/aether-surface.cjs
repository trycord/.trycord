// Fixture compares raw WebGL pixels with an earlier renderer in the same scene.
const assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const path=require('node:path'),fs=require('node:fs/promises'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../..');
assert.ok(process.env.CHROME_BIN,'Set CHROME_BIN to a Chromium executable');
const comparison=process.argv[2]||'713cf44';
const file=path.join(root,'frontend/src/features/activities/.relayBaselineTmp.ts');
(async()=>{const {createServer}=await import(root+'/frontend/node_modules/vite/dist/node/index.js');
const s=await createServer({configFile:false,root:root+'/frontend',server:{host:'127.0.0.1',port:10591}});await fs.writeFile(file,execFileSync('git',['show',comparison+':frontend/src/features/activities/relayWebGL.ts'],{cwd:root}),{flag:'wx'});
try{await s.listen();
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{const p=await b.newPage();await p.goto('http://127.0.0.1:10591/');const r=await p.evaluate(async()=>{
const base=await import('/src/features/activities/.relayBaselineTmp.ts'),now=await import('/src/features/activities/relayWebGL.ts');
const look={player:{x:0,y:2.6,z:0},yaw:0,pitch:-.85};
let changed={};
for(const level of [0,1,2,3,4]){
 changed[level]=[];
 for(const material of [1,2,3,4]){
 const scene=[{points:[{x:-3,y:0,z:.4},{x:3,y:0,z:.4},{x:3,y:0,z:7},{x:-3,y:0,z:7}],normal:{x:0,y:1,z:0},color:'#546575',material}];
 const frames=[];
 for(const m of [base,now]){
 const c=document.createElement('canvas');c.width=360;c.height=240;const g=c.getContext('2d');
 if(!m.paintRelayWorld(g,look,scene,[],'#080c16',level,360,240))throw Error('WebGL shader unavailable');
 frames.push(g.getImageData(0,0,360,240).data);m.disposeRelayWorld(c);
 }
 let delta=0,peak=0;for(let i=0;i<frames[0].length;i+=4){const d=frames[1][i]-frames[0][i];if([0,1,2,3].some(j=>frames[1][i+j]!==frames[0][i+j]))delta++;peak=Math.max(peak,d);}
 changed[level].push([delta,peak]);
 }}return changed;});
 console.log(r);for(const l of [0,1,2])assert.ok(r[l].every(([d])=>d===0));for(const l of [3,4])assert.ok(r[l].every(([d])=>d>0));assert.ok(r[4][3][1]>r[4][2][1]);
}finally{await b.close();}
}finally{await s.close(); await fs.unlink(file);}})().catch(e=>{console.error(e);process.exit(1)});
