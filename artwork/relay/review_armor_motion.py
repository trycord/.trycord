"""Repeatable local neutral/combat witness views and sampled armor clearance.

blender -b -t 4 -P artwork/relay/review_armor_motion.py -- asset-dir output-dir
Source scenes are opened for evaluation only and are never saved over.
"""
from pathlib import Path
import math
import json
import sys
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ASSETS, OUT=(Path(p).resolve() for p in sys.argv[sys.argv.index('--')+1:][:2])
OUT.mkdir(parents=True,exist_ok=True)
POSES=('bind','neutral','braced','crouch')

def orient(bone,target):
    """Aim bone at a world-in-armature-space target without length or scale edits."""
    mat=bone.matrix.copy()
    current=bone.tail-bone.head
    desired=target-bone.head
    if current.length<.0001 or desired.length<.0001:return
    q=current.rotation_difference(desired)
    adjusted=q.to_matrix().to_4x4()@mat
    adjusted.translation=mat.translation
    bone.matrix=adjusted
    bpy.context.view_layer.update()

def solve(upper,lower,end,goal,pole):
    origin=upper.head.copy()
    d=goal-origin
    a,b=upper.length,lower.length
    if d.length<.001:return
    unit=d.normalized()
    t=max(abs(a-b)+.002,min(a+b-.002,d.length))
    off=pole-unit*pole.dot(unit)
    if off.length<.01:return
    x=(a*a-b*b+t*t)/(2*t)
    hinge=origin+unit*x+off.normalized()*math.sqrt(max(0,a*a-x*x))
    actual_goal=origin+unit*t
    orient(upper,hinge)
    orient(lower,actual_goal)
    return (end.head-goal).length

def pose(rig,key):
    p=rig.pose.bones
    for b in p:b.matrix_basis.identity()
    bpy.context.view_layer.update()
    if key=='bind':return {}
    result={}
    if key=='neutral':
        for s in ('l','r'):
            x=1 if s=='l' else -1
            for part,direction in (
                ('upperArm',(x*.12,-.045,-1)),
                ('foreArm',(-x*.075,-.095,-1)),
                ('hand',(x*.025,-.044,-1))
            ):
                bone=p[s+'_'+part]
                orient(bone,bone.head+Vector(direction))
        return result
    is_crouch=key=='crouch'
    ankles={s:p[s+'_foot'].head.copy() for s in ('l','r')}
    sole_quats={s:p[s+'_foot'].matrix.to_quaternion() for s in ('l','r')}
    shift=Vector((-.018,-.042,-.23)) if is_crouch else Vector((-.019,-.05,-.076))
    mat=p['pelvis'].matrix.copy();mat.translation+=shift;p['pelvis'].matrix=mat
    bpy.context.view_layer.update()
    orient(p['spine'],p['spine'].tail+Vector((-.01,-.065 if is_crouch else -.040,0)))
    for s in ('l','r'):
        side=1 if s=='l' else -1
        left=s=='l'
        foot=ankles[s]
        foot.x=side*(.205 if is_crouch else .179)
        foot.y=(.150 if left else -.13) if is_crouch else (.115 if left else -.181)
        upper,lower,end=(p[s+'_'+name] for name in ('upperLeg','shin','foot'))
        err=solve(upper,lower,end,foot,Vector((side*.31,-1,0)))
        if err is not None:result[s+'_ankle_goal_error_mm']=round(err*1000,2)
        sole=sole_quats[s].to_matrix().to_4x4()
        sole.translation=end.head;end.matrix=sole
        bpy.context.view_layer.update()
        wrist=Vector((.058 if left else -.142,-.350 if left else -.213,
                      1.302 if left else 1.246))+Vector((shift.x,shift.y,shift.z))
        upper,lower,end=(p[s+'_'+name] for name in ('upperArm','foreArm','hand'))
        err=solve(upper,lower,end,wrist,Vector((side*.72,.082,-.83)))
        if err is not None:result[s+'_wrist_goal_error_mm']=round(err*1000,2)
        aim_dir=Vector((-.38 if left else .10,-1,.29))
        orient(end,end.head+aim_dir)
    return result

def staged_camera(view):
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.samples=13
    scene.cycles.use_denoising=False
    scene.render.resolution_x=1000
    scene.render.resolution_y=1180
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGB'
    scene.view_settings.view_transform='AgX'
    world=bpy.data.worlds.new('Armor inspection world')
    world.use_nodes=True
    world.node_tree.nodes.get('Background').inputs[0].default_value=(.24,.32,.43,1)
    world.node_tree.nodes.get('Background').inputs[1].default_value=.64
    scene.world=world
    def area(name,xyz,watt,size,color):
        data=bpy.data.lights.new(name,'AREA');data.energy=watt;data.shape='DISK';data.size=size;data.color=color
        obj=bpy.data.objects.new(name,data);scene.collection.objects.link(obj)
        obj.location=xyz;obj.rotation_euler=(Vector((0,0,1.12))-obj.location).to_track_quat('-Z','Y').to_euler()
    area('Soft front',(1.5,-3.3,3.8),390,2.4,(1,.91,.83))
    area('Cool side',(-2.2,-1.2,2.5),190,2,(.71,.83,1))
    area('Rear edge',(.3,2.6,2.6),270,1.6,(.82,.9,1))
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.015))
    floor=bpy.context.object
    material=bpy.data.materials.new('Matte cool graphite floor');material.use_nodes=True
    bs=material.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value=(.076,.105,.147,1)
    bs.inputs['Roughness'].default_value=.94
    floor.data.materials.append(material)
    data=bpy.data.cameras.new('Armor witness camera');data.type='ORTHO';data.clip_end=220
    cam=bpy.data.objects.new('Armor witness camera',data);scene.collection.objects.link(cam);scene.camera=cam
    specs={
        'neutral':(30,(0,-.02,.92),2.10,.09),
        'braced':(40,(0,-.045,.92),2.06,.17),
        'crouch':(-28,(0,-.065,.81),1.84,.23),
        'joint':(54,(.035,-.035,.96),.93,.11),
        'helmet':(34,(0,-.04,1.685),.47,.07),
        'rear':(153,(0,.015,1.24),.83,.08),
        'hand':(62,(.475,-.265,1.125),.31,.10),
        'boots':(48,(0,-.07,.205),.84,.19),
    }
    angle,target,scale,rise=specs[view]
    a=math.radians(angle)
    cam.location=Vector(target)+Vector((4*math.sin(a),-4*math.cos(a),rise))
    cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    data.ortho_scale=scale
    return scene

