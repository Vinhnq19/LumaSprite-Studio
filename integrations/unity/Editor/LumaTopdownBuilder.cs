using System;
using System.Linq;
using UnityEditor;
using UnityEngine;

/// <summary>One prefab for each character whose clips are "idle-S" ... "walk-SW", as scripts/topdown8-studio.ts names them (T24).
/// "run" and "attack" are taken when all 8 directions are there.</summary>
public static class LumaTopdownBuilder
{
    /// <summary>Size of the feet in sheet pixels, and how far their centre lies above the pivot.</summary>
    static readonly Vector2 Feet = new Vector2(16, 6);
    const float FeetUp = 2;

    public static void Build(LumaPackageManifestData manifest, LumaMapData map, string root)
    {
        bool any = false;
        foreach (var ch in manifest.characters)
        {
            LumaClipData[] Set(string action) => LumaTopdownActor.Directions.Select(d => ch.clips.Find(c => c.name == action + "-" + d)).ToArray();
            LumaClipData[] idle = Set("idle"), walk = Set("walk");
            if (idle.Concat(walk).Any(c => c == null || c.frames.Count == 0)) continue;

            var sprites = AssetDatabase.LoadAllAssetsAtPath(root + "/" + ch.sheet).OfType<Sprite>().ToDictionary(s => s.name, StringComparer.Ordinal);
            LumaTopdownActor.Clip[] Clips(LumaClipData[] set) => set.Select(c => new LumaTopdownActor.Clip
            {
                name = c.name, frames = c.frames.Select(f => sprites[f.name]).ToArray(), ms = c.frames.Select(f => Math.Max(1, f.durationMs)).ToArray(),
                hit = c.frames.FindIndex(f => f.events.Contains("hit")),
            }).ToArray();
            LumaTopdownActor.Clip[] Extra(string action) => Set(action) is var set && set.All(c => c != null && c.frames.Count > 0) ? Clips(set) : new LumaTopdownActor.Clip[0];
            // The action is the clip to the east; its travel is the ground covered in one pass.
            float Speed(string action, LumaTopdownActor.Clip[] set) => set.Length == 8 && ch.actions.Find(a => a.action == action) is { } travel ? travel.travelPx * 1000f / set[2].Total : 0;
            string folder = root + "/TopdownPrefabs", path = folder + "/" + ch.id + ".prefab";
            if (!AssetDatabase.IsValidFolder(folder)) AssetDatabase.CreateFolder(root, "TopdownPrefabs");
            var go = new GameObject(ch.id);
            any = true;
            try
            {
                var rigid = go.AddComponent<Rigidbody2D>();
                rigid.bodyType = RigidbodyType2D.Kinematic; // the actor moves itself; this lets triggers notice it
                var feet = go.AddComponent<CapsuleCollider2D>();
                feet.direction = CapsuleDirection2D.Horizontal;
                feet.size = Feet / manifest.ppu;
                feet.offset = new Vector2(0, FeetUp / manifest.ppu);
                var actor = go.AddComponent<LumaTopdownActor>();
                actor.assetId = ch.id;
                actor.displayName = ch.name;
                actor.ppu = manifest.ppu;
                actor.idle = Clips(idle);
                actor.walk = Clips(walk);
                actor.run = Extra("run");
                actor.attack = Extra("attack");
                actor.pixelsPerSecond = Speed("walk", actor.walk);
                actor.runPixelsPerSecond = Speed("move", actor.run);
                var image = new GameObject("Body");
                image.transform.SetParent(go.transform, false);
                actor.body = image.AddComponent<SpriteRenderer>();
                actor.body.sprite = actor.idle[0].frames[0];
                actor.body.sortingOrder = LumaTopdownSort.Order;
                PrefabUtility.SaveAsPrefabAsset(go, path);
            }
            finally { UnityEngine.Object.DestroyImmediate(go); }
        }
        if (any && map != null) SortProps(root + "/Maps/" + map.id + ".prefab");
    }

    /// <summary>In a package with a top-down character, props that block the way are sorted by their foot. Flat ones (no collision
    /// in any state) stay under everybody, and those Studio put in front stay in front.</summary>
    static void SortProps(string path)
    {
        var scene = PrefabUtility.LoadPrefabContents(path);
        try
        {
            foreach (var prop in scene.GetComponentsInChildren<LumaStateProp>(true))
            {
                var image = prop.GetComponent<SpriteRenderer>();
                if (image.sortingOrder >= LumaTilemapBuilder.OverheadOrder || !prop.states.Any(s => s.collision.width > 0 && s.collision.height > 0)) continue;
                image.sortingOrder = LumaTopdownSort.Order;
                PrefabUtility.RecordPrefabInstancePropertyModifications(image);
                prop.gameObject.AddComponent<LumaTopdownSort>();
            }
            PrefabUtility.SaveAsPrefabAsset(scene, path, out bool saved);
            if (!saved) throw new InvalidOperationException("Save sorted props " + path);
        }
        finally { PrefabUtility.UnloadPrefabContents(scene); }
    }
}
