"""Relay character build: Blender 4.3+, `blender -b -t 4 -P build_operatives.py -- base.obj output-dir`."""
from collections import defaultdict
from pathlib import Path
import math, sys
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0,str(Path(__file__).parent))
from fitted_armor import Fitter, build_torso, build_limbs

BASE, OUT = map(Path, sys.argv[sys.argv.index('--')+1:][:2])
OUT.mkdir(parents=True, exist_ok=True)
raw, uv, groups = [], [], defaultdict(list)
group = ''
for line in BASE.read_text().splitlines():
    p = line.split()
    if not p: continue
    if p[0]=='v': raw.append(tuple(map(float,p[1:4])))
    elif p[0]=='vt': uv.append(tuple(map(float,p[1:3])))
    elif p[0]=='g': group=p[1]
    elif p[0]=='f': groups[group].append([tuple(int(v)-1 for v in x.split('/')[:2]) for x in p[1:]])
# Y-forward in source; right-handed Blender uses -Y forward.
S=1.84/(8.491+8.168)
pos=[Vector((x*S,-z*S,(y+8.168)*S)) for x,y,z in raw]
def site(name):
    ids={v for f in groups[name] for v,_ in f}
    return sum((pos[v] for v in ids),Vector((0,0,0)))/len(ids)
def srgb(a):
    s=int(a,16)/255
    return s/12.92 if s<.04045 else ((s+.055)/1.055)**2.4
def mat(name, code, metal=0, rough=.5, emission=0):
    a=bpy.data.materials.new(name); a.use_nodes=True
    c=[srgb(code[i:i+2]) for i in (0,2,4)]+[1]; a.diffuse_color=c
    bs=a.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=c; bs.inputs['Metallic'].default_value=metal; bs.inputs['Roughness'].default_value=rough
    if emission:
        bs.inputs['Emission Color'].default_value=c; bs.inputs['Emission Strength'].default_value=emission
    return a
def obj(name, verts, faces, material, smooth=True):
    m=bpy.data.meshes.new(name);m.from_pydata(verts,[],faces);m.update()
    o=bpy.data.objects.new(name,m);bpy.context.collection.objects.link(o);m.materials.append(material)
    for p in m.polygons:p.use_smooth=smooth
    return o
def active(o):
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
def mod(o, kind, name, **props):
    m=o.modifiers.new(name,kind)
    for k,v in props.items():setattr(m,k,v)
    return m
def recalc(o):
    bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(o.data);bm.free()
def sub(o,name,lev=1):
    return mod(o,'SUBSURF',name,levels=lev,render_levels=lev)
def envelope(name, loops, mat, smooth=True, caps=False):
    n=len(loops[0]);verts=[p for row in loops for p in row]
    faces=[(r*n+j,r*n+(j+1)%n,(r+1)*n+(j+1)%n,(r+1)*n+j) for r in range(len(loops)-1) for j in range(n)]
    if caps: faces += [tuple(reversed(range(n))),tuple(range((len(loops)-1)*n,len(loops)*n))]
    o=obj(name,verts,faces,mat,smooth);recalc(o);return o
def plate(name,x,width,rows,mat,curve=.045):
    verts=[];n=24
    for z, fraction,y in rows:
        for i in range(n+1):
            t=2*i/n-1
            verts.append((x+t*width*fraction,y+curve*t*t,z+.010*t*t))
    q=n+1
    faces=[(r*q+j,r*q+j+1,(r+1)*q+j+1,(r+1)*q+j) for r in range(len(rows)-1) for j in range(n)]
    o=obj(name,verts,faces,mat);recalc(o)
    mod(o,'SOLIDIFY','Rolled composite lip',thickness=.007)
    mod(o,'BEVEL','Soft tooling radius',width=.003,segments=2)
    return o
def shell(name,rows,mat, faceted=False,n=44):
    loops=[]
    for z,w,d,y in rows:
        row=[]
        for i in range(n):
            t=2*math.pi*i/n
            xx=math.sin(t); yy=-math.cos(t)
            exp=.72 if faceted else .91
            def pow_(a):return math.copysign(abs(a)**exp,a)
            row.append((w*pow_(xx),y+d*pow_(yy),z + (.013*abs(xx) if faceted else 0)))
        loops.append(row)
    o=envelope(name,loops,mat,caps=True)
    if not faceted: sub(o,'Curved shell tooling')
    return o
def tube(name, centers, radius, mat):
    loops=[]
    for i,c in enumerate(centers):
        a,b=Vector(centers[max(0,i-1)]),Vector(centers[min(len(centers)-1,i+1)])
        d=(b-a).normalized();r=d.cross(Vector((0,0,1)))
        if r.length<.05:r=d.cross(Vector((0,1,0)))
        r.normalize();u=d.cross(r)
        loops.append([Vector(c)+radius*(math.cos(k*math.tau/8)*r+math.sin(k*math.tau/8)*u) for k in range(8)])
    return envelope(name,loops,mat,caps=True)
def bone_spec(arm):
    bones={}
    def add(name,a,b,parent=None):
        eb=arm.data.edit_bones.new(name); eb.head=a;eb.tail=b
        if parent:eb.parent=arm.data.edit_bones[parent]
        bones[name]=(Vector(a),Vector(b))
    def J(n):return site('joint-'+n)
    spine=Vector((0,.008,1.26)); pelvis=J('pelvis'); neck=J('neck')
    add('pelvis',pelvis,spine);add('spine',spine,neck,'pelvis')
    add('neck',neck,J('head'),'spine');add('head',J('head'),Vector((0,0,1.88)),'neck')
    for s in ('l','r'):
        def jt(n):return J(s+'-'+n)
        add(s+'_clavicle',jt('clavicle'),jt('shoulder'),'spine')
        add(s+'_upperArm',jt('shoulder'),jt('elbow'),s+'_clavicle')
        add(s+'_foreArm',jt('elbow'),jt('hand'),s+'_upperArm')
        add(s+'_hand',jt('hand'),jt('hand-2'),s+'_foreArm')
        add(s+'_upperLeg',jt('upper-leg'),jt('knee'),'pelvis')
        add(s+'_shin',jt('knee'),jt('ankle'),s+'_upperLeg')
        add(s+'_foot',jt('ankle'),jt('foot-1'),s+'_shin')
        for d in range(1,6):
            for j in range(1,4):
                name=f'{s}_digit{d}_{j}'
                add(name,jt(f'finger-{d}-{j}'),jt(f'finger-{d}-{j+1}'),s+'_hand' if j==1 else f'{s}_digit{d}_{j-1}')
    return bones