def remove_studio():
    for obj in list(bpy.context.scene.objects):
        if obj.type in {'CAMERA','LIGHT'} or (obj.type=='MESH' and not obj.parent):
            bpy.data.objects.remove(obj,do_unlink=True)

def mesh_surface(obj,depsgraph):
    eval_o=obj.evaluated_get(depsgraph)
    mesh=eval_o.to_mesh()
    try:
        vs=[eval_o.matrix_world@v.co for v in mesh.vertices]
        mesh.calc_loop_triangles()
        ts=[tuple(t.vertices) for t in mesh.loop_triangles]
        return vs,ts
    finally:
        eval_o.to_mesh_clear()

def sample(rig):
    dg=bpy.context.evaluated_depsgraph_get()
    body=next(o for o in rig.children_recursive if o.name.startswith('Anatomical flex chassis'))
    body_v,body_t=mesh_surface(body,dg)
    body_bvh=BVHTree.FromPolygons(body_v,body_t,all_triangles=True)
    records={}
    for o in rig.children_recursive:
        if o.type!='MESH' or o is body or o.get('relay_allow_overlap',False):continue
        zone=o.get('relay_armor_zone')
        # Backwards compatibility for original single-bone armor in the
        # comparison file. Actuators and attachment fasteners are not shells.
        name=o.name.lower()
        if not zone and any(k in name for k in ('pauldron','floating deltoid','thigh','shin ridge','forearm','pectoral')):
            if not any(k in name for k in ('fastener','louver','vent','strap','tube','sensor','pin','hinge','fitting')):
                zone=next(k for k in ('pauldron','floating deltoid','thigh','shin ridge','forearm','pectoral') if k in name)
        if not zone:continue
        vs,ts=mesh_surface(o,dg)
        if not vs or not ts:continue
        armor=BVHTree.FromPolygons(vs,ts,all_triangles=True)
        sampled=[vs[i] for i in range(0,len(vs),max(1,len(vs)//192))][:384]
        depths=[]
        for v in sampled:
            hit,no,_,dist=body_bvh.find_nearest(v,.095)
            if hit is None or no is None:continue
            if (v-hit).dot(no)<-.002:depths.append(dist*1000)
        records[o.name]={'zone':zone,'contact_candidates':len(body_bvh.overlap(armor)),
               'sample_count':len(sampled),'deeper_than_8mm':sum(d>8 for d in depths),
               'max_signed_inside_mm':round(max([0,*depths]),2)}
    return records

def compare(base,posed):
    flags=[]
    for name,q in posed.items():
        b=base.get(name)
        if not b:continue
        n=max(1,q['sample_count'])
        fraction=(q['deeper_than_8mm']-b['deeper_than_8mm'])/n
        added_depth=q['max_signed_inside_mm']-b['max_signed_inside_mm']
        if fraction>.08 and added_depth>7:
            flags.append({'name':name,'zone':q['zone'],'sample_fraction_increase':round(fraction,3),'added_depth_mm':round(added_depth,2)})
    return sorted(flags,key=lambda x:(-x['sample_fraction_increase'],-x['added_depth_mm']))

data={
 'limits':'Sampled signed nearest-shell distances and triangle overlap candidates on evaluated editable geometry. Intentional nesting may count at bind; score flags compare excess body incursions, not general collision guarantees.',
 'poses':list(POSES),'factions':{},
}
for faction in ('ember','frost'):
    bpy.ops.wm.open_mainfile(filepath=str(ASSETS/f'{faction}-editable.blend'))
    [rig]=[o for o in bpy.context.scene.objects if o.type=='ARMATURE']
    assert len(rig.data.bones)==48
    record={}
    for key in POSES:
        reach=pose(rig,key)
        meshes=sample(rig)
        assert meshes, f'No sampled armor panels for {faction}'
        record[key]={'rig_goal_errors_mm':reach,'armor':meshes}
        if key!='bind':
            record[key]['watch']=compare(record['bind']['armor'],meshes)
            if 'no-render' not in sys.argv:
                remove_studio()
                sc=staged_camera(key)
                sc.render.filepath=str(OUT/f'{faction}-{key}.png')
                bpy.ops.render.render(write_still=True)
    if 'no-render' not in sys.argv:
        for view in ('helmet','rear','hand','boots','joint'):
            pose(rig,'crouch' if view=='joint' else 'bind')
            remove_studio()
            sc=staged_camera(view)
            sc.render.filepath=str(OUT/f'{faction}-{view}.png')
            bpy.ops.render.render(write_still=True)
    data['factions'][faction]=record
    (OUT/'armor-clearance.json').write_text(json.dumps(data,indent=2)+'\n')
