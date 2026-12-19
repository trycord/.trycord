"""Neutral-pose shell control-point test, not a posed mesh or shading test.
`blender -b ember-editable.blend -P artwork/relay/check_clearance.py`
"""
import bpy
from mathutils.bvhtree import BVHTree

deps = bpy.context.evaluated_depsgraph_get()
body = bpy.data.objects['Anatomical flex chassis']
skin = BVHTree.FromObject(body, deps)
names = ('Shoulder shell with swept perimeter', 'Shoulder overlapping distal guard', 'pectoral')
checked = 0
for obj in bpy.data.objects:
    if obj.type != 'MESH' or not any(name in obj.name for name in names):
        continue
    distances = []
    for v in obj.data.vertices:
        world = obj.matrix_world @ v.co
        surface, normal, _, _ = skin.find_nearest(world)
        distances.append((world - surface).dot(normal))
    minimum = min(distances)
    print(f'{obj.name}: {len(distances)} authored points, min clearance {minimum*1000:.2f} mm')
    assert minimum > .003, f'{obj.name} may show through its suit at neutral rest'
    checked += 1
assert checked == 6, 'shoulders, overlaps, and two chest plates were expected'
