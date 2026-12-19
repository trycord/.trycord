"""Armored geometry only. Fitting rays are sampled against the locked skin."""
import math
from mathutils import Vector


class Fitter:
    def __init__(self, tree, make, normals, mats, add, tube):
        self.tree=tree
        self.make=make
        self.normals=normals
        self.mats=mats
        self.add=add
        self.tube=tube
        self.fallbacks=0

    def sampled(self, center, radial, limit):
        point,normal,_,dist=self.tree.ray_cast(center,radial,limit)
        if point is not None and .008<dist<limit:
            return dist
        # A bone center at the distal hand may not be inside the open
        # envelope for every slice. A short ray toward the center bounds
        # the local section without skipping across a neighboring limb.
        point,normal,_,dist=self.tree.ray_cast(center+radial*limit,-radial,limit-.009)
        if point is not None:
            return limit-dist
        self.fallbacks+=1
        return None

    def fitted(self,name,zone,bone,rows,basis,material,trim,thickness=.006,steps=22,overlap=False):
        loops=[]
        for t,lo,hi,margin,skew,fall in rows:
            loop=[]; radii=[]
            for j in range(steps+1):
                u=j/steps
                a=math.radians(lo+(hi-lo)*u)
                center,radial,limit=basis(t,a,skew*(2*u-1)+fall*(2*u-1)**2)
                radii.append(self.sampled(center,radial,limit))
                loop.append((center,radial))
            valid=[i for i,r in enumerate(radii) if r is not None]
            if not valid:
                raise ValueError(f'No chassis match for {name} station {t:.3f}.')
            for j,r in enumerate(radii):
                if r is None:
                    r=radii[min(valid,key=lambda i:abs(i-j))]
                # Thin curled seam return eases silhouette at panel edges.
                y=j/steps
                relief=.0018*math.sin(math.pi*y)
                c,d=loop[j]
                loop[j]=(c,d,r+margin+relief)
            loops.append(loop)
        if len(loops)<2:return
        n=steps+1;length=len(loops);count=length*n
        vertices=[c+d*r for row in loops for c,d,r in row]
        vertices += [c+d*(r-thickness) for row in loops for c,d,r in row]
        faces=[]
        for r in range(length-1):
            for j in range(n-1):
                a=r*n+j;b=a+1;c=a+n+1;d=a+n
                faces += [(a,b,c,d),(d+count,c+count,b+count,a+count)]
        face_count=len(faces)
        openrim=[*range(n),*[r*n+n-1 for r in range(1,length)],
                 *range(count-2,(length-1)*n-1,-1),*[r*n for r in range(length-2,0,-1)]]
        for a,b in zip(openrim,openrim[1:]+openrim[:1]):
            faces.append((b,a,a+count,b+count))
        o=self.make(name,vertices,faces,material)
        self.normals(o)
        o.data.materials.append(trim)
        for p in list(o.data.polygons)[face_count:]:
            p.material_index=1
            p.use_smooth=False
        o['relay_armor_zone']=zone
        if bone.startswith(('l_','r_')):
            o['relay_armor_side']=bone[0]
        if overlap:o['relay_allow_overlap']=True
        self.add(o,bone)
        return o

    def torso(self,name,zone,bone,rows,mat,trim,thickness=.006,steps=25,overlap=False):
        def basis(z,a,delta):
            return Vector((0,-.014,z+delta)),Vector((math.sin(a),-math.cos(a),0)),.240
        return self.fitted(name,zone,bone,rows,basis,mat,trim,thickness,steps,overlap)

    def limb(self,name,zone,bone,ends,rows,mat,trim,thickness=.005,steps=21,overlap=False):
        a,b=ends;axis=(b-a).normalized()
        front=Vector((0,-1,0));front-=axis*axis.dot(front)
        if front.length<.05:
            front=Vector((0,0,1));front-=axis*axis.dot(front)
        front.normalize()
        cross=axis.cross(front).normalized()
        def basis(t,phi,delta):
            return a.lerp(b,t)+axis*delta,front*math.cos(phi)+cross*math.sin(phi),.123 if zone in ('thigh','shoulder') else .093
        return self.fitted(name,zone,bone,rows,basis,mat,trim,thickness,steps,overlap)

    def trace(self,name,bone,mesh,coords,r,material):
        n=(len(coords[0]) if coords else 0)
        if n!=3:return
        from mathutils.bvhtree import BVHTree
        surface=BVHTree.FromPolygons([v.co.copy() for v in mesh.data.vertices],
                                     [tuple(p.vertices) for p in mesh.data.polygons])
        points=[]
        for x,z,d in coords:
            q,normal,_,_=surface.ray_cast(Vector((x,-.4,z)),Vector((0,1,0)))
            if q is None:return
            points.append(q+normal*d)
        self.add(self.tube(name,points,r,material),bone)