def assign(o,arm,bones, rigid=None):
    if rigid:
        g=o.vertex_groups.new(name=rigid);g.add(list(range(len(o.data.vertices))),1,'REPLACE')
    else:
        gs={n:o.vertex_groups.new(name=n) for n in bones}
        def sq(p,a,b):
            d=b-a;t=min(1,max(0,(p-a).dot(d)/d.length_squared))
            return (p-a-d*t).length_squared
        for v in o.data.vertices:
            p=v.co;side='l' if p.x>=0 else 'r'
            candidates=[n for n in bones if not n.startswith(('l_','r_')) or n[0]==side]
            if p.z>.89 and abs(p.x)>.28: candidates=[n for n in candidates if n.startswith(side+'_') and not any(k in n for k in ['Leg','shin','foot'])]
            if p.z<.87: candidates=[n for n in candidates if any(k in n for k in ['pelvis','Leg','shin','foot'])]
            if p.z>1.55: candidates=[n for n in candidates if n in ['spine','neck','head']]
            rank=sorted((sq(p,*bones[n]),n) for n in candidates)[:3]
            weights=[1/(d+.00009)**2 for d,_ in rank]; total=sum(weights)
            for w,(_,n) in zip(weights,rank):gs[n].add([v.index],w/total,'REPLACE')
    o.parent=arm;mod(o,'ARMATURE','Relay humanoid skin',object=arm,use_deform_preserve_volume=True)
def suit(material,reference=False,bare_synthetic=False):
    # Exclude hidden facial/anatomical areas; retain quads and authored UVs,
    # organic shoulder/ribcage/pelvis, fingers, knees and toe contours.
    def keep(f):
        p=sum((pos[v] for v,_ in f),Vector((0,0,0)))/len(f)
        return (reference or p.z < 1.553)
    faces=[f for f in groups['body'] if keep(f)]
    ids=sorted({v for f in faces for v,_ in f})
    idx={v:i for i,v in enumerate(ids)}
    def clad(v):
        p=pos[v].copy()
        if p.z<.15:
            p.z=max(.003,p.z)
        if not reference and .795<p.z<1.097:
            # Athletic recurve; only the outer gluteal/pelvic silhouette is
            # trimmed. Preserve acetabulum and rig pivots exactly.
            rise=max(0,min(1,(p.z-.795)/.125,(1.097-p.z)/.142))
            lateral=max(0,min(1,(abs(p.x)-.105)/.050))
            p.x*=1-.121*rise*lateral
        if .815<p.z<1.10 and abs(p.x)<.19:
            # Remove external human pelvic detail but keep a continuous
            # closed chassis and preserve pelvis/hip proportions.
            p.y=max(p.y,-.114-abs(p.x)*.14)
        if not reference and 1.10<p.z<1.38 and abs(p.x)<.152:
            p.y=max(p.y,-.139-abs(p.x)*.04)
        if bare_synthetic and 1.09<p.z<1.31 and abs(p.x)<.060 and p.y<-.109:
            # Welded abdomen has no navel recess. Fill only the central
            # depression, feather toward original belly depth and sides.
            falloff=max(0,1-((p.z-1.197)/.113)**4)*max(0,1-(abs(p.x)/.060)**2)
            p.y-=falloff*max(0,min(.017,p.y+.141))

        return p
    o=obj('Anatomical flex chassis', [clad(v) for v in ids],[[idx[v] for v,_ in f] for f in faces],material)
    layer=o.data.uv_layers.new(name='Source body UV')
    for poly, f in zip(o.data.polygons,faces):
        for li, (_,u) in zip(poly.loop_indices,f):layer.data[li].uv=uv[u]
    # The suit is open above the collar: determine outward winding from
    # anterior torso samples instead of closed-volume heuristics.
    front=[p for p in o.data.polygons if 1.33<p.center.z<1.46 and abs(p.center.x)<.11 and p.center.y<-.071]
    if front and sum(p.normal.y for p in front)>0:
        bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.reverse_faces(bm,faces=list(bm.faces));bm.to_mesh(o.data);bm.free()
    return o
def patch(name,rows,material,steps=12,depth=.005):
    """Sculpted section panel; rows explicitly fit its host's cross-sections.
    X bounds, height, face depth, lateral depth and angled seam per row."""
    verts=[]
    for z,lo,hi,y,bow,slant in rows:
        for i in range(steps+1):
            t=i/steps; q=2*t-1
            verts.append((lo+(hi-lo)*t,y+bow*q*q,z+slant*q))
    n=steps+1
    faces=[(r*n+j,r*n+j+1,(r+1)*n+j+1,(r+1)*n+j) for r in range(len(rows)-1) for j in range(steps)]
    o=obj(name,verts,faces,material)
    mod(o,'SOLIDIFY','Machined wall',thickness=depth,offset=0)
    mod(o,'BEVEL','CNC edge radius',width=.0017,segments=2,limit_method='ANGLE')
    return o
