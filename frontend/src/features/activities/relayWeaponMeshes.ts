import type { Tagger } from './relayModels';

export type MeshFace = { points: { x:number; y:number; z:number }[]; color:string };
type Ring = [x:number, y:number, halfHeight:number, halfDepth:number];
type Material = 'steel' | 'dark' | 'trim' | 'power' | 'ceramic';
type Part = [Material, Ring[]];

const steel = ['#78878b','#617783','#3e4c57','#394852','#465964','#596f78','#849494','#9da9a5'];
const dark = ['#42545f','#293842','#202d36','#18252d','#283741','#44555b','#54666b','#64777b'];
const trim = ['#929e9d','#acb9b5','#586569','#48595c','#586a6d','#82918e','#adbbb5','#9dadae'];
const ceramic = ['#929190','#b3b0a7','#b8b2a6','#9a978e','#807c74','#c4c0af','#d6cfba','#a8aba5'];
const ember = ['#ffcc91','#eda471','#ba7255','#8c4c3e','#a86650','#e69564','#ffdba8','#f8be84'];
const frostCell = ['#b2f6ff','#82def2','#538fa0','#366772','#4f7c8e','#6bc6d9','#d0fbff','#a2e8f2'];
function ring([x,y,h,d]:Ring): MeshFace['points'] {
  const shoulder=h*.34, heel=h*.52, cap=d*.42;
  return [[-h+heel,-d],[-h,-d+cap],[-h,d-cap],[-h+heel,d],
    [h-shoulder,d],[h,d-cap*.72],[h,-d+cap*.72],[h-shoulder,-d]]
    .map(([dy,z])=>({x,y:y+dy!,z:z!}));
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
// These are closed, solid shells around invented light-field emitters. The
// noncircular front plates and underframes are silhouette cues, not internals.
const designs:Record<Tagger,Part[]>={
  carbine:[
    ['dark',[[-2.08,-.075,.14,.15],[-1.88,-.075,.185,.21],[-1.47,.02,.205,.20],[-1.13,.09,.16,.17]]],
    ['steel',[[-1.55,.105,.23,.245],[-1.24,.15,.295,.33],[-.65,.12,.305,.338],[.61,.14,.245,.31],[.92,.17,.165,.265]]],
    ['ceramic',[[-1.22,.25,.13,.28],[-.89,.34,.145,.32],[.55,.29,.12,.29],[.82,.25,.071,.24]]],
    ['dark',[[.48,.13,.20,.245],[.76,.12,.19,.260],[1.61,.20,.12,.204],[1.80,.24,.135,.18]]],
    ['power',[[1.31,.195,.037,.199],[1.70,.215,.039,.187]]],
    ['steel',[[1.61,.235,.12,.232],[1.87,.245,.159,.26],[2.12,.25,.10,.170]]],
    ['dark',[[-.96,-.41,.231,.135],[-.80,-.31,.213,.187],[-.46,-.20,.16,.165]]],
  ],
  sidearm:[
    ['dark',[[-1.02,-.26,.24,.171],[-.87,-.30,.37,.19],[-.53,-.23,.275,.188],[-.33,-.105,.145,.15]]],
    ['steel',[[-1.23,.13,.14,.199],[-1.06,.185,.223,.261],[.55,.14,.20,.273],[.86,.14,.11,.214]]],
    ['ceramic',[[-1.09,.255,.088,.21],[-.80,.325,.09,.245],[.37,.27,.078,.245],[.64,.225,.06,.212]]],
    ['power',[[.16,.128,.045,.276],[.54,.133,.04,.282]]],
    ['dark',[[.61,.13,.155,.238],[.87,.13,.188,.29],[1.12,.16,.12,.214]]],
    ['trim',[[-1.01,-.405,.076,.16],[-.84,-.424,.108,.188],[-.67,-.369,.08,.157]]],
  ],
  compact:[
    ['steel',[[-1.43,.04,.175,.21],[-1.12,.08,.255,.297],[-.51,.104,.25,.364],[.46,.13,.218,.36],[.88,.16,.164,.325]]],
    ['dark',[[-1.13,-.22,.151,.22],[-.88,-.27,.243,.249],[-.15,-.245,.194,.232],[.25,-.16,.103,.188]]],
    ['ceramic',[[-1.04,.265,.124,.218],[-.67,.346,.13,.311],[.35,.306,.102,.315],[.67,.252,.083,.286]]],
    ['steel',[[.64,.16,.16,.307],[.85,.153,.212,.43],[1.22,.17,.202,.43],[1.44,.17,.121,.323]]],
    ['power',[[.82,.16,.038,.431],[1.14,.167,.046,.437]]],
    ['trim',[[-1.20,-.11,.064,.272],[-.96,-.13,.071,.313],[-.47,-.15,.064,.355]]],
  ],
  bullpup:[
    ['steel',[[-1.59,.10,.252,.235],[-1.27,.12,.384,.394],[-.63,.143,.406,.409],[.24,.137,.198,.278]]],
    ['power',[[-1.17,.155,.133,.41],[-.82,.168,.17,.429],[-.51,.15,.11,.359]]],
    ['ceramic',[[-1.40,.31,.110,.29],[-1.15,.488,.128,.36],[-.68,.481,.106,.347],[.19,.347,.073,.267]]],
    ['dark',[[-.30,-.421,.163,.16],[-.14,-.38,.257,.208],[.10,-.31,.215,.214],[.30,-.144,.105,.169]]],
    ['steel',[[.13,.13,.194,.275],[.68,.176,.168,.295],[1.24,.21,.128,.244],[1.52,.221,.106,.188]]],
    ['ceramic',[[1.02,.23,.102,.243],[1.36,.259,.156,.286],[1.64,.25,.104,.221]]],
  ],
  scout:[
    ['dark',[[-2.09,-.06,.16,.16],[-1.86,-.05,.224,.255],[-1.40,.016,.143,.192],[-1.17,.085,.075,.150]]],
    ['steel',[[-1.50,.09,.17,.236],[-1.04,.154,.217,.279],[-.10,.202,.210,.274],[.34,.235,.13,.225]]],
    ['dark',[[-.89,.347,.078,.135],[-.58,.385,.105,.176],[.11,.383,.082,.14]]],
    ['ceramic',[[-1.01,.429,.073,.154],[-.65,.523,.088,.199],[-.15,.495,.086,.186],[.20,.441,.058,.127]]],
    ['steel',[[.05,.209,.118,.213],[.55,.252,.110,.197],[1.57,.283,.063,.133],[2.06,.30,.065,.127]]],
    ['trim',[[1.66,.286,.081,.163],[1.95,.316,.137,.205],[2.20,.31,.088,.148]]],
    ['dark',[[-1.10,-.365,.179,.125],[-.89,-.29,.214,.162],[-.58,-.16,.134,.138]]],
  ],
};

type Lens = [x:number, y:number, h:number, w:number, sides:number];
const emitters: Record<Tagger, Lens> = {
  carbine:[2.12,.25,.068,.126,6],
  sidearm:[1.12,.16,.082,.157,8],
  compact:[1.44,.17,.069,.217,4],
  bullpup:[1.64,.25,.082,.138,6],
  scout:[2.20,.31,.063,.096,6],
};
const lensOffset=.009;
export function relayEmitterPoint(id:Tagger):MeshFace['points'][number] {
  const [x,y]=emitters[id];
  return {x:x+lensOffset,y,z:0};
}

function lens([x,y,h,w,sides]:Lens, powered:string[]):MeshFace[] {
  const polygon=(depth:number,scale:number)=>Array.from({length:sides},(_,i)=>{
    const a=-(i+.5)*Math.PI*2/sides;
    return {x:x+depth,y:y+Math.cos(a)*h*scale,z:Math.sin(a)*w*scale};
  }).reverse();
  const rim=polygon(.0005,1.3), shade=polygon(.003,.92), core=polygon(lensOffset,.66);
  const facets=rim.map((p,i)=>{
    const next=(i+1)%sides;
    return {points:[p,rim[next]!,shade[next]!,shade[i]!],color:i%2?dark[2]!:trim[3]!};
  });
  return [...facets,{points:shade,color:powered[3]!},{points:core,color:powered[6]!}];
}

// Mirrored exterior panels only. Each plate has a clipped frame and a
// separate raised inlay, giving the silhouettes readable accents at small size.
type Plate = [left:number, right:number, y:number, h:number, z:number, endDepth:number, lit:boolean];
const plates: Record<Tagger, Plate[]> = {
  carbine: [[-1.11,-.18,.143,.067,.331,.342,false],[-.94,-.63,.146,.03,.337,.343,true],[-.50,-.24,.147,.03,.345,.344,true],[.96,1.48,.175,.034,.243,.220,false]],
  sidearm: [[-.78,.30,.132,.065,.269,.282,false],[-.67,-.50,.135,.028,.272,.274,true],[-.40,-.22,.135,.028,.278,.279,true],[.12,.40,.124,.033,.284,.287,false]],
  compact: [[-.92,.21,.107,.099,.322,.371,false],[-.60,-.45,.125,.043,.363,.369,true],[-.39,-.23,.125,.043,.371,.373,true],[-.17,-.01,.125,.043,.370,.372,true],[.85,1.19,.158,.062,.434,.437,false]],
  bullpup: [[-1.15,-.57,.15,.11,.417,.430,false],[-1.04,-.70,.205,.034,.429,.434,true],[-1.04,-.70,.102,.031,.429,.434,true],[.51,.99,.183,.042,.298,.277,false]],
  scout: [[-1.09,-.17,.173,.062,.283,.284,false],[-.86,-.60,.176,.029,.288,.287,true],[-.48,-.29,.192,.03,.288,.285,true],[.55,1.50,.26,.026,.197,.157,false],[1.79,1.98,.307,.025,.19,.209,true]],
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
  const palette={steel,dark,trim,ceramic,power:frost?frostCell:ember};
  const faces=designs[id].flatMap(([material,rings])=>segment(rings,palette[material]));
  for(const plate of plates[id]) faces.push(...panel(plate,palette.power));
  faces.push(...lens(emitters[id],palette.power));
  cache.set(key,faces);
  return faces;
}
