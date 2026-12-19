// Original, nonfunctional energy-prop geometry. Art coordinates only:
// +X is silhouette-forward, +Y up, and Z is lateral. No physical dimensions.
export type RelayExtraArtId='arc-pistol'|'ion-pistol'|'arc-blade';
type XY=readonly [number,number];
export type RelayKitPart=readonly ['shell'|'frame'|'edge'|'inset'|'signal',number,number,readonly XY[]];

const clip=(x0:number,y0:number,x1:number,y1:number,c:number):readonly XY[]=>[
  [x0+c,y0],[x1-c,y0],[x1,y0+c],[x1,y1-c],
  [x1-c,y1],[x0+c,y1],[x0,y1-c],[x0,y0+c],
];
const solid=(finish:RelayKitPart[0],depth:number,shape:readonly XY[]):RelayKitPart=>[finish,0,depth,shape];
const pair=(finish:RelayKitPart[0],z:number,shape:readonly XY[],depth=.012):RelayKitPart[]=>[
  [finish,z,depth,shape],[finish,-z,depth,shape],
];
const band=(x:number,y:number,z:number,lean=0)=>pair('edge',z,[
  [x,y],[x+.026,y+.004],[x+.026+lean,y+.105],[x+lean,y+.108],
]);

// Arc: proximal porcelain slab, long graphite fascia and inset status bar.
// Ion: compact dark perimeter and split ceramic cheeks with a tall offset crown.
// Blade: short enclosed hilt with three discontinuous field volumes and a
// bevelled offset tip. Pixel glyphs, licensed logos and outside geometry absent.
export const relayRectangularKit:Record<RelayExtraArtId,readonly RelayKitPart[]>={
  'arc-pistol':[
    solid('frame',.209,clip(-1.06,-.107,1.19,.265,.044)),
    solid('shell',.229,[[-1.11,.208],[-1.049,.362],[.61,.362],[.97,.313],[1.10,.248],[1.07,.171],[-1.041,.168]]),
    solid('inset',.178,[[-.99,.04],[-.61,.041],[-.55,-.076],[-.67,-.289],[-.71,-.638],[-.80,-.713],[-1.105,-.675],[-1.126,-.494],[-1.033,-.126]]),
    solid('edge',.193,clip(-1.13,-.748,-.723,-.622,.049)),
    solid('frame',.222,clip(.93,-.040,1.227,.261,.049)),
    ...pair('inset',.229,clip(-.963,.192,.976,.246,.021)),
    ...pair('shell',.221,clip(-.40,-.044,.82,.063,.029)),
    ...pair('edge',.248,clip(.009,.186,.734,.215,.012)),
    ...pair('signal',.252,clip(-.60,.190,-.269,.215,.011),.008),
    ...pair('inset',.209,[[-1.043,-.402],[-.804,-.373],[-.779,-.576],[-1.054,-.590]]),
    ...Array.from({length:5},(_,i)=>band(.105+i*.118,.250,.241,-.018)).flat(),
  ],
  'ion-pistol':[
    solid('inset',.204,clip(-1.013,-.092,1.035,.302,.048)),
    solid('frame',.223,clip(-.758,.19,.587,.440,.047)),
    solid('shell',.222,[[-1.041,.176],[-.852,.288],[-.494,.282],[-.254,.221],[.155,.221],[.339,.320],[.889,.320],[1.041,.265],[1.005,.126],[-1.006,.126]]),
    solid('inset',.173,[[-.958,.064],[-.640,.043],[-.561,-.099],[-.656,-.289],[-.687,-.673],[-.854,-.728],[-1.065,-.688],[-1.098,-.526],[-1.040,-.147]]),
    solid('edge',.189,clip(-1.094,-.724,-.696,-.631,.044)),
    solid('frame',.227,clip(.806,-.018,1.074,.304,.049)),
    ...pair('inset',.234,clip(-.380,.269,.249,.38,.030)),
    ...pair('signal',.250,clip(-.288,.303,.151,.323,.009),.007),
    ...pair('edge',.223,clip(-.952,-.041,-.342,.054,.024)),
    ...pair('frame',.244,[[.349,.158],[.527,.227],[.810,.227],[.800,.177],[.49,.136]]),
    ...Array.from({length:4},(_,i)=>band(.39+i*.088,.231,.237,.013)).flat(),
    ...pair('inset',.194,clip(-1.013,-.623,-.786,-.287,.033)),
  ],
  'arc-blade':[
    solid('frame',.161,clip(-1.068,-.125,-.175,.156,.061)),
    solid('inset',.174,clip(-1.118,-.098,-.262,.132,.052)),
    solid('shell',.186,[[-.448,-.202],[-.292,-.239],[.062,-.158],[.212,-.030],[.103,.196],[-.347,.246],[-.455,.132]]),
    solid('edge',.212,clip(-.318,-.177,.074,.181,.036)),
    solid('frame',.157,[[-.125,-.290],[.127,-.290],[.405,-.146],[.406,.113],[.168,.246],[-.122,.245],[-.180,.138],[-.180,-.161]]),
    solid('inset',.121,clip(.155,-.151,.714,.161,.044)),
    ...pair('signal',.196,clip(-.284,.036,-.02,.089,.018),.008),
    ...pair('edge',.181,clip(-1.087,-.048,-.565,.045,.024)),
    // The block forms form broad negative seams, separating the lower
    // luminous rows; the upper interrupted spine never forms a stock sword edge.
    solid('signal',.086,[[.389,-.129],[.602,-.276],[1.091,-.276],[1.157,-.177],[1.10,.042],[.466,.042]]),
    solid('signal',.092,[[1.212,-.269],[1.844,-.269],[1.908,-.181],[1.854,.001],[1.267,.001],[1.199,-.082]]),
    solid('signal',.081,[[1.976,-.238],[2.614,-.238],[2.818,-.096],[2.818,.112],[2.743,.173],[2.051,.095],[1.972,.013]]),
    solid('signal',.088,[[.528,.116],[.682,.222],[1.438,.222],[1.526,.141],[1.472,.093],[.557,.093]]),
    solid('signal',.080,[[1.632,.126],[1.735,.216],[2.285,.216],[2.369,.165],[2.313,.122],[1.656,.087]]),
    ...pair('shell',.105,[[.676,-.188],[1.057,-.188],[1.085,-.156],[1.056,-.144],[.641,-.158]],.006),
    ...pair('shell',.108,[[1.294,-.186],[1.844,-.186],[1.859,-.155],[1.835,-.131],[1.269,-.142]],.006),
    ...pair('shell',.098,[[2.062,-.157],[2.608,-.157],[2.754,-.081],[2.759,-.05],[2.605,-.117],[2.059,-.119]],.006),
  ],
};

