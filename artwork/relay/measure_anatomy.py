"""Repeatable geometric references, not clinical or external anthropometry."""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import argparse
import json
import math

PINNED_SHA = '8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c'
# Exact reference-space conversion used by the Relay 48-bone build.
SCALE = 1.84 / (8.491 + 8.168)

def load_reference(path):
    data = Path(path).read_bytes()
    if sha256(data).hexdigest() != PINNED_SHA:
        raise ValueError('Reference OBJ is not the pinned MakeHuman asset.')
    vertices, groups, group = [], defaultdict(list), ''
    for line in data.decode().splitlines():
        p = line.split()
        if not p:
            continue
        if p[0] == 'v':
            x, y, z = map(float, p[1:4])
            vertices.append((x * SCALE, -z * SCALE, (y + 8.168) * SCALE))
        elif p[0] == 'g':
            group = p[1]
        elif p[0] == 'f':
            groups[group].append(tuple(int(f.split('/')[0])-1 for f in p[1:]))
    return vertices, groups

def compact_mesh(vertices, faces):
    indices = sorted({i for face in faces for i in face})
    mapping = {old:new for new, old in enumerate(indices)}
    return [vertices[i] for i in indices], [tuple(mapping[i] for i in face) for face in faces]

def site(vertices, groups, name):
    indices = {i for face in groups['joint-'+name] for i in face}
    return tuple(sum(vertices[i][axis] for i in indices)/len(indices) for axis in range(3))

def contours(vertices, faces, z):
    """Intersect face edges and recover connected components (arms stay separate)."""
    values, links = {}, defaultdict(set)
    for face in faces:
        points = []
        for a,b in zip(face, face[1:]+face[:1]):
            p, q = vertices[a], vertices[b]
            if (p[2] <= z) == (q[2] <= z):
                continue
            t=(z-p[2])/(q[2]-p[2])
            xy=(p[0]+t*(q[0]-p[0]), p[1]+t*(q[1]-p[1]))
            key=tuple(round(v,6) for v in xy)
            values[key]=xy
            points.append(key)
        for a,b in zip(points[::2],points[1::2]):
            links[a].add(b)
            links[b].add(a)
    out, seen = [], set()
    for start in links:
        if start in seen:
            continue
        stack=[start]; seen.add(start); component=[]
        while stack:
            key=stack.pop()
            component.append(values[key])
            for next_key in links[key]-seen:
                seen.add(next_key);stack.append(next_key)
        if len(component)>4:
            out.append(component)
    return out

def torso_section(vertices, faces, z):
    cross=contours(vertices,faces,z)
    centered=[c for c in cross if min(p[0] for p in c) < 0 < max(p[0] for p in c)]
    if not centered:
        raise ValueError(f'No closed center-crossing surface at z={z}')
    region=max(centered,key=len)
    def span(axis):
        return max(p[axis] for p in region)-min(p[axis] for p in region)
    return {'z_cm':round(z*100,2),'width_cm':round(span(0)*100,2),'depth_cm':round(span(1)*100,2),
            'components':len(cross)}

def reference_audit(vertices,groups):
    body,faces=compact_mesh(vertices,groups['body'])
    j=lambda name:site(vertices,groups,name)
    sole=min(p[2] for p in body); crown=max(p[2] for p in body)
    height=crown-sole
    jaw=j('jaw')[2]
    shoulder=j('l-shoulder')[2]
    hips=j('l-upper-leg')[2]
    knee=j('l-knee')[2]
    wrist=j('l-hand')
    hand=math.dist(wrist,j('l-finger-3-4'))
    reach=math.dist(j('l-shoulder'),j('l-elbow'))+math.dist(j('l-elbow'),wrist)+hand
    shoulder_centers=math.dist(j('l-shoulder'),j('r-shoulder'))
    foot=[p for p in body if p[0]>.05 and p[2]<sole+.042]
    sections={
        'shoulders':torso_section(body,faces,shoulder+.024),
        'chest':torso_section(body,faces,1.382),
        'waist':torso_section(body,faces,1.143),
        'pelvis':torso_section(body,faces,hips-.015),
    }
    return {'basis':'Pinned CC0 MakeHuman body, bind-pose measurements at Relay scale. Span and neutral fingertips are estimates from anatomical marker lengths.',
        'height_cm':round(height*100,2),'crown_to_jaw_guide_cm':round((crown-jaw)*100,2),
        'head_lengths_proxy':round(height/(crown-jaw),2),'sections':sections,
        'wrist_to_middle_tip_cm':round(hand*100,2),'foot_surface_length_cm':round((max(p[1] for p in foot)-min(p[1] for p in foot))*100,2),
        'extended_arm_span_estimate_cm':round((2*reach+shoulder_centers)*100,2),
        'relaxed_fingertip_estimate_cm_above_ground':round((shoulder-reach-sole)*100,2),
        'mid_thigh_guide_cm_above_ground':round(((hips+knee)/2-sole)*100,2)}

if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('reference_obj')
    args=parser.parse_args()
    print(json.dumps(reference_audit(*load_reference(args.reference_obj)),indent=2))
