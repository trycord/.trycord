"""Verify an armor-only pass against the frozen anatomical Blender scenes.

blender -b -t 2 -P artwork/relay/verify_armor_lock.py -- frozen-dir candidate-dir
"""
import bpy
import hashlib
import json
from pathlib import Path
import sys

before,after=(Path(p).resolve() for p in sys.argv[sys.argv.index('--')+1:][:2])

def read(path):
    bpy.ops.wm.open_mainfile(filepath=str(path))
    [rig]=[o for o in bpy.context.scene.objects if o.type=='ARMATURE']
    b=[o for o in rig.children_recursive if o.name.startswith('Anatomical flex chassis')]
    [body]=b
    return {
        'rig':sorted((bone.name,bone.parent.name if bone.parent else None,
                      tuple(v for row in bone.matrix_local for v in row)) for bone in rig.data.bones),
        'coords':[tuple(v.co) for v in body.data.vertices],
        'indices':[tuple(p.vertices) for p in body.data.polygons],
        'uv':[(layer.name,[tuple(p.uv) for p in layer.data]) for layer in body.data.uv_layers],
        'weights':[[(body.vertex_groups[w.group].name,w.weight) for w in v.groups] for v in body.data.vertices],
        'body_transform':tuple(v for row in body.matrix_world for v in row),
    }

proof={}
for faction in ('ember','frost'):
    a=read(before/f'{faction}-editable.blend')
    b=read(after/f'{faction}-editable.blend')
    assert len(b['rig'])==48
    for label in a:assert a[label]==b[label],f'{faction}: {label} changed'
    proof[faction]={'bones':len(b['rig']),'chassis_vertices':len(b['coords']),'chassis_faces':len(b['indices']),
                    'frozen_bundle_sha256':hashlib.sha256(json.dumps(b).encode()).hexdigest()}
print('RELAY_ARMOR_LOCK '+json.dumps(proof))
