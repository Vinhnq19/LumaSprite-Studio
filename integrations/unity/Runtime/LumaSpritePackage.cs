using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;
using Json = E8StudioZipImporter.Json;

public sealed class LumaFrameData
{
    public int index, x, y, w, h, durationMs;
    public string name;
    public bool hasHitbox;
    public RectInt hitbox;
    public List<string> events = new List<string>();
}

public sealed class LumaClipData
{
    public string name, direction, trigger, next;
    public bool hasCollision;
    public RectInt interaction, collision;
    public bool loop;
    public List<LumaFrameData> frames = new List<LumaFrameData>();
    public int TotalDurationMs
    {
        get
        {
            int sum = 0;
            for (int i = 0; i < frames.Count; i++) sum += frames[i].durationMs;
            return Math.Max(1, sum);
        }
    }
}

public sealed class LumaCharacterData
{
    public string id, name, sheet, normalMap, tintSheet;
    public int w, h;
    public Vector2Int pivotPx;
    /// <summary>Every frame of the sheet, clips or not. Empty in the sample packages.</summary>
    public List<LumaFrameData> frames = new List<LumaFrameData>();
    public List<LumaClipData> clips = new List<LumaClipData>();
    /// <summary>The sheet has a "_night.png" copy. Only characters a scene uses as actors do (T16E).</summary>
    public bool night;
    public List<LumaPointData> points = new List<LumaPointData>();
    public List<LumaBoxData> boxes = new List<LumaBoxData>();
    public List<LumaActionData> actions = new List<LumaActionData>();
}

/// <summary>Frame data of an actor, in sheet pixels facing right. <see cref="frame"/> is the sprite name.</summary>
public sealed class LumaPointData { public string frame, name; public int x, y; public bool front, contact; }
public sealed class LumaBoxData { public string frame, kind; public RectInt rect; }
/// <summary>What a clip is for. <see cref="stepPx"/> is null when the body moves evenly.</summary>
public sealed class LumaActionData { public string action, clip; public int travelPx; public int[] stepPx; }
public sealed class LumaHeldData { public string refId, point, state; }

public sealed class LumaPropData
{
    public string id, name, drawClass, sheet, normalMap;
    public int w, h, splitY;
    public Vector2Int pivotPx;
    public RectInt collisionRect;
    public bool hasGlow, destructible, hasYSortSplit;
    public string trunkSheet, trunkNormalMap, canopySheet, canopyNormalMap, shadowSheet;
    public List<LumaFrameData> frames = new List<LumaFrameData>();
    public List<LumaClipData> states = new List<LumaClipData>();
    public Dictionary<string, object> attributes = new Dictionary<string, object>();
    /// <summary>Nine-slice borders in px (T16F). Corners stay; edges and centre repeat from the left and the top, see LumaCanvas.</summary>
    public bool hasSlice;
    public int sliceLeft, sliceRight, sliceTop, sliceBottom;
    /// <summary>Null unless the prop is a pixel font.</summary>
    public LumaFontData font;
    /// <summary>Items: id of the prop that is the icon. Empty for everything else.</summary>
    public string icon;
    /// <summary>Interface in a night package: no "_night.png", it keeps its colours.</summary>
    public bool unlit;
}

/// <summary>One frame per character. <see cref="LumaGlyphData.frame"/> is the sprite name.</summary>
public sealed class LumaFontData { public int lineHeight, baseline; public List<LumaGlyphData> glyphs = new List<LumaGlyphData>(); }
public sealed class LumaGlyphData { public string frame, character; public int advance; }

public sealed class LumaStructureData
{
    public string id, name, image, normalMap;
    public int w, h, tileSize;
    public Dictionary<string, object> attributes = new Dictionary<string, object>();
}

public sealed class LumaInstanceData
{
    public string id, kind, refId, lightColor, state;
    public bool front;
    public int x, y;
    public bool destructible;
    public float lightRadius, lightIntensity;
    /// <summary>Kind "actor" only: "npc" or "creature", the action it starts with and how far it walks to each side.</summary>
    public string role, action;
    public int range;
    public List<LumaHeldData> accessories = new List<LumaHeldData>();
    /// <summary>A door of a scene (T17): the map behind it, the door that receives the player there, and the item that opens it. Empty for anything else.</summary>
    public string linkMap = "", linkTo = "", linkItem = "";
}

public sealed class LumaPackageManifestData
{
    public int version, ppu, tileSize;
    public string packageFormat, map;
    /// <summary>Folder name of a package exported from a Studio collection. Empty for the sample packages.</summary>
    public string packageId;
    public bool draft;
    public Vector2Int spawnPx;
    public Dictionary<string, string> fileHashes = new Dictionary<string, string>(StringComparer.Ordinal);
    public List<LumaCharacterData> characters = new List<LumaCharacterData>();
    public List<LumaPropData> props = new List<LumaPropData>();
    public List<LumaStructureData> structures = new List<LumaStructureData>();
    public List<LumaInstanceData> instances = new List<LumaInstanceData>();
    /// <summary>Parallax layers of the scene, back to front (T16D).</summary>
    public List<LumaBackdropData> backdrop = new List<LumaBackdropData>();
    /// <summary>Prop sheets that are not unlit, tileset images and backdrop frames have a "_night.png" copy beside them.</summary>
    public bool night;
    /// <summary>"day" or "night": how the scene starts. Empty means day.</summary>
    public string time;
    /// <summary>The package carries the project's table from events to effects and sounds (T16G).</summary>
    public bool hasCues;
    public List<LumaSoundData> sounds = new List<LumaSoundData>();
    public List<LumaCueData> cues = new List<LumaCueData>();

    public static string NightPath(string path) => path.Substring(0, path.Length - ".png".Length) + "_night.png";
}

public sealed class LumaSoundData { public string id, name, file; public double seconds; public bool loop; }
/// <summary>Empty strings mean any ground, any asset and no effect. Asset and effect are IDs of this package.</summary>
public sealed class LumaCueData { public string eventName, surface, asset, effect; public List<string> sounds = new List<string>(); public double gain, pitch; }

public sealed class LumaBackdropData
{
    public string id, only, weather;
    public List<string> frames = new List<string>();
    public List<int> frameMs = new List<int>();
    public int w, h, y;
    /// <summary>Doubles, as Studio computes them: 10 × 0.45f rounds to 4, 10 × 0.45 to 5.</summary>
    public double factor, drift;
    public bool front;
}

