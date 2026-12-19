"""Check the frozen editable rigs and the mandatory retrofits in source."""
import bpy
import hashlib
import json
import sys
from pathlib import Path

asset_dir=Path(sys.argv[sys.argv.index('--')+1])
baseline=None
checks={}
for key in ('reference','synthetic','ember','frost'):
    bpy.ops.wm.open_mainfile(filepath=str(asset_dir/f'{key}-editable.blend'))
    [rig]=[o for o in bpy.context.scene.objects if o.type=='ARMATURE']
    bits=sorted((b.name,b.parent.name if b.parent else None,
                 [round(v,7) for row in b.matrix_local for v in row]) for b in rig.data.bones)
    assert len(bits)==48,key
    if baseline is None:baseline=bits
    assert bits==baseline,f'{key}: bind differs from reference'
    meshes=[o for o in rig.children_recursive if o.type=='MESH']
    checks[key]={'rig_sha256':hashlib.sha256(json.dumps(bits).encode()).hexdigest(),'joints':len(bits),
                 'mesh_count':len(meshes),
                 'registered_spine_tiles':sum('registered interlocking spinal tile' in o.name for o in meshes),
                 'pack_cleats':sum('fitted rear pack suspension cleat' in o.name for o in meshes)}
assert checks['synthetic']['registered_spine_tiles']==6,checks['synthetic']
assert all(checks[k]['pack_cleats']==4 for k in ('ember','frost')),checks
print('RELAY_EDITABLE_CHECK '+json.dumps(checks))