def build_torso(fit,key,frost,ceramic,dark,metal,contrast,gasket):
    # Rows: height, left/right circumferential limits, shell clearance,
    # angular rise and edge sweep. Separate front/back pieces leave room for
    # arm abduction and the belt remains separate from the spinal shell.
    if frost:
        yoke=fit.torso('Frost | continuous swept pressure yoke','torso','spine',
            [(1.285,-35,35,.010,.0,.029),(1.318,-60,60,.014,0,.020),(1.385,-83,83,.017,0,.003),
             (1.433,-90,90,.012,0,-.007),(1.471,-76,76,.009,0,-.020),(1.491,-46,46,.008,0,-.029)],
            ceramic,metal,.006,36)
        fit.trace('Frost | inset chest boundary','spine',yoke,
                  [(-.075+j*.0075,1.411+.007*math.cos(math.pi*(j-10)/20),.002) for j in range(21)],.0014,contrast)
    else:
        for i,s in enumerate((-1,1)):
            def hemi(lo,hi):return (lo,hi) if s>0 else (-hi,-lo)
            outline=[(1.284,10,57,.010,.006,.020),(1.323,8,72,.015,.008,.009),
                     (1.391,6,85,.020,.004,-.007),(1.441,10,72,.019,.008,-.020),
                     (1.469,16,54,.015,.007,-.021)]
            rows=[(z,*hemi(lo,hi),offset,s*tilt,fall) for z,lo,hi,offset,tilt,fall in outline]
            yoke=fit.torso(f'Ember | interlocked clavicle hauberk {i+1}','torso','spine',rows,
                          ceramic,contrast,.008,27)
            for q in range(3):
                fit.trace('Ember | seated hauberk vent','spine',yoke,
                          [(s*(.050+j*.008),1.370+q*.015+j*.001,.003) for j in range(9)],.0018,gasket)
        fit.torso('Ember | recessed sternum spine','torso','spine',
            [(1.295,-9,9,.010,0,0),(1.344,-11,11,.015,0,0),(1.412,-9,9,.014,0,0),
             (1.461,-13,13,.009,0,0)],dark,metal,.007,9,True)
    # Narrow load paths, rather than a second armored chest, tie the yoke
    # around the cowl and down to the belt. The stagger is intentional overlap.
    for sign in (-1,1):
        outline=[(1.307,25,33,.022,0,.002),(1.352,22,32,.026,0,.003),
                 (1.401,26,37,.030,0,-.001),(1.452,36,49,.025,0,-.004),
                 (1.483,41,53,.019,0,-.011),(1.515,37,48,.011,0,-.009)]
        rows=[(v,l if sign>0 else -h,h if sign>0 else -l,o,sign*k,f) for v,l,h,o,k,f in outline]
        fit.torso(key+' | woven shoulder load path '+str(sign),'torso','spine',rows,
                  dark if frost else contrast,gasket,.004,12,True)
    # Continuous bilateral wraps close the flank, but leave a narrow flexible
    # joint across the spine/pelvis transition. Nested flange is intentional.
    for s in (-1,1):
        rear=[(1.261,72,154,.008,0,.009),(1.330,82,168,.014,-.011,.010),
              (1.398,93,164,.015,-.007,-.013),(1.457,96,156,.011,-.023,-.010)]
        rows=[(v,l if s>0 else -h,h if s>0 else -l,o,s*k,f) for v,l,h,o,k,f in rear]
        fit.torso(key+' | scapula sidewall return '+str(s),'torso','spine',rows,dark,metal,.007,25,True)
    for i in range(3):
        z=1.130+i*.051;bone='pelvis' if i==0 else 'spine'
        limits=130 if frost else 119
        bend=(.015 if frost else .009)*(1 if i%2 else -1)
        fit.torso(key+f' | articulated curved rib overlap {i+1}','torso',bone,
                 [(z,-limits,limits,.009,0,bend),(z+.026,-limits-8,limits+8,.013,0,bend),
                  (z+.049,-limits+3,limits-3,.008,0,bend*.55)],
                 dark if (frost or i==0) else contrast,metal,.006,32,True)
    # Pelvis pieces stay on pelvis instead of spanning either thigh hinge.
    for s in (-1,1):
        outline=[(1.030,9,164,.010,-.022,.025),(1.060,7,171,.011,-.019,.025),
                 (1.095,11,166,.010,-.014,.006),(1.112,18,161,.007,-.012,.002)]
        rows=[(v,l if s>0 else -h,h if s>0 else -l,o,s*k,f) for v,l,h,o,k,f in outline]
        fit.torso(key+' | pelvic seal rail '+str(s),'pelvis','pelvis',rows,
                  dark if frost else contrast,metal,.006,29,True)
    fit.torso(key+' | low pelvic impact bridge','pelvis','pelvis',
              [(.950,-22,22,.009,0,.039),(.986,-31,31,.012,0,.035),(1.036,-41,41,.014,0,.021),
               (1.082,-26,26,.009,0,.010)],dark,contrast,.006,18,True)


