import {
  CanvasTexture, Color, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PlaneGeometry, SRGBColorSpace, type BufferGeometry, type Material, type Vector3,
} from 'three';

type Placements=readonly [number,number,number,number,number,number,number?];
const dark=(color:number,roughness=.66,metalness=.2)=>new MeshStandardMaterial({color,roughness,metalness});
const signal=(color:number)=>new MeshBasicMaterial({color});

/** Original game art for the editor bay. Nothing here participates in simulation. */
export function createScraplineHangarArt(plate:BufferGeometry) {
  const group=new Group(),wallNorth=new Group(),wallWest=new Group(),overhead=new Group();
  const owned=new Set<Material>(), meshes:InstancedMesh[]=[];
  const base=dark(0x102641,.63,.24),black=dark(0x070f24,.81,.1),wall=dark(0x152a49,.76,.15);
  const metal=dark(0x647587,.44,.49),beam=dark(0x21435f,.57,.44),rust=dark(0x8d5734,.59,.22);
  const orange=signal(0xff9448),ice=signal(0x39cfff),dimIce=signal(0x228cc8),white=signal(0xd0d9d4);
  [base,black,wall,metal,beam,rust,orange,ice,dimIce,white].forEach(m=>owned.add(m));
  const dummy=new Object3D();
  function batch(parent:Group, mat:Material, slots:readonly Placements[]){
    if(!slots.length)return;
    const mesh=new InstancedMesh(plate,mat,slots.length);
    slots.forEach(([x,y,z,sx,sy,sz,turn=0],i)=>{
      dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.rotation.set(0,turn,0);
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingSphere();parent.add(mesh);meshes.push(mesh);
  }
  group.add(wallNorth,wallWest,overhead);
  wallNorth.position.z=-15.8;
  wallWest.position.x=-15.8;wallWest.rotation.y=Math.PI/2;
  for(const [parent,count] of [[wallNorth,5],[wallWest,5]] as const) {
    // Layered wall cassettes with visible recesses and separated dark bays.
    batch(parent,black,[[0,5,-.4,40,10,.5]]);
    const panels:Placements[]=[],insets:Placements[]=[],posts:Placements[]=[],vents:Placements[]=[],lamps:Placements[]=[];
    const rails:Placements[]=[];
    for(let i=0;i<count;i++){
      const x=-14+i*7;
      panels.push([x,3.54,.02,6.52,6.85,.54],[x,7.84,.01,6.54,1.08,.41]);
      insets.push([x,3.44,.32,5.62,4.24,.11],[x,5.69,.314,5.62,.29,.12]);
      posts.push([x+3.45,3.94,.53,.44,7.85,.48]);
      rails.push([x,1.2,.53,5.91,.15,.23],[x,6.71,.56,6.13,.14,.22]);
      lamps.push([x,6.72,.687,3.68,.04,.05]);
      for(let j=0;j<4;j++)vents.push([x,j*.20+1.52,.40,4.7,.083,.15]);
    }
    batch(parent,wall,panels);batch(parent,black,insets);batch(parent,beam,posts);
    batch(parent,rust,rails);batch(parent,metal,vents);batch(parent,dimIce,lamps);
    batch(parent,beam,[[0,.54,.79,40,.24,.31],[0,9,.55,40,.58,.55]]);
    batch(parent,ice,[[0,.58,.985,40,.075,.026],[0,6.81,.735,40,.056,.03]]);
  }
  const spans:Placements[]=[],strip:Placements[]=[],towers:Placements[]=[],accentTrim:Placements[]=[];
  for(const x of [-11.9,11.9]) {
    towers.push([x,4.05,-10.65,.76,8.14,.91],[x,.34,-10.65,1.62,.7,1.59]);
    accentTrim.push([x,2.0,-10.145,.24,2.64,.065],[x,6.2,-10.14,.34,.12,.064]);
  }
  for(const z of [-10.2,-3.9,2.6]) {
    spans.push([0,8.04,z,24.3,.57,.82]);
    strip.push([-7.8,7.70,z,5.4,.109,.19],[0,7.70,z,6.6,.109,.19],[7.8,7.70,z,5.4,.109,.19]);
  }
  batch(overhead,black,spans);batch(overhead,beam,towers);batch(overhead,ice,strip);
  batch(overhead,orange,accentTrim);
  const floorParts:Placements[]=[],strokes:Placements[]=[],markers:Placements[]=[],divots:Placements[]=[];
  // Broad walks and repeated strip lights guide the eye toward the edit deck.
  for(const x of [-12.9,12.9]) {
    floorParts.push([x,-.15,0,2.5,.20,25.9]);
    strokes.push([x-sign(x)*1.12,-.033,0,.052,.017,25.48]);
    for(let i=-5;i<=5;i++){
      markers.push([x+sign(x)*.63,-.027,i*2.15,.22,.022,.78]);
      for(let j=0;j<3;j++)divots.push([x-sign(x)*.57,-.031,i*2.15+j*.24,.43,.018,.036]);
    }
  }
  const marks:Placements[]=[];
  for(const x of [-6.43,6.43])for(const z of [-5.67,5.67]){
    marks.push([x,-.02,z,.80,.025,.095],[x,-.017,z,.095,.025,.80]);
  }
  batch(group,base,floorParts);batch(group,orange,strokes);batch(group,dimIce,markers);
  batch(group,black,divots);batch(group,white,marks);
  batch(group,beam,[[0,-.153,-11.8,16,.20,1.39],[0,-.155,12.9,22,.20,2.42]]);
  const chevrons:Placements[]=[];
  for(let i=-4;i<=4;i++)chevrons.push([i*1.03,-.029,9.7,.23,.026,.64,-.52]);
  batch(group,rust,chevrons);

  const label=document.createElement('canvas');
  label.width=1024;label.height=240;
  const ctx=label.getContext('2d')!;
  ctx.fillStyle='#0c2342';ctx.fillRect(0,0,1024,240);
  ctx.strokeStyle='#47c4fa';ctx.lineWidth=7;ctx.strokeRect(12,12,1000,216);
  ctx.fillStyle='#c1eaff';ctx.font='800 79px system-ui';ctx.fillText('S C R A P L I N E',55,115);
  ctx.fillStyle='#e3a165';ctx.font='600 35px system-ui';ctx.fillText('ASSEMBLY DECK    /    BAY 07',58,177);
  const ink=new CanvasTexture(label);ink.colorSpace=SRGBColorSpace;
  const notice=new PlaneGeometry(9.8,2.296875),noticePaint=new MeshBasicMaterial({map:ink});
  for(const parent of [wallNorth,wallWest]){
    const sign=new Mesh(notice,noticePaint);sign.position.set(-1.7,6.98,.83);parent.add(sign);
  }
  function sign(x:number){return x<0?-1:1;}
  return {
    group,
    frame(camera:Vector3){
      // These are scenery cutaways: orbit through the back without a wall
      // occluding the build or the editor pointer.
      wallNorth.visible=camera.z>-15.4;
      wallWest.visible=camera.x>-15.4;
      overhead.visible=camera.y<8.3;
    },
    dispose(){
      for(const batch of meshes)batch.dispose();
      for(const mat of owned)mat.dispose();
      noticePaint.dispose();notice.dispose();ink.dispose();
    },
  };
}

/** Vary the deck between the usual graphite builder and a cool title lobby. */
export const SCRAPLINE_DECK_FOG = new Color(0x091b32);
