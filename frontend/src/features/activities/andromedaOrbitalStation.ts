import {
  BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, TorusGeometry,
  type Material, type BufferGeometry,
} from 'three';
import { MINING_STATION_VISUAL_ID } from './andromedaStellarScene';

export function makeAndromedaOrbitalStation(online:boolean,building=false) {
  const mesh = new Group();
  const targets: Mesh[] = [];
  const surfaces: Material[] = [];
  const parts: BufferGeometry[] = [];
  const standard=(color:string,metalness=.5,roughness=.55)=>{
    const m=new MeshStandardMaterial({color,metalness,roughness});surfaces.push(m);return m;
  };
  const emissive=(color:string)=>{
    const m=new MeshBasicMaterial({color:new Color(color),toneMapped:false});surfaces.push(m);return m;
  };
  const geometry=<T extends BufferGeometry>(g:T)=>{parts.push(g);return g;};
  const slate=standard('#586779'), casing=standard('#a5b4c3',.48), dark=standard('#25354a',.28);
  const gold=standard('#e39848',.41), solar=standard('#254b7e',.38,.29);
  const trim=emissive('#757e88');
  const lamps=emissive(online?'#84ffd5':'#e7883e');
  const cube=geometry(new BoxGeometry(1,1,1));
  const drum=geometry(new CylinderGeometry(1,1,1,12));
  function attach(g:BufferGeometry,m:Material,s:[number,number,number],at:[number,number,number]){
    const part=new Mesh(g,m);part.scale.set(...s);part.position.set(...at);
    part.userData.id=MINING_STATION_VISUAL_ID;
    mesh.add(part);targets.push(part);
    return part;
  }
  const box=(m:Material,s:[number,number,number],at:[number,number,number])=>attach(cube,m,s,at);
  attach(drum,casing,[.50,.84,.50],[0,0,0]);
  attach(drum,slate,[.68,.22,.68],[0,.21,0]);
  attach(drum,gold,[.57,.14,.57],[0,-.31,0]);
  const rim=geometry(new TorusGeometry(.59,.045,5,20));
  attach(rim,lamps,[1,1,1],[0,.34,0]).rotation.x=Math.PI/2;
  attach(drum,dark,[.18,.54,.18],[0,.55,0]);
  attach(drum,gold,[.27,.14,.27],[0,.85,0]);
  box(lamps,[.12,.05,.12],[0,.96,0]);
  box(slate,[3.42,.12,.17],[0,0,0]);
  box(slate,[.17,.12,2.50],[0,0,0]);
  for(const sign of [-1,1]) {
    const x=sign*1.35;
    if(building){box(gold,[.7,.08,.12],[x,.04,0]);continue;}
    box(casing,[.95,.105,1.30],[x,.02,0]);
    box(solar,[.85,.055,1.20],[x,.10,0]);
    for(let i=1;i<5;i++){
      box(dark,[.83,.012,.018],[x,.133,-.60+i*.24]);
      if(i<4)box(trim,[.018,.012,1.18],[x-.42+i*.21,.133,0]);
    }
    const z=sign*.98;
    attach(drum,dark,[.30,.72,.30],[0,-.15,z]);
    attach(drum,gold,[.24,.14,.24],[0,.30,z]);
    box(casing,[.35,.27,.54],[.38,-.16,z]);
    box(lamps,[.18,.042,.08],[.39,.015,z+sign*.17]);
  }
  mesh.rotation.y=.35;
  return {mesh,targets,dispose(){
    parts.forEach(item=>item.dispose());surfaces.forEach(item=>item.dispose());mesh.clear();
  }};
}

/** In-world construction vessel, separate from the cosmetic combat preview. */
export function makeAndromedaConstructionShip() {
  const mesh=new Group();
  const geometry=new BoxGeometry(1,1,1);
  const nose=new CylinderGeometry(.33,.51,.51,6,1);
  nose.rotateZ(-Math.PI/2);
  const plating=new MeshStandardMaterial({color:'#8295a1',metalness:.36,roughness:.48});
  const cargo=new MeshStandardMaterial({color:'#c48f58',metalness:.32,roughness:.58});
  const dark=new MeshStandardMaterial({color:'#2d405d',metalness:.28,roughness:.54});
  const lamps=new MeshBasicMaterial({color:'#a7fce6',toneMapped:false});
  const targets:Mesh[]=[];
  function part(g:BufferGeometry,m:Material,size:[number,number,number],at:[number,number,number]){
    const object=new Mesh(g,m);object.scale.set(...size);object.position.set(...at);
    mesh.add(object);targets.push(object);
  }
  part(geometry,plating,[2.52,.40,.65],[0,0,0]);
  part(nose,plating,[.94,.97,.90],[1.22,0,0]);
  part(geometry,dark,[.65,.24,.53],[.78,.31,0]);
  part(geometry,lamps,[.12,.08,.51],[1.04,.36,0]);
  part(geometry,dark,[.72,.38,1.56],[-.81,0,0]);
  for(const z of [-.54,.54]){
    part(geometry,lamps,[.10,.17,.23],[-1.28,-.022,z]);
    part(geometry,cargo,[1.34,.31,.34],[-.18,-.045,z]);
    for(const x of [-.62,-.13,.37])part(geometry,dark,[.06,.35,.37],[x,-.045,z]);
  }
  mesh.rotation.y=-.24;
  return {mesh,targets,dispose(){
    geometry.dispose();nose.dispose();plating.dispose();cargo.dispose();dark.dispose();lamps.dispose();mesh.clear();
  }};
}

export function makeAndromedaDepositBeacon() {
  const mesh=new Group();
  const geometry=new TorusGeometry(.80,.045,4,36);
  const ringMaterial=new MeshBasicMaterial({color:'#ffc36c',transparent:true,opacity:.82,toneMapped:false});
  const ring=new Mesh(geometry,ringMaterial);
  ring.rotateX(-Math.PI/2);
  // A low-profile survey ring deliberately leaves the surrounding belt visible.
  mesh.add(ring);
  return {mesh,targets:[ring],dispose(){geometry.dispose();ringMaterial.dispose();mesh.clear();}};
}
