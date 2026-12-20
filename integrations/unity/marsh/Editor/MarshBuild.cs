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

    /// <summary>T17: two scenes of one collection, each in its own package, live in one folder. Either may come first or come again.</summary>
    static void ImportAreas(string one, string two)
    {
        const string village = "Assets/Resources/LumaSprite/village-draft";
        // Every file and every sprite a level could point at. What is inside a prefab belongs to the importer.
        Dictionary<string, string> Keys() => AssetDatabase.FindAssets("", new[] { village }).Select(AssetDatabase.GUIDToAssetPath).Where(p => !AssetDatabase.IsValidFolder(p)).Distinct()
            .SelectMany(p => p.EndsWith(".prefab", StringComparison.Ordinal) ? new[] { AssetDatabase.LoadMainAssetAtPath(p) } : AssetDatabase.LoadAllAssetsAtPath(p)).Where(o => o)
            .GroupBy(o => AssetDatabase.GetAssetPath(o) + "/" + o.GetType().Name + "/" + o.name)
            .ToDictionary(g => g.Key, g => string.Join(",", g.Select(o => { AssetDatabase.TryGetGUIDAndLocalFileIdentifier(o, out string guid, out long id); return guid + ":" + id; }).OrderBy(k => k, StringComparer.Ordinal)));
        GameObject Map(string id) => AssetDatabase.LoadAssetAtPath<GameObject>(village + "/Maps/" + id + ".prefab");
        string Picture(string id) => string.Join("|", Map(id).GetComponentsInChildren<Transform>(true).Select(t => $"{t.name} {t.localPosition}")) + Cells(Map(id)) + "|" +
            string.Join(",", Map(id).GetComponentsInChildren<Tilemap>(true).SelectMany(t => { var all = new List<string>(); foreach (var c in t.cellBounds.allPositionsWithin) if (t.HasTile(c)) all.Add(c + t.GetTile(c).name); return all; }));
        LumaDoor Door(string id) => Map(id).transform.Find("boathouse").GetComponent<LumaDoor>();
        void Whole(LumaPackageManifestData package, string id)
        {
            var map = Map(id);
            Check(map && map.GetComponentsInChildren<LumaStateProp>().Length == package.instances.Count(i => i.kind == "prop") && map.GetComponentsInChildren<LumaActor>().Length == package.instances.Count(i => i.kind == "actor"), id + " has every prop and actor");
        }

        if (AssetDatabase.IsValidFolder(village)) AssetDatabase.DeleteAsset(village);
        // From nothing, the second area first.
        var b = LumaSpriteUnityImporter.ImportPackage(two).Manifest;
        Whole(b, "area-2");
        string second = Picture("area-2");
        var a = LumaSpriteUnityImporter.ImportPackage(one).Manifest;
        Whole(a, "area-1"); Whole(b, "area-2");
        Check(Picture("area-2") == second, "Area 2 keeps every cell and thing when area 1 comes");
        string first = Picture("area-1");
        var keys = Keys();
        Check(keys.Count > 200, "Assets to compare: " + keys.Count);
        foreach (string package in new[] { one, two, one, one, two })
        {
            LumaSpriteUnityImporter.ImportPackage(package);
            var now = Keys();
            Check(now.Count == keys.Count && keys.All(k => now[k.Key] == k.Value), "Same assets and IDs after " + Path.GetFileName(package));
            Check(Picture("area-1") == first && Picture("area-2") == second, "Both areas unchanged after " + Path.GetFileName(package));
        }
        var key = AssetDatabase.LoadAssetAtPath<LumaItem>(village + "/Items/mistfen-key.asset");
        Check(key && Door("area-1") is { map: "area-2", to: "boathouse" } there && there.item == key, "The boathouse leads to area 2 and wants the key");
        Check(Door("area-2") is { map: "area-1", to: "boathouse" } back && !back.item, "The way back is open");
        Check(Map("area-1").GetComponentsInChildren<LumaDoor>().Length == 1 && Map("area-2").GetComponentsInChildren<LumaDoor>().Length == 1, "No other door leads away");
    }

    /// <summary>Puts the first package back and prepares the playable scene.</summary>
    public static void Setup() => Run("LUMA_MARSH_SETUP_PASS", () =>
    {
        string first = Path.Combine(Arg("-luma-in"), "area-1.zip"), marsh = Path.Combine(Arg("-luma-in"), "marsh-1.zip");
        bool areas = File.Exists(first);
        if (!areas) LumaSpriteUnityImporter.ImportPackage(marsh);
        LumaMeasure.MeasureBuild.Setup();
        PlayerSettings.productName = "LumaMarsh";
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var boot = new GameObject("Luma Marsh").AddComponent<MarshBoot>();
        if (areas) { ImportAreas(first, Path.Combine(Arg("-luma-in"), "area-2.zip")); boot.Areas = true; }
        string house = Path.Combine(Arg("-luma-in"),"house-5.zip");
        if (File.Exists(house))
        {
            const string village = "Assets/Resources/LumaSprite/village-draft";
            var package = LumaSpriteUnityImporter.ImportPackage(house).Manifest;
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
            // T16G: the cue table, its sounds and effects.
            string cueKeys() => !package.hasCues ? "" : Key(Cues()) + string.Join(",", Cues().cues.SelectMany(c => c.sounds.Cast<UnityEngine.Object>().Append(c.effect)).Where(o => o).Select(Key));
            LumaCueTable Cues() => AssetDatabase.LoadAssetAtPath<LumaCueTable>(village + "/Cues/cues.asset");
            string keys = spriteKeys(), atmosphere = atmosphereKeys(), cues = cueKeys();
            if (package.hasCues)
            {
                Check(Cues().cues.Length == package.cues.Count && Cues().cues.All(c => c.sounds.All(s => s) && (c.effect || c.sounds.Length > 0)), "Every cue has its effect and sounds");
                foreach (var s in package.sounds)
                {
                    var clip = AssetDatabase.LoadAssetAtPath<AudioClip>(village + "/" + s.file);
                    Check(clip.channels == 1 && clip.frequency == 44100 && Math.Abs(clip.samples - s.seconds * 44100) < 0.5, "Sound " + s.id + " keeps its length");
                }
            }
            LumaSpriteUnityImporter.ImportPackage(house);
            Check(guid == AssetDatabase.AssetPathToGUID(path) && spriteKeys() == keys, "Door GUID and frame IDs on reimport");
            Check(atmosphereKeys() == atmosphere, "Night, backdrop and water sprite IDs on reimport");
            Check(cueKeys() == cues, "Cue table, sound and effect IDs on reimport");
            var map = AssetDatabase.LoadAssetAtPath<GameObject>(village+"/Maps/house-5.prefab");
            Check(map.GetComponentsInChildren<LumaStateProp>().Length == package.instances.Count(i => i.kind == "prop"), "Every prop of the scene");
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
                // T16F: fonts, items, borders and letters. The icon of the key is even a new version, another asset in Studio.
                string interfaceKeys() => string.Join(",", package.props.Where(p => p.font != null).SelectMany(p =>
                    {
                        var font = AssetDatabase.LoadAssetAtPath<LumaFont>(village + "/Fonts/" + p.id + ".asset");
                        return font.glyphs.Where(g => g.character != "Ω").OrderBy(g => g.character, StringComparer.Ordinal).Select(g => (UnityEngine.Object)g.sprite).Prepend(font);
                    })
                    .Concat(package.props.Where(p => p.icon != "").SelectMany(p =>
                    {
                        var item = AssetDatabase.LoadAssetAtPath<LumaItem>(village + "/Items/" + p.id + ".asset");
                        var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(village + "/PropPrefabs/" + p.id + ".prefab");
                        Check(prefab.GetComponent<LumaPickup>().item == item, p.id + " prefab gives its item");
                        return new UnityEngine.Object[] { item, item.sprite, item.night, item.icon, prefab };
                    }))
                    .Concat(package.props.Where(p => p.hasSlice).Select(p => (UnityEngine.Object)Framed(p.id))).Select(Key));
                Sprite Framed(string id) => AssetDatabase.LoadAllAssetsAtPath(village + "/props/" + id + "/sheet.png").OfType<Sprite>().Single();
                bool hasInterface = package.props.Exists(p => p.font != null);
                string parts = interfaceKeys();
                if (hasInterface)
                {
                    Check(package.props.Count(p => p.icon != "") == 3 && package.props.Count(p => p.hasSlice) == 4, "Three items and four frames");
                    foreach (var p in package.props.Where(p => p.hasSlice))
                        Check(Framed(p.id).border == new Vector4(p.sliceLeft, p.sliceBottom, p.sliceRight, p.sliceTop), p.id + " border");
                }
                Hash128 KeyIcon() => AssetDatabase.LoadAssetAtPath<LumaItem>(village + "/Items/mistfen-key.asset").icon.texture.imageContentsHash;
                var oldIcon = hasInterface ? KeyIcon() : default;
                string actors = actorKeys();
                var before = Picture();
                LumaSpriteUnityImporter.ImportPackage(again);
                Check(actorKeys() == actors, "Actor prefab, clip, day and night sprite IDs after renaming and repainting");
                Check(AssetDatabase.LoadAssetAtPath<GameObject>(village + "/ActorPrefabs/mistfen-ferryman.prefab").GetComponent<LumaActor>().displayName.EndsWith("(đổi tên)"), "The renamed package was really imported");
                Check(before != Picture(), "The actor shows the repainted pixel");
                if (hasInterface)
                {
                    Check(interfaceKeys() == parts, "Font, letter, item, icon and frame IDs after renaming, repainting, reordering and a new icon version");
                    var font = AssetDatabase.LoadAssetAtPath<LumaFont>(village + "/Fonts/mistfen-font.asset");
                    Check(font.glyphs.Any(g => g.character == "Ω") && AssetDatabase.LoadAssetAtPath<LumaItem>(village + "/Items/mistfen-key.asset").displayName.EndsWith("(đổi tên)"), "The new letter and the new item name arrived");
                    Check(KeyIcon() != oldIcon, "The key shows the new version of its icon");
                    Check(Framed("mistfen-ui-panel").border.x == 15, "The new border arrived");
                }
                LumaSpriteUnityImporter.ImportPackage(house);
                Check(actorKeys() == actors, "Actor IDs after going back to the first package");
                Check(interfaceKeys() == parts, "Interface IDs after going back to the first package");
                Check(cueKeys() == cues, "Cue table, sound and effect IDs after a renamed package and back");
                if (hasInterface)
                {
                    // Studio takes the borders away: they go, and so does the importer's label, but not one of the user's.
                    var panel = package.props.Find(p => p.id == "mistfen-ui-panel");
                    string sheet = village + "/" + panel.sheet;
                    string Labels() => string.Join(",", AssetDatabase.GetLabels(AssetDatabase.LoadMainAssetAtPath(sheet)).OrderBy(l => l, StringComparer.Ordinal));
                    AssetDatabase.SetLabels(AssetDatabase.LoadMainAssetAtPath(sheet), new[] { "LumaSlice", "Mine" });
                    LumaSpriteUnityImporter.ConfigureSpriteSheet(sheet, package.ppu, Framed(panel.id).pivot / new Vector2(panel.w, panel.h), panel.frames, AssetDatabase.LoadAssetAtPath<Texture2D>(village + "/" + panel.normalMap), stableNames: true);
                    Check(Framed(panel.id).border == Vector4.zero && Labels() == "Mine", "Borders leave with Studio's");
                    LumaSpriteUnityImporter.ImportPackage(house);
                    Check(Framed(panel.id).border.x == panel.sliceLeft && Labels() == "LumaSlice,Mine" && interfaceKeys() == parts, "Borders come back, same IDs");
                }
                boot.Interface = hasInterface;
                boot.Effects = package.hasCues;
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

    /// <summary>The browser player. Static hosts send no Content-Encoding, so the page carries its own decompressor.</summary>
    public static void BuildWeb() => Run("LUMA_MARSH_WEB_PASS", () =>
    {
        Check(BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.WebGL, BuildTarget.WebGL), "Web Build Support is installed");
        PlayerSettings.productName = "Mistfen";
        PlayerSettings.defaultWebScreenWidth = 960;
        PlayerSettings.defaultWebScreenHeight = 540;
        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
        PlayerSettings.WebGL.decompressionFallback = true;
        PlayerSettings.WebGL.dataCaching = true;
        PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.ExplicitlyThrownExceptionsOnly;
        string output = Arg("-luma-out");
        Directory.CreateDirectory(output);
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            { scenes = new[] { ScenePath }, locationPathName = output, targetGroup = BuildTargetGroup.WebGL, target = BuildTarget.WebGL, options = BuildOptions.None });
        Check(report.summary.result == BuildResult.Succeeded, "Web player");
    });
}