def build_limbs(fit,key,frost,s,bones,ceramic,dark,metal,contrast,gasket):
    prefix='l_' if s>0 else 'r_'
    def arm(name,zone,b,rows,material,trim=metal,th=.005,seg=22,overlap=False):
        bone=prefix+b
        fit.limb(key+' | '+name+' '+prefix[0],zone,bone,bones[bone],rows,material,trim,th,seg,overlap)
    def mirror(rows):
        if s>0:return rows
        return [(t,-hi,-lo,off,-sweep,fall) for t,lo,hi,off,sweep,fall in rows]
    shoulder=[(.09,-132,18,.011,.011,.005),(.18,-149,26,.017,.007,.009),(.34,-152,42,.014,.006,.006),
              (.48,-143,46,.009,.006,.003)] if frost else [
              (.08,-137,14,.014,.011,.010),(.17,-153,23,.020,.008,.012),(.37,-153,44,.017,.006,.005),
              (.53,-142,43,.013,.003,.003)]
    arm('fitted deltoid mantle','shoulder','upperArm',mirror(shoulder),ceramic,contrast,.007,24)
    arm('offset upper-arm rotation cuff','upper-arm','upperArm',
        mirror([(.53,-127,122,.009,0,.007),(.62,-143,142,.013,.003,.006),(.76,-125,124,.012,.003,.004),
                (.86,-106,108,.007,.002,.003)]),dark,metal,.005,26)
    arm('articulated forearm wrap','forearm','foreArm',
        mirror([(.17,-128,122,.008,.006,.009),(.31,-159,142,.013,.006,.007),(.57,-157,141,.014,.004,.003),
                (.78,-132,130,.011,.002,.003),(.87,-113,113,.007,.002,.003)]),ceramic,dark,.006,27)
    # Distinct thigh shaping: Ember's side flanges are continuous but its
    # middle split remains open; Frost uses a swept taper and rear splice.
    thigh=[(.20,-104,120,.009,.012,.005),(.32,-133,133,.014,.015,.003),(.55,-141,132,.014,.019,.002),
           (.72,-130,112,.009,.013,.007),(.81,-103,93,.007,.010,.009)] if frost else [
           (.17,-110,114,.009,.006,.012),(.31,-139,142,.016,.009,.008),(.53,-146,144,.016,.011,.005),
           (.71,-127,127,.014,.007,.007),(.82,-105,103,.008,.003,.012)]
    arm('wraparound thigh impact skin','thigh','upperLeg',mirror(thigh),ceramic,dark,.007,32)
    arm('rear thigh tapered linkage splice','thigh','upperLeg',
         mirror([(.25,135,222,.008,.006,.009),(.42,126,230,.010,.008,.006),(.63,130,225,.010,.008,.007),
                 (.77,152,208,.007,.004,.004)]),dark,contrast,.005,20,True)
    arm('flush patella rim','shin','shin',
        mirror([(-.052,-59,59,.013,.002,.005),(.041,-74,74,.016,.003,.006),(.146,-65,65,.011,.004,.008)]),
        metal,dark,.006,18)
    shin=[(.23,-103,99,.009,.004,.006),(.33,-137,128,.014,.010,.004),(.57,-142,136,.013,.009,.005),
          (.73,-127,120,.009,.006,.004),(.84,-100,103,.008,.005,.008)] if frost else [
          (.22,-106,109,.012,.009,.004),(.36,-145,147,.016,.009,.008),(.56,-147,147,.017,.009,.009),
          (.71,-137,133,.012,.006,.005),(.86,-116,116,.008,.005,.005)]
    arm('front and lateral shin ceramic return','shin','shin',mirror(shin),ceramic,contrast,.006,31)
    arm('guarded posterior calf actuator shell','shin','shin',
        mirror([(.19,110,249,.007,.005,.006),(.37,127,231,.011,.005,.005),(.56,125,236,.011,.009,.005),
                (.74,134,225,.009,.006,.003),(.84,142,220,.007,.004,.004)]),dark,metal,.005,23,True)
    # Sculpted irregular textile folds on selected joint sectors rather
    # than rings over the entire range of motion. Ridges follow the real
    # skin; 3 mm trim is separate and much softer than the outer shell.
    for zone,bone,base,lo,hi in (
            ('upper-arm','upperArm',.880,-97,113),('forearm','foreArm',.054,-128,118),
            ('thigh','upperLeg',.875,-109,105),('shin','shin',.876,-101,108)):
        arm('fluted synthetic articulation cuff',zone,bone,
            mirror([(base,lo+7,hi-7,.006,.003,.003),
                    (base+.017,lo,hi,.011,.005,.006),(base+.034,lo,hi,.007,.004,.004),
                    (base+.053,lo+5,hi-4,.010,.003,.006),(base+.069,lo+9,hi-8,.006,.004,.004)]),
            gasket,dark,.003,17,True)
    # Gloves are still articulated at the original 15 phalanx joints.
    arm('curved metacarpal shield','hand','hand',
        mirror([(.10,-85,91,.005,.002,.002),(.26,-111,114,.006,.002,.003),(.60,-103,110,.006,.002,.004),
                (.85,-81,91,.005,.002,.003)]),dark,metal,.003,17)