def section(name,a,b,profiles,material,wedge=(-math.pi,math.pi),corner=.80):
    """Bone-local fitted armor collar. Open wrapped sections have overlap lips."""
    a,b=Vector(a),Vector(b)
    axis=(b-a).normalized()
    # Rest skeleton endpoints are anatomical centers; the approximate forward
    # axis is orthogonalized so shins, wrists and toes share the body surface.
    forward=Vector((0,-1,0));forward-=axis*forward.dot(axis)
    if forward.length<.05:forward=Vector((0,0,1));forward-=axis*forward.dot(axis)
    forward.normalize();right=axis.cross(forward).normalized()
    seam_sweep=isinstance(wedge[0],tuple)
    full=not seam_sweep and wedge[1]-wedge[0]>6.27; count=16 if full else 15; loops=[]
    for r,(t,rx,ry,zoff) in enumerate(profiles):
        start,end=wedge[r] if seam_sweep else wedge
        c=a.lerp(b,t)+forward*zoff; row=[]
        for i in range(count):
            theta=start+(end-start)*i/(count if full else count-1)
            cx=math.sin(theta);cy=math.cos(theta)
            row.append(c+right*(math.copysign(abs(cx)**corner,cx)*rx)+forward*(math.copysign(abs(cy)**corner,cy)*ry))
        loops.append(row)
    if full:return envelope(name,loops,material,caps=True)
    faces=[(r*count+j,r*count+j+1,(r+1)*count+j+1,(r+1)*count+j) for r in range(len(loops)-1) for j in range(count-1)]
    o=obj(name,[v for row in loops for v in row],faces,material)
    mod(o,'SOLIDIFY','Floating laminate wall',thickness=.004,offset=0)
    mod(o,'BEVEL','Edge return',width=.0018,segments=2,limit_method='ANGLE')
    return o
def capsule(name,a,b,radius,material):
    return section(name,a,b,[(0,radius*.80,radius*.80,0),(.16,radius,radius,0),(.84,radius,radius,0),(1,radius*.78,radius*.78,0)],material)
def fastener(name,center,normal,r,mats):
    c=Vector(center);n=Vector(normal).normalized()
    flange=capsule(name+' | counterbore',c-n*.002,c+n*.001,r,mats[0])
    cap=capsule(name+' | blackened head',c,c+n*.002,r*.57,mats[1])
    return flange,cap
def hardhead(name,frames,material,frost):
    """Asymmetric helmet sections with hand-set brow, temple, keel and crown."""
    angular=name.startswith('Ember |')
    # Ember is a chamfered and armored field housing, not a rugby helmet.
    # Frost uses smooth elliptical cross sections and a swept rear centerline.
    chamfer=((0,1),(.62,1),(.84,.80),(1,.57),(1,-.28),(.91,-.69),
             (.60,-1),(0,-1),(-.60,-1),(-.91,-.69),(-1,-.28),
             (-1,.57),(-.84,.80),(-.62,1))
    n=len(chamfer) if angular else 36;loops=[]
    for z,w,nose,tail,temple,power in frames:
        row=[]
        for i in range(n):
            t=i*math.tau/n;u=math.sin(t);v=math.cos(t)
            px,q=chamfer[i] if angular else (math.copysign(abs(u)**power,u),math.copysign(abs(v)**.71,v))
            y=temple+(nose-temple)*q if q>=0 else temple+(tail-temple)*-q
            zz=z+abs(px)*(.015 if frost else -.003)*(1 if z<1.835 else .30)
            row.append((w*px,y,zz))
        loops.append(row)
    o=envelope(name,loops,material,smooth=not angular,caps=True)
    mod(o,'BEVEL','Helmet panel perimeter',width=.0038,segments=3,limit_method='ANGLE')
    return o
def catmull(a,b,c,d,t):
    return b+0.5*t*((c-a)+t*((2*a-5*b+4*c-d)+t*(3*(b-c)+d-a)))
def cranial_envelope(name,rows,materials,team='synthetic'):
    """Anatomical scans sampled per horizontal section. Rows store crown/
    brow/temple/jaw width, anterior and occipital extremes and ear axis.
    Integrated optical cells share actual shell topology; no float visor."""
    rays=80
    # More contours per span around ocular band; these authored control rows
    # keep a real upper and lower ledge.
    loops=[];params=[]
    for r in range(len(rows)-1):
        for j in range(3):
            t=j/3
            params.append((r+t,tuple(catmull(rows[max(0,r-1)][i],rows[r][i],rows[r+1][i],rows[min(len(rows)-1,r+2)][i],t) for i in range(6))))
    params.append((len(rows)-1,rows[-1]))
    for at,(height,width,front,back,temple,flare) in params:
        ring=[]
        for i in range(rays):
            a=math.tau*i/rays;cx=math.sin(a);cy=math.cos(a)
            x=width*cx*(1+(.05 if team=='ember' else .03)*cy*cy)
            v=abs(cy)**(.72 if cy>=0 else .97)
            y=temple+(front-temple)*v if cy>=0 else temple+(back-temple)*v
            z=height+flare*cx*cx*(1 if cy>0 else .64)
            # Forehead/brow/sill profile is seated in the same curved blank;
            # keep the recess bounded to the front temple-to-temple arc.
            if team!='synthetic':
                weight=max(0,min(1,(cy-.40)/.17))
                if 5<=at<=8:
                    ramp=min(1,(at-5)*2,(8-at)*2)
                    y+=max(0,ramp)*.012*weight
                if team=='frost':
                    z+=.007*max(0,-cy)*math.sin(math.pi*max(0,min(1,(height-1.60)/.25)))
                else:
                    y-=.004*max(0,cy)**3*max(0,1-abs(height-1.747)/.025)
            ring.append((x,y,z))
        loops.append(ring)
    verts=[p for row in loops for p in row]
    faces=[];indices=[]
    for r in range(len(loops)-1):
        at=(params[r][0]+params[r+1][0])*.5
        for i in range(rays):
            j=(i+1)%rays
            faces.append((r*rays+i,r*rays+j,(r+1)*rays+j,(r+1)*rays+i))
            cy=math.cos(math.tau*(i+.5)/rays)
            mat=0
            if team!='synthetic' and 5<at<8 and cy>(.47 if team=='ember' else .51):
                mat=2 if at>5.34 and at<7.64 and cy>(.54 if team=='ember' else .58) else 1
            elif at<3.0 and cy>.25:mat=3
            elif team=='synthetic' and (at<3 or 5.2<at<7.8) and cy>.53:mat=3
            elif at>9.2 and cy<-.45:mat=3 if team=='synthetic' else 0
            indices.append(mat)
    faces += [tuple(reversed(range(rays))),tuple(range((len(loops)-1)*rays,len(loops)*rays))]
    indices += [1,0]
    o=obj(name,verts,faces,materials[0]); recalc(o)
    for m in materials[1:]:o.data.materials.append(m)
    # Recalc changes winding in place; face order is preserved.
    for p,m in zip(o.data.polygons,indices):p.material_index=m
    return o
