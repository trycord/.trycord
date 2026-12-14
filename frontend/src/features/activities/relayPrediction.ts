import type { Arena } from './relayMaps';

// Deliberately bounded projection for the lightweight renderer only.
// The server never uses this position for collision or scoring.
export function projectRelayCamera(arena:Arena, x:number,y:number,axisX:number,axisY:number,seconds:number) {
  const distance=172*Math.max(0,Math.min(.11,seconds))/Math.max(1,Math.hypot(axisX,axisY));
  const open=(nx:number,ny:number)=>nx>=12&&nx<=arena.width-12&&ny>=12&&ny<=arena.height-12
    &&!arena.walls.some(wall=>nx>wall.x-12&&nx<wall.x+wall.w+12&&ny>wall.y-12&&ny<wall.y+wall.h+12);
  const nx=x+axisX*distance,ny=y+axisY*distance;
  const px=open(nx,y)?nx:x;
  return {x:px,y:open(px,ny)?ny:y};
}
