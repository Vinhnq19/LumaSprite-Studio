using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Tilemaps;

/// <summary>Batch entry points for run-marsh.ps1.</summary>
public static class MarshBuild
{
    const string Root = "Assets/Resources/LumaSprite/mistfen-marsh", ScenePath = "Assets/T16B.unity", HolderPath = "Assets/T16B-links.prefab";

    static string Arg(string name)
    {
        string[] args = Environment.GetCommandLineArgs();
        int i = Array.IndexOf(args, name);
        if (i < 0 || i + 1 >= args.Length) throw new ArgumentException("Expected " + name);
        return Path.GetFullPath(args[i + 1]);
    }

    static void Run(string marker, Action work)
    {
        try { work(); Debug.Log(marker); }
        catch (Exception error) { Debug.LogException(error); EditorApplication.Exit(1); }
    }

    static void Check(bool ok, string what)
    {
        if (!ok) throw new InvalidOperationException("LUMA_MARSH_FAIL " + what);
        Debug.Log("LUMA_MARSH_CHECK " + what);
    }

    /// <summary>Imports, links a prefab to the result, imports a changed package, and checks that nothing lost its target.</summary>
    public static void Links() => Run("LUMA_MARSH_LINKS_PASS", () =>
    {
        string input = Arg("-luma-in");
        if (AssetDatabase.IsValidFolder(Root)) AssetDatabase.DeleteAsset(Root);
        AssetDatabase.DeleteAsset(HolderPath);
        LumaSpriteUnityImporter.ImportPackage(Path.Combine(input, "marsh-1.zip"));

        string tilePath = Root + "/Tiles/mistfen-grass/tile-47.asset", mapPath = Root + "/Maps/mistfen-marsh.prefab";
        var tile = AssetDatabase.LoadAssetAtPath<LumaTile>(tilePath);
        var map = AssetDatabase.LoadAssetAtPath<GameObject>(mapPath);
        Check(tile != null && tile.sprite != null && map != null, "Tile and map exist after import");
        Check(AssetDatabase.FindAssets("t:LumaTile", new[] { Root }).Length == 144, "144 tiles");
        string tileGuid = AssetDatabase.AssetPathToGUID(tilePath), mapGuid = AssetDatabase.AssetPathToGUID(mapPath);
        AssetDatabase.TryGetGUIDAndLocalFileIdentifier(tile.sprite, out string _, out long spriteId);
        int cells = Cells(map);

        // A level built by hand: the map prefab, one extra painted cell and a lone sprite.
        var holder = new GameObject("Links");
        PrefabUtility.InstantiatePrefab(map, holder.transform);
        var own = new GameObject("Own tiles", typeof(Grid));
        own.transform.SetParent(holder.transform);
        var painted = new GameObject("Painted", typeof(Tilemap), typeof(TilemapRenderer));
        painted.transform.SetParent(own.transform);
        painted.GetComponent<Tilemap>().SetTile(Vector3Int.zero, tile);
        var lone = new GameObject("Sprite", typeof(SpriteRenderer));
        lone.transform.SetParent(holder.transform);
        lone.GetComponent<SpriteRenderer>().sprite = tile.sprite;
        PrefabUtility.SaveAsPrefabAsset(holder, HolderPath);
        UnityEngine.Object.DestroyImmediate(holder);

        var again = LumaSpriteUnityImporter.ImportPackage(Path.Combine(input, "marsh-1.zip"));
        Check(again.WrittenFiles == 0, "Importing the same package writes nothing");

        LumaSpriteUnityImporter.ImportPackage(Path.Combine(input, "marsh-2.zip"));
        tile = AssetDatabase.LoadAssetAtPath<LumaTile>(tilePath);
        map = AssetDatabase.LoadAssetAtPath<GameObject>(mapPath);
        AssetDatabase.TryGetGUIDAndLocalFileIdentifier(tile.sprite, out string _, out long nextSpriteId);
        Check(AssetDatabase.AssetPathToGUID(tilePath) == tileGuid && AssetDatabase.AssetPathToGUID(mapPath) == mapGuid && nextSpriteId == spriteId, "Same GUIDs and sprite ID");
        Check(Cells(map) == cells + 1, "The map gained one dock cell");

        var linked = AssetDatabase.LoadAssetAtPath<GameObject>(HolderPath);
        var sprite = linked.transform.Find("Sprite").GetComponent<SpriteRenderer>().sprite;
        Check(sprite == tile.sprite, "Lone sprite still points at the tile");
        Check(linked.transform.Find("Own tiles/Painted").GetComponent<Tilemap>().GetTile(Vector3Int.zero) == tile, "Painted cell still points at the tile");
        Check(Cells(linked.transform.Find("mistfen-marsh").gameObject) == cells + 1, "Map instance follows the new map");
        var rect = sprite.rect;
        Check((Color32)sprite.texture.GetPixel((int)rect.x, (int)rect.yMax - 5) is { r: 0x86, g: 0xb2, b: 0xba }, "The tile shows the redrawn pixels");
        AssetDatabase.DeleteAsset(HolderPath);
    });

    static int Cells(GameObject map)
    {
        int count = 0;
        foreach (var t in map.GetComponentsInChildren<Tilemap>(true))
            foreach (var cell in t.cellBounds.allPositionsWithin) if (t.HasTile(cell)) count++;
        return count;
    }