def fitted_head_rows(team):
    """Section dimensions measured from the supplied CC0 MakeHuman body.
    Slight reductions exclude soft earlobes and eliminate the external nose.
    Helmet shells add a close-tolerance material allowance around the skull."""
    # z: chin cradle at 1.606 m, crown at 1.840 m = 23.4 cm.
    # Anterior/posterior y and lateral half-width read from cranial sections.
    human=[
        (1.605,.039,-.149,-.005,-.063,.004),
        (1.618,.051,-.161,.016,-.069,.007),
        (1.637,.064,-.159,.022,-.067,.006),
        (1.655,.076,-.155,.027,-.064,.006),
        (1.675,.085,-.156,.031,-.063,.003),
        (1.686,.090,-.157,.034,-.063,.001),
        (1.701,.090,-.151,.041,-.064,-.001),
        (1.721,.087,-.161,.043,-.063,-.004),
        (1.736,.084,-.169,.044,-.061,-.005),
        (1.752,.084,-.166,.043,-.059,-.005),
        (1.776,.081,-.158,.036,-.057,-.004),
        (1.799,.070,-.138,.022,-.055,-.002),
        (1.820,.054,-.112,.003,-.055,-.001),
        (1.834,.031,-.089,-.018,-.054,0),
        (1.840,.006,-.066,-.042,-.054,0),
    ]
    if team=='synthetic':return human
    frost=(team=='frost')
    shaped=[]
    for i,(z,w,f,b,t,k) in enumerate(human):
        # Ember snug with a braced forehead and shorter occiput. Frost uses
        # a flowing posterior rise whose peak is slightly further rearward.
        raise_=(-.003 if i<2 else (.010 if frost else .009)*max(0,(i-5)/9))
        curve=math.sin(math.pi*max(0,min(1,(i-4)/10)))
        widen=(.005 if frost else .008)*(1 if i<13 else .30)
        front=f-(.008 if frost else .011)+(max(0,i-10)*.0015 if frost else 0)
        back=b+((.013 if frost else .006)*curve+.005)
        center=t+((.012 if frost else -.003)*curve)
        if i>=13:
            front=center-(.028 if i==13 else .010);back=center+(.028 if i==13 else .010)
        shaped.append((z+raise_,w+widen,front,back,center,k+(.005 if frost else -.001)*curve))
    return shaped
def add_helmet(key,frost,materials,add):
    visor,gasket,dark,helmet,contrast,metal,light,rivet=materials
    team=key.lower();rows=fitted_head_rows(team)
    hull=cranial_envelope(key+' | cranial fit shell and integral curved visor',rows,[helmet,gasket,visor,dark if frost else rivet],team)
    add(hull,'head')
    # Temple markings and a tapered mandibular spur, each seated against the
    # evaluated curved shell at its own surface rather than a floating mask.
    bpy.context.view_layer.update()
    tree=BVHTree.FromObject(hull,bpy.context.evaluated_depsgraph_get())
    def front(x,z,clear=.0016):
        p,n,_,_=tree.ray_cast(Vector((x,-.4,z)),Vector((0,1,0)))
        return p+n*clear if p is not None else None
    def trace(name,points,r,mat):
        v=[front(x,z) for x,z in points]
        if all(p is not None for p in v):add(tube(name,v,r,mat),'head')
    for s in (-1,1):
        # Small paired details follow jaw direction. No separate eye-like
        # material geometry protrudes through the shell or changes outline.
        for i in range(3):
            trace(key+' | mandibular heat slots',
                  [(s*(.040+.002*i+.0025*j),1.638+i*.005+j*.0017) for j in range(6)],.00125,gasket)
        trace(key+' | recessed temple position sensor',
              [(s*(.071+.001*j),1.702+.0022*j) for j in range(10)],.00145,light)
    if not frost:
        trace('Ember | low forehead graphite rail',
              [(-.062+j*.0062,1.744+.004*math.sin(math.pi*j/20)) for j in range(21)],.0018,contrast)
    else:
        trace('Frost | split forehead ceramic sensor frame',
              [(-.058+j*.0058,1.747+.003*math.sin(math.pi*j/20)) for j in range(21)],.00145,metal)
