import { normalizeScraplineBlueprint,type ScraplinePart } from './scraplineAssembly';

/** Original four-wheeled vehicle assembled from regular workshop parts. */
export const scraplineFactoryRig=normalizeScraplineBlueprint([
  {x:0,y:0,z:0,kind:'core',rotation:0,paint:0},
  ...[-1,1].flatMap(x=>([
    {x,y:0,z:0,kind:'armor',rotation:0,paint:1},
    {x,y:0,z:-1,kind:'beam',rotation:0,paint:0},
    {x,y:0,z:1,kind:'beam',rotation:0,paint:0},
    {x:x*2,y:0,z:1,kind:'wheel',rotation:0,paint:6},
    {x:x*2,y:0,z:-1,kind:'wheel',rotation:0,paint:6},
    {x,y:1,z:0,kind:'armor',rotation:0,paint:1},
    {x,y:1,z:1,kind:'wedge',rotation:2,paint:1},
    {x,y:1,z:-1,kind:'wedge',rotation:0,paint:1},
  ] satisfies ScraplinePart[])),
  {x:0,y:0,z:1,kind:'battery',rotation:0,paint:0},
  {x:0,y:0,z:-1,kind:'battery',rotation:0,paint:0},
  {x:0,y:1,z:0,kind:'armor',rotation:0,paint:6},
  {x:0,y:1,z:1,kind:'wedge',rotation:2,paint:1},
  {x:0,y:1,z:-1,kind:'beam',rotation:0,paint:6},
  {x:0,y:2,z:0,kind:'wedge',rotation:2,paint:6},
] satisfies ScraplinePart[])!;
