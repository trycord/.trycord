/** Deterministic preview terrain. All public dimensions and coordinates are metres. */
export const SCRAPLINE_PROVING_GROUND_HALF_EXTENT_METRES=24;
export const SCRAPLINE_PROVING_GROUND_STEP_METRES=.5;
export const SCRAPLINE_PROVING_GROUND_SPAWN={x:0,z:-16,yaw:0} as const;
export const SCRAPLINE_PROVING_GROUND_ZONES=[
  {id:'hill',label:'Grade hill',x:-12,halfWidth:6},
  {id:'acceleration',label:'Flat acceleration lane',x:0,halfWidth:3.5},
  {id:'rough',label:'Rough lane',x:12,halfWidth:6},
] as const;
const extent=SCRAPLINE_PROVING_GROUND_HALF_EXTENT_METRES;
const step=SCRAPLINE_PROVING_GROUND_STEP_METRES;
const count=extent*2/step+1;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const eased=(v:number)=>{const a=clamp(v);return a*a*(3-2*a);};
const band=(v:number,mid:number,flat:number,fade:number)=>1-eased((Math.abs(v-mid)-flat)/fade);

/** Build the compact lattice once. The middle track and outside apron stay at zero. */
function makeHeights(){
  const data=new Float32Array(count*count);
  for(let j=0;j<count;j++){
    const z=j*step-extent;
    for(let i=0;i<count;i++){
      const x=i*step-extent;
      const hill=1.72*band(x,-12,1.8,4.2)*band(z,6.5,1.1,9.3);
      const rocks=.03+.24*(.55+.45*Math.sin(z*1.72+.57*Math.sin(x*1.25)))*(.69+.31*Math.cos(x*1.48-z*.83))
        +.072*(.5+.5*Math.sin(z*3.00+x*2.35));
      const rough=rocks*band(x,12,2.1,3.8)*band(z,1,13.2,5.3);
      data[i+count*j]=hill+rough;
    }
  }
  return data;
}
const heights=makeHeights();
const at=(x:number,z:number)=>heights[x+count*z]!;

/** Linear interpolation within the exact triangle used by the rendered mesh. */
export function sampleScraplineProvingGround(x:number,z:number):number{
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>=extent||Math.abs(z)>=extent)return 0;
  const gX=(x+extent)/step,gZ=(z+extent)/step;
  const i=Math.min(count-2,Math.floor(gX)),j=Math.min(count-2,Math.floor(gZ));
  const u=gX-i,v=gZ-j;
  if(u+v<=1){
    const base=at(i,j);
    return base+u*(at(i+1,j)-base)+v*(at(i,j+1)-base);
  }
  const base=at(i+1,j+1);
  return base+(1-v)*(at(i+1,j)-base)+(1-u)*(at(i,j+1)-base);
}

/** Returns one bounded immutable-by-convention data mesh, not a graphics API object.
 * Surface positions are still in metres. Renderer divides by metres per cell.
 */
export function buildScraplineProvingGroundMesh(){
  const positions=new Float32Array(count*count*3);
  const uvs=new Float32Array(count*count*2);
  const indices=new Uint16Array((count-1)*(count-1)*6);
  for(let j=0;j<count;j++)for(let i=0;i<count;i++){
    const index=i+j*count;
    positions[index*3]=i*step-extent;
    positions[index*3+1]=at(i,j);
    positions[index*3+2]=j*step-extent;
    uvs[index*2]=i/(count-1);uvs[index*2+1]=j/(count-1);
  }
  let index=0;
  for(let j=0;j<count-1;j++)for(let i=0;i<count-1;i++){
    const a=i+j*count,b=a+1,c=a+count,d=c+1;
    indices[index++]=a;indices[index++]=c;indices[index++]=b;
    indices[index++]=d;indices[index++]=b;indices[index++]=c;
  }
  return {positions,uvs,indices};
}

/** Three routes on the very same ground, used only for art and labels.
 * They are not walls, obstacles, traction modifiers, or gameplay physics.
 */
export function planScraplineProvingMarks(){
  type Mark=readonly [x1:number,z1:number,x2:number,z2:number,width:number,style:'sand'|'ivory'|'primer'];
  const marks:Mark[]=[];
  for(const zone of SCRAPLINE_PROVING_GROUND_ZONES){
    const color=zone.id==='hill'?'sand':zone.id==='rough'?'primer':'ivory';
    for(const side of [-1,1]){
      const x=zone.x+(zone.halfWidth-.13)*side;
      marks.push([x,-20,x,20,.075,color],[x,-20,zone.x+side*.4,-20,.13,color]);
      for(let z=-16;z<=16;z+=4)marks.push([x-side*.50,z,x,z,.09,color]);
    }
    for(let z=-16;z<=18;z+=3.8)marks.push([zone.x,z,zone.x,z+1.25,.085,color]);
  }
  // Alternate wide, flush bands across the rough approach.
  for(let i=-1;i<=1;i++)marks.push([9.8+i*1.15,-11.2,10.45+i*1.15,-10.60,.14,'primer']);
  return marks;
}
