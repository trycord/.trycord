import { ExtrudeGeometry, Shape } from 'three';

type Point = readonly [number, number];
type Vector = readonly [number, number, number];
export type ScraplineStructuralShape = 'armorShell' | 'wedge' | 'corner';
type Piece = {
  shape: ScraplineStructuralShape;
  finish: 'ceramic' | 'gasket' | 'accent';
  at: Vector;
  size: Vector;
};

function planar(points: readonly Point[], depth: number, bevel: number) {
  const outline = new Shape();
  outline.moveTo(...points[0]!);
  for (const point of points.slice(1)) outline.lineTo(...point);
  outline.closePath();
  const geometry = new ExtrudeGeometry(outline, { depth, bevelEnabled:true, bevelThickness:bevel, bevelSize:bevel, bevelSegments:1, steps:1 });
  geometry.translate(0,0,-depth/2);
  return geometry;
}

/** All meshes use a normalized cell. The Workshop's placed-part transform owns
 * half-cell versus retained full-cell scale, never these source silhouettes. */
export function createScraplineStructuralMeshes(): Record<ScraplineStructuralShape,ExtrudeGeometry> {
  const plate = planar([[-.40,-.48],[.40,-.48],[.48,-.40],[.48,.40],
    [.40,.48],[-.40,.48],[-.48,.40],[-.48,-.40]], .956, .014);
  plate.rotateX(-Math.PI/2);
  // 0.46 rise over 0.94 run: 26 degrees, not the former steep full-height wedge.
  const wedge = planar([[-.47,-.473],[.47,-.473],[.47,-.02],[-.47,.44]], .928, .014);
  wedge.rotateY(-Math.PI/2);
  const corner = planar([[-.477,-.477],[.477,-.477],[-.477,.477]], .956, .014);
  corner.rotateX(-Math.PI/2);
  return {armorShell:plate, wedge, corner};
}

const layer = (shape: ScraplineStructuralShape, finish: Piece['finish'], y: number, lift: number, width: number): Piece =>
  ({shape,finish,at:[0,y,0],size:[width,lift,width]});

export const scraplineStructuralPieces = {
  cube:[
    layer('armorShell','gasket',-.415,.148,.993),
    layer('armorShell','accent',-.323,.065,.992),
    layer('armorShell','ceramic',.092,.80,.983),
  ],
  wedge:[
    layer('armorShell','gasket',-.447,.084,.987),
    layer('armorShell','accent',-.381,.067,.985),
    layer('wedge','ceramic',.026,.916,.978),
  ],
  corner:[
    layer('corner','gasket',-.415,.148,.993),
    layer('corner','accent',-.315,.088,.991),
    layer('corner','ceramic',.047,.72,.981),
  ],
  armor:[
    layer('armorShell','gasket',-.406,.17,.993),
    layer('armorShell','accent',-.28,.092,.992),
    layer('armorShell','ceramic',.005,.49,.977),
    layer('armorShell','ceramic',.317,.14,.904),
  ],
} satisfies Record<string,Piece[]>;