def biosynthetic(arm,body,bones):
    """The bare synthetic assembly is shared across teams. This is separate
    close-fitted equipment on the humanoid chassis, not a painted naked human."""
    membrane=mat('Chassis | graphite polymer cuticle','283137',.04,.69)
    metal=mat('Chassis | compressed actuator alloy','55636a',.51,.39)
    carbon=mat('Chassis | ceramic structural ribs','343d43',.28,.54)
    glass=mat('Chassis | optic window','14232b',.65,.18)
    telemetry=mat('Chassis | telemetry aperture','8cbdc2',.10,.43,.20)
    seal=mat('Chassis | flex seal','181e23',.0,.76)
    body['relay_layer']='chassis'
    def add(o,b):
        o['relay_layer']='chassis'
        assign(o,arm,bones,b)
    core=cranial_envelope('Chassis | synthetic cranium with jaw and brow',fitted_head_rows('synthetic'),
                           [carbon,seal,glass,membrane])
    add(core,'head')
    connector=hardhead('Chassis | cervical flex envelope',[(1.490,.057,-.060,.047,-.006,.95),
        (1.521,.050,-.065,.047,-.009,.99),(1.552,.047,-.074,.039,-.010,.99),
        (1.588,.043,-.089,.028,-.019,.92),(1.608,.042,-.106,.010,-.027,.91)],seal,True)
    add(connector,'neck')

    # Add bonded cuticle layers and visible seam returns in chassis-only
    # comparison. They are seated on the actual skinned reference surface.
    bpy.context.view_layer.update()
    body_tree=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get())
    tracemat=mat('Chassis | pale titanium myomer return','707d81',.43,.57)
    transfer=mat('Chassis | bonded ventral graphite scales','465258',.24,.61)
    def surface(x,z,offset=.003):
        p,n,_,_=body_tree.ray_cast(Vector((x,-.4,z)),Vector((0,1,0)))
        return p+n*offset if p is not None else None
    def seam(name,pts,r=.0018,metal=True,bone='spine'):
        verts=[surface(x,z,.0025) for x,z in pts]
        if all(v is not None for v in verts):
            add(tube(name,verts,r,tracemat if metal else glass),bone)
    def skin_panel(name,rows,mat,rigid='spine',offset=.0032):
        vs=[]
        for z,lo,hi,tilt in rows:
            verts=[surface(lo+(hi-lo)*i/16,z+(2*i/16-1)*tilt,offset) for i in range(17)]
            if any(v is None for v in verts):return
            vs.extend(verts)
        ps=[(r*17+j,r*17+j+1,(r+1)*17+j+1,(r+1)*17+j) for r in range(len(rows)-1) for j in range(16)]
        o=obj(name,vs,ps,mat);mod(o,'SOLIDIFY','Bonded cuticle depth',thickness=.0022)
        add(o,rigid)
    def side_rows(s,rows):
        return [(z,lo,hi,t) if s>0 else (z,-hi,-lo,-t) for z,lo,hi,t in rows]
    for s in (-1,1):
        skin_panel('Chassis | fitted pectoral myomer field '+str(s),side_rows(s,
            [(1.359,.026,.097,.012),(1.390,.016,.121,.011),(1.437,.018,.137,-.006),(1.467,.031,.113,-.013)]),transfer)
        seam('Chassis | articulated clavicle lattice',
             [(s*x,z) for x,z in [(.031,1.482),(.055,1.477),(.079,1.469),(.105,1.464),(.132,1.467),(.148,1.471)]],.0021)
        for i in range(4):
            z=1.152+i*.048; bone='pelvis' if i<2 else 'spine'
            skin_panel('Chassis | thin abdominal tendon scale',side_rows(s,[(z,.016,.076,.008),
                (z+.010,.011,.094,.009),(z+.026,.016,.078,.013)]),transfer,bone,.0025)
            seam('Chassis | oblique relay vein',[(s*x,z+k) for x,k in [(.084,.013),(.096,.016),(.107,.023),(.117,.032)]],.00145,True,bone)
    seam('Chassis | thoracic electrical isolation seam',[(0,1.333),(0,1.370),(0,1.413),(0,1.446),(0,1.473)],.0024,False)
    # Fitted temple lens pockets and translucent narrow optical slate,
    # away from the head outline and distinct from a human nose/eye shape.
    for s in (-1,1):
        add(tube('Chassis | bilateral optical receiver',[(s*.028,-.157,1.716),(s*.039,-.156,1.717),
             (s*.051,-.151,1.721),(s*.059,-.145,1.725)],.0024,telemetry),'head')
        add(tube('Chassis | upper jaw carrier',[(s*.026,-.156,1.628),(s*.043,-.146,1.633),
             (s*.059,-.127,1.651),(s*.066,-.106,1.661)],.0033,metal),'head')
        add(tube('Chassis | lateral cervical actuator',[(s*.042,-.026,1.521),(s*.043,-.029,1.553),
             (s*.045,-.039,1.578),(s*.044,-.052,1.597)],.0052,carbon),'neck')
        for i in range(3):
            z=1.228+i*.053
            add(tube('Chassis | compliant rib reinforcement',[(s*.076,-.125,z),(s*.098,-.122,z+.012),
                 (s*.116,-.113,z+.026),(s*.127,-.099,z+.045)],.0042,carbon),'spine')
        for group,rod in [('knee','shin'),('elbow','foreArm')]:
            key=('l_' if s>0 else 'r_')+rod
            c=bones[key][0];q=c+Vector((s*(.048 if group=='knee' else .039),0,0))
            add(tube('Chassis | forged '+group+' cap',[(q.x,q.y-.022,q.z-.018),
                 (q.x+s*.005,q.y-.029,q.z+.004),(q.x+s*.005,q.y-.020,q.z+.024),
                 (q.x,q.y-.004,q.z+.031)],.0043,metal),key)
    for i in range(6):
        z=1.115+i*.051;verts=[];n=13
        for dz,width in ((0,.034),(.010,.038),(.026,.034)):
            for j in range(n):
                x=width*(2*j/(n-1)-1)
                point,normal,_,_=body_tree.ray_cast(Vector((x,.4,z+dz)),Vector((0,-1,0)))
                if point is None:raise ValueError('Synthetic spine tile missed posterior body')
                verts.append(point+normal*.003)
        faces=[(r*n+j,(r+1)*n+j,(r+1)*n+j+1,r*n+j+1) for r in range(2) for j in range(n-1)]
        m=obj('Chassis | registered interlocking spinal tile',verts,faces,carbon)
        mod(m,'SOLIDIFY','Bonded posterior attachment',thickness=.004,offset=-1)
        add(m,'pelvis' if i<2 else 'spine')
def save_reference(output,synthetic):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    label='Synthetic chassis' if synthetic else 'CC0 anatomical reference'
    arm_data=bpy.data.armatures.new(label+' skeleton')
    arm=bpy.data.objects.new(label+' | humanoid rig',arm_data);bpy.context.collection.objects.link(arm);active(arm)
    bpy.ops.object.mode_set(mode='EDIT');bones=bone_spec(arm);bpy.ops.object.mode_set(mode='OBJECT')
    skin=mat(label,'353e45' if synthetic else 'c2ae94',.07,.65)
    body=suit(skin,reference=not synthetic,bare_synthetic=synthetic)
    sub(body,'Smooth shared anatomical topology')
    assign(body,arm,bones)
    if synthetic:biosynthetic(arm,body,bones)
    else:body['relay_layer']='reference'
    bpy.ops.wm.save_as_mainfile(filepath=str(output))
