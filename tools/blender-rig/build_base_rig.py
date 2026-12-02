"""
Builds the canonical stylized low-poly CC0 humanoid rig (base-humanoid-rig.blend)
for LumaSprite-Studio Blender 5.3 3D-to-Pixel baking.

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
    hips = add_bone("Hips", (0, 0, 0.52), (0, 0, 0.66), root)
    spine = add_bone("Spine", (0, 0, 0.66), (0, 0, 0.88), hips, True)
    chest = add_bone("Chest", (0, 0, 0.88), (0, 0, 1.14), spine, True)
    head = add_bone("Head", (0, 0, 1.16), (0, 0, 1.62), chest)
    cape = add_bone("Cape", (0, 0.16, 1.08), (0, 0.28, 0.66), chest)

    # Right side (-X in Blender, facing -Y) -> dominant weapon arm
    upper_arm_r = add_bone("UpperArm.R", (-0.26, 0, 1.08), (-0.30, -0.02, 0.84), chest)
    forearm_r = add_bone("Forearm.R", (-0.30, -0.02, 0.84), (-0.32, -0.10, 0.62), upper_arm_r, True)
    hand_r = add_bone("Hand.R", (-0.32, -0.10, 0.62), (-0.33, -0.18, 0.52), forearm_r, True)
    add_bone("Weapon.R", (-0.32, -0.14, 0.58), (-0.32, -0.58, 0.78), hand_r)

    # Left side (+X in Blender) -> off-hand buckler arm
    upper_arm_l = add_bone("UpperArm.L", (0.26, 0, 1.08), (0.30, -0.02, 0.84), chest)
    forearm_l = add_bone("Forearm.L", (0.30, -0.02, 0.84), (0.32, -0.08, 0.62), upper_arm_l, True)
    add_bone("Hand.L", (0.32, -0.08, 0.62), (0.33, -0.14, 0.52), forearm_l, True)

    # Legs + IK targets
    thigh_r = add_bone("Thigh.R", (-0.13, 0, 0.54), (-0.14, -0.03, 0.28), hips)
    shin_r = add_bone("Shin.R", (-0.14, -0.03, 0.28), (-0.14, 0, 0.04), thigh_r, True)
    add_bone("Foot.R", (-0.14, 0, 0.04), (-0.14, -0.14, 0.0), shin_r, True)
    add_bone("IK_Foot.R", (-0.14, 0, 0.04), (-0.14, 0.12, 0.04), root)

    thigh_l = add_bone("Thigh.L", (0.13, 0, 0.54), (0.14, -0.03, 0.28), hips)
    shin_l = add_bone("Shin.L", (0.14, -0.03, 0.28), (0.14, 0, 0.04), thigh_l, True)
    add_bone("Foot.L", (0.14, 0, 0.04), (0.14, -0.14, 0.0), shin_l, True)
    add_bone("IK_Foot.L", (0.14, 0, 0.04), (0.14, 0.12, 0.04), root)

    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    # Real IK constraints for legs
    for side in ("L", "R"):
        shin_pb = arm_obj.pose.bones[f"Shin.{side}"]
        ik = shin_pb.constraints.new("IK")
        ik.target = arm_obj
        ik.subtarget = f"IK_Foot.{side}"
        ik.chain_count = 2

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def build_meshes(arm_obj):
    mat_shadow = make_material("Mat_Shadow", (0.08, 0.10, 0.14, 1.0))
    mat_tunic = make_material("Mat_Tunic", (0.24, 0.49, 0.36, 1.0))
    mat_skin = make_material("Mat_Skin", (0.91, 0.70, 0.54, 1.0))
    mat_hood = make_material("Mat_Hood", (0.18, 0.27, 0.46, 1.0))
    mat_scarf = make_material("Mat_Scarf", (0.76, 0.28, 0.36, 1.0))
    mat_boot = make_material("Mat_Boot", (0.48, 0.26, 0.12, 1.0))
    mat_steel = make_material("Mat_Steel", (0.82, 0.87, 0.94, 1.0))

    # 1. Ground Shadow Disc
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, radius=0.34, segments=16)
    bmesh.ops.scale(bm, vec=Vector((1.0, 0.72, 1.0)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector((0, 0, 0.01)), verts=bm.verts)
    attach_part_mesh("Part_Shadow", bm, arm_obj, "Root", mat_shadow, "shadow")

    # 2. Head + Ranger Hood Dome
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.22)
    bmesh.ops.scale(bm, vec=Vector((1.04, 0.96, 1.08)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector((0, -0.01, 1.40)), verts=bm.verts)
    attach_part_mesh("Part_Head", bm, arm_obj, "Head", mat_skin, "head")

    bm_hood = bmesh.new()
    add_tapered_box(bm_hood, Vector((0, 0.05, 1.48)), Vector((0.46, 0.38, 0.30)), Vector((0.36, 0.30, 0.30)))
    attach_part_mesh("Part_Hood", bm_hood, arm_obj, "Head", mat_hood, "head")

    # 3. Torso + Belt + Cape
    bm_torso = bmesh.new()
    add_tapered_box(bm_torso, Vector((0, 0, 0.86)), Vector((0.36, 0.24, 0.56)), Vector((0.46, 0.28, 0.56)))
    attach_part_mesh("Part_Torso", bm_torso, arm_obj, "Chest", mat_tunic, "torso")

    bm_cape = bmesh.new()
    add_tapered_box(bm_cape, Vector((0, 0.21, 0.88)), Vector((0.40, 0.10, 0.46)), Vector((0.30, 0.08, 0.46)))
    attach_part_mesh("Part_Cape", bm_cape, arm_obj, "Cape", mat_scarf, "torso")

    # 4. Legs (Upper thigh + lower shin/boot)
    for side, sx, part_key in [("L", 0.135, "leg_l"), ("R", -0.135, "leg_r")]:
        bm_thigh = bmesh.new()
        add_tapered_box(bm_thigh, Vector((sx, 0, 0.41)), Vector((0.15, 0.15, 0.28)), Vector((0.17, 0.17, 0.28)))
        attach_part_mesh(f"Part_Thigh_{side}", bm_thigh, arm_obj, f"Thigh.{side}", mat_tunic, part_key)

        bm_boot = bmesh.new()
        add_tapered_box(bm_boot, Vector((sx, -0.02, 0.14)), Vector((0.16, 0.22, 0.28)), Vector((0.15, 0.16, 0.28)))
        attach_part_mesh(f"Part_Boot_{side}", bm_boot, arm_obj, f"Shin.{side}", mat_boot, part_key)

    # 5. Arms (Right = weapon arm, Left = buckler arm)
    for side, sx, part_key in [("L", 0.28, "arm_l"), ("R", -0.28, "arm_r")]:
        bm_ua = bmesh.new()
        add_tapered_box(bm_ua, Vector((sx, 0, 0.96)), Vector((0.13, 0.13, 0.26)), Vector((0.15, 0.15, 0.26)))
        attach_part_mesh(f"Part_UpperArm_{side}", bm_ua, arm_obj, f"UpperArm.{side}", mat_tunic, part_key)

        bm_fa = bmesh.new()
        add_tapered_box(bm_fa, Vector((sx * 1.08, -0.06, 0.72)), Vector((0.12, 0.14, 0.24)), Vector((0.13, 0.14, 0.24)))
        attach_part_mesh(f"Part_Forearm_{side}", bm_fa, arm_obj, f"Forearm.{side}", mat_skin, part_key)

        if side == "L":
            # Distinct steel buckler shield on left forearm
            bm_buckler = bmesh.new()
            cone_ret = bmesh.ops.create_cone(
                bm_buckler,
                cap_ends=True,
                cap_tris=False,
                segments=12,
                radius1=0.20,
                radius2=0.20,
                depth=0.07,
            )
            for v in cone_ret["verts"]:
                v.co.rotate(Matrix.Rotation(math.pi / 2, 3, "Y"))
                v.co += Vector((sx + 0.11, -0.08, 0.72))
            attach_part_mesh("Part_Buckler_L", bm_buckler, arm_obj, "Forearm.L", mat_steel, "arm_l")

    # 6. Weapon (Broad crisp blade + crossguard aligned forward along Weapon.R tail (-Y/+Z))
    bm_wpn = bmesh.new()
    # Crossguard
    add_tapered_box(bm_wpn, Vector((-0.32, -0.18, 0.62)), Vector((0.24, 0.08, 0.08)), Vector((0.24, 0.08, 0.08)))
    # Blade tapering toward tip
    add_tapered_box(bm_wpn, Vector((-0.32, -0.48, 0.80)), Vector((0.12, 0.62, 0.05)), Vector((0.04, 0.62, 0.04)))
    attach_part_mesh("Part_Weapon", bm_wpn, arm_obj, "Weapon.R", mat_steel, "weapon")


def create_camera(name: str, location: tuple[float, float, float], target: tuple[float, float, float], ortho_scale=2.45):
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

    target = (0.0, 0.0, 0.86)
    cam_down = create_camera("Cam_Down", (0.0, -6.0, 3.1), target)
    create_camera("Cam_Up", (0.0, 6.0, 3.1), target)
    create_camera("Cam_Right", (-6.0, 0.0, 3.1), target)
    create_camera("Cam_Left", (6.0, 0.0, 3.1), target)

    bpy.context.scene.camera = cam_down
    configure_render_defaults()

    out_dir = os.path.dirname(os.path.abspath(args.out))
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.out))
    print("BUILT_RIG:", os.path.abspath(args.out))


if __name__ == "__main__":
    main()
