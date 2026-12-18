using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;

/// <summary>Puts the scene's backdrop layers (T16D) on the map prefab as one <see cref="LumaBackdrop"/>.</summary>
public static class LumaBackdropBuilder
{
    public static void Build(LumaPackageManifestData manifest, LumaMapData map, string root)
    {
        if (map == null || manifest.backdrop.Count == 0) return;
        Sprite Import(string rel, int w, int h)
        {
            string path = root + "/" + rel;
            var rect = new List<LumaFrameData> { new LumaFrameData { index = 0, name = "frame", x = 0, y = 0, w = w, h = h, durationMs = 100 } };
            LumaSpriteUnityImporter.ConfigureSpriteSheet(path, manifest.ppu, Vector2.zero, rect, null, SpriteImportMode.Single);
            var sprite = AssetDatabase.LoadAssetAtPath<Sprite>(path);
            if (sprite == null) throw new System.InvalidOperationException("Backdrop sprite missing: " + path);
            return sprite;
        }
        var layers = manifest.backdrop.Select(b => new LumaBackdrop.Layer
        {
            id = b.id, only = b.only, weather = b.weather, w = b.w, h = b.h, y = b.y, factor = b.factor, drift = b.drift, front = b.front,
            frameMs = b.frameMs.ToArray(),
            day = b.frames.Select(f => Import(f, b.w, b.h)).ToArray(),
            night = manifest.night ? b.frames.Select(f => Import(LumaPackageManifestData.NightPath(f), b.w, b.h)).ToArray() : new Sprite[0],
        }).ToArray();
        string path = root + "/Maps/" + map.id + ".prefab";
        var scene = PrefabUtility.LoadPrefabContents(path);
        try
        {
            var backdrop = scene.GetComponent<LumaBackdrop>();
            if (!backdrop) backdrop = scene.AddComponent<LumaBackdrop>();
            backdrop.layers = layers;
            backdrop.ppu = manifest.ppu;
            backdrop.mapHeight = map.height * map.tileSize;
            backdrop.startsAtNight = manifest.time == "night";
            PrefabUtility.SaveAsPrefabAsset(scene, path, out bool saved);
            if (!saved) throw new System.InvalidOperationException("Save backdrop " + path);
        }
        finally { PrefabUtility.UnloadPrefabContents(scene); }
    }
}
