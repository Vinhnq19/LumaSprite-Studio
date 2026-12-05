"""
Builds the canonical Armored Knight low-poly CC0 rig (base-humanoid-rig.blend)
calibrated to 64x64 top-down 3/4 Knight proportions (~41-43px height, foot sole y=51).

Usage:
  blender --background --factory-startup --python tools/blender-rig/build_base_rig.py -- --out tools/blender-rig/base-humanoid-rig.blend
"""

import argparse
import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector


PART_COLORS_255 = {
    "shadow": (128, 128, 128),
    "head": (255, 0, 0),
    "torso": (0, 255, 0),
    "cape": (255, 128, 0),
    "leg_l": (0, 0, 255),
    "leg_r": (255, 255, 0),
    "arm_l": (255, 0, 255),
    "arm_r": (0, 255, 255),
    "weapon": (128, 0, 255),
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out",
        default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "base-humanoid-rig.blend"),
    )
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name: str, rgba: tuple[float, float, float, float]):
    mat = bpy.data.materials.new(name=name)
    mat.diffuse_color = rgba
    return mat


def attach_part_mesh(
    name: str,
    bm: bmesh.types.BMesh,
    armature_obj,
    bone_name: str,
    mat,
    part_key: str,
):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    r, g, b = PART_COLORS_255[part_key]
    obj.color = (r / 255.0, g / 255.0, b / 255.0, 1.0)
    obj["lumasprite_part"] = part_key

    if armature_obj and bone_name:
        obj.parent = armature_obj
        vg = obj.vertex_groups.new(name=bone_name)
        vg.add(list(range(len(mesh.vertices))), 1.0, "REPLACE")
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = armature_obj
        mod.use_vertex_groups = True
    return obj


def add_tapered_box(bm, center: Vector, size_bottom: Vector, size_top: Vector):
    hx0, hy0 = size_bottom.x * 0.5, size_bottom.y * 0.5
    hx1, hy1 = size_top.x * 0.5, size_top.y * 0.5
    hz = size_bottom.z * 0.5
    v = [
        bm.verts.new((center.x - hx0, center.y - hy0, center.z - hz)),
        bm.verts.new((center.x + hx0, center.y - hy0, center.z - hz)),
        bm.verts.new((center.x + hx0, center.y + hy0, center.z - hz)),
        bm.verts.new((center.x - hx0, center.y + hy0, center.z - hz)),
        bm.verts.new((center.x - hx1, center.y - hy1, center.z + hz)),
        bm.verts.new((center.x + hx1, center.y - hy1, center.z + hz)),
        bm.verts.new((center.x + hx1, center.y + hy1, center.z + hz)),
        bm.verts.new((center.x - hx1, center.y + hy1, center.z + hz)),
    ]
    faces = [
        (v[0], v[3], v[2], v[1]),
        (v[4], v[5], v[6], v[7]),
        (v[0], v[1], v[5], v[4]),
        (v[1], v[2], v[6], v[5]),
        (v[2], v[3], v[7], v[6]),
        (v[3], v[0], v[4], v[7]),
    ]
    for f in faces:
        bm.faces.new(f)


