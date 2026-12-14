"""Blender CLI. After -- use build <dir> <clip...>, project <dir>, or audit <assets>."""
from pathlib import Path
import json
import math
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

mode, root, *names = sys.argv[sys.argv.index('--')+1:]
root = Path(root).resolve()
edges = [('hip','neck'),('neck','head')]
for s in 'NF':
    edges.extend([('neck','elbow'+s),('elbow'+s,'hand'+s),
                  ('hip','knee'+s),('knee'+s,'foot'+s)])
joints = ['hip'] + [b for a,b in edges]


def read(file):
    return json.loads(file.read_text(encoding='utf8'))


def save(file, obj):
    with file.open('x',encoding='utf8') as f:
        json.dump(obj,f,indent=1)


def build():
    """Reuse the approved standing camera and links. Only write into a new workspace."""
    if (root/'poses.blend').exists():
        raise FileExistsError(root)
    sc = bpy.context.scene
    if sc.camera.data.type != 'ORTHO' or sc.render.resolution_x != 64:
        raise ValueError('Use media/scenes/Hurt.blend as template')
    for obj in sc.objects:
        obj.animation_data_clear()
    sc.timeline_markers.clear()
    sc.frame_start = 1
    sc.render.fps = 100
    timeline = []
    for name in names:
        motion = read(root/(name+'.json'))
        if motion['canvas'] != [64,64]:
            raise ValueError('64x64 template required')
        for i,f in enumerate(motion['frames']):
            timeline.append(dict(clip=name,key=i,frame=1+sum(t['ms']//10 for t in timeline),ms=f['ms']))
            if f['ms'] % 10:
                raise ValueError('10 ms ticks required')
            k = timeline[-1]['frame']
            sc.frame_set(k)
            sc.timeline_markers.new(f'{name} {i+1}',frame=k)
            positions = {}
            for n in joints:
                x,y = f['joints'][n]
                depth = (-1 if n.endswith('N') else 1 if n.endswith('F') else 0)
                pt = Vector((x,depth*(2.7 if n.startswith(('hand','elbow')) else 1.7),64-y))
                positions[n] = pt
                obj = sc.objects[n]
                obj.location = pt
                obj.keyframe_insert(data_path='location',frame=k)
            for a,b in edges:
                link = sc.objects['link-'+b]
                d = positions[b]-positions[a]
                link.location = (positions[a]+positions[b])/2
                link.rotation_euler = d.to_track_quat('Z','Y').to_euler()
                link.scale.z = d.length
                for prop in ('location','rotation_euler','scale'):
                    link.keyframe_insert(data_path=prop,frame=k)
    for obj in sc.objects:
        if obj.animation_data and obj.animation_data.action:
            for layer in obj.animation_data.action.layers:
                for strip in layer.strips:
                    for bag in strip.channelbags:
                        for curve in bag.fcurves:
                            for point in curve.keyframe_points:
                                point.interpolation='CONSTANT'
    sc.frame_end = sum(t['ms']//10 for t in timeline)
    sc.use_preview_range = False
    sc.frame_set(1)
    bpy.context.preferences.filepaths.file_preview_type='NONE'
    save(root/'timeline.json',timeline)
    bpy.ops.wm.save_as_mainfile(filepath=str(root/'poses.blend'))


def project(k,w):
    sc=bpy.context.scene
    sc.frame_set(k)
    bpy.context.view_layer.update()
    if sc.camera.data.type!='ORTHO':
        raise ValueError('Expected orthographic camera')
    out={}
    for n in joints:
        v=world_to_camera_view(sc,sc.camera,sc.objects[n].matrix_world.translation)
        out[n]=[round(v.x*w),round((1-v.y)*64)]
    return out


def inspect():
    sc=bpy.context.scene
    data={}
    for entry in read(root/'timeline.json'):
        name=entry['clip']
        k=entry['frame']
        pose=project(k,64)
        expected=read(root/(name+'.json'))['frames'][entry['key']]['joints']
        if expected!=pose:
            raise ValueError((name,k,expected,pose))
        def pos(n):
            return sc.objects[n].matrix_world.translation
        for a,b in edges:
            mat=sc.objects['link-'+b].matrix_world
            for n,u in ((a,-.5),(b,.5)):
                if (mat@Vector((0,0,u))-pos(n)).length>.001:
                    raise ValueError((k,n))
        angles={}
        for s in 'NF':
            joint=pos('knee'+s)
            angles[s]=round(math.degrees((pos('hip')-joint).angle(pos('foot'+s)-joint)),2)
        data.setdefault(name,[]).append(dict(joints=pose,kneeDegrees=angles,ankleY=[pose['foot'+s][1] for s in 'NF']))
    save(root/'projected.json',data)
    print('Verified',sum(map(len,data.values())),'poses')


def audit():
    scenes=root/'characters/balanced-knight/media/scenes'
    for name in read(scenes.parents[1]/'manifest.json')['clips']:
        motion=read(root/'animation-library'/(name+'.json'))
        file=scenes/(name+'.blend')
        bpy.ops.wm.open_mainfile(filepath=str(file if file.exists() else scenes/'Finish.blend'),use_scripts=False)
        for frame in motion['frames']:
            p=project(frame['blender'],motion['canvas'][0])
            if p!=frame['joints']:
                raise ValueError((name,frame['index'],p,frame['joints']))
        print('Verified',name,len(motion['frames']))


def extract():
    """Export artist edits from named joint objects. Rebuild links before verification."""
    dest = root/'edited'
    dest.mkdir()
    tracks = {}
    for entry in read(root/'timeline.json'):
        name = entry['clip']
        if name not in tracks:
            tracks[name] = read(root/(name+'.json'))
        pose = project(entry['frame'],64)
        for joint,(x,y) in pose.items():
            if not 0 <= x < 64 or not 0 <= y < 64:
                raise ValueError((name,entry['key'],joint,x,y))
        tracks[name]['frames'][entry['key']]['joints'] = pose
    for name,track in tracks.items():
        save(dest/(name+'.json'),track)


{'build':build,'project':inspect,'audit':audit,'extract':extract}[mode]()