public sealed class LumaImportReceipt
{
    public int WrittenFiles, SkippedFiles, TotalFiles;
    public string PackageRoot;
    public LumaPackageManifestData Manifest;
    public List<string> WrittenPaths = new List<string>();
}

public sealed class LumaMapTileData
{
    public int id, x, y;
    public bool hasMask;
    public int mask;
    public string collision;
    public string drawClass;
    public Dictionary<string, object> attributes;
    /// <summary>Standing height at both edges. A full block without a floor in the package gets the tile size.</summary>
    public int floorLeft, floorRight;
    public List<(int tileId, double weight)> variants = new List<(int, double)>();
}

public sealed class LumaMapTilesetData
{
    public string id, name, image;
    public int tileSize, frameDurationMs;
    public List<string> animationFrameIds = new List<string>();
    public Dictionary<string, string> frameImages = new Dictionary<string, string>();
    public List<LumaMapTileData> tiles = new List<LumaMapTileData>();
}

public sealed class LumaMapChunkData
{
    public int x, y, width, height;
    public int[] tiles;
}

public sealed class LumaMapLayerData
{
    public string id, name, tilesetId, drawClass, mode;
    public bool visible, collision;
    public int opacity, seed;
    public List<LumaMapChunkData> chunks = new List<LumaMapChunkData>();
}

public sealed class LumaMapData
{
    public string id, name;
    public int width, height, tileSize, chunkSize;
    public List<LumaMapTilesetData> tilesets = new List<LumaMapTilesetData>();
    public List<LumaMapLayerData> layers = new List<LumaMapLayerData>();
}

public static class LumaSpritePackage
{
    public const string UrpLitShader = "Universal Render Pipeline/2D/Sprite-Lit-Default";
    public const string DefaultSpriteShader = "Sprites/Default";

    public static bool WriteIfChanged(string path, byte[] bytes)
    {
        if (File.Exists(path))
        {
            byte[] existing = File.ReadAllBytes(path);
            if (existing.Length == bytes.Length)
            {
                bool same = true;
                for (int i = 0; i < bytes.Length; i++)
                {
                    if (existing[i] != bytes[i]) { same = false; break; }
                }
                if (same) return false;
            }
        }
        string dir = Path.GetDirectoryName(path);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        File.WriteAllBytes(path, bytes);
        return true;
    }

    public static bool WriteIfChangedText(string path, string text) =>
        WriteIfChanged(path, Encoding.UTF8.GetBytes(text));

    public static bool HasUrpPackageInManifest(string projectRoot)
    {
        if (string.IsNullOrEmpty(projectRoot)) return false;
        string manifestPath = Path.Combine(projectRoot, "Packages", "manifest.json");
        if (!File.Exists(manifestPath)) return false;
        return File.ReadAllText(manifestPath, Encoding.UTF8)
            .Contains("com.unity.render-pipelines.universal", StringComparison.Ordinal);
    }

    public static bool IsUrp2DRendererActive()
    {
        RenderPipelineAsset active = QualitySettings.renderPipeline ?? GraphicsSettings.defaultRenderPipeline;
        if (active == null) return false;
        Type assetType = active.GetType();
        if (!string.Equals(assetType.FullName, "UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset", StringComparison.Ordinal))
            return false;

        try
        {
            PropertyInfo rendererProp = assetType.GetProperty("scriptableRenderer");
            object renderer = rendererProp?.GetValue(active);
            if (renderer != null && string.Equals(renderer.GetType().Name, "Renderer2D", StringComparison.Ordinal))
                return true;
        }
        catch { }

        FieldInfo listField = assetType.GetField("m_RendererDataList", BindingFlags.Instance | BindingFlags.NonPublic);
        FieldInfo idxField = assetType.GetField("m_DefaultRendererIndex", BindingFlags.Instance | BindingFlags.NonPublic);
        if (listField?.GetValue(active) is object[] list && list.Length > 0)
        {
            int idx = idxField?.GetValue(active) is int di && di >= 0 && di < list.Length ? di : 0;
            object data = list[idx];
            if (data != null && string.Equals(data.GetType().Name, "Renderer2DData", StringComparison.Ordinal))
                return true;
        }
        return false;
    }

    public static string DetectUrpShaderName(bool? activeUrp2DOverride = null)
    {
        bool urp2d = activeUrp2DOverride ?? IsUrp2DRendererActive();
        return urp2d ? UrpLitShader : DefaultSpriteShader;
    }

    public static string DetectUrpShaderName(string projectRoot, bool? activeUrp2DOverride = null) =>
        DetectUrpShaderName(activeUrp2DOverride);