// Same selectable Relay carbine, original exterior restyle. The stock,
// broad ceramic shell, billet seams and recessed signal read as one family.
export const relayRectangularCarbine:readonly RelayKitPart[]=[
  solid('inset',.178,[[-2.08,.063],[-2.013,.216],[-1.171,.230],[-1.035,.162],[-1.102,.003],[-1.541,-.063],[-1.859,-.309],[-2.05,-.278]]),
  solid('edge',.171,clip(-2.075,-.323,-1.882,.176,.039)),
  solid('frame',.235,clip(-1.338,-.095,2.104,.263,.052)),
  solid('shell',.266,[[-1.323,.197],[-1.249,.368],[.344,.368],[.444,.317],[1.745,.317],[1.868,.272],[1.901,.206],[1.843,.132],[-1.196,.139]]),
  solid('inset',.163,[[-1.041,.014],[-.697,.036],[-.544,-.066],[-.711,-.306],[-.722,-.617],[-.906,-.671],[-1.058,-.605],[-1.132,-.421],[-1.085,-.156]]),
  solid('frame',.213,[[-.128,-.046],[.946,-.040],[1.419,-.054],[1.534,.011],[1.526,.096],[-.136,.067],[-.210,.001]]),
  solid('frame',.228,clip(1.875,.043,2.123,.337,.051)),
  solid('inset',.213,clip(.971,.253,1.694,.385,.027)),
  ...pair('inset',.276,clip(-1.16,.182,.286,.237,.023)),
  ...pair('inset',.278,clip(.46,.196,1.668,.242,.018)),
  ...pair('signal',.291,clip(-.862,.188,-.491,.211,.009),.007),
  ...pair('shell',.247,clip(.393,-.071,1.547,.084,.032)),
  ...pair('edge',.244,clip(-1.289,-.053,-.948,.076,.026)),
  ...pair('edge',.254,clip(.464,-.056,1.302,-.025,.014)),
  ...Array.from({length:6},(_,i)=>band(.572+i*.151,.212,.280,-.023)).flat(),
];