def boot_mesh(team,x,material,rubber,heel,edge):
    # Heel/instep/toe stations; the forefoot dives rather than exposing toes.
    frames=[(.073,.033,.077),(.051,.055,.149),(.000,.060,.155),(-.068,.068,.125),
            (-.123,.067,.088),(-.181,.065,.074),(-.224,.052,.059),(-.240,.024,.044)]
    def layers(name,mat,layer):
        loops=[]
        for y,w,h in frames:
            row=[]
            for xx,z in [(-1,0),(-1,.50),(-.83,.82),(-.58,.98),(0,1),(.58,.98),(.83,.82),(1,.50),(1,0),(0,0)]:
                row.append((x+xx*(w+(.004 if layer else 0)),y,.004+(.014*z if layer else .013+(h-.013)*z)))
            loops.append(row)
        o=envelope(name,loops,mat,caps=True)
        mod(o,'BEVEL','Footwear edge milling',width=.0024,segments=2,limit_method='ANGLE')
        return o
    out=[layers(team+' boot | upper',material,False),layers(team+' boot | rubber welt',rubber,True)]
    for y in (-.212,-.178,-.145,-.113,.023,.049):
        for s in (-1,1):
            out.append(capsule(team+' boot | tread segment',(x+s*.040,y,.011),(x+s*.067,y+.008,.017),.006,rubber))
    out.append(patch(team+' | ceramic toe shield',[(.053,x-.043,x+.043,-.232,.008,0),(.073,x-.058,x+.058,-.194,.012,0),(.087,x-.060,x+.060,-.147,.009,0)],edge))
    out.append(patch(team+' | heel counter',[(.030,x-.032,x+.032,.076,-.012,0),(.073,x-.045,x+.045,.058,-.007,0),(.114,x-.034,x+.034,.040,-.009,0)],heel))
    # Fit the 26.8 cm anatomical foot inside a 28.3 cm footwear exterior
    # instead of retaining the older, longer 31 cm boot cage.
    for o in out:
        for v in o.data.vertices:
            v.co.y=v.co.y*.896-.003
    return out
def suit_map(mat):
    """Small embedded tile: the normal is made from the derivative of two
    interlaced textile ridges, not a random RGB image."""
    bs=mat.node_tree.nodes.get('Principled BSDF');tr=mat.node_tree
    n=128
    def make(name,data):
        im=bpy.data.images.new(name,n,n,alpha=True)
        im.colorspace_settings.name='Non-Color'
        im.pixels.foreach_set(data);im.pack()
        node=tr.nodes.new('ShaderNodeTexImage');node.image=im
        return node
    tex=[];norm=[]
    k=math.tau*24
    for j in range(n):
        for i in range(n):
            x=i/n;y=j/n
            a=math.sin(k*x);b=math.sin(k*y)
            rough=.67+.13*(a*.5+b*.5)+.035*math.cos(k*(x+y))
            tex.extend((.0,rough,.04,1))
            nn=Vector((-math.cos(k*x)*(.17+.07*b),-math.cos(k*y)*(.17-.07*a),1)).normalized()
            norm.extend((.5+.5*nn.x,.5+.5*nn.y,.5+.5*nn.z,1))
    tx=make('Relay | woven roughness',tex)
    sep=tr.nodes.new('ShaderNodeSeparateColor')
    tr.links.new(tx.outputs['Color'],sep.inputs['Color']);tr.links.new(sep.outputs['Green'],bs.inputs['Roughness'])
    nm=tr.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.60
    nt=make('Relay | woven tangent normals',norm)
    tr.links.new(nt.outputs['Color'],nm.inputs['Color']);tr.links.new(nm.outputs['Normal'],bs.inputs['Normal'])
