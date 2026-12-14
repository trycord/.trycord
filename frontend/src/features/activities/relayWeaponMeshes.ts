import type { Tagger } from './relayModels';

export type MeshFace = { points: { x:number; y:number; z:number }[]; color:string };
type Ring = [x:number, y:number, halfHeight:number, halfDepth:number];
type Material = 'steel' | 'dark' | 'trim' | 'power';
type Part = [Material, Ring[]];

const steel = ['#77848e','#758694','#414b58','#313944','#4a5766','#5b6972','#8e9ba3','#9baab3'];
const dark = ['#3a4651','#37444c','#1d2630','#171f28','#2b3641','#46525c','#59646c','#495760'];
const trim = ['#abb7bf','#9eacb4','#505c66','#414d5a','#687786','#8998a0','#b1bec3','#c1cccf'];
const ember = ['#ffcc91','#eda471','#ba7255','#8c4c3e','#a86650','#e69564','#ffdba8','#f8be84'];
const frostCell = ['#b2f6ff','#82def2','#538fa0','#366772','#4f7c8e','#6bc6d9','#d0fbff','#a2e8f2'];
function ring([x,y,h,d]:Ring): MeshFace['points'] {
  const ch=h*.29, cd=d*.29;
  return [[-h+ch,-d],[-h,-d+cd],[-h,d-cd],[-h+ch,d],
    [h-ch,d],[h,d-cd],[h,-d+cd],[h-ch,-d]].map(([dy,z])=>({x,y:y+dy!,z:z!}));
}
function segment(rings:Ring[], colors:string[]):MeshFace[] {
  const slices=rings.map(ring), first=slices[0]!, last=slices.at(-1)!;
  const faces:MeshFace[]=[{ points:first,color:colors[2]! },{points:[...last].reverse(),color:colors[6]!}];
  for(let i=1;i<slices.length;i++){
    const a=slices[i-1]!,b=slices[i]!;
    for(let n=0;n<8;n++){
      const m=(n+1)%8;
      faces.push({points:[a[n]!,b[n]!,b[m]!,a[m]!],color:colors[n]!});
    }
  }
  return faces;
}
const designs:Record<Tagger,Part[]>={
  carbine:[
    ['dark',[[-2.08,-.11,.20,.21],[-1.76,-.065,.31,.29],[-1.18,.025,.32,.28],[-.96,.06,.22,.21]]],
    ['steel',[[-1.37,.07,.28,.33],[-.88,.15,.39,.39],[.37,.16,.34,.36],[.66,.15,.24,.31]]],
    ['trim',[[-1.15,.42,.08,.18],[-.78,.53,.105,.25],[.10,.50,.1,.23]]],
    ['dark',[[.33,.16,.22,.25],[1.68,.22,.14,.18],[1.98,.25,.12,.17]]],
    ['power',[[1.27,.20,.137,.193],[1.59,.22,.14,.198]]],
    ['steel',[[1.65,.23,.17,.22],[1.92,.24,.20,.28],[2.12,.25,.15,.24]]],
    ['steel',[[-.92,-.41,.20,.125],[-.80,-.31,.26,.17],[-.38,-.24,.15,.19]]],
  ],
  sidearm:[
    ['dark',[[-1.04,-.29,.34,.22],[-.78,-.32,.42,.235],[-.49,-.23,.25,.23],[-.31,-.075,.13,.18]]],
    ['steel',[[-1.23,.13,.17,.235],[-.95,.19,.28,.29],[.57,.17,.25,.32],[.92,.15,.19,.25]]],
    ['trim',[[-1.10,.36,.065,.185],[-.66,.41,.062,.22],[.51,.39,.058,.24]]],
    ['power',[[-.14,.135,.17,.318],[.54,.13,.155,.331]]],
    ['dark',[[.69,.13,.20,.29],[.93,.16,.23,.30],[1.12,.16,.15,.23]]],
  ],
  compact:[
    ['steel',[[-1.43,.05,.22,.30],[-1.05,.11,.33,.41],[.38,.14,.27,.39],[.98,.17,.22,.32]]],
    ['dark',[[-1.21,-.19,.25,.28],[-.81,-.32,.31,.27],[.05,-.27,.25,.24]]],
    ['trim',[[-.99,.40,.07,.23],[-.61,.53,.092,.29],[.34,.49,.07,.22]]],
    ['power',[[.14,.15,.20,.397],[.62,.17,.20,.397],[.88,.17,.15,.342]]],
    ['steel',[[.92,.14,.22,.37],[1.23,.16,.25,.37],[1.44,.17,.16,.29]]],
    ['trim',[[-1.33,-.105,.075,.29],[-1.12,-.14,.082,.378],[-.67,-.18,.075,.382]]],
  ],
  bullpup:[
    ['steel',[[-1.59,.12,.35,.30],[-1.18,.15,.51,.43],[-.52,.11,.51,.43],[.38,.16,.24,.34]]],
    ['power',[[-1.11,.12,.24,.441],[-.62,.12,.24,.449],[-.43,.14,.18,.371]]],
    ['trim',[[-1.32,.57,.10,.24],[-.96,.66,.085,.29],[-.16,.47,.074,.30],[.53,.39,.07,.24]]],
    ['dark',[[-.28,-.43,.21,.23],[.04,-.41,.27,.24],[.24,-.23,.17,.23],[.52,-.10,.09,.19]]],
    ['steel',[[.29,.14,.22,.32],[.78,.19,.22,.34],[1.32,.22,.19,.29],[1.52,.24,.12,.21]]],
    ['trim',[[1.15,.24,.15,.30],[1.41,.27,.18,.33],[1.64,.25,.14,.27]]],
  ],
  scout:[
    ['dark',[[-2.09,-.08,.22,.19],[-1.76,-.08,.28,.23],[-1.35,.01,.16,.19],[-1.10,.09,.115,.155]]],
    ['steel',[[-1.54,.09,.21,.26],[-.97,.16,.27,.34],[-.16,.23,.26,.29],[.37,.24,.17,.25]]],
    ['trim',[[-.99,.49,.092,.17],[-.56,.60,.09,.24],[.02,.52,.085,.19],[.24,.43,.068,.15]]],
    ['power',[[-.46,.18,.132,.328],[.04,.21,.124,.286]]],
    ['steel',[[.07,.23,.146,.24],[1.46,.26,.09,.16],[2.06,.30,.088,.145]]],
    ['trim',[[1.75,.28,.118,.181],[2.01,.31,.148,.209],[2.20,.31,.101,.165]]],
    ['dark',[[-1.09,-.36,.16,.12],[-.82,-.26,.24,.17],[-.54,-.17,.132,.155]]],
  ],
};
// Mirrored exterior panels only. Each plate has a clipped frame and a
// separate raised inlay, giving the silhouettes readable accents at small size.
type Plate = [left:number, right:number, y:number, h:number, z:number, endDepth:number, lit:boolean];
const plates: Record<Tagger, Plate[]> = {
  carbine: [[-.75,-.10,.19,.09,.390,.377,false],[-.60,-.27,.20,.027,.399,.393,true],[1.68,1.90,.255,.035,.231,.267,false]],
  sidearm: [[-.86,-.27,.20,.078,.304,.319,false],[-.81,-.63,.19,.035,.311,.319,true],[-.53,-.35,.19,.035,.319,.325,true]],
  compact: [[-.99,-.35,.16,.12,.416,.412,false],[-.88,-.73,.19,.048,.424,.423,true],[-.67,-.52,.19,.048,.424,.419,true],[-.46,-.31,.19,.048,.419,.415,true]],
  bullpup: [[-1.11,-.56,.14,.12,.454,.456,false],[-1.01,-.66,.200,.033,.462,.463,true],[-1.01,-.66,.09,.033,.462,.463,true],[.37,.78,.20,.055,.352,.354,false]],
  scout: [[-.88,-.26,.205,.068,.346,.329,false],[-.76,-.55,.214,.031,.353,.346,true],[-.18,.18,.245,.031,.329,.277,true],[1.82,2.01,.31,.033,.193,.215,false]],
};
function panel([left,right,y,h,z,endDepth,lit]: Plate, powered: string[]): MeshFace[] {
  return [-1,1].flatMap(side => {
    const corners = (inset: number, raise: number) => {
      const l=left+inset, r=right-inset, ht=h-inset*.25, cut=Math.min((r-l)*.16,ht);
      const points=[[l,y-ht*.5],[l+cut,y-ht],[r-cut,y-ht],[r,y-ht*.45],
        [r,y+ht*.5],[r-cut,y+ht],[l+cut,y+ht],[l,y+ht*.5]].map(([x,yy])=>({
          x:x!, y:yy!, z:side*(z+(endDepth-z)*(x!-left)/(right-left)+raise),
        }));
      return side === 1 ? points : points.reverse();
    };
    return [
      {points:corners(0,0),color:lit ? dark[3]! : trim[2]!},
      {points:corners((right-left)*.07,.004),color:lit ? powered[0]! : steel[4]!},
    ];
  });
}
const cache = new Map<string, readonly MeshFace[]>();
export function weaponMesh(id: Tagger, frost?: boolean): readonly MeshFace[] {
  const key=id+(frost?' frost':' ember');
  const existing=cache.get(key);
  if(existing) return existing;
  const palette={steel,dark,trim,power:frost?frostCell:ember};
  const faces=designs[id].flatMap(([material,rings])=>segment(rings,palette[material]));
  for(const plate of plates[id]) faces.push(...panel(plate,palette.power));
  cache.set(key,faces);
  return faces;
}