    /// <summary>Puts the first package back and prepares the playable scene.</summary>
    public static void Setup() => Run("LUMA_MARSH_SETUP_PASS", () =>
    {
        LumaSpriteUnityImporter.ImportPackage(Path.Combine(Arg("-luma-in"), "marsh-1.zip"));
        LumaMeasure.MeasureBuild.Setup();
        PlayerSettings.productName = "LumaMarsh";
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var boot = new GameObject("Luma Marsh").AddComponent<MarshBoot>();
        string house = Path.Combine(Arg("-luma-in"),"house-5.zip");
        if (File.Exists(house))
        {
            const string village = "Assets/Resources/LumaSprite/village-draft";
            LumaSpriteUnityImporter.ImportPackage(house);
            string path = village+"/PropPrefabs/door.prefab";
            string guid = AssetDatabase.AssetPathToGUID(path);
            Check(!string.IsNullOrEmpty(guid), "Door prefab");
            string spriteKeys() => string.Join(",", AssetDatabase.LoadAssetAtPath<GameObject>(path)
                .GetComponent<LumaStateProp>().states.SelectMany(s=>s.frames).Select(sprite=>{
                    Check(sprite && AssetDatabase.Contains(sprite), "Door frame exists");
                    AssetDatabase.TryGetGUIDAndLocalFileIdentifier(sprite, out string sheetGuid, out long frameId);
                    return sheetGuid + ":" + frameId;
                }));
            // T16D: night frames, backdrop sprites and animated water keep their GUIDs and local IDs too.
            string Key(UnityEngine.Object o) { Check(o && AssetDatabase.Contains(o), "Imported sprite exists"); AssetDatabase.TryGetGUIDAndLocalFileIdentifier(o, out string g, out long id); return g + ":" + id; }
            string atmosphereKeys()
            {
                var mapPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(village+"/Maps/house-5.prefab");
                var backdrop = mapPrefab.GetComponent<LumaBackdrop>();
                if (!backdrop) return "";
                var door = AssetDatabase.LoadAssetAtPath<GameObject>(path).GetComponent<LumaStateProp>();
                var water = mapPrefab.GetComponentsInChildren<UnityEngine.Tilemaps.Tilemap>()
                    .SelectMany(m => { var list = new List<LumaTile>(); foreach (var c in m.cellBounds.allPositionsWithin) { var t = m.GetTile<LumaTile>(c); if (t && t.frames.Length > 1) list.Add(t); } return list; }).Distinct();
                return string.Join(",", door.states.SelectMany(s => s.nightFrames).Select(Key)
                    .Concat(backdrop.layers.SelectMany(l => l.day.Concat(l.night)).Select(Key))
                    .Concat(water.SelectMany(t => t.frames.Concat(t.nightFrames).Append(t.nightSprite)).Select(Key)));
            }
            string keys = spriteKeys(), atmosphere = atmosphereKeys();
            LumaSpriteUnityImporter.ImportPackage(house);
            Check(guid == AssetDatabase.AssetPathToGUID(path) && spriteKeys() == keys, "Door GUID and frame IDs on reimport");
            Check(atmosphereKeys() == atmosphere, "Night, backdrop and water sprite IDs on reimport");
            var map = AssetDatabase.LoadAssetAtPath<GameObject>(village+"/Maps/house-5.prefab");
            Check(map.GetComponentsInChildren<LumaStateProp>().Length==8, "Eight prop instances");
            string again = Path.Combine(Arg("-luma-in"), "house-5-again.zip");
            if (File.Exists(again))
            {
                // T16E: renamed actors and clips and repainted pixels must not cost a level its links.
                string actorKeys() => string.Join(",", new[] { "mistfen-ferryman", "mistfen-bog-toad" }.SelectMany(id =>
                {
                    var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(village + "/ActorPrefabs/" + id + ".prefab");
                    var actor = prefab.GetComponent<LumaActor>();
                    return new UnityEngine.Object[] { prefab, actor, actor.body }
                        .Concat(actor.clips.SelectMany(c => c.frames.SelectMany(f => new UnityEngine.Object[] { f.day, f.night })
                            .Append(AssetDatabase.LoadAssetAtPath<AnimationClip>(village + "/Clips/" + id + "_" + c.name + ".anim")))).Select(Key);
                }));
                Hash128 Picture() => AssetDatabase.LoadAssetAtPath<GameObject>(village + "/ActorPrefabs/mistfen-ferryman.prefab").GetComponent<LumaActor>().clips[0].frames[0].day.texture.imageContentsHash;
                string actors = actorKeys();
                var before = Picture();
                LumaSpriteUnityImporter.ImportPackage(again);
                Check(actorKeys() == actors, "Actor prefab, clip, day and night sprite IDs after renaming and repainting");
                Check(AssetDatabase.LoadAssetAtPath<GameObject>(village + "/ActorPrefabs/mistfen-ferryman.prefab").GetComponent<LumaActor>().displayName.EndsWith("(đổi tên)"), "The renamed package was really imported");
                Check(before != Picture(), "The actor shows the repainted pixel");
                LumaSpriteUnityImporter.ImportPackage(house);
                Check(actorKeys() == actors, "Actor IDs after going back to the first package");
                Check(AssetDatabase.LoadAssetAtPath<GameObject>(village + "/Maps/house-5.prefab").GetComponentsInChildren<LumaActor>().Length == 2, "Two actors in the scene");
            }
            boot.House = true;
        }
        Check(EditorSceneManager.SaveScene(scene, ScenePath), "Scene saved");
        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
        AssetDatabase.SaveAssets();
    });

    public static void Build() => Run("LUMA_MARSH_BUILD_PASS", () =>
    {
        string output = Arg("-luma-out");
        Directory.CreateDirectory(Path.GetDirectoryName(output));
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            { scenes = new[] { ScenePath }, locationPathName = output, target = BuildTarget.StandaloneWindows64, options = BuildOptions.None });
        Check(report.summary.result == BuildResult.Succeeded, "Windows player");
    });
}