    static readonly HashSet<string> ReservedWinNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    };

    public static void ValidateSafeIdentifier(string id, string label)
    {
        E8Assets.Check(!string.IsNullOrEmpty(id) && id.Length <= 64, "INVALID_ID_LENGTH " + label);
        E8Assets.Check(!ReservedWinNames.Contains(id), "RESERVED_ID " + label + ":" + id);
        for (int i = 0; i < id.Length; i++)
        {
            char c = id[i];
            bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-';
            E8Assets.Check(ok, "INVALID_ID_CHAR " + label + ":" + id);
        }
    }

    public static void ValidatePackageEntryPath(string path)
    {
        E8StudioZipImporter.ValidateZipEntryPath(path);
        E8Assets.Check(!path.EndsWith(".meta", StringComparison.OrdinalIgnoreCase), "ZIP_META_FORBIDDEN " + path);
        string ext = Path.GetExtension(path);
        E8Assets.Check(string.Equals(ext, ".png", StringComparison.OrdinalIgnoreCase)
            || string.Equals(ext, ".json", StringComparison.OrdinalIgnoreCase)
            || (string.Equals(ext, ".wav", StringComparison.Ordinal) && path.StartsWith("sounds/", StringComparison.Ordinal)), "ZIP_UNSUPPORTED_EXTENSION " + path);
        foreach (string seg in path.Split('/'))
        {
            E8Assets.Check(!seg.EndsWith(".", StringComparison.Ordinal) && !seg.EndsWith(" ", StringComparison.Ordinal),
                "ZIP_INVALID_SEGMENT " + path);
            int dot = seg.IndexOf('.');
            string stem = dot >= 0 ? seg.Substring(0, dot) : seg;
            E8Assets.Check(!ReservedWinNames.Contains(stem), "ZIP_RESERVED_NAME " + path);
        }
    }

    public static void EnsureNoReparsePoints(string candidatePath, string rootDirFull)
    {
        string canonicalRoot = Path.GetFullPath(rootDirFull).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        string canonicalTarget = Path.GetFullPath(candidatePath).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        E8Assets.Check(
            string.Equals(canonicalTarget, canonicalRoot, StringComparison.OrdinalIgnoreCase)
            || canonicalTarget.StartsWith(canonicalRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase),
            "PATH_OUTSIDE_ROOT " + candidatePath);

        string cursor = canonicalRoot;
        string rootWalk = Path.GetPathRoot(canonicalRoot)?.TrimEnd(Path.DirectorySeparatorChar) ?? "";
        while (!string.IsNullOrEmpty(cursor) && !string.Equals(cursor, rootWalk, StringComparison.OrdinalIgnoreCase))
        {
            if (Directory.Exists(cursor) && (File.GetAttributes(cursor) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("E8: REPARSE_POINT_FORBIDDEN " + cursor);
            string parent = Path.GetDirectoryName(cursor);
            if (string.IsNullOrEmpty(parent) || string.Equals(parent, cursor, StringComparison.OrdinalIgnoreCase)) break;
            cursor = parent;
        }

        string rel = canonicalTarget.Length > canonicalRoot.Length
            ? canonicalTarget.Substring(canonicalRoot.Length + 1)
            : "";
        if (string.IsNullOrEmpty(rel)) return;
        string step = canonicalRoot;
        foreach (string seg in rel.Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar))
        {
            step = Path.Combine(step, seg);
            if ((Directory.Exists(step) || File.Exists(step)) && (File.GetAttributes(step) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("E8: REPARSE_POINT_FORBIDDEN " + step);
        }
    }

    /// <summary>Reads only the manifest, so the destination can be chosen before any file is written.</summary>
    public static LumaPackageManifestData ReadManifest(string zipPath)
    {
        E8Assets.Check(File.Exists(zipPath), "UNITY_PACKAGE_ZIP_MISSING " + zipPath);
        var entries = E8StudioZipImporter.ReadZip(File.ReadAllBytes(zipPath));
        E8Assets.Check(entries.TryGetValue("unity-package.json", out byte[] json), "MISSING_UNITY_PACKAGE_JSON");
        var manifest = ParsePackageManifest(Encoding.UTF8.GetString(json));
        if (!string.IsNullOrEmpty(manifest.packageId)) ValidateSafeIdentifier(manifest.packageId, "package");
        return manifest;
    }

    public static LumaImportReceipt ImportUnityPackageZip(string zipPath, string destDir)
    {
        E8Assets.Check(File.Exists(zipPath), "UNITY_PACKAGE_ZIP_MISSING " + zipPath);
        byte[] zipBytes = File.ReadAllBytes(zipPath);
        var entries = E8StudioZipImporter.ReadZip(zipBytes);
        var seenEntryCases = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (string entryKey in entries.Keys)
        {
            ValidatePackageEntryPath(entryKey);
            E8Assets.Check(seenEntryCases.Add(entryKey), "DUPLICATE_CASE_PATH " + entryKey);
        }
        E8Assets.Check(entries.TryGetValue("unity-package.json", out byte[] manifestBytes), "MISSING_UNITY_PACKAGE_JSON");

        var manifest = ParsePackageManifest(Encoding.UTF8.GetString(manifestBytes));
        E8Assets.Check(manifest.fileHashes.Count > 0, "EMPTY_FILE_HASHES");
        // Windows treats X-DRAFT and X-draft as one folder.
        bool draftFolder = destDir.TrimEnd('/', '\\').EndsWith("-draft", StringComparison.OrdinalIgnoreCase);
        E8Assets.Check(!manifest.draft || draftFolder, "DRAFT_NEEDS_DRAFT_FOLDER " + destDir);
        E8Assets.Check(manifest.draft || !draftFolder || string.IsNullOrEmpty(manifest.packageId), "APPROVED_IN_DRAFT_FOLDER " + destDir);

        var seenHashCases = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var kv in manifest.fileHashes)
        {
            ValidatePackageEntryPath(kv.Key);
            E8Assets.Check(seenHashCases.Add(kv.Key), "DUPLICATE_CASE_HASH " + kv.Key);
            E8Assets.Check(entries.TryGetValue(kv.Key, out byte[] payload), "MISSING_ASSET " + kv.Key);
            E8Assets.Check(string.Equals(E8StudioZipImporter.Sha256Hex(payload), kv.Value, StringComparison.Ordinal),
                "MANIFEST_HASH_MISMATCH " + kv.Key);
        }

        foreach (string entryKey in entries.Keys)
        {
            E8Assets.Check(entryKey == "unity-package.json" || manifest.fileHashes.ContainsKey(entryKey),
                "UNLISTED_ZIP_ENTRY " + entryKey);
        }

        void RequireRef(string refPath)
        {
            if (string.IsNullOrEmpty(refPath)) return;
            ValidatePackageEntryPath(refPath);
            E8Assets.Check(manifest.fileHashes.ContainsKey(refPath), "UNHASHED_MANIFEST_REF " + refPath);
        }
        RequireRef(manifest.map);
        var seenCharIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var seenClipKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var ch in manifest.characters)
        {
            ValidateSafeIdentifier(ch.id, "character.id");
            E8Assets.Check(seenCharIds.Add(ch.id), "DUPLICATE_CHARACTER_ID " + ch.id);
            RequireRef(ch.sheet); RequireRef(ch.normalMap); RequireRef(ch.tintSheet);
            if (ch.night) RequireRef(LumaPackageManifestData.NightPath(ch.sheet));
            foreach (var clip in ch.clips)
            {
                ValidateSafeIdentifier(clip.name, "clip.name");
                E8Assets.Check(seenClipKeys.Add(ch.id + "_" + clip.name), "DUPLICATE_CLIP_NAME " + ch.id + "_" + clip.name);
            }
        }
        var seenPropIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in manifest.props)
        {
            ValidateSafeIdentifier(p.id, "prop.id");
            E8Assets.Check(seenPropIds.Add(p.id), "DUPLICATE_PROP_ID " + p.id);
            foreach (var st in p.states) ValidateSafeIdentifier(st.name, "prop.state");
            RequireRef(p.sheet); RequireRef(p.normalMap);
            if (p.hasYSortSplit) { RequireRef(p.trunkSheet); RequireRef(p.trunkNormalMap); RequireRef(p.canopySheet); RequireRef(p.canopyNormalMap); RequireRef(p.shadowSheet); }
        }
        ValidateActors(manifest);
        ValidateInterface(manifest);
        ValidateCues(manifest, entries);
        var seenStructIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var st in manifest.structures)
        {
            ValidateSafeIdentifier(st.id, "structure.id");
            E8Assets.Check(seenStructIds.Add(st.id), "DUPLICATE_STRUCTURE_ID " + st.id);
            RequireRef(st.image); RequireRef(st.normalMap);
        }
        // T16D: every backdrop frame and, with night, every night copy the builders will load.
        foreach (var b in manifest.backdrop) foreach (string f in b.frames) { RequireRef(f); if (manifest.night) RequireRef(LumaPackageManifestData.NightPath(f)); }
        if (manifest.night)
        {
            foreach (var p in manifest.props) if (!p.unlit) RequireRef(LumaPackageManifestData.NightPath(p.sheet));
            foreach (string key in manifest.fileHashes.Keys)
                if (key.StartsWith("tilesets/", StringComparison.Ordinal) && key.EndsWith(".png", StringComparison.Ordinal) && !key.EndsWith("_night.png", StringComparison.Ordinal))
                    RequireRef(LumaPackageManifestData.NightPath(key));
        }

        string destFull = Path.GetFullPath(destDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        EnsureNoReparsePoints(destFull, destFull);
        E8Assets.Check(!File.Exists(destFull), "DEST_IS_FILE " + destFull);

        var archiveFiles = new HashSet<string>(entries.Keys, StringComparer.OrdinalIgnoreCase);
        var pendingTargets = new List<(string rel, string full, byte[] data)>(entries.Count);
        foreach (var kv in entries)
        {
            string full = Path.GetFullPath(Path.Combine(destFull, kv.Key.Replace('/', Path.DirectorySeparatorChar)));
            EnsureNoReparsePoints(full, destFull);
            pendingTargets.Add((kv.Key, full, kv.Value));
        }

        // Preflight file/directory conflicts inside archive and against destination before writing anything.
        foreach (var item in pendingTargets)
        {
            int slashIdx = item.rel.IndexOf('/');
            while (slashIdx > 0)
            {
                string prefix = item.rel.Substring(0, slashIdx);
                E8Assets.Check(!archiveFiles.Contains(prefix), "ARCHIVE_FILE_DIR_CONFLICT " + item.rel);
                slashIdx = item.rel.IndexOf('/', slashIdx + 1);
            }
            E8Assets.Check(!Directory.Exists(item.full), "DEST_FILE_IS_DIR " + item.rel);
            string parentDir = Path.GetDirectoryName(item.full)?.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            if (!string.IsNullOrEmpty(parentDir) && parentDir.Length > destFull.Length)
            {
                string step = destFull;
                string relParents = parentDir.Substring(destFull.Length + 1);
                foreach (string seg in relParents.Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar))
                {
                    step = Path.Combine(step, seg);
                    E8Assets.Check(!File.Exists(step), "DEST_DIR_IS_FILE " + item.rel);
                }
            }
        }

        Directory.CreateDirectory(destFull);
        var receipt = new LumaImportReceipt { PackageRoot = destFull, Manifest = manifest };
        foreach (var item in pendingTargets)
        {
            receipt.TotalFiles++;
            if (WriteIfChanged(item.full, item.data))
            {
                receipt.WrittenFiles++;
                receipt.WrittenPaths.Add(item.rel);
            }
            else
            {
                receipt.SkippedFiles++;
            }
        }
        return receipt;
    }

    /// <summary>actorActions in src/studio/types.ts.</summary>
    static readonly HashSet<string> ActorActions = new HashSet<string>(StringComparer.Ordinal) { "idle", "walk", "talk", "move", "react", "defeat" };

    static bool FramesExist(LumaClipData clip, List<LumaFrameData> sheet) =>
        clip != null && clip.frames.Count > 0 && clip.frames.TrueForAll(f => sheet.Exists(s => s.name == f.name));

    /// <summary>Every name the actor builder looks up must exist, so a bad package stops before any file is written.</summary>
    static void ValidateActors(LumaPackageManifestData manifest)
    {
        foreach (var ch in manifest.characters)
        {
            var frames = new HashSet<string>(StringComparer.Ordinal);
            foreach (var f in ch.frames) frames.Add(f.name);
            foreach (var p in ch.points) E8Assets.Check(frames.Contains(p.frame) && p.name != "", "INVALID_ACTOR_POINT " + ch.id + ":" + p.frame);
            foreach (var b in ch.boxes)
                E8Assets.Check(frames.Contains(b.frame) && (b.kind == "hurt" || b.kind == "hit") && b.rect.width > 0 && b.rect.height > 0, "INVALID_ACTOR_BOX " + ch.id + ":" + b.frame);
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var a in ch.actions)
            {
                var clip = ch.clips.Find(c => c.name == a.clip);
                E8Assets.Check(ActorActions.Contains(a.action) && seen.Add(a.action) && FramesExist(clip, ch.frames) && a.travelPx >= 0, "INVALID_ACTOR_ACTION " + ch.id + ":" + a.action);
                long sum = 0;
                foreach (int px in a.stepPx ?? Array.Empty<int>()) { E8Assets.Check(px >= 0, "INVALID_ACTOR_STEPS " + ch.id + ":" + a.action); sum += px; }
                E8Assets.Check(a.stepPx == null || (a.stepPx.Length == clip.frames.Count && sum == a.travelPx), "INVALID_ACTOR_STEPS " + ch.id + ":" + a.action);
            }
        }
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var i in manifest.instances)
        {
            if (i.kind != "actor") continue;
            var ch = manifest.characters.Find(c => c.id == i.refId);
            E8Assets.Check(ch != null && ch.sheet != "" && i.id != "" && ids.Add(i.id) && (i.role == "npc" || i.role == "creature") && i.range >= 0 && ch.actions.Exists(a => a.action == i.action), "INVALID_ACTOR " + i.id);
            foreach (var held in i.accessories)
            {
                var prop = manifest.props.Find(p => p.id == held.refId);
                E8Assets.Check(prop != null && prop.sheet != "" && (held.state == "" ? prop.frames.Count > 0 : FramesExist(prop.states.Find(s => s.name == held.state), prop.frames)) && ch.points.Exists(p => p.name == held.point), "INVALID_ACTOR_ACCESSORY " + i.id + ":" + held.refId);
            }
        }
    }

    /// <summary>Same rules as Studio's validation, so the builders and the runtime never meet a frame without a middle or a letter without a picture.</summary>
    static void ValidateInterface(LumaPackageManifestData manifest)
    {
        foreach (var p in manifest.props)
        {
            E8Assets.Check(!p.hasSlice || (p.sliceLeft >= 0 && p.sliceRight >= 0 && p.sliceTop >= 0 && p.sliceBottom >= 0
                && p.sliceLeft + p.sliceRight < p.w && p.sliceTop + p.sliceBottom < p.h && p.frames.Count > 0), "INVALID_SLICE " + p.id);
            E8Assets.Check(p.icon == "" || (p.frames.Count > 0 && manifest.props.Exists(i => i.id == p.icon && i.frames.Count > 0)), "INVALID_ITEM_ICON " + p.id);
            if (p.font == null) continue;
            E8Assets.Check(p.font.lineHeight > 0 && p.font.baseline >= 0 && p.font.baseline < p.h && p.font.glyphs.Count > 0, "INVALID_FONT " + p.id);
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var g in p.font.glyphs)
                E8Assets.Check(g.character != "" && seen.Add(g.character) && g.advance >= 0 && p.frames.Exists(f => f.name == g.frame), "INVALID_FONT_GLYPH " + p.id + ":" + g.frame);
        }
    }

    static string OptStr(Dictionary<string, object> d, string k, string fallback = "") =>
        d != null && d.TryGetValue(k, out object v) && v is string s ? s : fallback;
    static int OptInt(Dictionary<string, object> d, string k, int fallback = 0) =>
        d != null && d.TryGetValue(k, out object v) && (v is long || v is int) ? Convert.ToInt32(v, CultureInfo.InvariantCulture) : fallback;
    static float OptFloat(Dictionary<string, object> d, string k, float fallback = 0f) =>
        d != null && d.TryGetValue(k, out object v) && v != null ? Convert.ToSingle(v, CultureInfo.InvariantCulture) : fallback;
    static double OptDouble(Dictionary<string, object> d, string k) =>
        d != null && d.TryGetValue(k, out object v) && v != null ? Convert.ToDouble(v, CultureInfo.InvariantCulture) : 0;
    static bool OptBool(Dictionary<string, object> d, string k, bool fallback = false) =>
        d != null && d.TryGetValue(k, out object v) && v is bool b ? b : fallback;
    static Vector2Int ReadPt(Dictionary<string, object> d) =>
        d == null ? Vector2Int.zero : new Vector2Int(OptInt(d, "x"), OptInt(d, "y"));
    static RectInt ReadRect(Dictionary<string, object> d) =>
        d == null ? new RectInt() : new RectInt(OptInt(d, "x"), OptInt(d, "y"), OptInt(d, "w"), OptInt(d, "h"));

    static IEnumerable<Dictionary<string, object>> Objects(Dictionary<string, object> d, string k)
    {
        foreach (object raw in Json.Arr(d, k) ?? new List<object>()) if (raw is Dictionary<string, object> o) yield return o;
    }

    static List<LumaFrameData> ReadFrames(List<object> rawList)
    {
        var list = new List<LumaFrameData>();
        if (rawList == null) return list;
        foreach (object rf in rawList)
        {
            var f = rf as Dictionary<string, object>;
            if (f == null) continue;
            var frame = new LumaFrameData
            {
                index = OptInt(f, "index"),
                name = OptStr(f, "name"),
                x = OptInt(f, "x"),
                y = OptInt(f, "y"),
                w = OptInt(f, "w"),
                h = OptInt(f, "h"),
                durationMs = Math.Max(1, OptInt(f, "durationMs", 100)),
            };
            var hb = Json.Obj(f, "hitbox");
            if (hb != null) { frame.hasHitbox = true; frame.hitbox = ReadRect(hb); }
            var evs = Json.Arr(f, "events");
            if (evs != null) foreach (object ev in evs) if (ev is string es) frame.events.Add(es);
            list.Add(frame);
        }
        return list;
    }

    static List<LumaClipData> ReadClips(List<object> rawList)
    {
        var list = new List<LumaClipData>();
        if (rawList == null) return list;
        foreach (object raw in rawList)
        {
            var c = raw as Dictionary<string, object>;
            if (c == null) continue;
            var clip = new LumaClipData
            {
                name = OptStr(c, "name"),
                direction = OptStr(c, "direction", "forward"),
                trigger = OptStr(c,"trigger"), next = OptStr(c,"next"),
                interaction = ReadRect(Json.Obj(c,"interaction")),
                hasCollision = c.ContainsKey("collision"), collision = ReadRect(Json.Obj(c,"collision")),
                loop = OptBool(c, "loop", true),
            };
            clip.frames = ReadFrames(Json.Arr(c, "frames"));
            list.Add(clip);
        }
        return list;
    }

    /// <summary>Every sound is the plain mono 16-bit WAV Studio writes, and every row points at something in this package.</summary>
    static void ValidateCues(LumaPackageManifestData manifest, Dictionary<string, byte[]> entries)
    {
        const int rate = 44100;
        var sounds = new Dictionary<string, LumaSoundData>(StringComparer.OrdinalIgnoreCase);
        foreach (var s in manifest.sounds)
        {
            ValidateSafeIdentifier(s.id, "sound.id");
            E8Assets.Check(!sounds.ContainsKey(s.id), "DUPLICATE_SOUND_ID " + s.id);
            sounds.Add(s.id, s);
            E8Assets.Check(s.file == "sounds/" + s.id + ".wav" && manifest.fileHashes.ContainsKey(s.file), "INVALID_SOUND_FILE " + s.id);
            byte[] wav = entries[s.file];
            bool plain = wav.Length > 44 && wav.Length <= 44 + rate * 30 * 2 && Encoding.ASCII.GetString(wav, 0, 4) == "RIFF" && Encoding.ASCII.GetString(wav, 8, 8) == "WAVEfmt "
                && Encoding.ASCII.GetString(wav, 36, 4) == "data" && BitConverter.ToInt32(wav, 16) == 16 && BitConverter.ToInt16(wav, 20) == 1 && BitConverter.ToInt16(wav, 22) == 1
                && BitConverter.ToInt32(wav, 24) == rate && BitConverter.ToInt32(wav, 4) == wav.Length - 8 && BitConverter.ToInt32(wav, 28) == rate * 2 && BitConverter.ToInt16(wav, 32) == 2 && BitConverter.ToInt16(wav, 34) == 16 && BitConverter.ToInt32(wav, 40) == wav.Length - 44 && wav.Length % 2 == 0;
            E8Assets.Check(plain && Math.Abs(s.seconds - (wav.Length - 44) / 2 / (double)rate) < 1e-6, "INVALID_SOUND " + s.id);
        }
        var rows = new HashSet<string>(StringComparer.Ordinal);
        foreach (var c in manifest.cues)
        {
            E8Assets.Check(c.eventName != "" && rows.Add(c.eventName + "\n" + c.surface + "\n" + c.asset), "DUPLICATE_CUE " + c.eventName);
            E8Assets.Check(c.effect == "" || manifest.props.Exists(p => p.id == c.effect && p.states.Count > 0), "CUE_EFFECT_MISSING " + c.effect);
            E8Assets.Check(c.asset == "" || manifest.characters.Exists(x => x.id == c.asset) || manifest.props.Exists(p => p.id == c.asset), "CUE_ASSET_MISSING " + c.asset);
            E8Assets.Check((c.effect != "" || c.sounds.Count > 0) && new HashSet<string>(c.sounds).Count == c.sounds.Count, "EMPTY_OR_REPEATED_CUE " + c.eventName);
            foreach (string id in c.sounds) E8Assets.Check(sounds.TryGetValue(id, out var s) && s.id == id && (!s.loop || c.sounds.Count == 1), "CUE_SOUND_MISSING " + id);
            E8Assets.Check(c.gain >= 0 && c.gain <= 1 && c.pitch >= 0 && c.pitch <= 0.5, "INVALID_CUE " + c.eventName);
        }
    }

    public static LumaPackageManifestData ParsePackageManifest(string jsonText)
    {
        var root = Json.Parse(jsonText) as Dictionary<string, object>;
        E8Assets.Check(root != null && Json.Int(root, "version") == 1, "INVALID_UNITY_PACKAGE_VERSION");
        E8Assets.Check(Json.Str(root, "packageFormat") == "lumasprite-unity-v1", "UNSUPPORTED_UNITY_PACKAGE_FORMAT");

        var m = new LumaPackageManifestData
        {
            version = 1,
            packageFormat = "lumasprite-unity-v1",
            ppu = Math.Max(1, OptInt(root, "ppu", 32)),
            tileSize = OptInt(root, "tileSize", 16),
            map = OptStr(root, "map"),
            packageId = OptStr(root, "packageId"),
            draft = OptBool(root, "draft"),
            spawnPx = ReadPt(Json.Obj(root, "spawnPx")),
        };

        var hashes = Json.Obj(root, "fileHashes");
        if (hashes != null)
            foreach (var kv in hashes) if (kv.Value is string s) m.fileHashes[kv.Key] = s;

        var chars = Json.Arr(root, "characters");
        if (chars != null)
        {
            foreach (object raw in chars)
            {
                var c = raw as Dictionary<string, object>;
                if (c == null) continue;
                var ch = new LumaCharacterData
                {
                    id = OptStr(c, "id"),
                    name = OptStr(c, "name"),
                    w = OptInt(c, "w"),
                    h = OptInt(c, "h"),
                    pivotPx = ReadPt(Json.Obj(c, "pivotPx")),
                    sheet = OptStr(c, "sheet"),
                    normalMap = OptStr(c, "normalMap"),
                    tintSheet = OptStr(c, "tintSheet"),
                    frames = ReadFrames(Json.Arr(c, "frames")),
                    clips = ReadClips(Json.Arr(c, "clips")),
                    night = OptBool(c, "night"),
                };
                foreach (var p in Objects(c, "points"))
                    ch.points.Add(new LumaPointData { frame = OptStr(p, "frame"), name = OptStr(p, "name"), x = OptInt(p, "x"), y = OptInt(p, "y"), front = OptBool(p, "front"), contact = OptBool(p, "contact") });
                foreach (var b in Objects(c, "boxes"))
                    ch.boxes.Add(new LumaBoxData { frame = OptStr(b, "frame"), kind = OptStr(b, "kind"), rect = ReadRect(b) });
                foreach (var a in Objects(c, "actions"))
                    ch.actions.Add(new LumaActionData { action = OptStr(a, "action"), clip = OptStr(a, "clip"), travelPx = OptInt(a, "travelPx"),
                        stepPx = Json.Arr(a, "stepPx")?.ConvertAll(v => Convert.ToInt32(v, CultureInfo.InvariantCulture)).ToArray() });
                m.characters.Add(ch);
            }
        }

        var props = Json.Arr(root, "props");
        if (props != null)
        {
            foreach (object raw in props)
            {
                var p = raw as Dictionary<string, object>;
                if (p == null) continue;
                var pd = new LumaPropData
                {
                    id = OptStr(p, "id"),
                    name = OptStr(p, "name"),
                    w = OptInt(p, "w"),
                    h = OptInt(p, "h"),
                    pivotPx = ReadPt(Json.Obj(p, "pivotPx")),
                    collisionRect = ReadRect(Json.Obj(p, "collisionRect")),
                    drawClass = OptStr(p, "drawClass", "sorted"),
                    hasGlow = OptBool(p, "hasGlow"),
                    destructible = OptBool(p, "destructible"),
                    sheet = OptStr(p, "sheet"),
                    normalMap = OptStr(p, "normalMap"),
                    frames = ReadFrames(Json.Arr(p, "frames")),
                    states = ReadClips(Json.Arr(p, "states")),
                    attributes = Json.Obj(p, "attributes") ?? new Dictionary<string, object>(),
                    icon = OptStr(p, "icon"), unlit = OptBool(p, "unlit"),
                };
                var slice = Json.Obj(p, "slice");
                if (slice != null)
                {
                    pd.hasSlice = true;
                    pd.sliceLeft = OptInt(slice, "left"); pd.sliceRight = OptInt(slice, "right");
                    pd.sliceTop = OptInt(slice, "top"); pd.sliceBottom = OptInt(slice, "bottom");
                }
                var font = Json.Obj(p, "font");
                if (font != null)
                {
                    pd.font = new LumaFontData { lineHeight = OptInt(font, "lineHeight"), baseline = OptInt(font, "baseline") };
                    foreach (var g in Objects(font, "glyphs"))
                        pd.font.glyphs.Add(new LumaGlyphData { frame = OptStr(g, "frame"), character = OptStr(g, "char"), advance = OptInt(g, "advance") });
                }
                var split = Json.Obj(p, "ySortSplit");
                if (split != null)
                {
                    pd.hasYSortSplit = true;
                    pd.splitY = OptInt(split, "splitY");
                    pd.trunkSheet = OptStr(split, "trunkSheet");
                    pd.trunkNormalMap = OptStr(split, "trunkNormalMap");
                    pd.canopySheet = OptStr(split, "canopySheet");
                    pd.canopyNormalMap = OptStr(split, "canopyNormalMap");
                    pd.shadowSheet = OptStr(split, "shadowSheet");
                }
                m.props.Add(pd);
            }
        }

        var structs = Json.Arr(root, "structures");
        if (structs != null)
        {
            foreach (object raw in structs)
            {
                var s = raw as Dictionary<string, object>;
                if (s == null) continue;
                m.structures.Add(new LumaStructureData
                {
                    id = OptStr(s, "id"),
                    name = OptStr(s, "name"),
                    w = OptInt(s, "w"),
                    h = OptInt(s, "h"),
                    tileSize = OptInt(s, "tileSize", m.tileSize),
                    image = OptStr(s, "image"),
                    normalMap = OptStr(s, "normalMap"),
                    attributes = Json.Obj(s, "attributes") ?? new Dictionary<string, object>(),
                });
            }
        }

        var insts = Json.Arr(root, "instances");
        if (insts != null)
        {
            foreach (object raw in insts)
            {
                var inst = raw as Dictionary<string, object>;
                if (inst == null) continue;
                var data = new LumaInstanceData
                {
                    id = OptStr(inst, "id"),
                    kind = OptStr(inst, "kind"),
                    refId = OptStr(inst, "refId"),
                    state = OptStr(inst,"state"), front = OptBool(inst,"front"),
                    x = OptInt(inst, "x"),
                    y = OptInt(inst, "y"),
                    destructible = OptBool(inst, "destructible"),
                    lightColor = OptStr(inst, "lightColor"),
                    lightRadius = OptFloat(inst, "lightRadius"),
                    lightIntensity = OptFloat(inst, "lightIntensity"),
                    role = OptStr(inst, "role"), action = OptStr(inst, "action"), range = OptInt(inst, "range"),
                };
                foreach (var held in Objects(inst, "accessories"))
                    data.accessories.Add(new LumaHeldData { refId = OptStr(held, "refId"), point = OptStr(held, "point"), state = OptStr(held, "state") });
                if (inst.ContainsKey("link"))
                {
                    var link = Json.Obj(inst, "link");
                    (data.linkMap, data.linkTo, data.linkItem) = (OptStr(link, "map"), OptStr(link, "to"), OptStr(link, "item"));
                    E8Assets.Check(data.kind == "prop" && data.id != "" && data.linkMap != "" && data.linkTo != "", "INVALID_DOOR_LINK " + data.id);
                    ValidateSafeIdentifier(data.linkMap, "link.map");
                    E8Assets.Check(data.linkItem == "" || m.props.Exists(p => p.id == data.linkItem && p.icon != ""), "INVALID_DOOR_ITEM " + data.id + ":" + data.linkItem);
                }
                m.instances.Add(data);
            }
        }
        m.night = OptBool(root, "night");
        m.time = OptStr(root, "time");
        m.hasCues = Json.Arr(root, "cues") != null;
        E8Assets.Check(m.hasCues == (Json.Arr(root, "sounds") != null), "CUES_WITHOUT_SOUNDS");
        foreach (var s in Objects(root, "sounds"))
            m.sounds.Add(new LumaSoundData { id = OptStr(s, "id"), name = OptStr(s, "name"), file = OptStr(s, "file"), seconds = OptDouble(s, "seconds"), loop = OptBool(s, "loop") });
        foreach (var c in Objects(root, "cues"))
        {
            var cue = new LumaCueData { eventName = OptStr(c, "event"), surface = OptStr(c, "surface"), asset = OptStr(c, "asset"), effect = OptStr(c, "effect"), gain = OptDouble(c, "gain"), pitch = OptDouble(c, "pitch") };
            foreach (object take in Json.Arr(c, "sounds") ?? new List<object>()) cue.sounds.Add(take as string ?? "");
            m.cues.Add(cue);
        }
        var layers = Json.Arr(root, "backdrop");
        if (layers != null)
        {
            foreach (object raw in layers)
            {
                var l = raw as Dictionary<string, object>;
                if (l == null) continue;
                var layer = new LumaBackdropData
                {
                    id = OptStr(l, "id"), only = OptStr(l, "only"), weather = OptStr(l, "weather"),
                    w = OptInt(l, "w"), h = OptInt(l, "h"), y = OptInt(l, "y"),
                    factor = OptDouble(l, "factor"), drift = OptDouble(l, "drift"), front = OptBool(l, "front"),
                };
                ValidateSafeIdentifier(layer.id, "backdrop.id");
                foreach (object f in Json.Arr(l, "frames") ?? new List<object>()) if (f is string s) layer.frames.Add(s);
                foreach (object f in Json.Arr(l, "frameMs") ?? new List<object>()) layer.frameMs.Add(Convert.ToInt32(f, CultureInfo.InvariantCulture));
                E8Assets.Check(layer.frames.Count > 0 && layer.frames.Count == layer.frameMs.Count && layer.w > 0 && layer.h > 0, "INVALID_BACKDROP");
                m.backdrop.Add(layer);
            }
        }
        return m;
    }

    public static LumaMapTilesetData ParseTilesetJson(string jsonText)
    {
        var root = Json.Parse(jsonText) as Dictionary<string, object>;
        E8Assets.Check(root != null && Json.Int(root, "version") == 1 && OptStr(root, "kind") == "pxl-tileset", "INVALID_TILESET_JSON");
        return ReadTileset(root, 16);
    }

    static int Floor(Dictionary<string, object> tile, int edge, int size)
    {
        var floor = Json.Arr(tile, "floor");
        return floor == null ? size : Convert.ToInt32(floor[edge], CultureInfo.InvariantCulture);
    }

    static List<(int tileId, double weight)> Variants(Dictionary<string, object> tile)
    {
        var list = new List<(int, double)>();
        foreach (object raw in Json.Arr(tile, "variants") ?? new List<object>())
            if (raw is Dictionary<string, object> v) list.Add((OptInt(v, "tileId"), Convert.ToDouble(v["weight"], CultureInfo.InvariantCulture)));
        return list;
    }

    /// <summary>Same choice as pickWeightedVariant in src/studio/terrain.ts, so Unity shows the cell Studio shows.</summary>
    public static int PickVariant(LumaMapTileData tile, int seed, int x, int y, string layerId)
    {
        if (tile.variants.Count == 0) return tile.id;
        unchecked
        {
            int salt = (int)0x811c9dc5;
            foreach (char c in layerId) salt = (salt ^ c) * 0x01000193;
            int h = (seed ^ salt) * (int)0x9e3779b1 ^ x * (int)0x85ebca77 ^ y * (int)0xc2b2ae3d;
            h = (h ^ (int)((uint)h >> 16)) * (int)0x85ebca6b;
            h = (h ^ (int)((uint)h >> 13)) * (int)0xc2b2ae35;
            double total = 0, sum = 0, roll = (uint)(h ^ (int)((uint)h >> 16)) / 4294967296.0;
            foreach (var v in tile.variants) total += v.weight;
            foreach (var v in tile.variants)
            {
                sum += v.weight;
                if (roll < sum / total) return v.tileId;
            }
            return tile.variants[tile.variants.Count - 1].tileId;
        }
    }

    static LumaMapTilesetData ReadTileset(Dictionary<string, object> t, int defaultSize)
    {
        var ts = new LumaMapTilesetData
        {
            id = OptStr(t, "id"),
            name = OptStr(t, "name"),
            image = OptStr(t, "image"),
            tileSize = OptInt(t, "tileSize", defaultSize),
            frameDurationMs = OptInt(t, "frameDurationMs", 200),
        };
        var animIds = Json.Arr(t, "animationFrameIds");
        if (animIds != null) foreach (object aid in animIds) if (aid is string s) ts.animationFrameIds.Add(s);
        var frameImgs = Json.Obj(t, "frameImages");
        if (frameImgs != null) foreach (var kv in frameImgs) if (kv.Value is string s) ts.frameImages[kv.Key] = s;
        var tiles = Json.Arr(t, "tiles");
        if (tiles != null)
        {
            foreach (object rTile in tiles)
            {
                var td = rTile as Dictionary<string, object>;
                if (td == null) continue;
                var rect = Json.Obj(td, "rect");
                bool hasMask = td.TryGetValue("mask", out object mo) && (mo is long || mo is int);
                ts.tiles.Add(new LumaMapTileData
                {
                    id = OptInt(td, "id"),
                    x = OptInt(rect, "x"),
                    y = OptInt(rect, "y"),
                    hasMask = hasMask,
                    mask = hasMask ? Convert.ToInt32(mo, CultureInfo.InvariantCulture) : 0,
                    collision = OptStr(td, "collision", "empty"),
                    drawClass = OptStr(td, "drawClass"),
                    attributes = Json.Obj(td, "attributes"),
                    floorLeft = Floor(td, 0, ts.tileSize),
                    floorRight = Floor(td, 1, ts.tileSize),
                    variants = Variants(td),
                });
            }
        }
        return ts;
    }

    public static LumaMapData ParseMapJson(string jsonText)
    {
        var root = Json.Parse(jsonText) as Dictionary<string, object>;
        E8Assets.Check(root != null && Json.Int(root, "version") == 1 && OptStr(root, "kind") == "pxl-map", "INVALID_MAP_JSON");
        var map = new LumaMapData
        {
            id = OptStr(root, "id"),
            name = OptStr(root, "name"),
            width = OptInt(root, "width"),
            height = OptInt(root, "height"),
            tileSize = OptInt(root, "tileSize", 16),
            chunkSize = OptInt(root, "chunkSize", 32),
        };
        var tsList = Json.Arr(root, "tilesets");
        if (tsList != null)
        {
            foreach (object rTs in tsList)
            {
                if (rTs is Dictionary<string, object> t) map.tilesets.Add(ReadTileset(t, map.tileSize));
            }
        }
        var layers = Json.Arr(root, "layers");
        if (layers != null)
        {
            foreach (object rLayer in layers)
            {
                var l = rLayer as Dictionary<string, object>;
                if (l == null) continue;
                var layer = new LumaMapLayerData
                {
                    id = OptStr(l, "id"),
                    name = OptStr(l, "name"),
                    tilesetId = OptStr(l, "tilesetId"),
                    drawClass = OptStr(l, "drawClass", "floor"),
                    mode = OptStr(l, "mode", "autotile"),
                    visible = OptBool(l, "visible", true),
                    // Studio leaves the field out when the layer blocks, which is the default.
                    collision = OptBool(l, "collision", true),
                    opacity = OptInt(l, "opacity", 255),
                    seed = OptInt(l, "seed"),
                };
                var chunks = Json.Arr(l, "chunks");
                if (chunks != null)
                {
                    foreach (object rc in chunks)
                    {
                        var c = rc as Dictionary<string, object>;
                        if (c == null) continue;
                        var arr = Json.Arr(c, "tiles");
                        var tileInts = new int[arr?.Count ?? 0];
                        for (int i = 0; i < tileInts.Length; i++)
                            tileInts[i] = Convert.ToInt32(arr[i], CultureInfo.InvariantCulture);
                        layer.chunks.Add(new LumaMapChunkData
                        {
                            x = OptInt(c, "x"),
                            y = OptInt(c, "y"),
                            width = OptInt(c, "width", 32),
                            height = OptInt(c, "height", 32),
                            tiles = tileInts,
                        });
                    }
                }
                map.layers.Add(layer);
            }
        }
        return map;
    }
}
