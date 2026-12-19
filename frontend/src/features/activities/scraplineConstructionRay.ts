import {scraplineCellKey,type ScraplinePoint} from './scraplineAssembly';

export const SCRAPLINE_BUILD_FLOOR=.045;
export const SCRAPLINE_BUILD_REACH=15;
export type ScraplineFaceHit={cell:ScraplinePoint;normal:ScraplinePoint;adjacent:ScraplinePoint};
type Axis=keyof ScraplinePoint;
const axes=['x','y','z'] as const;
const finitePoint=({x,y,z}:ScraplinePoint)=>Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z);

/** Traverse exact occupied cells rather than raycasting thousands of render
 * meshes. World grid centers are (x,y+.5+floor,z). Camera floats never persist
 * into blueprints; only the integer face and its integer neighbor are returned. */
export function rayScraplineConstruction(origin:ScraplinePoint,look:ScraplinePoint,occupied:ReadonlySet<string>,reach=SCRAPLINE_BUILD_REACH):ScraplineFaceHit|null{
  if(!finitePoint(origin)||!finitePoint(look)||!Number.isFinite(reach)||reach<=0)return null;
  const length=Math.hypot(look.x,look.y,look.z);
  if(length<1e-8)return null;
  const dir={x:look.x/length,y:look.y/length,z:look.z/length};
  const u={x:origin.x+.5,y:origin.y-SCRAPLINE_BUILD_FLOOR,z:origin.z+.5};
  const step={x:Math.sign(dir.x),y:Math.sign(dir.y),z:Math.sign(dir.z)};
  const cell={x:Math.floor(u.x),y:Math.floor(u.y),z:Math.floor(u.z)};
  const delta={x:1/Math.abs(dir.x),y:1/Math.abs(dir.y),z:1/Math.abs(dir.z)};
  const first=(axis:Axis)=>step[axis]===0?Infinity:step[axis]>0?(cell[axis]+1-u[axis])*delta[axis]:(u[axis]-cell[axis])*delta[axis];
  const next={x:first('x'),y:first('y'),z:first('z')};
  // Flight may start inside a part. Ignore all clipped interiors until the ray
  // has entered empty space; otherwise the next target would be through a wall.
  let clear=!occupied.has(scraplineCellKey(cell.x,cell.y,cell.z));
  const maxRange=Math.min(reach,64);
  for(let i=0;i<196;i++){
    const t=Math.min(next.x,next.y,next.z);
    if(t>maxRange||!Number.isFinite(t))return null;
    const crossed=axes.filter(axis=>next[axis]-t<1e-8);
    const prev={...cell};
    for(const axis of crossed){cell[axis]+=step[axis];next[axis]+=delta[axis];}
    if(!occupied.has(scraplineCellKey(cell.x,cell.y,cell.z))){clear=true;continue;}
    if(!clear)continue;
    // At edges/corners, prefer the steepest entry face with an empty adjacent
    // cell. Fixed axis order breaks exact ties independent of frame rate.
    const options=crossed.slice().sort((a,b)=>Math.abs(dir[b])-Math.abs(dir[a]));
    for(const axis of options){
      const adjacent={...cell,[axis]:prev[axis]};
      if(occupied.has(scraplineCellKey(adjacent.x,adjacent.y,adjacent.z)))continue;
      const normal={x:0,y:0,z:0};normal[axis]=-step[axis];
      return {cell:{...cell},normal,adjacent};
    }
    return null;
  }
  return null;
}
