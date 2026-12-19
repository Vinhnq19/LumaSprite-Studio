using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.U2D.Sprites;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

public static class LumaSpriteUnityImporter
{
    public const string DefaultAssetRoot = "Assets/Resources/LumaCourtyard";
    public const string CollectionAssetRoot = "Assets/Resources/LumaSprite";

    static string NormalizeAssetRoot(string assetRoot)
    {
        string normalizedRoot = (assetRoot ?? "").Trim().Replace('\\', '/').TrimEnd('/');
        E8Assets.Check(
            normalizedRoot == "Assets" || normalizedRoot.StartsWith("Assets/", StringComparison.Ordinal),
            "ASSET_ROOT_OUTSIDE_ASSETS " + assetRoot);
        E8Assets.Check(!normalizedRoot.Contains("..") && !normalizedRoot.Contains(":"),
            "ASSET_ROOT_TRAVERSAL " + assetRoot);
        return normalizedRoot;
    }

    static string ResolvePhysicalAssetDir(string normalizedAssetPath)
    {
        string canonicalAssets = Path.GetFullPath(Application.dataPath).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        string relFromAssets = normalizedAssetPath == "Assets" ? "" : normalizedAssetPath.Substring("Assets/".Length);
        string physicalDest = string.IsNullOrEmpty(relFromAssets)
            ? canonicalAssets
            : Path.GetFullPath(Path.Combine(canonicalAssets, relFromAssets.Replace('/', Path.DirectorySeparatorChar)));
        LumaSpritePackage.EnsureNoReparsePoints(physicalDest, canonicalAssets);
        return physicalDest;
    }

    public static string ResolveResourcesPrefix(string assetRoot)
    {
        string normalized = NormalizeAssetRoot(assetRoot);
        const string prefixBase = "Assets/Resources/";
        E8Assets.Check(normalized.StartsWith(prefixBase, StringComparison.Ordinal) && normalized.Length > prefixBase.Length,
            "DESTINATION_NOT_IN_RESOURCES " + assetRoot);
        return normalized.Substring(prefixBase.Length);
    }

