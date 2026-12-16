import {
  AdditiveBlending, AmbientLight, BoxGeometry, Color, CylinderGeometry, DataTexture,
  DirectionalLight, ExtrudeGeometry, Group, LinearFilter, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Points, PointsMaterial, BufferGeometry, Float32BufferAttribute,
  Scene, Shape, Sprite, SpriteMaterial, Vector3, type BufferGeometry as Geometry,
  type Material,
} from 'three';

export type PreviewEffect = 'pulse' | 'beam';
const duration = 1800;
const Y = new Vector3(0, 1, 0);

/** Presentation-only fleet diorama. It consumes no campaign orders or resources. */
export function makeAndromedaShipPreview() {
  const scene = new Scene();
  scene.background = new Color('#080d1a');
  const hulls = new Group();
  scene.add(hulls, new AmbientLight('#b7c8f4', 1.7));
  const key = new DirectionalLight('#e4f2ff', 3.2);
  key.position.set(6, 9, 5);
  const fill = new DirectionalLight('#6682d0', 2);
  fill.position.set(-5, 1, -6);
  scene.add(key, fill);
  const geometries: Geometry[] = [], materials: Material[] = [];
  function geometry<T extends Geometry>(g: T) { geometries.push(g); return g; }
  function material<T extends Material>(m: T) { materials.push(m); return m; }
  const bytes = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const r = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 15.5);
    bytes.set([255, 255, 255, Math.round(220 * Math.max(0, 1 - r) ** 2)], (y * 32 + x) * 4);
  }
  const glow = new DataTexture(bytes, 32, 32);
  glow.minFilter = glow.magFilter = LinearFilter;
  glow.needsUpdate = true;

  let seed = 62913;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const points: number[] = [];
  for (let i = 0; i < 460; i++) {
    const y = random() * 2 - 1, angle = random() * 2 * Math.PI, r = Math.sqrt(1 - y * y);
    points.push(Math.cos(angle) * r * 92, y * 92, Math.sin(angle) * r * 92);
  }
  scene.add(new Points(
    geometry(new BufferGeometry()).setAttribute('position', new Float32BufferAttribute(points, 3)),
    material(new PointsMaterial({ color: '#49648c', size: 1.25, sizeAttenuation: false })),
  ));

  const plate = material(new MeshStandardMaterial({ color: '#536779', metalness: .48, roughness: .45 }));
  const seam = material(new MeshStandardMaterial({ color: '#1d293b', metalness: .24, roughness: .64 }));
  const armour = material(new MeshStandardMaterial({ color: '#96aab7', metalness: .36, roughness: .42 }));
  const copper = material(new MeshStandardMaterial({ color: '#ab7352', metalness: .46, roughness: .44 }));
  const cyan = material(new MeshBasicMaterial({ color: '#8defff', toneMapped: false }));
  const amber = material(new MeshBasicMaterial({ color: '#ffd7a3', toneMapped: false }));
  const caseGeometry = geometry(new CylinderGeometry(.30, .40, .78, 9, 1));
  caseGeometry.rotateZ(Math.PI / 2);
  const exhaustGeometry = geometry(new CylinderGeometry(.20, .25, .20, 9, 1));
  exhaustGeometry.rotateZ(Math.PI / 2);
  const boxGeo = geometry(new BoxGeometry(1, 1, 1));
  function box(group: Group, m: Material, size: [number, number, number], at: [number, number, number]) {
    const mesh = new Mesh(boxGeo, m);
    mesh.scale.set(...size); mesh.position.set(...at); group.add(mesh);
    return mesh;
  }
  function panel(coords: readonly (readonly [number, number])[], depth: number) {
    const shape = new Shape();
    coords.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y));
    shape.closePath();
    const g = geometry(new ExtrudeGeometry(shape, {
      depth, steps: 1, bevelEnabled: true, bevelSize: .09, bevelThickness: .06, bevelSegments: 2,
    }));
    g.rotateX(Math.PI / 2);
    return g;
  }
  const length = panel([[-2.2,-.63],[-1.85,-1.2],[-.50,-1.18],[1.68,-.52],[2.46,-.23],
    [2.46,.23],[1.68,.52],[-.50,1.18],[-1.85,1.2],[-2.2,.63]], .66);
  const flightDeck = panel([[-1.8,-.52],[-.39,-.68],[1.52,-.30],[1.9,-.15],
    [1.9,.15],[1.52,.30],[-.39,.68],[-1.8,.52]], .32);
  const prow = panel([[-1.74,-.45],[-1.1,-.70],[.50,-.49],[2.01,-.19],
    [2.27,0],[2.01,.19],[.50,.49],[-1.1,.70],[-1.74,.45]], .45);
  function engine(group: Group, z: number, tone: 'ice' | 'ember') {
    const housing = new Mesh(caseGeometry, seam);
    housing.position.set(-2.01, -.06, z);
    const exhaust = new Mesh(exhaustGeometry, tone === 'ice' ? cyan : amber);
    exhaust.position.set(-2.48, -.06, z);
    const light = new Sprite(material(new SpriteMaterial({
      map: glow, color: tone === 'ice' ? '#3dbeff' : '#ff6738', blending: AdditiveBlending,
      transparent: true, opacity: .84, depthWrite: false, toneMapped: false,
    })));
    light.position.set(-2.59, -.06, z); light.scale.setScalar(1.05);
    group.add(housing, exhaust, light);
  }

  function ship(tone: 'ice' | 'ember') {
    const g = new Group();
    const body = new Mesh(tone === 'ice' ? length : prow, plate);
    body.position.y = .34;
    const deck = new Mesh(flightDeck, tone === 'ice' ? armour : copper);
    deck.position.y = .61; deck.scale.z = tone === 'ice' ? 1 : .68;
    g.add(body, deck);
    box(g, seam, [1.17, .24, .45], [-.46, .71, 0]);
    box(g, tone === 'ice' ? cyan : amber, [.40, .055, .39], [0, .85, 0]);
    for (const sign of [-1, 1]) {
      const z = sign * (tone === 'ice' ? .74 : .50);
      engine(g, z, tone);
      box(g, seam, [.98, .16, .30], [-1.25, .38, z]);
      box(g, tone === 'ice' ? armour : copper, [1.08, .20, .17], [.5, .29, z]);
      box(g, tone === 'ice' ? cyan : amber, [.84, .034, .042], [-.72, .47, z + sign * .085]);
      for (let i = 0; i < 4; i++) {
        const grille = box(g, seam, [.065, .035, .21], [-1.55 + i * .17, .48, z]);
        grille.rotation.y = sign * .26;
      }
    }
    hulls.add(g);
    return g;
  }
  const survey = ship('ice'); survey.position.set(-4.15, -.5, .78);
  const escort = ship('ember'); escort.position.set(4.2, .5, -.78); escort.rotation.y = Math.PI;
  escort.scale.setScalar(.81);

  const effectGroup = new Group();
  effectGroup.visible = false;
  scene.add(effectGroup);
  const boltShape = geometry(new CylinderGeometry(.08, .045, 1, 7, 1));
  const palette = ['#89e8ff', '#ff9c62'] as const;
  const traces = palette.flatMap((tone, side) => {
    const ink = material(new MeshBasicMaterial({ color: tone, toneMapped: false }));
    const bloomMaterial = material(new MeshBasicMaterial({
      color: tone, blending: AdditiveBlending, transparent: true, opacity: .23, depthWrite: false, toneMapped: false,
    }));
    const flareMaterial = material(new SpriteMaterial({
      map: glow, color: tone, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
    }));
    return [0, 1, 2, 3].map(i => {
      const bolt = new Mesh(boltShape, ink), bloom = new Mesh(boltShape, bloomMaterial), flare = new Sprite(flareMaterial);
      effectGroup.add(bloom, bolt, flare);
      const a = new Vector3(side ? 2.37 : -1.90, side ? .71 : -.26, side ? -.65 : .69);
      const b = new Vector3(side ? -2.04 : 2.19, side ? -.25 : .72, side ? .64 : -.70);
      const tangent = b.clone().sub(a);
      bolt.quaternion.setFromUnitVectors(Y, tangent.clone().normalize());
      bloom.quaternion.copy(bolt.quaternion);
      if (side && i % 2) { a.z -= .34; b.z -= .34; }
      if (!side && i % 2) { a.z += .34; b.z += .34; }
      return { a, b, tangent, bolt, bloom, flare, i, side };
    });
  });
  const point = new Vector3();
  let effect: PreviewEffect = 'pulse', start = -Infinity, reduced = false;

  function play(kind: PreviewEffect, time: number, reducedMotion: boolean) {
    effect = kind; start = time; reduced = reducedMotion;
  }
  function update(time: number) {
    const elapsed = Math.max(0, time - start);
    const active = elapsed < (reduced ? 850 : duration);
    effectGroup.visible = active;
    if (!active) return false;
    for (const trace of traces) {
      const { a, b, tangent, bolt, bloom, flare, i, side } = trace;
      const progress = reduced
        ? .35 + i * .17
        : (elapsed - i * 205 - side * 115) / (effect === 'pulse' ? 680 : 360);
      const show = effect === 'beam' ? i < 2 && elapsed > side * 70 && (reduced || elapsed < 940) : progress >= 0 && progress <= 1;
      bolt.visible = bloom.visible = flare.visible = show;
      if (!show) continue;
      const length = tangent.length();
      const p = effect === 'beam' ? .5 : progress;
      point.lerpVectors(a, b, p);
      bolt.position.copy(point); bloom.position.copy(point);
      const l = effect === 'beam' ? length : Math.min(.95, .19 + Math.sin(Math.PI * p) * .75);
      bolt.scale.set(.73, l, .73);
      bloom.scale.set(2.42, l * 1.12, 2.42);
      flare.position.lerpVectors(a, b, effect === 'beam' ? 1 : Math.min(1, p + l / (2 * length)));
      flare.scale.setScalar(effect === 'beam' ? 1.42 : .74);
    }
    return true;
  }
  return {
    scene, play, update,
    stop() { start = -Infinity; effectGroup.visible = false; },
    dispose() {
      scene.clear();
      geometries.forEach(item => item.dispose());
      materials.forEach(item => item.dispose());
      glow.dispose();
    },
  };
}
