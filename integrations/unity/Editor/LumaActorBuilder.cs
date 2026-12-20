using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;

/// <summary>One prefab per character a scene uses as an NPC or creature (T16E), and the actors of the scene on the map prefab.</summary>
public static class LumaActorBuilder
{
    /// <summary>In front of the props, behind the player (order 10), with room for an accessory on both sides.</summary>
    public const int BodyOrder = 8, FrontOrder = 202;

    public static void Build(LumaPackageManifestData manifest, LumaMapData map, string root)
    {
        var placed = manifest.instances.Where(i => i.kind == "actor").ToList();
        if (placed.Count == 0) return;
        string folder = root + "/ActorPrefabs";
        if (!AssetDatabase.IsValidFolder(folder)) AssetDatabase.CreateFolder(root, "ActorPrefabs");
        Dictionary<string, Sprite> Sprites(string sheet) =>
            AssetDatabase.LoadAllAssetsAtPath(root + "/" + sheet).OfType<Sprite>().ToDictionary(s => s.name, StringComparer.Ordinal);

        var prefabs = new Dictionary<string, GameObject>(StringComparer.Ordinal);
        foreach (var ch in manifest.characters.Where(c => placed.Any(i => i.refId == c.id)))
        {
            var day = Sprites(ch.sheet);
            var night = ch.night ? Sprites(LumaPackageManifestData.NightPath(ch.sheet)) : null;
            RectInt[] Boxes(string frame, string kind) => ch.boxes.Where(b => b.frame == frame && b.kind == kind).Select(b => b.rect).ToArray();
            var go = new GameObject(ch.id);
            try
            {
                var actor = go.AddComponent<LumaActor>();
                actor.assetId = ch.id;
                actor.displayName = ch.name;
                actor.ppu = manifest.ppu;
                actor.pivotX = ch.pivotPx.x;
                actor.pivotY = ch.pivotPx.y;
                actor.clips = ch.actions.Select(a =>
                {
                    var clip = ch.clips.Find(c => c.name == a.clip);
                    return new LumaActor.Clip
                    {
                        name = clip.name, action = a.action, loop = clip.loop, travelPx = a.travelPx, stepPx = a.stepPx ?? new int[0],
                        frames = clip.frames.Select(f => new LumaActor.Frame
                        {
                            name = f.name, day = day[f.name], night = night?[f.name], ms = f.durationMs, events = f.events.ToArray(),
                            points = ch.points.Where(p => p.frame == f.name).Select(p => new LumaActor.Point { name = p.name, x = p.x, y = p.y, front = p.front, contact = p.contact }).ToArray(),
                            // The asset's own hitbox is the default of a frame without a hurt box.
                            hurt = Boxes(f.name, "hurt") is { Length: > 0 } own ? own : f.hasHitbox ? new[] { f.hitbox } : new RectInt[0], hit = Boxes(f.name, "hit"),
                        }).ToArray(),
                    };
                }).ToArray();
                actor.startAction = ch.actions[0].action;
                actor.body = Child(go, "Body", BodyOrder);
                actor.ResetActor();
                prefabs.Add(ch.id, PrefabUtility.SaveAsPrefabAsset(go, folder + "/" + ch.id + ".prefab"));
            }
            finally { UnityEngine.Object.DestroyImmediate(go); }
        }
        if (map == null) return;

        string path = root + "/Maps/" + map.id + ".prefab";
        var scene = PrefabUtility.LoadPrefabContents(path);
        try
        {
            float ppu = manifest.ppu;
            foreach (var i in placed)
            {
                var go = (GameObject)PrefabUtility.InstantiatePrefab(prefabs[i.refId], scene.transform);
                go.name = i.id;
                go.transform.localPosition = new Vector3(i.x / ppu, (map.height * map.tileSize - i.y) / ppu, LumaPropBuilder.Depth(manifest, i));
                var actor = go.GetComponent<LumaActor>();
                actor.role = i.role;
                actor.startAction = i.action;
                actor.range = i.range;
                actor.body.sortingOrder = i.front ? FrontOrder : BodyOrder;
                actor.accessories = i.accessories.Select((held, n) =>
                {
                    var prop = manifest.props.Find(p => p.id == held.refId);
                    // Without a state Studio shows the first frame of the asset and leaves it still.
                    var state = prop.states.Find(s => s.name == held.state) ?? new LumaClipData { frames = prop.frames.GetRange(0, 1) };
                    Sprite[] Frames(string sheet) { var sprites = Sprites(sheet); return state.frames.Select(f => sprites[f.name]).ToArray(); }
                    return new LumaActor.Accessory
                    {
                        point = held.point, image = Child(go, "Accessory " + n + " " + held.refId, BodyOrder),
                        day = Frames(prop.sheet), night = manifest.night ? Frames(LumaPackageManifestData.NightPath(prop.sheet)) : new Sprite[0],
                        ms = state.frames.Select(f => Math.Max(1, f.durationMs)).ToArray(), loop = state.loop,
                    };
                }).ToArray();
                actor.ResetActor();
                foreach (var c in go.GetComponentsInChildren<Component>()) PrefabUtility.RecordPrefabInstancePropertyModifications(c);
            }
            PrefabUtility.SaveAsPrefabAsset(scene, path, out bool saved);
            if (!saved) throw new InvalidOperationException("Save actors " + path);
        }
        finally { PrefabUtility.UnloadPrefabContents(scene); }
    }

    static SpriteRenderer Child(GameObject parent, string name, int order)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent.transform, false);
        var image = go.AddComponent<SpriteRenderer>();
        image.sortingOrder = order;
        return image;
    }
}
