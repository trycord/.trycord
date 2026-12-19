"""Render identical orthographic comparison cards from actual editable models.

blender -b -t 4 -P artwork/relay/render_anatomy_review.py -- base.obj asset-dir review-dir
The asset directory must contain synthetic-editable.blend, ember-editable.blend,
and frost-editable.blend. Render source geometry without armature helpers.
"""
from pathlib import Path
import json
import math
import sys
import bpy
import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

sys.dont_write_bytecode=True

sys.path.insert(0,str(Path(__file__).resolve().parent))
from measure_anatomy import load_reference,compact_mesh,reference_audit,torso_section

base, assets, out = [Path(p).resolve() for p in sys.argv[sys.argv.index('--')+1:][:3]]
out.mkdir(parents=True,exist_ok=True)
reference_vertices, reference_groups=load_reference(base)
reference=reference_audit(reference_vertices,reference_groups)
dimensions=(704, 968)
angles={'front':0,'side':90,'rear':180,'three-quarter':34}

def make_reference():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    verts,faces=compact_mesh(reference_vertices,reference_groups['body'])
    mesh=bpy.data.meshes.new('Pinned MakeHuman: body topology only')
    mesh.from_pydata(verts,[],faces);mesh.update()
    bm=bmesh.new();bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(mesh);bm.free()
    for poly in mesh.polygons:poly.use_smooth=True
    material=bpy.data.materials.new('Reference clay')
    material.diffuse_color=(.54,.50,.46,1)
    mesh.materials.append(material)
    obj=bpy.data.objects.new('CC0 human reference',mesh)
    bpy.context.collection.objects.link(obj)
    smoother=obj.modifiers.new('Smooth original human geometry','SUBSURF')
    smoother.levels=1;smoother.render_levels=1

def open_asset(key):
    source=assets/f'{key}-editable.blend'
    if not source.is_file():
        raise FileNotFoundError(source)
    bpy.ops.wm.open_mainfile(filepath=str(source))
    sc=bpy.context.scene
    rigs=[obj for obj in sc.objects if obj.type=='ARMATURE']
    assert len(rigs)==1, f'{key}: expected one editable humanoid rig, got {len(rigs)}'
    arm=rigs[0]
    assert len(arm.data.bones)==48, f'{key}: unexpected bone count'
    owned={o.name for o in arm.children_recursive}
    for obj in list(sc.objects):
        if obj.type in {'MESH','CAMERA','LIGHT'} and (obj.type!='MESH' or obj.name not in owned):
            bpy.data.objects.remove(obj,do_unlink=True)
    return arm

def stage():
    sc=bpy.context.scene
    sc.render.engine='BLENDER_WORKBENCH'
    sc.render.resolution_x,sc.render.resolution_y=dimensions
    sc.render.resolution_percentage=100
    sc.render.image_settings.file_format='PNG'
    sc.render.image_settings.color_mode='RGB'
    sc.view_settings.view_transform='Standard'
    sc.view_settings.exposure=0
    sc.view_settings.gamma=1
    style=sc.display.shading
    style.light='STUDIO'
    style.studiolight_rotate_z=0
    style.studio_light='paint.sl'
    style.show_shadows=False
    style.show_cavity=True
    style.cavity_type='BOTH'
    style.cavity_ridge_factor=1.03
    style.cavity_valley_factor=.83
    style.curvature_ridge_factor=1.08
    style.curvature_valley_factor=.88
    style.show_specular_highlight=True
    style.color_type='MATERIAL'
    style.background_type='WORLD'
    sc.display.render_aa='16'
    if sc.world is None:sc.world=bpy.data.worlds.new('Inspection backdrop')
    sc.world.color=(.073,.092,.111)
    data=bpy.data.cameras.new('Fixed 1.84 m comparison camera')
    data.type='ORTHO';data.ortho_scale=2.15
    cam=bpy.data.objects.new('Fixed comparison camera',data)
    sc.collection.objects.link(cam);sc.camera=cam
    return sc,cam

def project(sc,cam,z):
    return dimensions[1]*(1-world_to_camera_view(sc,cam,Vector((0,0,z))).y)