def build(frost):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    key='Frost' if frost else 'Ember'
    under=mat('Woven synthetic actuator membrane','26343b' if frost else '333032',.04,.81)
    rubber=mat('Vulcanized seals','111619',.02,.86)
    ceramic=mat('Satin ceramic main plates','465966' if frost else '73564e',.26,.57)
    dark=mat('Carbon laminate structural plates','283842' if frost else '373738',.29,.70)
    metal=mat('Machined titanium contacts','72818e' if frost else '777f83',.70,.35)
    light=mat('Recessed telemetry','76c8dd' if frost else 'e98956',.10,.42,.26)
    visor=mat('Electrochromic coated dielectric','284b80' if frost else '2b2526',.59,.18)
    helmet=mat('High impact helmet ceramic','374650' if frost else '50606b',.26,.54)
    gasket=mat('Visor and armor gasket','0d1113',.02,.64)
    rivet=mat('Blackened titanium countersinks','353e42',.58,.33)
    contrast=mat('Bead blasted wear rail','4b6170' if frost else '824a35',.32,.59)
    arm_data=bpy.data.armatures.new(key+' skeleton');arm=bpy.data.objects.new(key+' | humanoid rig',arm_data);bpy.context.collection.objects.link(arm);active(arm)
    bpy.ops.object.mode_set(mode='EDIT');bones=bone_spec(arm);bpy.ops.object.mode_set(mode='OBJECT')
    body=suit(under)
    body['relay_layer']='chassis'
    suit_map(under)
    props=[]
    def add(o,b):
        if o: props.append((o,b))
    def panel(n,rows,m,b='spine',steps=12,thickness=.005):add(patch(n,rows,m,steps,thickness),b)
    def bilateral(n,rows,m,b='spine',steps=12):
        panel(n+' R',rows,m,b,steps)
        panel(n+' L',[(z,-hi,-lo,y,c,-s) for z,lo,hi,y,c,s in rows],m,b,steps)
    def bolt(name,c,n,r,b):
        for ob in fastener(name,c,n,r,(gasket,metal)):add(ob,b)
    bpy.context.view_layer.update()
    skin_fit=Fitter(BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get()),obj,recalc,(),
                    add,tube)
    build_torso(skin_fit,key,frost,ceramic,dark,metal,contrast,gasket)
    add_helmet(key,frost,(visor,gasket,dark,helmet,contrast,metal,light,rivet),add)
    add(hardhead('Articulated neck base collar',[(1.475,.070,-.058,.064,.005,.87),
        (1.499,.066,-.065,.060,.005,.87),(1.529,.060,-.066,.054,.000,.88),
        (1.575,.056,-.074,.046,-.013,.89),(1.604,.053,-.102,.032,-.026,.90)],rubber,True),'neck')
    for n,(z,w,f,b,t) in enumerate(((1.498,.067,-.066,.059,.005),(1.521,.062,-.069,.055,.003),
                                         (1.546,.060,-.070,.051,-.004),(1.570,.056,-.079,.047,-.012))):
        neck=hardhead('Cowl overlapping woven seal lip '+str(n),
                [(z-.004,w-.002,f+.001,b-.001,t,.95),(z,w+.001,f-.002,b+.001,t,.96),
                 (z+.005,w-.001,f+.001,b-.001,t,.97)],dark,True)
        neck['relay_allow_overlap']=True
        add(neck,'neck')
    # Rear: Frost has a single fast sealed runner, Ember twin thermal power pods.
    panel('Scapular load transfer shield',[(1.172,-.063,.063,.098,-.018,0),(1.260,-.102,.102,.127,-.030,0),(1.410,-.127,.127,.123,-.027,0),(1.475,-.080,.080,.090,-.019,0)],dark,'spine',15)
    for i in range(6):
        z=1.097+i*.048;b='pelvis' if i<2 else 'spine'
        panel('Segmented floating spinal rail plate',[(z,-.055,.055,.109,-.012,0),(z+.012,-.058,.058,.127,-.015,0),(z+.034,-.053,.053,.126,-.013,0)],metal,b,9)
    for s in (-1,1):
        bstart=(s*.025,.122,1.095);bend=(s*.039,.139,1.316)
        add(capsule('Sliding spinal hydraulic body',bstart,bend,.012,dark),'spine')
        add(capsule('Spinal actuator polished telescoping rod',(s*.027,.123,1.046),(s*.032,.130,1.186),.006,metal),'spine')
        add(tube('Shielded contour coolant guide',[(s*.049,.102,1.108),(s*.069,.123,1.187),(s*.090,.145,1.285),(s*.085,.126,1.397),(s*.053,.114,1.464)],.006,rubber),'spine')
        if not frost:
            x=s*.059
            panel('Ember protected industrial power pod',[(1.215,x-.022,x+.022,.124,-.012,0),(1.277,x-.046,x+.043,.157,-.017,0),(1.419,x-.047,x+.039,.151,-.020,0),(1.458,x-.028,x+.024,.120,-.014,0)],ceramic,'spine',13)
            for i in range(5):
                z=1.325+i*.016
                add(tube('Ember thermal exchange slot',[(x-.025,.150,z),(x,.163,z),(x+.025,.150,z)],.0024,gasket),'spine')
    if frost:
        panel('Frost flush rear power blade',[(1.219,-.027,.027,.133,-.007,0),(1.300,-.045,.045,.147,-.015,0),(1.421,-.043,.043,.144,-.015,0),(1.468,-.025,.025,.113,-.009,0)],ceramic,'spine',12)
        add(tube('Frost power core status window',[(0,.149,1.264),(0,.155,1.321),(0,.153,1.398),(0,.148,1.431)],.0024,light),'spine')
    for s in (-1,1):
        sf='l' if s==1 else 'r'
        def n(nm):return sf+'_'+nm
        def seg(part,base,material,profile,wedge=(-2.33,2.33),corner=.76):
            add(section(part,*bones[n(base)],profile,material,wedge,corner),n(base))
        build_limbs(skin_fit,key,frost,s,bones,ceramic,dark,metal,contrast,gasket)
        # Visible hinge cheeks and independent depressible flex seals.
        for limb,bone,rad in [('elbow','foreArm',.035),('knee','shin',.039),('ankle','foot',.026)]:
            center=bones[n(bone)][0]
            offset={'elbow':.047,'knee':.053,'ankle':.043}[limb]
            side=Vector((s,0,0));a=center+side*(offset-.009);q=center+side*offset
            add(capsule(limb+' torque crown',a,q,rad,rubber),n(bone))
            add(capsule(limb+' recessed hinge flange',q,q+side*.005,rad*.79,metal),n(bone))
            add(capsule(limb+' blackened hinge shaft seal',q+side*.005,q+side*.006,rad*.53,rivet),n(bone))
            bolt(limb+' shaft center',q+side*.006,side,rad*.16,n(bone))
        # Anatomical fingers retain their independent three-segment skin. Small
        # articulated plates are rigid-weighted by individual phalanx names.
        for d in range(1,6):
            for j in range(1,4):
                digit=n(f'digit{d}_{j}')
                a,b=bones[digit]
                dia=.0094 if d==1 else (.0070 if d>=4 else .0077)
                material=metal if j==1 else dark
                add(section('Phalanx separable backplate',a,b,[(.09,dia*.84,dia*.85,0),(.24,dia,dia,0),(.67,dia*.94,dia*.94,0),(.88,dia*.77,dia*.78,0)],material,(-1.85,1.85),.92),digit)
                k=b-a
                if j<3:add(capsule('Finger sealed knuckle',b-k*.12,b+k*.09,dia*.69,rubber),digit)
        footx=bones[n('foot')][0].x
        for boot in boot_mesh(key,footx,dark,rubber,metal,ceramic):add(boot,n('foot'))
    # Bridges make the existing rear pack physically mount to the chassis
    # without changing its external silhouette or altering the rig.
    bpy.context.view_layer.update()
    posterior=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get())
    for side in (-1,1):
        for z,outer in ((1.276,.144),(1.398,.142)):
            x=side*(.028 if frost else .059)
            hit,_,_,_=posterior.ray_cast(Vector((x,.4,z)),Vector((0,-1,0)))
            if hit is None:raise ValueError('Rear pack mount missed posterior body')
            a=hit-Vector((0,.002,0))
            b=Vector((x,outer,z+.008))
            sidewidth=.010 if frost else .018
            def brace(offset):
                return [(a.x+offset,a.y,a.z-.014),(a.x+offset,a.y,a.z+.014),
                        (b.x+offset,b.y,b.z+.014),(b.x+offset,b.y,b.z-.014)]
            mount=envelope(key+' | fitted rear pack suspension cleat',
                  [brace(-sidewidth),brace(sidewidth)],
                  dark,smooth=False,caps=True)
            mod(mount,'BEVEL','Carrier edge radius',width=.002,segments=2,limit_method='ANGLE')
            add(mount,'spine')
    print('RELAY FIT nearest-ring interpolation:',key,skin_fit.fallbacks,flush=True)
    for o,b in props:assign(o,arm,bones,b)
    sub(body,'Smooth anatomical surface')
    assign(body,arm,bones)
    return key,arm