    /// <summary>Without <paramref name="assetRoot"/>, each Studio collection gets its own folder and a draft never shares the approved one.</summary>
    public static LumaImportReceipt ImportPackage(string zipPath, string assetRoot = null)
    {
        var package = LumaSpritePackage.ReadManifest(zipPath);
        string normalizedRoot = NormalizeAssetRoot(!string.IsNullOrEmpty(assetRoot) ? assetRoot
            : string.IsNullOrEmpty(package.packageId) ? DefaultAssetRoot : CollectionAssetRoot + "/" + package.packageId);
        string physicalDest = ResolvePhysicalAssetDir(normalizedRoot);

        var receipt = LumaSpritePackage.ImportUnityPackageZip(zipPath, physicalDest);
        if (receipt.WrittenFiles > 0)
        {
            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        }

        bool stableNames = !string.IsNullOrEmpty(receipt.Manifest.packageId);

        // 1. Configure normal maps first so SecondarySpriteTexture links resolve cleanly.
        var normalTextures = new Dictionary<string, Texture2D>(StringComparer.Ordinal);
        foreach (string relPath in receipt.Manifest.fileHashes.Keys)
        {
            if (!relPath.EndsWith("_n.png", StringComparison.Ordinal)) continue;
            string assetPath = normalizedRoot + "/" + relPath;
            ConfigureNormalMap(assetPath);
            normalTextures[relPath] = AssetDatabase.LoadAssetAtPath<Texture2D>(assetPath);
        }

        // 2. Configure characters (main sheet, optional tint sheet, AnimationClips + AnimationEvents).
        foreach (var ch in receipt.Manifest.characters)
        {
            normalTextures.TryGetValue(ch.normalMap, out Texture2D normalTex);
            var uniqueFrames = ch.frames.Count > 0 ? ch.frames : UniqueClipFrames(ch.clips);
            Vector2 normPivot = new Vector2(
                ch.w > 0 ? ch.pivotPx.x / (float)ch.w : 0.5f,
                ch.h > 0 ? 1f - ch.pivotPx.y / (float)ch.h : 0.5f);

            string sheetAssetPath = normalizedRoot + "/" + ch.sheet;
            ConfigureSpriteSheet(sheetAssetPath, receipt.Manifest.ppu, normPivot, uniqueFrames, normalTex, stableNames: stableNames);

            if (ch.night)
                ConfigureSpriteSheet(normalizedRoot + "/" + LumaPackageManifestData.NightPath(ch.sheet), receipt.Manifest.ppu, normPivot, uniqueFrames, normalTex, stableNames: stableNames);

            if (!string.IsNullOrEmpty(ch.tintSheet))
            {
                string tintAssetPath = normalizedRoot + "/" + ch.tintSheet;
                ConfigureSpriteSheet(tintAssetPath, receipt.Manifest.ppu, normPivot, uniqueFrames, normalTex, stableNames: stableNames);
            }

            CreateAnimationClips(ch, sheetAssetPath, normalizedRoot + "/Clips");
        }

        // 3. Configure props (sheets + round-tree trunk/canopy/shadow splits).
        foreach (var prop in receipt.Manifest.props)
        {
            Vector2 normPivot = new Vector2(
                prop.w > 0 ? prop.pivotPx.x / (float)prop.w : 0.5f,
                prop.h > 0 ? 1f - prop.pivotPx.y / (float)prop.h : 0.5f);
            var stateFrames = prop.frames.Count > 0 ? prop.frames : UniqueClipFrames(prop.states);
            normalTextures.TryGetValue(prop.normalMap, out Texture2D propNormal);
            // Unity's own border order: left, bottom, right, top.
            Vector4? border = prop.hasSlice ? new Vector4(prop.sliceLeft, prop.sliceBottom, prop.sliceRight, prop.sliceTop) : (Vector4?)null;
            ConfigureSpriteSheet(normalizedRoot + "/" + prop.sheet, receipt.Manifest.ppu, normPivot, stateFrames, propNormal, stableNames: stableNames, border: border);
            if (receipt.Manifest.night && !prop.unlit)
                ConfigureSpriteSheet(normalizedRoot + "/" + LumaPackageManifestData.NightPath(prop.sheet), receipt.Manifest.ppu, normPivot, stateFrames, propNormal, stableNames: stableNames, border: border);

            if (prop.hasYSortSplit)
            {
                var trunkFrames = stateFrames.Select(f => new LumaFrameData { index = f.index, name = prop.id + "_trunk_" + f.name.Substring(prop.id.Length + 1), x = f.x, y = f.y, w = f.w, h = f.h, durationMs = f.durationMs }).ToList();
                var canopyFrames = stateFrames.Select(f => new LumaFrameData { index = f.index, name = prop.id + "_canopy_" + f.name.Substring(prop.id.Length + 1), x = f.x, y = f.y, w = f.w, h = f.h, durationMs = f.durationMs }).ToList();
                var shadowFrames = stateFrames.Select(f => new LumaFrameData { index = f.index, name = prop.id + "_shadow_" + f.name.Substring(prop.id.Length + 1), x = f.x, y = f.y, w = f.w, h = f.h, durationMs = f.durationMs }).ToList();

                normalTextures.TryGetValue(prop.trunkNormalMap, out Texture2D trunkN);
                normalTextures.TryGetValue(prop.canopyNormalMap, out Texture2D canopyN);
                ConfigureSpriteSheet(normalizedRoot + "/" + prop.trunkSheet, receipt.Manifest.ppu, normPivot, trunkFrames, trunkN, stableNames: stableNames);
                ConfigureSpriteSheet(normalizedRoot + "/" + prop.canopySheet, receipt.Manifest.ppu, normPivot, canopyFrames, canopyN, stableNames: stableNames);
                ConfigureSpriteSheet(normalizedRoot + "/" + prop.shadowSheet, receipt.Manifest.ppu, normPivot, shadowFrames, null, stableNames: stableNames);
            }
        }

        // 4. Configure baked structures (Single sprite + _NormalMap).
        foreach (var st in receipt.Manifest.structures)
        {
            normalTextures.TryGetValue(st.normalMap, out Texture2D structNormal);
            string assetPath = normalizedRoot + "/" + st.image;
            var importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
            if (importer == null) continue;
            int pxW = st.w * st.tileSize;
            int pxH = st.h * st.tileSize;
            var singleRect = new LumaFrameData { index = 0, name = st.id, x = 0, y = 0, w = pxW, h = pxH, durationMs = 100 };
            ConfigureSpriteSheet(assetPath, receipt.Manifest.ppu, new Vector2(0.5f, 0f), new List<LumaFrameData> { singleRect }, structNormal, SpriteImportMode.Single);
        }

        // 5. Studio collections get Tile assets and a Tilemap prefab. The built-in slices draw their tilesets themselves.
        if (stableNames)
        {
            LumaTilemapBuilder.Build(receipt.Manifest, normalizedRoot, physicalDest);
            LumaCueBuilder.Build(receipt.Manifest, normalizedRoot);
        }

        // 6. Configure tileset textures (point, uncompressed, readable; parallax uses Repeat wrap).
        foreach (string relPath in receipt.Manifest.fileHashes.Keys)
        {
            if (!relPath.StartsWith("tilesets/", StringComparison.Ordinal) || !relPath.EndsWith(".png", StringComparison.Ordinal))
                continue;
            // Studio collections: LumaTilemapBuilder slices every tileset image, animation frame and night copy itself.
            if (stableNames) continue;
            var wrap = relPath.IndexOf("parallax", StringComparison.OrdinalIgnoreCase) >= 0
                ? TextureWrapMode.Repeat
                : TextureWrapMode.Clamp;
            ConfigureReadablePointTexture(normalizedRoot + "/" + relPath, wrap);
        }

        return receipt;
    }

