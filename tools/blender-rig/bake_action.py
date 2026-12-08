"""
Headless Blender 5.3 action baker for LumaSprite-Studio Knight Rig.
Renders zero-AA Beauty + exact RGB Part-ID passes, plus 2D projected Weapon.R tip tracks.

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
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Vector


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

DIRECTION_CAMERAS = {
    "down": "Cam_Down",
    "up": "Cam_Up",
    "right": "Cam_Right",
    "left": "Cam_Left",
}

DIRECTION_LAYER_MAP = {
    "down": {
        "shadow": "shadow",
        "cape": "cape-back",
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
        "cape": "cape-back",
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
        "cape": "cape-back",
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
        "cape": "cape-back",
        "head": "head",
        "torso": "torso",
        "leg_r": "far-leg",
        "leg_l": "near-leg",
        "arm_r": "far-arm",
        "arm_l": "near-arm",
        "weapon": "weapon-socket",
    },
}

ACTION_FRAME_DURATIONS = {
    "slash": [110, 95, 75, 80, 95, 120],
    "thrust": [110, 90, 75, 85, 95, 120],
    "spin": [85, 85, 85, 85, 85, 85, 85, 85],
    "cast": [120, 110, 90, 90, 110, 120],
    "idle": [180, 180, 180, 180],
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--rig", required=True)
    parser.add_argument("--spec", required=True)
    parser.add_argument("--out", required=True)
    return parser.parse_args(argv)


def deg_pose(
    rot_table: dict[str, tuple[float, float, float]],
    loc_table: dict[str, tuple[float, float, float]] | None = None,
) -> dict:
    return {
        "rot": {k: (math.radians(v[0]), math.radians(v[1]), math.radians(v[2])) for k, v in rot_table.items()},
        "loc": dict(loc_table or {}),
    }


BUILTIN_ACTIONS: dict[str, list[dict]] = {
    "slash": [
        # f0: Coiled anticipation crouch + sword cocked back (zero Y slide keeps feet planted at y=51)
        deg_pose(
            {
                "Hips": (4, 0, -14),
                "Chest": (6, 4, -18),
                "Head": (-2, 0, 14),
                "Cape": (14, -8, -14),
                "UpperArm.R": (-120, -25, -38),
                "Forearm.R": (-22, 0, -12),
                "Weapon.R": (-26, 0, -20),
                "UpperArm.L": (-20, 14, 14),
                "Forearm.L": (-32, 0, 10),
            },
            {"Hips": (0.0, 0.0, -0.04)},
        ),
        # f1: Peak crouch windup overhead-right
        deg_pose(
            {
                "Hips": (6, 0, -20),
                "Chest": (10, 6, -24),
                "Head": (-4, 0, 18),
                "Cape": (20, -12, -20),
                "UpperArm.R": (-146, -18, -42),
                "Forearm.R": (-26, 0, -14),
                "Weapon.R": (-35, 0, -24),
                "UpperArm.L": (-18, 16, 18),
                "Forearm.L": (-40, 0, 12),
            },
            {"Hips": (0.0, 0.0, -0.05)},
        ),
        # f2: Explosive forward torso cleave (legs anchored at y=51 via IK_Foot)
        deg_pose(
            {
                "Hips": (-4, 0, 12),
                "Chest": (-14, -6, 16),
                "Head": (6, 0, -12),
                "Cape": (26, 12, 16),
                "UpperArm.R": (-86, -6, 14),
                "Forearm.R": (-6, 0, 10),
                "Weapon.R": (10, 0, 24),
                "UpperArm.L": (16, 16, -16),
                "Forearm.L": (-36, 0, -12),
            },
            {"Hips": (0.0, 0.0, -0.02)},
        ),
        # f3: Deep follow-through across left-front
        deg_pose(
            {
                "Hips": (-5, 0, 20),
                "Chest": (-16, -8, 24),
                "Head": (6, 0, -18),
                "Cape": (22, 16, 22),
                "UpperArm.R": (-70, 8, 48),
                "Forearm.R": (-10, 0, 16),
                "Weapon.R": (22, 0, 42),
                "UpperArm.L": (22, 12, -26),
                "Forearm.L": (-44, 0, -14),
            },
            {"Hips": (0.0, 0.0, -0.02)},
        ),
        # f4: Momentum settle
        deg_pose(
            {
                "Hips": (-2, 0, 8),
                "Chest": (-8, -4, 10),
                "Head": (3, 0, -8),
                "Cape": (12, 6, 8),
                "UpperArm.R": (-54, 4, 22),
                "Forearm.R": (-22, 0, 8),
                "Weapon.R": (6, 0, 14),
                "UpperArm.L": (-14, 12, -10),
                "Forearm.L": (-36, 0, -8),
            },
            {"Hips": (0.0, 0.0, 0.0)},
        ),
        # f5: Guard recovery
        deg_pose(
            {
                "Hips": (0, 0, 2),
                "Chest": (-3, 0, 4),
                "Head": (2, 0, -2),
                "Cape": (6, 0, 2),
                "UpperArm.R": (-62, 2, 6),
                "Forearm.R": (-28, 0, 4),
                "Weapon.R": (-8, 0, 4),
                "UpperArm.L": (-32, 14, 10),
                "Forearm.L": (-42, 0, 8),
            },
            {"Hips": (0.0, 0.0, 0.0)},
        ),
    ],
    "thrust": [
        deg_pose({"Chest": (4, 0, -20), "UpperArm.R": (-24, -22, -30), "Forearm.R": (-72, 0, 0), "Weapon.R": (14, 0, 0)}, {"Hips": (0, 0.05, -0.04)}),
        deg_pose({"Chest": (8, 0, -28), "UpperArm.R": (-12, -26, -40), "Forearm.R": (-86, 0, 0), "Weapon.R": (22, 0, 0)}, {"Hips": (0, 0.07, -0.06)}),
        deg_pose({"Chest": (-14, 0, 14), "UpperArm.R": (-88, 0, 10), "Forearm.R": (-4, 0, 0), "Weapon.R": (28, 0, 0)}, {"Hips": (0, -0.08, -0.02)}),
        deg_pose({"Chest": (-16, 0, 18), "UpperArm.R": (-92, 0, 12), "Forearm.R": (0, 0, 0), "Weapon.R": (30, 0, 0)}, {"Hips": (0, -0.07, -0.02)}),
        deg_pose({"Chest": (-8, 0, 8), "UpperArm.R": (-64, 0, 8), "Forearm.R": (-24, 0, 0), "Weapon.R": (16, 0, 0)}, {"Hips": (0, -0.02, 0)}),
        deg_pose({"Chest": (-3, 0, 0), "UpperArm.R": (-44, 0, 4), "Forearm.R": (-34, 0, 0), "Weapon.R": (4, 0, 0)}, {"Hips": (0, 0, 0)}),
    ],
    "spin": [
        deg_pose({"Hips": (0, 0, i * 45), "Chest": (-10, 0, i * 45), "UpperArm.R": (-85, 0, 20), "Weapon.R": (24, 0, 20), "Cape": (28, 0, -30)})
        for i in range(8)
    ],
    "cast": [
        deg_pose({"Chest": (6, 0, 0), "UpperArm.R": (-110, -18, -10), "UpperArm.L": (-110, 18, 10), "Weapon.R": (-36, 0, 0)}),
        deg_pose({"Chest": (10, 0, 0), "UpperArm.R": (-132, -16, 0), "UpperArm.L": (-132, 16, 0), "Weapon.R": (-50, 0, 0)}),
        deg_pose({"Chest": (-12, 0, 0), "UpperArm.R": (-84, 10, 14), "UpperArm.L": (-84, -10, -14), "Weapon.R": (18, 0, 0)}),
        deg_pose({"Chest": (-10, 0, 0), "UpperArm.R": (-75, 6, 10), "UpperArm.L": (-75, -6, -10), "Weapon.R": (10, 0, 0)}),
        deg_pose({"Chest": (-5, 0, 0), "UpperArm.R": (-55, 4, 4), "UpperArm.L": (-55, -4, -4), "Weapon.R": (0, 0, 0)}),
        deg_pose({"Chest": (-2, 0, 0), "UpperArm.R": (-40, 0, 0), "UpperArm.L": (-40, 0, 0), "Weapon.R": (0, 0, 0)}),
    ],
    "idle": [
        deg_pose({"Chest": (-2, 0, 0), "Cape": (5, 0, 0), "UpperArm.R": (-18, 0, 0), "UpperArm.L": (-24, 10, 8)}),
        deg_pose({"Chest": (-4, 0, 0), "Cape": (8, 0, 2), "UpperArm.R": (-21, 0, 0), "UpperArm.L": (-26, 10, 8)}),
        deg_pose({"Chest": (-5, 0, 0), "Cape": (10, 0, 0), "UpperArm.R": (-23, 0, 0), "UpperArm.L": (-28, 10, 8)}),
        deg_pose({"Chest": (-3, 0, 0), "Cape": (6, 0, -2), "UpperArm.R": (-19, 0, 0), "UpperArm.L": (-25, 10, 8)}),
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
        rot = {}
        loc = {}
        for k in set(source[lo]["rot"].keys()) | set(source[hi]["rot"].keys()):
            a = source[lo]["rot"].get(k, (0.0, 0.0, 0.0))
            b = source[hi]["rot"].get(k, (0.0, 0.0, 0.0))
            rot[k] = (a[0] + (b[0] - a[0]) * alpha, a[1] + (b[1] - a[1]) * alpha, a[2] + (b[2] - a[2]) * alpha)
        for k in set(source[lo]["loc"].keys()) | set(source[hi]["loc"].keys()):
            a = source[lo]["loc"].get(k, (0.0, 0.0, 0.0))
            b = source[hi]["loc"].get(k, (0.0, 0.0, 0.0))
            loc[k] = (a[0] + (b[0] - a[0]) * alpha, a[1] + (b[1] - a[1]) * alpha, a[2] + (b[2] - a[2]) * alpha)
        sampled.append({"rot": rot, "loc": loc})
    return sampled


def apply_pose(arm_obj, pose_frame: dict):
    rot_map = pose_frame["rot"]
    loc_map = pose_frame["loc"]
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        target_euler = rot_map.get(pb.name, (0.0, 0.0, 0.0))
        if target_euler == (0.0, 0.0, 0.0):
            pb.rotation_euler = (0.0, 0.0, 0.0)
        else:
            b_rot = pb.bone.matrix_local.to_3x3()
            arm_mat = Euler(target_euler, "XYZ").to_matrix()
            local_mat = b_rot.inverted() @ arm_mat @ b_rot
            pb.rotation_euler = local_mat.to_euler("XYZ")

        target_loc = loc_map.get(pb.name, (0.0, 0.0, 0.0))
        if target_loc == (0.0, 0.0, 0.0):
            pb.location = (0.0, 0.0, 0.0)
        else:
            b_rot = pb.bone.matrix_local.to_3x3()
            pb.location = b_rot.inverted() @ Vector(target_loc)
    bpy.context.view_layer.update()


def project_bone_endpoints(scene, cam_obj, arm_obj, bone_name: str, w: int, h: int):
    pb = arm_obj.pose.bones.get(bone_name)
    if not pb:
        return None
    head_w = arm_obj.matrix_world @ pb.head
    tail_w = arm_obj.matrix_world @ pb.tail
    co_h = world_to_camera_view(scene, cam_obj, head_w)
    co_t = world_to_camera_view(scene, cam_obj, tail_w)
    return {
        "hilt": [round(co_h.x * w, 2), round((1.0 - co_h.y) * h, 2)],
        "tip": [round(co_t.x * w, 2), round((1.0 - co_t.y) * h, 2)],
    }


def main():
    args = parse_args()
    with open(args.spec, "r", encoding="utf-8") as f:
        spec = json.load(f)

    action_name = spec.get("action", "slash")
    directions = spec.get("directions", ["down", "up", "right", "left"])
    width = int(spec.get("width", 64))
    height = int(spec.get("height", 64))
    include_normal = bool(spec.get("includeNormal", False))
    supersample = 2 if int(spec.get("supersample", 1)) >= 2 else 1
    frame_count = spec.get("frameCount")
    custom_keyframes = spec.get("customKeyframes")
    default_durations = ACTION_FRAME_DURATIONS.get(action_name, [100])
    duration_override = spec.get("durationMs")

    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.rig))
    scene = bpy.context.scene
    arm_obj = bpy.data.objects["HeroRig"]

    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.render_aa = "OFF"
    scene.render.resolution_x = width * supersample
    scene.render.resolution_y = height * supersample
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
    if include_normal:
        os.makedirs(os.path.join(out_dir, "normal"), exist_ok=True)

    poses = sample_action_frames(action_name, frame_count, custom_keyframes)
    rendered_frames = []

    for dir_name in directions:
        cam_name = DIRECTION_CAMERAS.get(dir_name)
        if not cam_name or cam_name not in bpy.data.objects:
            raise ValueError(f"Unsupported camera direction: {dir_name}")
        cam_obj = bpy.data.objects[cam_name]
        scene.camera = cam_obj

        for f_idx, pose_frame in enumerate(poses):
            apply_pose(arm_obj, pose_frame)
            weapon_track = project_bone_endpoints(scene, cam_obj, arm_obj, "Weapon.R", width, height)
            hips_track = project_bone_endpoints(scene, cam_obj, arm_obj, "Chest", width, height)
            f_duration = (
                int(duration_override)
                if duration_override is not None
                else int(default_durations[f_idx % len(default_durations)])
            )

            beauty_file = os.path.join(beauty_dir, f"{dir_name}_{f_idx}.png")
            partid_file = os.path.join(partid_dir, f"{dir_name}_{f_idx}.png")

            scene.display.shading.light = "STUDIO"
            scene.display.shading.color_type = "MATERIAL"
            scene.display.shading.show_specular_highlight = False
            scene.view_settings.view_transform = "Standard"
            scene.render.filepath = beauty_file
            bpy.ops.render.render(write_still=True)

            scene.display.shading.light = "FLAT"
            scene.display.shading.color_type = "OBJECT"
            scene.view_settings.view_transform = "Raw"
            scene.render.filepath = partid_file
            bpy.ops.render.render(write_still=True)

            entry = {
                "direction": dir_name,
                "frameIndex": f_idx,
                "durationMs": f_duration,
                "beauty": f"beauty/{dir_name}_{f_idx}.png",
                "partId": f"partid/{dir_name}_{f_idx}.png",
                "weaponTrack": weapon_track,
                "chestCenter": hips_track["hilt"] if hips_track else [width * 0.5, height * 0.5],
            }
            if include_normal:
                entry["normal"] = f"normal/{dir_name}_{f_idx}.png"
                prev_display_device = scene.display_settings.display_device
                prev_view_transform = scene.view_settings.view_transform
                prev_look = scene.view_settings.look
                prev_exposure = scene.view_settings.exposure
                prev_gamma = scene.view_settings.gamma
                try:
                    scene.display.shading.light = "MATCAP"
                    scene.display.shading.studio_light = "check_normal+y.exr"
                    scene.display.shading.color_type = "SINGLE"
                    scene.display.shading.single_color = (1.0, 1.0, 1.0)
                    scene.display_settings.display_device = "sRGB"
                    scene.view_settings.view_transform = "Standard"
                    scene.view_settings.look = "None"
                    scene.view_settings.exposure = 0.0
                    scene.view_settings.gamma = 1.0
                    scene.render.filepath = os.path.join(out_dir, entry["normal"])
                    bpy.ops.render.render(write_still=True)
                finally:
                    scene.display_settings.display_device = prev_display_device
                    scene.view_settings.view_transform = prev_view_transform
                    scene.view_settings.look = prev_look
                    scene.view_settings.exposure = prev_exposure
                    scene.view_settings.gamma = prev_gamma
            rendered_frames.append(entry)

    manifest = {
        "blenderVersion": ".".join(str(n) for n in bpy.app.version),
        "action": action_name,
        "directions": directions,
        "frameCount": len(poses),
        "frameDurationMs": int(duration_override or default_durations[0]),
        "width": width,
        "height": height,
        "supersample": supersample,
        "partIds": PART_COLORS_255,
        "directionLayerMap": DIRECTION_LAYER_MAP,
        "frames": rendered_frames,
    }
    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as mf:
        json.dump(manifest, mf, indent=2)
    print("BAKED_FRAMES:", len(rendered_frames))


if __name__ == "__main__":
    main()
