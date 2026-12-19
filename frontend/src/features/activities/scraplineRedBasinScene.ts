import {
  BackSide, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, FogExp2, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, SRGBColorSpace,
  TextureLoader, Vector2, type Scene, type Texture,
} from 'three';
import {SCRAPLINE_CELL_METRES as CELL} from './scraplineSimulation';
import {sampleScraplineRedBasin,scraplineRedBasinBypassBlend} from './scraplineRedBasin';
import dustColor from './scraplineBasinAssets/dust-color.webp';
import dustNormal from './scraplineBasinAssets/dust-normal.webp';
import dustRough from './scraplineBasinAssets/dust-rough.webp';
import strataColor from './scraplineBasinAssets/strata-color.webp';
import strataNormal from './scraplineBasinAssets/strata-normal.webp';
import strataRough from './scraplineBasinAssets/strata-rough.webp';

type Mesa=readonly [x:number,z:number,radiusX:number,radiusZ:number,height:number,phase:number];
const mesas:readonly Mesa[]=[
  [-27,-17,9,13,9,3],[-25,3,7,10,12,4],[-28,20,10,10,14,1],[-45,42,19,17,17,.4],
  [26,-16,8,11,11,1],[27,1,7,13,14,1.3],[27,20,8,11,10,4.2],[42,48,18,14,17,2.1],
  [-15,31,9,10,8,4.3],[14,36,9,11,11,3.8],[-17,-36,10,12,10,1.8],[16,-39,10,13,12,2.7],
  [-49,-30,18,22,17,3.7],[48,-35,19,23,20,3.4],
];
const hash=(n:number)=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
const terrainColor=(x:number,z:number,y:number)=>{
  const lane=1-Math.min(1,Math.max(0,(Math.abs(x)-1.9)/4.2));
  const c=new Color(0xe4aa74).lerp(new Color(0xffe6bd),lane*.72);
  c.lerp(new Color(0xb75c3e),Math.min(.62,y*.24+hash(Math.floor(x*.73)*.923+Math.floor(z*.68))*.18));
  return c.lerp(new Color(0xf6d0a6),scraplineRedBasinBypassBlend(x,z)*.56);
};
function rangeGround(){
  const n=145,extent=53,pts:number[]=[],uv:number[]=[],colors:number[]=[],inds:number[]=[];
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const x=(j/(n-1)*2-1)*extent,z=(i/(n-1)*2-1)*extent,y=sampleScraplineRedBasin(x,z);
    pts.push(x/CELL,y/CELL,z/CELL);uv.push(x/5.3,z/5.3);const c=terrainColor(x,z,y);colors.push(c.r,c.g,c.b);
    if(i>0&&j>0){const k=i*n+j;inds.push(k-n-1,k-1,k-n,k-n,k-1,k);}
  }
  return mesh(pts,uv,colors,inds);
}
function mesh(pts:number[],uv:number[],colors:number[],inds:number[]){
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(pts,3));
  g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));g.setIndex(inds);
  g.computeVertexNormals();return g;
}
function mesaShape(spec:Mesa){
  const [x,z,rw,rd,h,phase]=spec;
  const n=36,slices=13,pts:number[]=[],uv:number[]=[],colors:number[]=[],inds:number[]=[];
  const iron=new Color(0xd17753),dust=new Color(0xf7b686),dark=new Color(0x9d4d37);
  for(let a=0;a<=slices;a++)for(let b=0;b<=n;b++){
    const level=a/slices,t=b/n*2*Math.PI;
    const wave=1+Math.cos(t*3+phase)*.137+Math.sin(t*7+phase)*.071+Math.cos(t*11-phase)*.034;
    const noise=1+Math.sin(t*9+level*15+phase)*.029;
    // Broad talus footer, then angular sandstone ledges and an irregular cap.
    const inset=level===1?.06:(1-level*.45)*(.95+Math.sin(level*27)*.053+Math.cos(level*44)*.043);
    const wx=x+Math.cos(t)*rw*wave*inset*noise+level*h*.115*Math.sin(phase);
    const wz=z+Math.sin(t)*rd*wave*inset*noise;
    const yh=(sampleScraplineRedBasin(x,z)-.48+h*level*(1+.07*Math.sin(t*4+phase)*Math.min(level*2,1)));
    pts.push(wx/CELL,yh/CELL,wz/CELL);
    uv.push(b/n*3,yh/4.5);
    const c=iron.clone().lerp(level>.7?dust:dark,.26+.18*Math.sin(level*66+phase)+.13*Math.cos(t*5));
    colors.push(c.r,c.g,c.b);
    if(a>0&&b>0){const k=a*(n+1)+b;inds.push(k-n-2,k-1,k-n-1,k-1,k,k-n-1);}
  }
  return mesh(pts,uv,colors,inds);
}
function sky(){
  const g=new SphereGeometry(175,40,22),data=g.getAttribute('position'),colors:number[]=[];
  const horizon=new Color(0xffc28a),zenith=new Color(0xbb7862),below=new Color(0xe69867),sunset=new Color(0xffe4ae);
  for(let i=0;i<data.count;i++){
    const x=data.getX(i)/175,y=data.getY(i)/175,z=data.getZ(i)/175;
    const sun=Math.max(0,-x*.48+y*.34+z*.81);
    const c=y>0?horizon.clone().lerp(zenith,Math.min(1,y*1.4)**.65):horizon.clone().lerp(below,Math.min(1,-y*4));
    c.lerp(sunset,sun**12*.35);colors.push(c.r,c.g,c.b);
  }
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  const m=new MeshBasicMaterial({vertexColors:true,side:BackSide,fog:false,depthWrite:false,toneMapped:false});
  const result=new Mesh(g,m);result.renderOrder=-10;return result;
}
function padImage(){
  const canvas=document.createElement('canvas');canvas.width=192;canvas.height=192;
  const c=canvas.getContext('2d');if(!c)return null;
  c.lineWidth=7;c.strokeStyle='#e7abba';c.globalAlpha=.85;
  c.beginPath();for(let i=0;i<6;i++){const a=i*Math.PI/3+Math.PI/6;const x=96+80*Math.cos(a),y=96+80*Math.sin(a);if(i)c.lineTo(x,y);else c.moveTo(x,y);}c.closePath();c.stroke();
  c.lineWidth=2;c.strokeStyle='#ffe8c8';c.beginPath();c.arc(96,96,55,0,Math.PI*2);c.stroke();
  const t=new CanvasTexture(canvas);t.colorSpace=SRGBColorSpace;return t;
}
/** Original saturated canyon, detailed surface maps, lit and drawn on client only. */
export function mountScraplineRedBasin(scene:Scene,invalidate:()=>void){
  const group=new Group(),textures:Texture[]=[],parts:Mesh[]=[];
  const prevFog=scene.fog;const fog=new FogExp2(0xe6a078,.0095);scene.fog=fog;
  const loader=new TextureLoader();let live=true;
  const texture=(url:string,color=false)=>{
    const t=loader.load(url,()=>{if(live)invalidate();});
    t.wrapS=t.wrapT=RepeatWrapping;t.anisotropy=4;
    if(color)t.colorSpace=SRGBColorSpace;
    textures.push(t);return t;
  };
  const make=(color:string,normal:string,rough:string,amount:number)=>new MeshStandardMaterial({
    map:texture(color,true),normalMap:texture(normal),roughnessMap:texture(rough),
    normalScale:new Vector2(amount,amount),roughness:.94,metalness:0,vertexColors:true,
  });
  const ground=make(dustColor,dustNormal,dustRough,.42),rock=make(strataColor,strataNormal,strataRough,.58);
  const surface=new Mesh(rangeGround(),ground);surface.receiveShadow=true;group.add(surface);parts.push(surface);
  for(const plan of mesas){const o=new Mesh(mesaShape(plan),rock);parts.push(o);group.add(o);}
  const skyMesh=sky();group.add(skyMesh);scene.add(group);
  const pad=padImage(),paint=pad?new MeshBasicMaterial({map:pad,transparent:true,opacity:.54,depthWrite:false}):null;
  if(pad&&paint){
    textures.push(pad);
    for(const z of [-8,8]){
      const mark=new Mesh(new PlaneGeometry(4.6,4.6),paint);mark.rotation.x=-Math.PI/2;
      mark.position.set(0,.026,z/CELL);group.add(mark);parts.push(mark);
    }
  }
  return {
    group,
    heightInCells:(x:number,z:number)=>sampleScraplineRedBasin(x*CELL,z*CELL)/CELL,
    dispose(){
      live=false;if(scene.fog===fog)scene.fog=prevFog;group.removeFromParent();
      for(const o of parts)o.geometry.dispose();
      skyMesh.geometry.dispose();skyMesh.material.dispose();ground.dispose();rock.dispose();paint?.dispose();
      for(const t of textures)t.dispose();
    },
  };
}
