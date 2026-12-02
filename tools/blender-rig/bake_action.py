"""
Headless Blender 5.3 action baker for LumaSprite-Studio.
Renders crisp zero-AA beauty + exact RGB Part-ID masks across 4 orthographic 3/4 cameras.

Usage:
  blender --background --factory-startup --python tools/blender-rig/bake_action.py -- \
    --rig tools/blender-rig/base-humanoid-rig.blend --spec spec.json --out out_dir
"""

import argparse
import json
import math
import os
import sys
import bpy
from mathutils import Euler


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

DIRECTION_CAMERAS = {
    "down": "Cam_Down",
    "up": "Cam_Up",
    "right": "Cam_Right",
    "left": "Cam_Left",
}

# Maps 3D bone side -> depth-accurate 2D Studio layers per camera view (no blind mirror!).
DIRECTION_LAYER_MAP = {
    "down": {
        "shadow": "shadow",
        "head": "head",
        "torso": "torso",
        "leg_l": "far-leg",
        "leg_r": "near-leg",
        "arm_l": "far-arm",
        "arm_r": "near-arm",
        "weapon": "weapon-socket",
    },
    "up": {
        "shadow": "shadow",
        "head": "head",
        "torso": "torso",
        "leg_l": "far-leg",
        "leg_r": "near-leg",
        "arm_l": "far-arm",
        "arm_r": "near-arm",
        "weapon": "weapon-socket",
    },
    "right": {
        "shadow": "shadow",
        "head": "head",
        "torso": "torso",
        "leg_l": "far-leg",
        "leg_r": "near-leg",
        "arm_l": "far-arm",
        "arm_r": "near-arm",
        "weapon": "weapon-socket",
    },
    "left": {
        "shadow": "shadow",
        "head": "head",
        "torso": "torso",
        "leg_r": "far-leg",
        "leg_l": "near-leg",
        "arm_r": "far-arm",
        "arm_l": "near-arm",
        "weapon": "weapon-socket",
    },
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--rig", required=True)
    parser.add_argument("--spec", required=True)
    parser.add_argument("--out", required=True)
    return parser.parse_args(argv)


def deg_pose(table: dict[str, tuple[float, float, float]]) -> dict[str, tuple[float, float, float]]:
    return {k: (math.radians(v[0]), math.radians(v[1]), math.radians(v[2])) for k, v in table.items()}


BUILTIN_ACTIONS: dict[str, list[dict[str, tuple[float, float, float]]]] = {
    "slash": [
        # f0: Coiled windup back-right (controlled torso twist so character stays readable)
        deg_pose({
            "Hips": (0, 0, -14),
            "Chest": (4, 4, -18),
            "Head": (-2, 0, 14),
            "Cape": (14, -8, -14),
            "UpperArm.R": (-120, -25, -38),
            "Forearm.R": (-22, 0, -12),
            "Weapon.R": (-26, 0, -20),
            "UpperArm.L": (-20, 14, 14),
            "Forearm.L": (-32, 0, 10),
        }),
        # f1: Peak overhead anticipation
        deg_pose({
            "Hips": (0, 0, -20),
            "Chest": (8, 6, -24),
            "Head": (-4, 0, 18),
            "Cape": (20, -12, -20),
            "UpperArm.R": (-146, -18, -42),
            "Forearm.R": (-26, 0, -14),
            "Weapon.R": (-35, 0, -24),
            "UpperArm.L": (-18, 16, 18),
            "Forearm.L": (-40, 0, 12),
        }),
        # f2: Wide front cleave across body
        deg_pose({
            "Hips": (-3, 0, 12),
            "Chest": (-10, -6, 16),
            "Head": (6, 0, -12),
            "Cape": (24, 12, 16),
            "UpperArm.R": (-86, -6, 14),
            "Forearm.R": (-6, 0, 10),
            "Weapon.R": (10, 0, 24),
            "UpperArm.L": (16, 16, -16),
            "Forearm.L": (-36, 0, -12),
        }),
        # f3: Deep follow-through across left-front
        deg_pose({
            "Hips": (-4, 0, 20),
            "Chest": (-12, -8, 24),
            "Head": (6, 0, -18),
            "Cape": (20, 16, 22),
            "UpperArm.R": (-70, 8, 48),
            "Forearm.R": (-10, 0, 16),
            "Weapon.R": (22, 0, 42),
            "UpperArm.L": (22, 12, -26),
            "Forearm.L": (-44, 0, -14),
        }),
        # f4: Momentum settle
        deg_pose({
            "Hips": (0, 0, 8),
            "Chest": (-6, -4, 10),
            "Head": (3, 0, -8),
            "Cape": (10, 6, 8),
            "UpperArm.R": (-54, 4, 22),
            "Forearm.R": (-22, 0, 8),
            "Weapon.R": (6, 0, 14),
            "UpperArm.L": (-14, 12, -10),
            "Forearm.L": (-36, 0, -8),
        }),
        # f5: Recover to combat guard
        deg_pose({
            "Hips": (0, 0, 2),
            "Chest": (-3, 0, 4),
            "Head": (2, 0, -2),
            "Cape": (5, 0, 2),
            "UpperArm.R": (-62, 2, 6),
            "Forearm.R": (-28, 0, 4),
            "Weapon.R": (-8, 0, 4),
            "UpperArm.L": (-32, 14, 10),
            "Forearm.L": (-42, 0, 8),
        }),
    ],
    "thrust": [
        deg_pose({"Chest": (4, 0, -24), "UpperArm.R": (-20, -25, -35), "Forearm.R": (-75, 0, 0), "Weapon.R": (15, 0, 0)}),
        deg_pose({"Chest": (8, 0, -32), "UpperArm.R": (-10, -30, -45), "Forearm.R": (-90, 0, 0), "Weapon.R": (25, 0, 0)}),
        deg_pose({"Chest": (22, 0, 20), "UpperArm.R": (-88, 0, 12), "Forearm.R": (-4, 0, 0), "Weapon.R": (30, 0, 0)}),
        deg_pose({"Chest": (24, 0, 24), "UpperArm.R": (-92, 0, 14), "Forearm.R": (0, 0, 0), "Weapon.R": (32, 0, 0)}),
        deg_pose({"Chest": (12, 0, 10), "UpperArm.R": (-64, 0, 8), "Forearm.R": (-24, 0, 0), "Weapon.R": (16, 0, 0)}),
        deg_pose({"Chest": (4, 0, 0), "UpperArm.R": (-42, 0, 4), "Forearm.R": (-38, 0, 0), "Weapon.R": (4, 0, 0)}),
    ],
    "spin": [
        deg_pose({"Hips": (0, 0, i * 45), "Chest": (14, 0, i * 45), "UpperArm.R": (-85, 0, 20), "Weapon.R": (24, 0, 20), "Cape": (28, 0, -30)})
        for i in range(8)
    ],
    "cast": [
        deg_pose({"Chest": (-6, 0, 0), "UpperArm.R": (-110, -20, -10), "UpperArm.L": (-110, 20, 10), "Weapon.R": (-40, 0, 0)}),
        deg_pose({"Chest": (-12, 0, 0), "UpperArm.R": (-135, -18, 0), "UpperArm.L": (-135, 18, 0), "Weapon.R": (-55, 0, 0)}),
        deg_pose({"Chest": (16, 0, 0), "UpperArm.R": (-85, 10, 15), "UpperArm.L": (-85, -10, -15), "Weapon.R": (20, 0, 0)}),
        deg_pose({"Chest": (12, 0, 0), "UpperArm.R": (-75, 6, 10), "UpperArm.L": (-75, -6, -10), "Weapon.R": (10, 0, 0)}),
        deg_pose({"Chest": (6, 0, 0), "UpperArm.R": (-55, 4, 4), "UpperArm.L": (-55, -4, -4), "Weapon.R": (0, 0, 0)}),
        deg_pose({"Chest": (2, 0, 0), "UpperArm.R": (-40, 0, 0), "UpperArm.L": (-40, 0, 0), "Weapon.R": (0, 0, 0)}),
    ],
    "idle": [
        deg_pose({"Chest": (2, 0, 0), "Cape": (4, 0, 0), "UpperArm.R": (-18, 0, 0), "UpperArm.L": (-24, 10, 8)}),
        deg_pose({"Chest": (4, 0, 0), "Cape": (7, 0, 2), "UpperArm.R": (-21, 0, 0), "UpperArm.L": (-26, 10, 8)}),
        deg_pose({"Chest": (6, 0, 0), "Cape": (9, 0, 0), "UpperArm.R": (-23, 0, 0), "UpperArm.L": (-28, 10, 8)}),
        deg_pose({"Chest": (3, 0, 0), "Cape": (5, 0, -2), "UpperArm.R": (-19, 0, 0), "UpperArm.L": (-25, 10, 8)}),
    ],
}


def sample_action_frames(action_name: str, count_override: int | None, custom_frames: list | None):
    if custom_frames:
        source = [deg_pose({b: tuple(v) for b, v in frame.items()}) for frame in custom_frames]
    else:
        source = BUILTIN_ACTIONS.get(action_name, BUILTIN_ACTIONS["slash"])

    target_count = count_override if count_override and count_override > 0 else len(source)
    if target_count == len(source):
        return source

    sampled = []
    for i in range(target_count):
        t = (i / max(1, target_count - 1)) * (len(source) - 1) if target_count > 1 else 0.0
        lo = int(math.floor(t))
        hi = min(len(source) - 1, lo + 1)
        alpha = t - lo
        blended = {}
        keys = set(source[lo].keys()) | set(source[hi].keys())
        for k in keys:
            a = source[lo].get(k, (0.0, 0.0, 0.0))
            b = source[hi].get(k, (0.0, 0.0, 0.0))
            blended[k] = (
                a[0] + (b[0] - a[0]) * alpha,
                a[1] + (b[1] - a[1]) * alpha,
                a[2] + (b[2] - a[2]) * alpha,
            )
        sampled.append(blended)
    return sampled


def apply_pose(arm_obj, pose_map: dict[str, tuple[float, float, float]]):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        target_euler = pose_map.get(pb.name, (0.0, 0.0, 0.0))
        if target_euler == (0.0, 0.0, 0.0):
            pb.rotation_euler = (0.0, 0.0, 0.0)
            continue
        # Conjugate desired Armature-space Euler (X=pitch, Y=roll, Z=yaw) into bone-local space.
        b_rot = pb.bone.matrix_local.to_3x3()
        arm_mat = Euler(target_euler, "XYZ").to_matrix()
        local_mat = b_rot.inverted() @ arm_mat @ b_rot
        pb.rotation_euler = local_mat.to_euler("XYZ")
    bpy.context.view_layer.update()


def main():
    args = parse_args()
    with open(args.spec, "r", encoding="utf-8") as f:
        spec = json.load(f)

    action_name = spec.get("action", "slash")
    directions = spec.get("directions", ["down", "up", "right", "left"])
    width = int(spec.get("width", 64))
    height = int(spec.get("height", 64))
    frame_count = spec.get("frameCount")
    custom_keyframes = spec.get("customKeyframes")
    duration_ms = int(spec.get("durationMs", 95 if action_name != "idle" else 180))

    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.rig))
    scene = bpy.context.scene
    arm_obj = bpy.data.objects["HeroRig"]

    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.render_aa = "OFF"
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.filter_size = 0.01
    scene.render.dither_intensity = 0.0
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"

    out_dir = os.path.abspath(args.out)
    beauty_dir = os.path.join(out_dir, "beauty")
    partid_dir = os.path.join(out_dir, "partid")
    os.makedirs(beauty_dir, exist_ok=True)
    os.makedirs(partid_dir, exist_ok=True)

    poses = sample_action_frames(action_name, frame_count, custom_keyframes)
    rendered_frames = []

    for dir_name in directions:
        cam_name = DIRECTION_CAMERAS.get(dir_name)
        if not cam_name or cam_name not in bpy.data.objects:
            raise ValueError(f"Unsupported camera direction: {dir_name}")
        scene.camera = bpy.data.objects[cam_name]

        for f_idx, pose_map in enumerate(poses):
            apply_pose(arm_obj, pose_map)

            beauty_file = os.path.join(beauty_dir, f"{dir_name}_{f_idx}.png")
            partid_file = os.path.join(partid_dir, f"{dir_name}_{f_idx}.png")

            # Pass 1: Workbench STUDIO shaded beauty pass
            scene.display.shading.light = "STUDIO"
            scene.display.shading.color_type = "MATERIAL"
            scene.display.shading.show_specular_highlight = False
            scene.view_settings.view_transform = "Standard"
            scene.render.filepath = beauty_file
            bpy.ops.render.render(write_still=True)

            # Pass 2: Flat exact RGB Object-ID pass
            scene.display.shading.light = "FLAT"
            scene.display.shading.color_type = "OBJECT"
            scene.view_settings.view_transform = "Raw"
            scene.render.filepath = partid_file
            bpy.ops.render.render(write_still=True)

            rendered_frames.append({
                "direction": dir_name,
                "frameIndex": f_idx,
                "beauty": f"beauty/{dir_name}_{f_idx}.png",
                "partId": f"partid/{dir_name}_{f_idx}.png",
            })

    manifest = {
        "blenderVersion": ".".join(str(n) for n in bpy.app.version),
        "action": action_name,
        "directions": directions,
        "frameCount": len(poses),
        "frameDurationMs": duration_ms,
        "width": width,
        "height": height,
        "partIds": PART_COLORS_255,
        "directionLayerMap": DIRECTION_LAYER_MAP,
        "frames": rendered_frames,
    }
    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as mf:
        json.dump(manifest, mf, indent=2)
    print("BAKED_FRAMES:", len(rendered_frames))


if __name__ == "__main__":
    main()