def light_at(name, loc, power, size, color, target):
    lights=bpy.data.lights;data=lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;data.color=color
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.location=loc
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
def stage():
    sc=bpy.context.scene
    sc.render.engine='CYCLES';sc.cycles.samples=16;sc.cycles.use_denoising=False
    sc.render.resolution_x=720;sc.render.resolution_y=920;sc.render.image_settings.color_mode='RGB';sc.render.resolution_percentage=100
    sc.view_settings.view_transform='AgX';sc.world=bpy.data.worlds.new('Studio');sc.world.use_nodes=True
    sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.24,.30,.40,1)
    sc.world.node_tree.nodes.get('Background').inputs[1].default_value=.55
    light_at('Softbox key',(1.8,-2.5,3.8),245,2.4,(1,.91,.77),(0,0,1.35))
    light_at('Softbox soft fill',(-2,-2.1,2.0),125,2.35,(.67,.81,1),(0,0,1.05))
    light_at('Rear strip',(-.4,2.4,2.5),270,2,(.75,.87,1),(0,0,1.15))
    light_at('Rear fill',(1.3,1.65,1.2),85,2,(1,.93,.87),(0,0,1.2))
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.013))
    bpy.context.object.data.materials.append(mat('Studio floor','414b57',.06,.80))
    cd=bpy.data.cameras.new('Studio camera');ca=bpy.data.objects.new('Studio camera',cd);bpy.context.collection.objects.link(ca);sc.camera=ca
    cd.type='ORTHO';cd.clip_end=250
    return sc,ca
def renders(key,arm):
    sc,ca=stage()
    angles=[
        ('front',0,(0,-.015,.925),2.08),('hero',26,(0,-.015,.925),2.08),
        ('rear',155,(0,.015,1.220),.93),('helmet',30,(0,-.011,1.708),.46),
        ('torso',-23,(0,-.030,1.310),.65),('hand',52,(.497,-.294,1.125),.24),
        ('hinges',71,(.201,.030,.510),.46),('boots',36,(0,-.048,.110),.75),
    ]
    for prefix,angle,target,ortho in angles:
        if 'torso-proof' in sys.argv and prefix not in ('front','hero','torso'):continue
        if 'head-proof' in sys.argv and prefix not in ('hero','helmet'):continue
        if 'armor-proof' in sys.argv and prefix not in ('hero','torso','rear','hinges','boots','hand'):continue
        a=math.radians(angle)
        ca.location=Vector(target)+Vector((4*math.sin(a),-4*math.cos(a),.31 if prefix in ('hand','boots') else .09))
        ca.rotation_euler=(Vector(target)-ca.location).to_track_quat('-Z','Y').to_euler();ca.data.ortho_scale=ortho
        sc.render.filepath=str(OUT/f'{key.lower()}-{prefix}.png')
        bpy.ops.render.render(write_still=True)
def export(key,arm):
    editable=OUT/f'{key.lower()}-editable.blend'
    bpy.ops.wm.save_as_mainfile(filepath=str(editable))
    meshes=[o for o in arm.children if o.type=='MESH']
    for o in meshes:
        active(o)
        for m in tuple(o.modifiers):
            if m.type!='ARMATURE':bpy.ops.object.modifier_apply(modifier=m.name)
        if len(o.data.polygons)>130:
            n=len(o.data.polygons)
            ratio=(.97 if 'cranial fit shell' in o.name else .48) if not o.name.startswith('Anatomical') else .24
            if n>32000:ratio=.22
            m=mod(o,'DECIMATE','Runtime geometry reduction',ratio=ratio)
            bpy.ops.object.modifier_move_up(modifier=m.name)
            bpy.ops.object.modifier_apply(modifier=m.name)
        m=mod(o,'TRIANGULATE','Explicit runtime triangle ordering')
        bpy.ops.object.modifier_move_up(modifier=m.name)
        bpy.ops.object.modifier_apply(modifier=m.name)
    # One shared skeleton/mesh, one draw per material rather than time per
    # loose armour patch. Each part is still a separate editable source.
    active(next(o for o in meshes if o.name.startswith('Anatomical')))
    for o in meshes:o.select_set(True)
    bpy.ops.object.join()
    merged=bpy.context.object
    merged.name=key+' | skin and shells'
    meshes=[merged]
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    for o in meshes:o.select_set(True)
    print('RELAY ASSET',key, len(meshes),sum(len(o.data.polygons) for o in meshes),len(arm.data.bones),flush=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT/f'{key.lower()}.glb'),export_format='GLB',use_selection=True,
                             export_animations=False,export_all_influences=False, export_yup=True)
    bpy.ops.wm.open_mainfile(filepath=str(editable))
    if 'exports-only' not in sys.argv:renders(key,None)
if 'reference-only' in sys.argv:
    save_reference(OUT/'reference-editable.blend',False)
elif 'synthetic-only' in sys.argv:
    save_reference(OUT/'synthetic-editable.blend',True)
else:
    for team in ([True] if 'frost-only' in sys.argv else [False] if 'ember-only' in sys.argv else [False,True]):
        if 'renders-only' in sys.argv:
            key='Frost' if team else 'Ember'
            bpy.ops.wm.open_mainfile(filepath=str(OUT/f'{key.lower()}-editable.blend'))
            renders(key,None)
        else:
            key,arm=build(team)
            export(key,arm)
