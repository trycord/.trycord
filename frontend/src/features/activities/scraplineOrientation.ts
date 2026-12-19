export type ScraplineAxis='x'|'y'|'z';
export type ScraplineVector=Readonly<{x:number;y:number;z:number}>;
export type ScraplineBasis=readonly [right:ScraplineVector,up:ScraplineVector,forward:ScraplineVector];
const vector=(x:number,y:number,z:number):ScraplineVector=>Object.freeze({x:x||0,y:y||0,z:z||0});
const X=vector(1,0,0),Y=vector(0,1,0),Z=vector(0,0,1);
const inverse=({x,y,z}:ScraplineVector)=>vector(-x,-y,-z);
const dot=(a:ScraplineVector,b:ScraplineVector)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cross=(a:ScraplineVector,b:ScraplineVector)=>vector(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
const key=(basis:ScraplineBasis)=>basis.map(({x,y,z})=>[x,y,z].join(',')).join('|');
const basis=(up:ScraplineVector,forward:ScraplineVector):ScraplineBasis=>Object.freeze([cross(up,forward),up,forward]);

// These first four entries are the original positive Three.js yaw order.
// The remaining twenty are append-only for archive stability.
const old=[basis(Y,Z),basis(Y,X),basis(Y,inverse(Z)),basis(Y,inverse(X))];
const axes=[X,Y,Z,inverse(X),inverse(Y),inverse(Z)];
const orientations=Object.freeze([
  ...old,...[inverse(Y),X,inverse(X),Z,inverse(Z)].flatMap(up=>axes.filter(f=>dot(up,f)===0).map(f=>basis(up,f))),
]);
const ids=new Map(orientations.map((value,i)=>[key(value),i]));
export const SCRAPLINE_ROTATION_COUNT=orientations.length;
export function scraplineOrientationValid(value:unknown):value is number {
  return typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<SCRAPLINE_ROTATION_COUNT;
}
export function scraplineBasis(rotation:number):ScraplineBasis {
  return orientations[scraplineOrientationValid(rotation)?rotation:0]!;
}
function rotatePositive([r,u,f]:ScraplineBasis,axis:ScraplineAxis):ScraplineBasis {
  if(axis==='x')return [r,f,inverse(u)];
  if(axis==='y')return [inverse(f),u,r];
  return [u,inverse(r),f];
}
/** Right-handed local quarter turns, not global Euler angles. */
export function turnScraplineRotation(rotation:number,axis:ScraplineAxis,step=1):number {
  if(!scraplineOrientationValid(rotation)||!Number.isSafeInteger(step))return 0;
  let b=scraplineBasis(rotation);
  for(let n=(step%4+4)%4;n>0;n--)b=rotatePositive(b,axis);
  return ids.get(key(b))!;
}
const reflect=(v:ScraplineVector,axis:ScraplineAxis)=>
  vector(v.x*(axis==='x'?-1:1),v.y*(axis==='y'?-1:1),v.z*(axis==='z'?-1:1));
/** Global reflection plus one local-right reflection restores handedness.
 * Parts have symmetric local-right cross-sections; up and forward mirror
 * exactly rather than twisting a wedge, axle or tread on the duplicate. */
export function mirrorScraplineRotation(rotation:number,axis:ScraplineAxis):number {
  if(!scraplineOrientationValid(rotation))return 0;
  const [r,u,f]=scraplineBasis(rotation);
  return ids.get(key([inverse(reflect(r,axis)),reflect(u,axis),reflect(f,axis)]))!;
}
