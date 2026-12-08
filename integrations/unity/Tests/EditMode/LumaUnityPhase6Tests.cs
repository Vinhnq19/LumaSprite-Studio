using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.U2D.Sprites;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class LumaUnityPhase6Tests
{
    static string LocateCourtyardZip()
    {
        string rel = Path.GetFullPath("../phase6-courtyard/knight-courtyard-unity.zip");
        if (File.Exists(rel)) return rel;
        string direct = Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "../phase6-courtyard/knight-courtyard-unity.zip"));
        if (File.Exists(direct)) return direct;
        return @"D:\LumaSprite-Studio\.cache\phase6-courtyard\knight-courtyard-unity.zip";
    }

    [Test]
    public void ImportZipValidatesSha256RejectsTamperingAndWriteIfChangedSkipsIdentical()
    {
        string zipPath = LocateCourtyardZip();
        Assert.IsTrue(File.Exists(zipPath), "Missing exported Courtyard ZIP: " + zipPath);

        string tempDir = Path.Combine(Path.GetTempPath(), "luma-p6-zip-" + Guid.NewGuid().ToString("N"));
        string badZip = Path.Combine(Path.GetTempPath(), "luma-p6-bad-" + Guid.NewGuid().ToString("N") + ".zip");
        try
        {
            var first = LumaSpritePackage.ImportUnityPackageZip(zipPath, tempDir);
            Assert.Greater(first.WrittenFiles, 5);
            Assert.AreEqual(first.TotalFiles, first.WrittenFiles);
            Assert.AreEqual("lumasprite-unity-v1", first.Manifest.packageFormat);

            // Second identical import skips every file (avoids redundant Unity reimports).
            var second = LumaSpritePackage.ImportUnityPackageZip(zipPath, tempDir);
            Assert.AreEqual(0, second.WrittenFiles);
            Assert.AreEqual(first.TotalFiles, second.SkippedFiles);

            // Tampered payload fails SHA-256 verification.
            var entries = E8StudioZipImporter.ReadZip(File.ReadAllBytes(zipPath));
            entries["map.json"] = System.Text.Encoding.UTF8.GetBytes("{}");
            WriteStoredZip(badZip, entries);
            Assert.Throws<InvalidDataException>(() => LumaSpritePackage.ImportUnityPackageZip(badZip, tempDir));

            // Unlisted file even with valid ZIP header must be rejected.
            var unlisted = E8StudioZipImporter.ReadZip(File.ReadAllBytes(zipPath));
            unlisted["extra-unlisted.json"] = System.Text.Encoding.UTF8.GetBytes("{\"sneaky\":true}");
            WriteStoredZip(badZip, unlisted);
            var unlistedEx = Assert.Throws<InvalidDataException>(() => LumaSpritePackage.ImportUnityPackageZip(badZip, tempDir));
            StringAssert.Contains("UNLISTED_ZIP_ENTRY", unlistedEx.Message);

            // Case-only entry collision on Windows must be rejected.
            var caseDup = E8StudioZipImporter.ReadZip(File.ReadAllBytes(zipPath));
            caseDup["characters/knight/Sheet.png"] = new byte[] { 1, 2, 3 };
            WriteStoredZip(badZip, caseDup);
            var caseEx = Assert.Throws<InvalidDataException>(() => LumaSpritePackage.ImportUnityPackageZip(badZip, tempDir));
            StringAssert.Contains("DUPLICATE_CASE_PATH", caseEx.Message);

            // .meta entry in ZIP must be rejected even if hashed.
            Assert.Throws<InvalidDataException>(() => LumaSpritePackage.ValidatePackageEntryPath("characters/knight/sheet.png.meta"));
            Assert.Throws<InvalidDataException>(() => LumaSpriteUnityImporter.ImportPackage(zipPath, "Assets/../../evil"));
        }
        finally
        {
            if (File.Exists(badZip)) File.Delete(badZip);
            if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true);
        }
    }

    [Test]
    public void SpriteDataProviderPreservesGuidSpriteIdAndInternalIdAcrossReimport()
    {
        string zipPath = LocateCourtyardZip();
        Assert.IsTrue(File.Exists(zipPath));

        string assetRoot = "Assets/Resources/LumaCourtyard";
        string sheetPath = assetRoot + "/characters/knight/sheet.png";
        string normalPath = assetRoot + "/characters/knight/sheet_n.png";
        string tintPath = assetRoot + "/characters/knight/sheet_tint.png";

        if (!File.Exists(sheetPath))
        {
            LumaSpriteUnityImporter.ImportPackage(zipPath, assetRoot);
        }

        string assetGuidBefore = AssetDatabase.AssetPathToGUID(sheetPath);
        Assert.IsFalse(string.IsNullOrEmpty(assetGuidBefore));

        var importerBefore = (TextureImporter)AssetImporter.GetAtPath(sheetPath);
        Assert.AreEqual(TextureImporterType.Sprite, importerBefore.textureType);
        Assert.AreEqual(SpriteImportMode.Multiple, importerBefore.spriteImportMode);
        Assert.AreEqual(FilterMode.Point, importerBefore.filterMode);

        var normalImporter = (TextureImporter)AssetImporter.GetAtPath(normalPath);
        Assert.AreEqual(TextureImporterType.NormalMap, normalImporter.textureType);
        Assert.IsFalse(normalImporter.sRGBTexture);

        Assert.IsNotNull(AssetDatabase.LoadAssetAtPath<Texture2D>(tintPath), "TintBase sheet must be imported");

        var clipAsset = AssetDatabase.LoadAssetAtPath<AnimationClip>(assetRoot + "/Clips/knight_slash-right.anim");
        Assert.IsNotNull(clipAsset, "Generated knight_slash-right AnimationClip missing");
        Assert.Greater(AnimationUtility.GetAnimationEvents(clipAsset).Length, 0, "Slash clip must include AnimationEvents");

        var factories = new SpriteDataProviderFactories();
        factories.Init();
        var provider = factories.GetSpriteEditorDataProviderFromObject(importerBefore);
        provider.InitSpriteEditorDataProvider();

        var rectsBefore = provider.GetSpriteRects();
        Assert.Greater(rectsBefore.Length, 10);
        Assert.AreEqual(new Vector2(0.5f, 1f - 51f / 64f), rectsBefore[0].pivot);

        var sec = provider.GetDataProvider<ISecondaryTextureDataProvider>();
        Assert.IsNotNull(sec.textures);
        Assert.AreEqual(1, sec.textures.Length);
        Assert.AreEqual("_NormalMap", sec.textures[0].name);

        var pairsBefore = provider.GetDataProvider<ISpriteNameFileIdDataProvider>()
            .GetNameFileIdPairs()
            .ToDictionary(p => p.name, p => p.GetFileGUID(), StringComparer.Ordinal);
        var localIdsBefore = new Dictionary<string, long>(StringComparer.Ordinal);
        foreach (var sp in AssetDatabase.LoadAllAssetsAtPath(sheetPath).OfType<Sprite>())
        {
            Assert.IsTrue(AssetDatabase.TryGetGUIDAndLocalFileIdentifier(sp, out string _, out long localId));
            localIdsBefore[sp.name] = localId;
        }

        // Re-apply importer & re-import package: asset GUID, SpriteRect.spriteID, name-file-id GUID, and localFileId must remain identical.
        LumaSpriteUnityImporter.ImportPackage(zipPath, assetRoot);

        Assert.AreEqual(assetGuidBefore, AssetDatabase.AssetPathToGUID(sheetPath));
        var importerAfter = (TextureImporter)AssetImporter.GetAtPath(sheetPath);
        var providerAfter = factories.GetSpriteEditorDataProviderFromObject(importerAfter);
        providerAfter.InitSpriteEditorDataProvider();
        var rectsAfter = providerAfter.GetSpriteRects();
        Assert.AreEqual(rectsBefore.Length, rectsAfter.Length);
        for (int i = 0; i < rectsBefore.Length; i++)
        {
            Assert.AreEqual(rectsBefore[i].spriteID, rectsAfter[i].spriteID, "SpriteID changed on reimport for " + rectsBefore[i].name);
        }
        var pairsAfter = providerAfter.GetDataProvider<ISpriteNameFileIdDataProvider>()
            .GetNameFileIdPairs()
            .ToDictionary(p => p.name, p => p.GetFileGUID(), StringComparer.Ordinal);
        foreach (var kv in pairsBefore)
        {
            Assert.AreEqual(kv.Value, pairsAfter[kv.Key], "NameFileId GUID changed on reimport for " + kv.Key);
        }
        foreach (var sp in AssetDatabase.LoadAllAssetsAtPath(sheetPath).OfType<Sprite>())
        {
            Assert.IsTrue(AssetDatabase.TryGetGUIDAndLocalFileIdentifier(sp, out string _, out long localId));
            Assert.AreEqual(localIdsBefore[sp.name], localId, "Internal localFileId changed on reimport for " + sp.name);
        }

        // Changed-sheet test: move f0 onto f1's rect and add brand-new f2 on f0's old rect -> f0 keeps ID, f2 gets unique ID.
        string tempPng = "Assets/LumaTempSheetTest.png";
        string tempClipsDir = "Assets/LumaTempClipsTest";
        try
        {
            var tex = new Texture2D(32, 16, TextureFormat.RGBA32, false);
            File.WriteAllBytes(tempPng, tex.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(tex);
            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);

            var initialFrames = new List<LumaFrameData>
            {
                new LumaFrameData { index = 0, name = "f0", x = 0, y = 0, w = 16, h = 16, durationMs = 100 },
                new LumaFrameData { index = 1, name = "f1", x = 16, y = 0, w = 16, h = 16, durationMs = 300 },
            };
            LumaSpriteUnityImporter.ConfigureSpriteSheet(tempPng, 32, new Vector2(0.5f, 0.5f), initialFrames, null);

            var initSprites = AssetDatabase.LoadAllAssetsAtPath(tempPng).OfType<Sprite>().ToDictionary(s => s.name);
            Assert.IsTrue(AssetDatabase.TryGetGUIDAndLocalFileIdentifier(initSprites["f0"], out string _, out long f0LocalBefore));
            Assert.IsTrue(AssetDatabase.TryGetGUIDAndLocalFileIdentifier(initSprites["f1"], out string _, out long f1LocalBefore));

            var prov1 = factories.GetSpriteEditorDataProviderFromObject(AssetImporter.GetAtPath(tempPng));
            prov1.InitSpriteEditorDataProvider();
            GUID f0SpriteIdBefore = prov1.GetSpriteRects().First(r => r.name == "f0").spriteID;

            var movedFrames = new List<LumaFrameData>
            {
                new LumaFrameData { index = 0, name = "f0", x = 16, y = 0, w = 16, h = 16, durationMs = 200 },
                new LumaFrameData { index = 1, name = "f2", x = 0, y = 0, w = 16, h = 16, durationMs = 150 },
            };
            LumaSpriteUnityImporter.ConfigureSpriteSheet(tempPng, 32, new Vector2(0.5f, 0.5f), movedFrames, null);

            var prov2 = factories.GetSpriteEditorDataProviderFromObject(AssetImporter.GetAtPath(tempPng));
            prov2.InitSpriteEditorDataProvider();
            var rects2 = prov2.GetSpriteRects();
            GUID f0SpriteIdAfter = rects2.First(r => r.name == "f0").spriteID;
            GUID f2SpriteIdAfter = rects2.First(r => r.name == "f2").spriteID;
            Assert.AreEqual(f0SpriteIdBefore, f0SpriteIdAfter, "Moved frame f0 must retain spriteID by name");
            Assert.AreNotEqual(f0SpriteIdAfter, f2SpriteIdAfter, "New frame at old rect must receive unique spriteID");

            var movedSprites = AssetDatabase.LoadAllAssetsAtPath(tempPng).OfType<Sprite>().ToDictionary(s => s.name);
            Assert.IsTrue(AssetDatabase.TryGetGUIDAndLocalFileIdentifier(movedSprites["f0"], out string _, out long f0LocalAfter));
            Assert.IsTrue(AssetDatabase.TryGetGUIDAndLocalFileIdentifier(movedSprites["f2"], out string _, out long f2LocalAfter));
            Assert.AreEqual(f0LocalBefore, f0LocalAfter);
            Assert.AreNotEqual(f0LocalAfter, f2LocalAfter);
            Assert.AreNotEqual(f1LocalBefore, f2LocalAfter);

            // Single-frame and unequal final-frame duration clips preserve exact clip.length via end-hold key.
            var ch = new LumaCharacterData
            {
                id = "temp",
                clips = new List<LumaClipData>
                {
                    new LumaClipData
                    {
                        name = "single",
                        loop = false,
                        frames = new List<LumaFrameData> { new LumaFrameData { index = 0, name = "f0", durationMs = 200 } },
                    },
                    new LumaClipData
                    {
                        name = "unequal",
                        loop = false,
                        frames = new List<LumaFrameData>
                        {
                            new LumaFrameData { index = 0, name = "f0", durationMs = 100 },
                            new LumaFrameData { index = 1, name = "f2", durationMs = 300 },
                        },
                    },
                },
            };
            LumaSpriteUnityImporter.CreateAnimationClips(ch, tempPng, tempClipsDir);
            var c1 = AssetDatabase.LoadAssetAtPath<AnimationClip>(tempClipsDir + "/temp_single.anim");
            var c2 = AssetDatabase.LoadAssetAtPath<AnimationClip>(tempClipsDir + "/temp_unequal.anim");
            Assert.AreEqual(0.2f, c1.length, 0.005f, "1-frame 200ms clip must keep full duration");
            Assert.AreEqual(0.4f, c2.length, 0.005f, "Unequal final frame [100ms, 300ms] must total 0.4s");
        }
        finally
        {
            if (File.Exists(tempPng)) AssetDatabase.DeleteAsset(tempPng);
            if (Directory.Exists(tempClipsDir)) AssetDatabase.DeleteAsset(tempClipsDir);
        }
    }

    [Test]
    public void UrpDetectionSelectsLitShaderWhenPackagePresentAndDefaultOtherwise()
    {
        string urpDir = Path.Combine(Path.GetTempPath(), "luma-urp-" + Guid.NewGuid().ToString("N"));
        string birpDir = Path.Combine(Path.GetTempPath(), "luma-birp-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(Path.Combine(urpDir, "Packages"));
            File.WriteAllText(Path.Combine(urpDir, "Packages", "manifest.json"),
                "{\"dependencies\":{\"com.unity.render-pipelines.universal\":\"17.3.0\"}}");
            Directory.CreateDirectory(Path.Combine(birpDir, "Packages"));
            File.WriteAllText(Path.Combine(birpDir, "Packages", "manifest.json"),
                "{\"dependencies\":{\"com.unity.2d.sprite\":\"1.0.0\"}}");

            Assert.IsTrue(LumaSpritePackage.HasUrpPackageInManifest(urpDir));
            Assert.IsFalse(LumaSpritePackage.HasUrpPackageInManifest(birpDir));
            Assert.IsTrue(LumaSpritePackage.IsUrp2DRendererActive(), "Courtyard project should activate URP 2D Renderer asset");
            Assert.AreEqual(LumaSpritePackage.UrpLitShader, LumaSpritePackage.DetectUrpShaderName());
            Assert.AreEqual(LumaSpritePackage.DefaultSpriteShader, LumaSpritePackage.DetectUrpShaderName(false));
        }
        finally
        {
            if (Directory.Exists(urpDir)) Directory.Delete(urpDir, true);
            if (Directory.Exists(birpDir)) Directory.Delete(birpDir, true);
        }
    }

    [Test]
    public void StructuresExportRealBakedSpritesNotEmptyPlaceholders()
    {
        string assetRoot = "Assets/Resources/LumaCourtyard";
        var bridgeTex = AssetDatabase.LoadAssetAtPath<Texture2D>(assetRoot + "/structures/stone-bridge.png");
        var gateTex = AssetDatabase.LoadAssetAtPath<Texture2D>(assetRoot + "/structures/courtyard-gate.png");
        Assert.IsNotNull(bridgeTex);
        Assert.IsNotNull(gateTex);
        Assert.AreEqual(48, bridgeTex.width);
        Assert.AreEqual(32, bridgeTex.height);
        Assert.AreEqual(48, gateTex.width);
        Assert.AreEqual(32, gateTex.height);
        Assert.IsTrue(bridgeTex.GetPixels32().Any(c => c.a == 255));
        Assert.IsTrue(gateTex.GetPixels32().Any(c => c.a == 255));
    }

    [Test]
    public void RejectsUnsafeClipIdentifiersLeavesHostPipelineIntactAndChecksResourcePrefix()
    {
        var unsafeClipEx = Assert.Throws<InvalidDataException>(() => LumaSpritePackage.ValidateSafeIdentifier("../evil", "clip.name"));
        StringAssert.Contains("INVALID_ID_CHAR", unsafeClipEx.Message);
        var reservedEx = Assert.Throws<InvalidDataException>(() => LumaSpritePackage.ValidateSafeIdentifier("CON", "clip.name"));
        StringAssert.Contains("RESERVED_ID", reservedEx.Message);

        string sheetPath = "Assets/Resources/LumaCourtyard/characters/knight/sheet.png";
        string zipPath = LocateCourtyardZip();
        if (!File.Exists(sheetPath)) LumaSpriteUnityImporter.ImportPackage(zipPath, LumaSpriteUnityImporter.DefaultAssetRoot);

        var badChar = new LumaCharacterData
        {
            id = "knight",
            clips = new List<LumaClipData>
            {
                new LumaClipData
                {
                    name = "../evil",
                    frames = new List<LumaFrameData> { new LumaFrameData { name = "f0", durationMs = 100 } }
                }
            }
        };
        var clipEx = Assert.Throws<InvalidDataException>(
            () => LumaSpriteUnityImporter.CreateAnimationClips(badChar, sheetPath, "Assets/Resources/LumaCourtyard/Clips"));
        StringAssert.Contains("INVALID_ID_CHAR", clipEx.Message);

        var badDestEx = Assert.Throws<InvalidDataException>(() => LumaSpriteUnityImporter.ResolveResourcesPrefix("Assets/Other/Foo"));
        StringAssert.Contains("DESTINATION_NOT_IN_RESOURCES", badDestEx.Message);
        Assert.AreEqual("Custom/Courtyard", LumaSpriteUnityImporter.ResolveResourcesPrefix("Assets/Resources/Custom/Courtyard"));

        var prevDefault = GraphicsSettings.defaultRenderPipeline;
        var prevQuality = QualitySettings.renderPipeline;
        string tempAssetRoot = "Assets/Resources/LumaCourtyard_TempPipelineCheck";
        try
        {
            GraphicsSettings.defaultRenderPipeline = null;
            QualitySettings.renderPipeline = null;
            LumaSpriteUnityImporter.ImportPackage(zipPath, tempAssetRoot);
            Assert.IsNull(GraphicsSettings.defaultRenderPipeline);
            Assert.IsNull(QualitySettings.renderPipeline);
        }
        finally
        {
            GraphicsSettings.defaultRenderPipeline = prevDefault;
            QualitySettings.renderPipeline = prevQuality;
            AssetDatabase.DeleteAsset(tempAssetRoot);
        }
    }

    [Test]
    public void ReadZipRejectsDeflateBombAndImporterPreflightsDiskFileDirConflict()
    {
        byte[] rawBomb = new byte[65536];
        byte[] compBomb;
        using (var cms = new MemoryStream())
        {
            using (var ds = new DeflateStream(cms, System.IO.Compression.CompressionLevel.Fastest, true))
                ds.Write(rawBomb, 0, rawBomb.Length);
            compBomb = cms.ToArray();
        }
        byte[] name = System.Text.Encoding.UTF8.GetBytes("bomb.json");
        using var zms = new MemoryStream();
        using (var bw = new BinaryWriter(zms, System.Text.Encoding.UTF8, true))
        {
            bw.Write((uint)0x04034b50); bw.Write((ushort)20); bw.Write((ushort)0); bw.Write((ushort)8);
            bw.Write((ushort)0); bw.Write((ushort)0); bw.Write((uint)0);
            bw.Write((uint)compBomb.Length); bw.Write((uint)4); // claims 4 bytes, expands to 64KB
            bw.Write((ushort)name.Length); bw.Write((ushort)0);
            bw.Write(name); bw.Write(compBomb);
            bw.Write((uint)0x06054b50); bw.Write((ushort)0); bw.Write((ushort)0);
            bw.Write((ushort)0); bw.Write((ushort)0); bw.Write((uint)0); bw.Write((uint)0); bw.Write((ushort)0);
        }
        var bombEx = Assert.Throws<InvalidDataException>(() => E8StudioZipImporter.ReadZip(zms.ToArray()));
        StringAssert.Contains("ZIP_DEFLATE_SIZE", bombEx.Message);

        string conflictDir = Path.Combine(Path.GetTempPath(), "luma-p6-conflict-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(conflictDir);
            File.WriteAllText(Path.Combine(conflictDir, "characters"), "blocker");
            var conflictEx = Assert.Throws<InvalidDataException>(
                () => LumaSpritePackage.ImportUnityPackageZip(LocateCourtyardZip(), conflictDir));
            StringAssert.Contains("DEST_DIR_IS_FILE", conflictEx.Message);
            Assert.AreEqual(1, Directory.GetFileSystemEntries(conflictDir).Length);
        }
        finally
        {
            if (Directory.Exists(conflictDir)) Directory.Delete(conflictDir, true);
        }
    }

    static void WriteStoredZip(string path, Dictionary<string, byte[]> entries)
    {
        using var fs = File.Create(path);
        using var bw = new BinaryWriter(fs, System.Text.Encoding.UTF8);
        var cd = new List<byte[]>();
        uint offset = 0;
        foreach (var kv in entries)
        {
            byte[] name = System.Text.Encoding.UTF8.GetBytes(kv.Key);
            byte[] data = kv.Value;
            bw.Write((uint)0x04034b50); bw.Write((ushort)20); bw.Write((ushort)0); bw.Write((ushort)0);
            bw.Write((ushort)0); bw.Write((ushort)0); bw.Write((uint)0);
            bw.Write((uint)data.Length); bw.Write((uint)data.Length);
            bw.Write((ushort)name.Length); bw.Write((ushort)0);
            bw.Write(name); bw.Write(data);

            using var cms = new MemoryStream();
            using var cw = new BinaryWriter(cms);
            cw.Write((uint)0x02014b50); cw.Write((ushort)20); cw.Write((ushort)20); bw.Flush();
            cw.Write((ushort)0); cw.Write((ushort)0); cw.Write((ushort)0); cw.Write((ushort)0); cw.Write((uint)0);
            cw.Write((uint)data.Length); cw.Write((uint)data.Length);
            cw.Write((ushort)name.Length); cw.Write((ushort)0); cw.Write((ushort)0);
            cw.Write((ushort)0); cw.Write((ushort)0); cw.Write((uint)0); cw.Write(offset);
            cw.Write(name);
            cd.Add(cms.ToArray());
            offset += (uint)(30 + name.Length + data.Length);
        }
        uint cdSize = 0;
        foreach (var rec in cd) { bw.Write(rec); cdSize += (uint)rec.Length; }
        bw.Write((uint)0x06054b50); bw.Write((ushort)0); bw.Write((ushort)0);
        bw.Write((ushort)cd.Count); bw.Write((ushort)cd.Count);
        bw.Write(cdSize); bw.Write(offset); bw.Write((ushort)0);
    }
}