    static List<LumaFrameData> UniqueClipFrames(IEnumerable<LumaClipData> clips)
    {
        var seen = new Dictionary<string, LumaFrameData>(StringComparer.Ordinal);
        foreach (var clip in clips)
        {
            foreach (var f in clip.frames)
            {
                if (!seen.ContainsKey(f.name)) seen[f.name] = f;
            }
        }
        return seen.Values.ToList();
    }

    static void ConfigureReadablePointTexture(string assetPath, TextureWrapMode wrapMode = TextureWrapMode.Clamp)
    {
        var importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
        if (importer == null) return;
        bool changed = importer.textureType != TextureImporterType.Default
            || importer.filterMode != FilterMode.Point
            || importer.wrapMode != wrapMode
            || importer.mipmapEnabled
            || importer.textureCompression != TextureImporterCompression.Uncompressed
            || importer.npotScale != TextureImporterNPOTScale.None
            || !importer.isReadable
            || !importer.sRGBTexture;
        if (!changed) return;
        importer.textureType = TextureImporterType.Default;
        importer.alphaSource = TextureImporterAlphaSource.FromInput;
        importer.alphaIsTransparency = true;
        importer.npotScale = TextureImporterNPOTScale.None;
        importer.textureCompression = TextureImporterCompression.Uncompressed;
        importer.mipmapEnabled = false;
        importer.filterMode = FilterMode.Point;
        importer.wrapMode = wrapMode;
        importer.isReadable = true;
        importer.sRGBTexture = true;
        importer.SaveAndReimport();
    }

    static void ConfigureNormalMap(string assetPath)
    {
        var importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
        if (importer == null) return;
        bool changed = importer.textureType != TextureImporterType.NormalMap
            || importer.filterMode != FilterMode.Point
            || importer.mipmapEnabled
            || importer.textureCompression != TextureImporterCompression.Uncompressed
            || importer.npotScale != TextureImporterNPOTScale.None
            || importer.sRGBTexture
            || !importer.isReadable;
        if (!changed) return;
        importer.textureType = TextureImporterType.NormalMap;
        importer.convertToNormalmap = false;
        importer.npotScale = TextureImporterNPOTScale.None;
        importer.textureCompression = TextureImporterCompression.Uncompressed;
        importer.mipmapEnabled = false;
        importer.filterMode = FilterMode.Point;
        importer.wrapMode = TextureWrapMode.Clamp;
        importer.isReadable = true;
        importer.sRGBTexture = false;
        importer.SaveAndReimport();
    }

