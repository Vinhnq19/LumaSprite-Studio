using System;
using System.Linq;
using UnityEditor;
using UnityEngine;

/// <summary>One prefab for each character whose clips are "idle-S" ... "walk-SW", as scripts/topdown8-studio.ts names them (T24).</summary>
public static class LumaTopdownBuilder
{
    public static void Build(LumaPackageManifestData manifest, string root)
    {
        foreach (var ch in manifest.characters)
        {
            LumaClipData[] Set(string action) => LumaTopdownActor.Directions.Select(d => ch.clips.Find(c => c.name == action + "-" + d)).ToArray();
            LumaClipData[] idle = Set("idle"), walk = Set("walk");
            if (idle.Concat(walk).Any(c => c == null || c.frames.Count == 0)) continue;

            var sprites = AssetDatabase.LoadAllAssetsAtPath(root + "/" + ch.sheet).OfType<Sprite>().ToDictionary(s => s.name, StringComparer.Ordinal);
            LumaTopdownActor.Clip[] Clips(LumaClipData[] set) => set.Select(c => new LumaTopdownActor.Clip
            {
                name = c.name, frames = c.frames.Select(f => sprites[f.name]).ToArray(), ms = c.frames.Select(f => Math.Max(1, f.durationMs)).ToArray(),
            }).ToArray();
            string folder = root + "/TopdownPrefabs", path = folder + "/" + ch.id + ".prefab";
            if (!AssetDatabase.IsValidFolder(folder)) AssetDatabase.CreateFolder(root, "TopdownPrefabs");
            var go = new GameObject(ch.id);
            try
            {
                var actor = go.AddComponent<LumaTopdownActor>();
                actor.assetId = ch.id;
                actor.displayName = ch.name;
                actor.ppu = manifest.ppu;
                actor.idle = Clips(idle);
                actor.walk = Clips(walk);
                // The "walk" action is the walk to the east; its travel is the ground covered in one pass.
                var travel = ch.actions.Find(a => a.action == "walk");
                actor.pixelsPerSecond = travel == null ? 0 : travel.travelPx * 1000f / walk[2].TotalDurationMs;
                var image = new GameObject("Body");
                image.transform.SetParent(go.transform, false);
                actor.body = image.AddComponent<SpriteRenderer>();
                actor.body.sprite = actor.idle[0].frames[0];
                PrefabUtility.SaveAsPrefabAsset(go, path);
            }
            finally { UnityEngine.Object.DestroyImmediate(go); }
        }
    }
}