def mesh_audit(arm):
    bpy.context.view_layer.update()
    entries=[]
    for o in arm.children_recursive:
        if o.type=='MESH' and not o.hide_render:
            coords=[tuple(o.matrix_world@v.co) for v in o.data.vertices]
            if coords:entries.append((o,coords))
    assert entries
    maxz=max(max(v[2] for v in cs) for _,cs in entries)
    minz=min(min(v[2] for v in cs) for _,cs in entries)
    shoulder=j(arm,'l_upperArm')
    hip=j(arm,'l_upperLeg')
    wrist=j(arm,'l_hand')
    hand=math.dist(wrist,tuple(arm.matrix_world@arm.data.bones['l_digit3_3'].tail_local))
    detail={'visible_meshes':len(entries),'bones':len(arm.data.bones),'rest_bbox_height_cm':round((maxz-minz)*100,2),
        'wrist_to_middle_tip_rig_cm':round(hand*100,2)}
    for obj, cs in entries:
        if 'synthetic cranium with jaw and brow' in obj.name:
            head=max(v[2] for v in cs)-min(v[2] for v in cs)
            detail['synthetic_cranial_shell_height_cm']=round(head*100,2)
            detail['head_lengths_proxy']=round((maxz-minz)/head,2)
    foot=[p for _,cs in entries for p in cs if p[0]>.05 and p[2]<minz+.042]
    if foot:detail['exterior_foot_surface_length_cm']=round((max(p[1] for p in foot)-min(p[1] for p in foot))*100,2)
    # Measure the actual primary synthetic surface; never use armor or a
    # secondary tendon as the equivalent of a human chest/hip measurement.
    skin=next(((obj,cs) for obj,cs in entries if obj.get('relay_measure_role')=='anatomical_body'),None)
    if skin is None:
        skin=next(((obj,cs) for obj,cs in entries if 'anatomical' in obj.name.lower() and
            max(v[2] for v in cs)>1.49 and min(v[2] for v in cs)<.08),None)
    if skin:
        obj,coords=skin
        faces=[tuple(face.vertices) for face in obj.data.polygons]
        detail['underlying_body_mesh']=obj.name
        detail['sections']={}
        for name,z in {'shoulders':shoulder[2]+.024,'chest':1.382,'waist':1.143,'pelvis':hip[2]-.015}.items():
            try:detail['sections'][name]=torso_section(coords,faces,z)
            except ValueError as exc:detail['sections'][name]={'unavailable':str(exc)}
    return detail

def j(arm,name):
    return tuple(arm.matrix_world@arm.data.bones[name].head_local)

def settle_pose(arm):
    # Rotate curves around the existing joint centers: no bone translation
    # or global scaling. Show a natural rest-side comparison separate from
    # the standard bind-pose panels.
    for side in ('l','r'):
        x=1 if side=='l' else -1
        for name,direction in (
            ('upperArm',(x*.12,-.045,-1)),
            ('foreArm',(-x*.075,-.095,-1)),
            ('hand',(x*.025,-.044,-1)),
        ):
            b=arm.pose.bones[side+'_'+name]
            matrix=b.matrix.copy()
            current=(b.tail-b.head).normalized()
            delta=current.rotation_difference(Vector(direction).normalized())
            rotated=delta.to_matrix().to_4x4()@matrix
            rotated.translation=matrix.translation
            b.matrix=rotated
            bpy.context.view_layer.update()
    world=arm.matrix_world
    fingers=[(world@arm.pose.bones[s+'_digit3_3'].tail).z*100 for s in ('l','r')]
    mids=[(j(arm,s+'_upperLeg')[2]+j(arm,s+'_shin')[2])*50 for s in ('l','r')]
    return {'basis':'Evaluated sketch of relaxed arm rotations, not a match animation.',
        'fingertips_cm_above_ground':[round(v,2) for v in fingers],
        'mid_thigh_guides_cm_above_ground':[round(v,2) for v in mids],
        'fingertips_above_mid_thigh_cm':[round(f-m,2) for f,m in zip(fingers,mids)]}

audit={'reference':reference,'framing':{},'sources':{}}
for key in ('reference','synthetic','ember','frost'):
    if key=='reference':make_reference()
    else:audit['sources'][key]=mesh_audit(open_asset(key))
    sc,cam=stage()
    for view,angle in angles.items():
        radians=math.radians(angle)
        cam.location=(4*math.sin(radians),-4*math.cos(radians),.925)
        cam.rotation_euler=(Vector((0,0,.925))-cam.location).to_track_quat('-Z','Y').to_euler()
        bpy.context.view_layer.update()
        frame={'floor_y':round(project(sc,cam,0),4),'reference_184cm_y':round(project(sc,cam,1.84),4),
               'azimuth_degrees':angle,'orthographic_scale_m':cam.data.ortho_scale,'width':dimensions[0],'height':dimensions[1]}
        if view not in audit['framing']:audit['framing'][view]=frame
        elif audit['framing'][view]!=frame:raise AssertionError(f'Projection differs for {key}, {view}')
        sc.render.filepath=str(out/f'{key}-{view}.png')
        bpy.ops.render.render(write_still=True)
    # Independent cranial inspection; never change scale within a board.
    a=math.radians(56)
    cam.location=(4*math.sin(a),-4*math.cos(a),1.710)
    cam.rotation_euler=(Vector((0,-.038,1.710))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=.434
    bpy.context.view_layer.update()
    sc.render.filepath=str(out/f'{key}-cranial.png')
    bpy.ops.render.render(write_still=True)
    audit['cranial_framing']={'azimuth_degrees':56,'orthographic_scale_m':cam.data.ortho_scale,
        'width':dimensions[0],'height':dimensions[1]}
    (out/'measurements.json').write_text(json.dumps(audit,indent=2)+'\n')

# Supplemental actual posed geometry. The audit never treats A-pose width
# as functional arm span, or pose controls as a true match animation.
arm=open_asset('synthetic')
sc,cam=stage()
audit['relaxed_pose']=settle_pose(arm)
for view in ('front','side'):
    radians=math.radians(angles[view])
    cam.location=(4*math.sin(radians),-4*math.cos(radians),.925)
    cam.rotation_euler=(Vector((0,0,.925))-cam.location).to_track_quat('-Z','Y').to_euler()
    bpy.context.view_layer.update()
    sc.render.filepath=str(out/f'synthetic-relaxed-{view}.png')
    bpy.ops.render.render(write_still=True)
(out/'measurements.json').write_text(json.dumps(audit,indent=2)+'\n')