    public static void ConfigureSpriteSheet(
        string assetPath,
        int ppu,
        Vector2 pivot,
        IReadOnlyList<LumaFrameData> frames,
        Texture2D normalMap,
        SpriteImportMode importMode = SpriteImportMode.Multiple,
        bool stableNames = false,
        Vector4? border = null)
    {
        var importer = AssetImporter.GetAtPath(assetPath) as TextureImporter;
        if (importer == null) return;

        bool baseDirty = importer.textureType != TextureImporterType.Sprite
            || importer.spriteImportMode != importMode
            || !Mathf.Approximately(importer.spritePixelsPerUnit, ppu)
            || importer.filterMode != FilterMode.Point
            || importer.mipmapEnabled
            || importer.textureCompression != TextureImporterCompression.Uncompressed
            || importer.npotScale != TextureImporterNPOTScale.None
            || !importer.isReadable
            || !importer.sRGBTexture;
        // Borders from Studio are marked, so they go when Studio takes them away. Borders set by hand in Unity stay.
        // The mark is an asset label: a field of its own, so userData stays the user's.
        const string mark = "LumaSlice";
        var picture = AssetDatabase.LoadMainAssetAtPath(assetPath);
        var labels = AssetDatabase.GetLabels(picture);
        bool marked = labels.Contains(mark);
        if (border.HasValue && !marked) AssetDatabase.SetLabels(picture, labels.Append(mark).ToArray());
        else if (!border.HasValue && marked) { border = Vector4.zero; AssetDatabase.SetLabels(picture, labels.Where(l => l != mark).ToArray()); }
        // A tiled SpriteRenderer or Image needs whole quads.
        var settings = new TextureImporterSettings();
        importer.ReadTextureSettings(settings);
        if (border.HasValue && settings.spriteMeshType != SpriteMeshType.FullRect)
        {
            settings.spriteMeshType = SpriteMeshType.FullRect;
            importer.SetTextureSettings(settings);
            baseDirty = true;
        }
        if (baseDirty)
        {
            importer.textureType = TextureImporterType.Sprite;
            importer.spriteImportMode = importMode;
            importer.spritePixelsPerUnit = ppu;
            importer.npotScale = TextureImporterNPOTScale.None;
            importer.textureCompression = TextureImporterCompression.Uncompressed;
            importer.mipmapEnabled = false;
            importer.filterMode = FilterMode.Point;
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.isReadable = true;
            importer.sRGBTexture = true;
            importer.SaveAndReimport();
        }

        var factories = new SpriteDataProviderFactories();
        factories.Init();
        var provider = factories.GetSpriteEditorDataProviderFromObject(importer);
        if (provider == null) return;
        provider.InitSpriteEditorDataProvider();

        var texProvider = provider.GetDataProvider<ITextureDataProvider>();
        int texW = 0, texH = 0;
        texProvider.GetTextureActualWidthAndHeight(out texW, out texH);
        if (texH <= 0) return;

        var existingRects = provider.GetSpriteRects() ?? Array.Empty<SpriteRect>();
        var usedExisting = new bool[existingRects.Length];
        var usedGuids = new HashSet<GUID>();

        var nameIdProvider = provider.GetDataProvider<ISpriteNameFileIdDataProvider>();
        var existingPairs = nameIdProvider?.GetNameFileIdPairs()?.ToList() ?? new List<SpriteNameFileIdPair>();
        var existingGuidByName = new Dictionary<string, GUID>(StringComparer.Ordinal);
        foreach (var pair in existingPairs)
        {
            if (!string.IsNullOrEmpty(pair.name) && !existingGuidByName.ContainsKey(pair.name))
                existingGuidByName[pair.name] = pair.GetFileGUID();
        }

        // Two-pass 1-to-1 matching so a moving sprite & a new sprite at its old rect never share a spriteID.
        var matchedIndices = new int[frames.Count];
        var targetRects = new Rect[frames.Count];
        for (int i = 0; i < frames.Count; i++)
        {
            var f = frames[i];
            targetRects[i] = new Rect(f.x, texH - f.y - f.h, f.w, f.h);
            matchedIndices[i] = -1;
            for (int e = 0; e < existingRects.Length; e++)
            {
                if (!usedExisting[e] && string.Equals(existingRects[e].name, f.name, StringComparison.Ordinal))
                {
                    matchedIndices[i] = e;
                    usedExisting[e] = true;
                    break;
                }
            }
        }
        // With stable names a new name is a new picture. Giving it the ID of a deleted frame would silently swap what a prefab shows.
        for (int i = 0; !stableNames && i < frames.Count; i++)
        {
            if (matchedIndices[i] >= 0) continue;
            for (int e = 0; e < existingRects.Length; e++)
            {
                if (!usedExisting[e] && RectsMatch(existingRects[e].rect, targetRects[i]))
                {
                    matchedIndices[i] = e;
                    usedExisting[e] = true;
                    break;
                }
            }
        }

        var nextRects = new SpriteRect[frames.Count];
        var nextPairs = new SpriteNameFileIdPair[frames.Count];
        bool needsProviderApply = baseDirty || existingRects.Length != frames.Count;

        for (int i = 0; i < frames.Count; i++)
        {
            var f = frames[i];
            Rect targetRect = targetRects[i];
            int mi = matchedIndices[i];
            SpriteRect matched = mi >= 0 ? existingRects[mi] : null;

            GUID spriteId = default;
            if (matched != null && !matched.spriteID.Empty() && !usedGuids.Contains(matched.spriteID))
                spriteId = matched.spriteID;
            else if (matched != null && existingGuidByName.TryGetValue(f.name, out GUID ng) && !ng.Empty() && !usedGuids.Contains(ng))
                spriteId = ng;
            else
                spriteId = GUID.Generate();
            usedGuids.Add(spriteId);

            nextRects[i] = new SpriteRect
            {
                name = f.name,
                rect = targetRect,
                alignment = SpriteAlignment.Custom,
                pivot = pivot,
                border = border ?? (matched != null ? matched.border : Vector4.zero),
                spriteID = spriteId,
            };
            GUID pairGuid = spriteId;
            if (matched != null && string.Equals(matched.name, f.name, StringComparison.Ordinal)
                && existingGuidByName.TryGetValue(f.name, out GUID pg) && !pg.Empty())
            {
                pairGuid = pg;
            }
            nextPairs[i] = new SpriteNameFileIdPair(f.name, pairGuid);

            if (matched == null || matched.name != f.name || !RectsMatch(matched.rect, targetRect)
                || (matched.pivot - pivot).sqrMagnitude > 1e-6f || matched.alignment != SpriteAlignment.Custom
                || (border.HasValue && matched.border != border.Value))
            {
                needsProviderApply = true;
            }
        }

        var secProvider = provider.GetDataProvider<ISecondaryTextureDataProvider>();
        var desiredSecondary = normalMap != null
            ? new[] { new SecondarySpriteTexture { name = "_NormalMap", texture = normalMap } }
            : Array.Empty<SecondarySpriteTexture>();
        var existingSecondary = secProvider?.textures ?? Array.Empty<SecondarySpriteTexture>();
        bool secondaryDiffers = existingSecondary.Length != desiredSecondary.Length
            || (desiredSecondary.Length == 1 && (existingSecondary[0].name != "_NormalMap" || existingSecondary[0].texture != normalMap));
        if (secondaryDiffers) needsProviderApply = true;

        if (!needsProviderApply) return;

        provider.SetSpriteRects(nextRects);
        nameIdProvider?.SetNameFileIdPairs(nextPairs);
        if (secProvider != null) secProvider.textures = desiredSecondary;
        provider.Apply();
        importer.SaveAndReimport();
    }

