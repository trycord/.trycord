import { LatheGeometry, Vector2 } from 'three';

type Vector = readonly [number, number, number];
export type ScraplinePropulsionShape = 'tire' | 'rim' | 'shroud' | 'exhaust';
type Shape = ScraplinePropulsionShape | 'cylinder' | 'impeller';
type Finish = 'paint' | 'rail' | 'rubber' | 'pearl' | 'cyan' | 'accent';
type Piece = { shape: Shape; finish: Finish; at: Vector; size: Vector; roll?: number; spin?: Vector; tread?: number };

const axle: Vector = [0, -.014, 0];
const rimRoll = Math.PI / 2;
const sides = [-1, 1] as const;
const wheelShell = (side: number, x: number, diameter: number, width: number, finish: Finish, shape: Shape): Piece =>
  ({ shape, finish, at: [side*x, axle[1], 0], size: [diameter,width,diameter], roll: rimRoll, spin: axle });

export const scraplineWheelPieces: Piece[] = [
  {shape:'tire',finish:'rubber',at:axle,size:[.95,.73,.95],roll:rimRoll,spin:axle},
  ...sides.flatMap(side=>[
    wheelShell(side,.371,.742,.106,'accent','rim'),
    wheelShell(side,.394,.596,.080,'pearl','rim'),
    wheelShell(side,.433,.228,.039,'rail','cylinder'),
  ]),
];

export const scraplineThrusterPieces: Piece[] = [
  {shape:'shroud',finish:'pearl',at:[0,0,-.076],size:[.974,.974,.744]},
  {shape:'shroud',finish:'accent',at:[0,0,-.076],size:[.983,.983,.080]},
  // The emissive cup opens toward -Z, opposing the existing +Z thrust axis.
  {shape:'exhaust',finish:'cyan',at:[0,0,-.255],size:[.735,.735,.354]},
  {shape:'impeller',finish:'rail',at:[0,0,.203],size:[.70,.70,.31]},
];

function lathe(profile: ReadonlyArray<readonly [number,number]>, segments: number, thrustAxis = false) {
  const mesh = new LatheGeometry(profile.map(([r,y])=>new Vector2(r,y)),segments);
  if(thrustAxis)mesh.rotateX(Math.PI/2);
  return mesh;
}

/** All four meshes are shared by instances. Profiles wrap around their axes;
 * rounded silhouette comes from profile curvature, not high-poly attachments. */
export function createScraplinePropulsionMeshes(): Record<ScraplinePropulsionShape,LatheGeometry> {
  return {
    tire: lathe([[0,-.50],[.29,-.50],[.394,-.483],[.459,-.425],[.492,-.329],
      [.50,-.22],[.50,.22],[.492,.329],[.459,.425],[.394,.483],[.29,.50],[0,.50]],32),
    rim: lathe([[0,-.50],[.38,-.50],[.462,-.40],[.50,-.18],[.50,.18],
      [.462,.40],[.38,.50],[0,.50]],28),
    shroud: lathe([[.369,-.50],[.414,-.50],[.469,-.468],[.499,-.323],[.50,-.17],
      [.49,.035],[.462,.327],[.41,.50],[.337,.50],[.32,.37],[.338,.09],
      [.35,-.19],[.367,-.37],[.369,-.50]],36,true),
    exhaust: lathe([[0,.37],[.14,.36],[.27,.27],[.39,.10],[.46,-.08],[.50,-.26],[.50,-.43],
      [.47,-.50]],32,true),
  };
}