def build_armature():
    arm_data = bpy.data.armatures.new("HeroRigData")
    arm_obj = bpy.data.objects.new("HeroRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj

    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name: str, head: tuple[float, float, float], tail: tuple[float, float, float], parent=None, connect=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = 0.0
        if parent is not None:
            b.parent = parent
            b.use_connect = connect
        return b

    root = add_bone("Root", (0, 0, 0), (0, -0.25, 0))
    hips = add_bone("Hips", (0, 0, 0.50), (0, 0, 0.64), root)
    spine = add_bone("Spine", (0, 0, 0.64), (0, 0, 0.86), hips, True)
    chest = add_bone("Chest", (0, 0, 0.86), (0, 0, 1.12), spine, True)
    add_bone("Head", (0, 0, 1.14), (0, 0, 1.62), chest)
    add_bone("Cape", (0, 0.16, 1.06), (0, 0.28, 0.58), chest)

    upper_arm_r = add_bone("UpperArm.R", (-0.27, 0, 1.06), (-0.31, -0.02, 0.82), chest)
    forearm_r = add_bone("Forearm.R", (-0.31, -0.02, 0.82), (-0.32, -0.10, 0.60), upper_arm_r, True)
    hand_r = add_bone("Hand.R", (-0.32, -0.10, 0.60), (-0.32, -0.18, 0.50), forearm_r, True)
    add_bone("Weapon.R", (-0.32, -0.14, 0.56), (-0.32, -0.78, 0.82), hand_r)

    upper_arm_l = add_bone("UpperArm.L", (0.27, 0, 1.06), (0.31, -0.02, 0.82), chest)
    forearm_l = add_bone("Forearm.L", (0.31, -0.02, 0.82), (0.32, -0.08, 0.60), upper_arm_l, True)
    add_bone("Hand.L", (0.32, -0.08, 0.60), (0.32, -0.14, 0.50), forearm_l, True)

    thigh_r = add_bone("Thigh.R", (-0.13, 0, 0.52), (-0.14, -0.03, 0.26), hips)
    shin_r = add_bone("Shin.R", (-0.14, -0.03, 0.26), (-0.14, 0, 0.04), thigh_r, True)
    add_bone("Foot.R", (-0.14, 0, 0.04), (-0.14, -0.14, 0.0), shin_r, True)
    add_bone("IK_Foot.R", (-0.14, 0, 0.04), (-0.14, 0.12, 0.04), root)

    thigh_l = add_bone("Thigh.L", (0.13, 0, 0.52), (0.14, -0.03, 0.26), hips)
    shin_l = add_bone("Shin.L", (0.14, -0.03, 0.26), (0.14, 0, 0.04), thigh_l, True)
    add_bone("Foot.L", (0.14, 0, 0.04), (0.14, -0.14, 0.0), shin_l, True)
    add_bone("IK_Foot.L", (0.14, 0, 0.04), (0.14, 0.12, 0.04), root)

    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    for side in ("L", "R"):
        shin_pb = arm_obj.pose.bones[f"Shin.{side}"]
        ik = shin_pb.constraints.new("IK")
        ik.target = arm_obj
        ik.subtarget = f"IK_Foot.{side}"
        ik.chain_count = 2

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def build_meshes(arm_obj):
    mat_shadow = make_material("Mat_Shadow", (0.08, 0.07, 0.12, 1.0))
    mat_steel = make_material("Mat_Steel", (0.56, 0.62, 0.68, 1.0))
    mat_steel_hi = make_material("Mat_Steel_Hi", (0.86, 0.90, 0.96, 1.0))
    mat_skin = make_material("Mat_Skin", (0.90, 0.62, 0.34, 1.0))
    mat_cape = make_material("Mat_Cape", (0.56, 0.14, 0.21, 1.0))
    mat_crest = make_material("Mat_Crest", (0.94, 0.75, 0.34, 1.0))
    mat_boot = make_material("Mat_Boot", (0.48, 0.19, 0.10, 1.0))
    mat_shield = make_material("Mat_Shield", (0.18, 0.35, 0.56, 1.0))

    # 1. Ground Shadow Disc at Z=0.01
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, radius=0.34, segments=16)
    bmesh.ops.scale(bm, vec=Vector((1.0, 0.70, 1.0)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector((0, 0, 0.01)), verts=bm.verts)
    attach_part_mesh("Part_Shadow", bm, arm_obj, "Root", mat_shadow, "shadow")

    # 2. Knight Helmet + Face Jaw + Brow Visor + Top Crest
    bm_head = bmesh.new()
    add_tapered_box(bm_head, Vector((0, -0.02, 1.32)), Vector((0.34, 0.34, 0.24)), Vector((0.38, 0.36, 0.24)))
    # Protruding nose/chin beak on -Y for clean side-profile reading
    add_tapered_box(bm_head, Vector((0, -0.18, 1.30)), Vector((0.16, 0.10, 0.16)), Vector((0.18, 0.08, 0.16)))
    attach_part_mesh("Part_Head", bm_head, arm_obj, "Head", mat_skin, "head")

    bm_helm = bmesh.new()
    add_tapered_box(bm_helm, Vector((0, 0.02, 1.46)), Vector((0.44, 0.42, 0.28)), Vector((0.34, 0.34, 0.28)))
    # Helmet crown crest ridge
    add_tapered_box(bm_helm, Vector((0, 0.0, 1.62)), Vector((0.10, 0.32, 0.10)), Vector((0.06, 0.26, 0.10)))
    attach_part_mesh("Part_Helm", bm_helm, arm_obj, "Head", mat_steel_hi, "head")

    # 3. Breastplate Cuirass + Gold Belt + Crimson Battle Tabard
    bm_torso = bmesh.new()
    add_tapered_box(bm_torso, Vector((0, 0, 0.88)), Vector((0.34, 0.24, 0.50)), Vector((0.46, 0.30, 0.50)))
    add_tapered_box(bm_torso, Vector((0, -0.02, 0.56)), Vector((0.38, 0.28, 0.20)), Vector((0.34, 0.24, 0.20)))
    attach_part_mesh("Part_Torso", bm_torso, arm_obj, "Chest", mat_steel, "torso")

    # 4. Separate Flowing Crimson Cape (dedicated 'cape' part ID!)
    bm_cape = bmesh.new()
    add_tapered_box(bm_cape, Vector((0, 0.22, 0.80)), Vector((0.46, 0.10, 0.56)), Vector((0.30, 0.08, 0.56)))
    attach_part_mesh("Part_Cape", bm_cape, arm_obj, "Cape", mat_cape, "cape")

    # 5. Armored Greaves (Shin-driven) & Planted Boots (IK_Foot-driven, sole strictly locked at Z=0.0)
    for side, sx, part_key in [("L", 0.135, "leg_l"), ("R", -0.135, "leg_r")]:
        bm_thigh = bmesh.new()
        add_tapered_box(bm_thigh, Vector((sx, 0, 0.39)), Vector((0.15, 0.15, 0.26)), Vector((0.17, 0.17, 0.26)))
        attach_part_mesh(f"Part_Thigh_{side}", bm_thigh, arm_obj, f"Thigh.{side}", mat_steel, part_key)

        bm_greave = bmesh.new()
        add_tapered_box(bm_greave, Vector((sx, -0.01, 0.18)), Vector((0.15, 0.16, 0.16)), Vector((0.15, 0.16, 0.16)))
        attach_part_mesh(f"Part_Greave_{side}", bm_greave, arm_obj, f"Shin.{side}", mat_boot, part_key)

        bm_boot = bmesh.new()
        add_tapered_box(bm_boot, Vector((sx, -0.03, 0.055)), Vector((0.16, 0.24, 0.11)), Vector((0.15, 0.17, 0.11)))
        attach_part_mesh(f"Part_Boot_{side}", bm_boot, arm_obj, f"IK_Foot.{side}", mat_boot, part_key)

    # 6. Sculpted Pauldrons, Vambraces & Heater Shield (L)
    for side, sx, part_key in [("L", 0.29, "arm_l"), ("R", -0.29, "arm_r")]:
        bm_pauldron = bmesh.new()
        add_tapered_box(bm_pauldron, Vector((sx, 0, 1.00)), Vector((0.20, 0.22, 0.20)), Vector((0.16, 0.18, 0.20)))
        attach_part_mesh(f"Part_Pauldron_{side}", bm_pauldron, arm_obj, f"UpperArm.{side}", mat_steel_hi, part_key)

        bm_fa = bmesh.new()
        add_tapered_box(bm_fa, Vector((sx * 1.06, -0.06, 0.72)), Vector((0.13, 0.14, 0.26)), Vector((0.14, 0.15, 0.26)))
        attach_part_mesh(f"Part_Forearm_{side}", bm_fa, arm_obj, f"Forearm.{side}", mat_steel, part_key)

        if side == "L":
            # Pointed Knight Heater Shield
            bm_shield = bmesh.new()
            add_tapered_box(bm_shield, Vector((sx + 0.12, -0.08, 0.72)), Vector((0.08, 0.36, 0.44)), Vector((0.08, 0.42, 0.44)))
            attach_part_mesh("Part_Shield_L", bm_shield, arm_obj, "Forearm.L", mat_shield, "arm_l")

    # 7. Knight Broadsword (wide bevel blade + gold crossguard)
    bm_wpn = bmesh.new()
    add_tapered_box(bm_wpn, Vector((-0.32, -0.18, 0.58)), Vector((0.26, 0.09, 0.09)), Vector((0.26, 0.09, 0.09)))
    attach_part_mesh("Part_Crossguard", bm_wpn, arm_obj, "Weapon.R", mat_crest, "weapon")

    bm_blade = bmesh.new()
    add_tapered_box(bm_blade, Vector((-0.32, -0.52, 0.78)), Vector((0.13, 0.68, 0.06)), Vector((0.04, 0.68, 0.05)))
    attach_part_mesh("Part_Blade", bm_blade, arm_obj, "Weapon.R", mat_steel_hi, "weapon")


def create_camera(name: str, location: tuple[float, float, float], target: tuple[float, float, float], ortho_scale=2.55):
    cam_data = bpy.data.cameras.new(name)
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_data.clip_start = 0.1
    cam_data.clip_end = 50.0
    cam_obj = bpy.data.objects.new(name, cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = Vector(location)
    direction = Vector(target) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return cam_obj


def configure_render_defaults():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.render_aa = "OFF"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_specular_highlight = False
    scene.render.resolution_x = 64
    scene.render.resolution_y = 64
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.filter_size = 0.01
    scene.render.dither_intensity = 0.0
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "Standard"


def main():
    args = parse_args()
    clear_scene()
    arm_obj = build_armature()
    build_meshes(arm_obj)

    # Target Z=0.80 + ortho_scale=2.62 frames standing height ~41px with boot sole at y=51.
    target = (0.0, 0.0, 0.80)
    cam_down = create_camera("Cam_Down", (0.0, -6.0, 3.05), target, ortho_scale=2.62)
    create_camera("Cam_Up", (0.0, 6.0, 3.05), target, ortho_scale=2.62)
    create_camera("Cam_Right", (-6.0, 0.0, 3.05), target, ortho_scale=2.62)
    create_camera("Cam_Left", (6.0, 0.0, 3.05), target, ortho_scale=2.62)

    bpy.context.scene.camera = cam_down
    configure_render_defaults()

    out_path = os.path.abspath(args.out)
    out_dir = os.path.dirname(out_path)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=out_path)
    # Remove any .blend1 backup created next to out_path
    blend1 = out_path + "1"
    if os.path.exists(blend1):
        os.remove(blend1)
    print("BUILT_KNIGHT_RIG:", out_path)


if __name__ == "__main__":
    main()