    static bool RectsMatch(Rect a, Rect b) =>
        Mathf.Approximately(a.x, b.x) && Mathf.Approximately(a.y, b.y)
        && Mathf.Approximately(a.width, b.width) && Mathf.Approximately(a.height, b.height);

    public static void CreateAnimationClips(LumaCharacterData ch, string sheetAssetPath, string clipsDir)
    {
        LumaSpritePackage.ValidateSafeIdentifier(ch.id, "character.id");
        string normalizedClipsDir = NormalizeAssetRoot(clipsDir);
        string physicalClipsDir = ResolvePhysicalAssetDir(normalizedClipsDir);

        var sprites = AssetDatabase.LoadAllAssetsAtPath(sheetAssetPath)
            .OfType<Sprite>()
            .ToDictionary(s => s.name, s => s, StringComparer.Ordinal);
        if (sprites.Count == 0) return;

        Directory.CreateDirectory(physicalClipsDir);
        ResolvePhysicalAssetDir(normalizedClipsDir);
        var curveBinding = EditorCurveBinding.PPtrCurve("", typeof(SpriteRenderer), "m_Sprite");
        var seenClipPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var clipData in ch.clips)
        {
            if (clipData.frames.Count == 0) continue;
            LumaSpritePackage.ValidateSafeIdentifier(clipData.name, "clip.name");
            string clipAssetPath = normalizedClipsDir + "/" + ch.id + "_" + clipData.name + ".anim";
            E8Assets.Check(seenClipPaths.Add(clipAssetPath), "DUPLICATE_CLIP_ASSET_PATH " + clipAssetPath);
            ResolvePhysicalAssetDir(clipAssetPath);
            var existing = AssetDatabase.LoadAssetAtPath<AnimationClip>(clipAssetPath);
            var clip = existing != null ? existing : new AnimationClip();
            clip.frameRate = 60f;

            var keyframes = new List<ObjectReferenceKeyframe>(clipData.frames.Count + 1);
            var events = new List<AnimationEvent>();
            float timeSec = 0f;
            float lastStartTime = -1f;
            Sprite lastSprite = null;
            for (int i = 0; i < clipData.frames.Count; i++)
            {
                var frame = clipData.frames[i];
                if (sprites.TryGetValue(frame.name, out Sprite sp))
                {
                    keyframes.Add(new ObjectReferenceKeyframe { time = timeSec, value = sp });
                    lastStartTime = timeSec;
                    lastSprite = sp;
                }
                foreach (string evName in frame.events)
                {
                    events.Add(new AnimationEvent { time = timeSec, functionName = "OnLumaAnimationEvent", stringParameter = evName });
                }
                timeSec += frame.durationMs / 1000f;
            }
            // Unity adds 1/frameRate after the final sprite key, so place end-hold 1 tick before total duration.
            float holdTime = Mathf.Max(lastStartTime, timeSec - 1f / clip.frameRate);
            if (lastSprite != null && holdTime > lastStartTime + 1e-5f)
            {
                keyframes.Add(new ObjectReferenceKeyframe { time = holdTime, value = lastSprite });
            }

            AnimationUtility.SetObjectReferenceCurve(clip, curveBinding, keyframes.ToArray());
            AnimationUtility.SetAnimationEvents(clip, events.ToArray());
            var settings = AnimationUtility.GetAnimationClipSettings(clip);
            settings.loopTime = clipData.loop;
            AnimationUtility.SetAnimationClipSettings(clip, settings);

            if (existing == null) AssetDatabase.CreateAsset(clip, clipAssetPath);
            else EditorUtility.SetDirty(clip);
        }
        AssetDatabase.SaveAssets();
    }

    public static bool EnsureUrp2DPipelineAsset(string settingsDir = "Assets/Settings")
    {
        if (LumaSpritePackage.IsUrp2DRendererActive()) return true;

        Type urpAssetType = Type.GetType("UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset, Unity.RenderPipelines.Universal.Runtime");
        Type renderer2dType = Type.GetType("UnityEngine.Rendering.Universal.Renderer2DData, Unity.RenderPipelines.Universal.2D.Runtime");
        if (urpAssetType == null || renderer2dType == null) return false;

        string dir = settingsDir.TrimEnd('/');
        if (!AssetDatabase.IsValidFolder(dir))
        {
            Directory.CreateDirectory(dir);
            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        }

        string urpPath = dir + "/LumaCourtyard_URP.asset";
        string rendererPath = dir + "/LumaCourtyard_Renderer2D.asset";

        var urpAsset = AssetDatabase.LoadAssetAtPath<RenderPipelineAsset>(urpPath);
        if (urpAsset == null)
        {
            var r2d = AssetDatabase.LoadAssetAtPath<ScriptableObject>(rendererPath);
            if (r2d == null)
            {
                r2d = ScriptableObject.CreateInstance(renderer2dType);
                AssetDatabase.CreateAsset(r2d, rendererPath);
            }
            MethodInfo createMethod = urpAssetType.GetMethods(BindingFlags.Public | BindingFlags.Static)
                .FirstOrDefault(m => m.Name == "Create" && m.GetParameters().Length == 1);
            if (createMethod == null) return false;
            urpAsset = createMethod.Invoke(null, new object[] { r2d }) as RenderPipelineAsset;
            if (urpAsset == null) return false;
            AssetDatabase.CreateAsset(urpAsset, urpPath);
            AssetDatabase.SaveAssets();
        }

        GraphicsSettings.defaultRenderPipeline = urpAsset;
        QualitySettings.renderPipeline = urpAsset;
        AssetDatabase.SaveAssets();
        return LumaSpritePackage.IsUrp2DRendererActive();
    }

    public static string CreateCourtyardScene(string scenePath = "Assets/LumaCourtyard.unity", string resourcePrefix = "LumaCourtyard")
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        var camObj = new GameObject("Main Camera") { tag = "MainCamera" };
        var cam = camObj.AddComponent<Camera>();
        cam.orthographic = true;
        cam.orthographicSize = 3.5f;
        cam.allowHDR = false;
        cam.allowMSAA = false;
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color32(18, 0, 34, 255);
        camObj.transform.position = new Vector3(5f, 3.5f, -10f);

        var host = new GameObject("LumaCourtyardHost");
        var behaviour = host.AddComponent<LumaCourtyardBehaviour>();
        behaviour.ResourcePrefix = resourcePrefix;

        string dir = Path.GetDirectoryName(scenePath)?.Replace('\\', '/');
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        E8Assets.Check(EditorSceneManager.SaveScene(scene, scenePath), "SAVE_COURTYARD_SCENE " + scenePath);

        var list = EditorBuildSettings.scenes.ToList();
        int idx = list.FindIndex(s => string.Equals(s.path, scenePath, StringComparison.OrdinalIgnoreCase));
        if (idx >= 0) list[idx] = new EditorBuildSettingsScene(scenePath, true);
        else list.Insert(0, new EditorBuildSettingsScene(scenePath, true));
        EditorBuildSettings.scenes = list.ToArray();
        AssetDatabase.SaveAssets();
        return scenePath;
    }

    [MenuItem("LumaSprite/Courtyard/Create & Open Playable Scene")]
    public static void CreateAndOpenCourtyardScene()
    {
        EnsureUrp2DPipelineAsset();
        string path = CreateCourtyardScene();
        EditorSceneManager.OpenScene(path, OpenSceneMode.Single);
    }

    public static string CreatePlatformerScene(string scenePath = "Assets/LumaPlatformer.unity", string resourcePrefix = "LumaPlatformer")
    {
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        var camObj = new GameObject("Main Camera") { tag = "MainCamera" };
        var cam = camObj.AddComponent<Camera>();
        cam.orthographic = true;
        cam.orthographicSize = 5.625f;
        cam.allowHDR = false;
        cam.allowMSAA = false;
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color32(19, 25, 42, 255);
        camObj.transform.position = new Vector3(12f, 6.25f, -10f);

        var host = new GameObject("LumaPlatformerHost");
        var behaviour = host.AddComponent<LumaPlatformerBehaviour>();
        behaviour.ResourcePrefix = resourcePrefix;

        string dir = Path.GetDirectoryName(scenePath)?.Replace('\\', '/');
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        E8Assets.Check(EditorSceneManager.SaveScene(scene, scenePath), "SAVE_PLATFORMER_SCENE " + scenePath);

        var list = EditorBuildSettings.scenes.ToList();
        int idx = list.FindIndex(s => string.Equals(s.path, scenePath, StringComparison.OrdinalIgnoreCase));
        if (idx >= 0) list[idx] = new EditorBuildSettingsScene(scenePath, true);
        else list.Insert(0, new EditorBuildSettingsScene(scenePath, true));
        EditorBuildSettings.scenes = list.ToArray();
        AssetDatabase.SaveAssets();
        return scenePath;
    }

    [MenuItem("LumaSprite/Platformer/Create & Open Playable Scene")]
    public static void CreateAndOpenPlatformerScene()
    {
        EnsureUrp2DPipelineAsset();
        string path = CreatePlatformerScene();
        EditorSceneManager.OpenScene(path, OpenSceneMode.Single);
    }

    [MenuItem("LumaSprite/Import Studio Package...")]
    public static void ImportStudioPackage()
    {
        string zipPath = EditorUtility.OpenFilePanel("LumaSprite Studio package", "", "zip");
        if (string.IsNullOrEmpty(zipPath)) return;
        var receipt = ImportPackage(zipPath);
        Debug.Log($"LUMA_PACKAGE_IMPORT_PASS {receipt.PackageRoot} written={receipt.WrittenFiles} skipped={receipt.SkippedFiles}");
    }

    public static void BatchImportCourtyard()
    {
        var args = Environment.GetCommandLineArgs();
        int zipIdx = Array.IndexOf(args, "-luma-zip");
        string zipPath = zipIdx >= 0 && zipIdx + 1 < args.Length
            ? args[zipIdx + 1]
            : Path.GetFullPath("../phase6-courtyard/knight-courtyard-unity.zip");
        int destIdx = Array.IndexOf(args, "-luma-dest");
        string dest = destIdx >= 0 && destIdx + 1 < args.Length ? args[destIdx + 1] : DefaultAssetRoot;
        string resourcePrefix = ResolveResourcesPrefix(dest);

        var receipt = ImportPackage(zipPath, dest);
        EnsureUrp2DPipelineAsset();
        CreateCourtyardScene(resourcePrefix: resourcePrefix);
        Debug.Log($"LUMA_COURTYARD_IMPORT_PASS written={receipt.WrittenFiles} skipped={receipt.SkippedFiles} total={receipt.TotalFiles}");
    }

    public static void BatchImportPlatformer()
    {
        var args = Environment.GetCommandLineArgs();
        int zipIdx = Array.IndexOf(args, "-luma-zip");
        string zipPath = zipIdx >= 0 && zipIdx + 1 < args.Length
            ? args[zipIdx + 1]
            : Path.GetFullPath("../unity-platformer-slice/lumasprite-platformer.zip");
        int destIdx = Array.IndexOf(args, "-luma-dest");
        string dest = destIdx >= 0 && destIdx + 1 < args.Length ? args[destIdx + 1] : "Assets/Resources/LumaPlatformer";
        string resourcePrefix = ResolveResourcesPrefix(dest);

        var receipt = ImportPackage(zipPath, dest);
        EnsureUrp2DPipelineAsset();
        CreatePlatformerScene(resourcePrefix: resourcePrefix);
        Debug.Log($"LUMA_PLATFORMER_IMPORT_PASS written={receipt.WrittenFiles} skipped={receipt.SkippedFiles} total={receipt.TotalFiles}");
    }
}
