using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;

/// <summary>
/// Run by run-collection-links.ps1, one Editor process per stage, so a link has to survive on disk and not only in memory.
/// The ZIPs and expect.json come from scripts/t16a-acceptance.ts.
/// </summary>
[Category("LumaCollectionLinks")]
public sealed class LumaCollectionLinkTests
{
    /// <summary>A pixel that only the named version has, counted from the top left of the frame.</summary>
    [Serializable]
    sealed class Mark
    {
        public string sprite, rgba;
        public int x, y;
    }

    [Serializable]
    sealed class Expected
    {
        public string packageId, prop, character, clip, renamedTag;
        public int propFrame;
        public string[] clipFrames;
        public Mark newProp, newCharacter, draftProp;
    }

    const string PrefabPath = "Assets/LinkCheck/Linked.prefab";
    string dir;
    Expected want;
    string Root => LumaSpriteUnityImporter.CollectionAssetRoot + "/" + want.packageId;
    string PropSheet => Root + "/props/" + want.prop + "/sheet.png";
    string CharacterSheet => Root + "/characters/" + want.character + "/sheet.png";
    string ClipPath => Root + "/Clips/" + want.character + "_" + want.clip + ".anim";
    string SpriteName => want.prop + "_" + want.propFrame;

    [SetUp]
    public void LoadExpected()
    {
        dir = Environment.GetEnvironmentVariable("LUMA_LINK_DIR");
        if (string.IsNullOrEmpty(dir)) Assert.Ignore("LUMA_LINK_DIR is not set. Use run-collection-links.ps1.");
        want = JsonUtility.FromJson<Expected>(File.ReadAllText(Path.Combine(dir, "expect.json")));
    }

    static string Physical(string assetPath) => Path.GetFullPath(Path.Combine(Application.dataPath, "..", assetPath));

    static Dictionary<string, string> Snapshot(string assetRoot) =>
        Directory.GetFiles(Physical(assetRoot), "*", SearchOption.AllDirectories)
            .ToDictionary(path => path, path => E8StudioZipImporter.Sha256Hex(File.ReadAllBytes(path)));

    void Import(string zip, string expectedRoot)
    {
        var receipt = LumaSpriteUnityImporter.ImportPackage(Path.Combine(dir, zip));
        Assert.AreEqual(Physical(expectedRoot), Path.GetFullPath(receipt.PackageRoot), "The package went to another folder.");
        Assert.Greater(receipt.WrittenFiles, 0, "Nothing was written, so this stage proves nothing.");
    }

    static bool Has(string sheetPath, Mark mark)
    {
        var sprite = AssetDatabase.LoadAllAssetsAtPath(sheetPath).OfType<Sprite>().Single(s => s.name == mark.sprite);
        var sheet = new Texture2D(2, 2);
        Assert.IsTrue(sheet.LoadImage(File.ReadAllBytes(Physical(sheetPath))));
        var pixel = sheet.GetPixel((int)sprite.rect.x + mark.x, (int)sprite.rect.yMax - 1 - mark.y);
        return ColorUtility.ToHtmlStringRGBA(pixel).ToLowerInvariant() == mark.rgba;
    }

    void AssertLinks()
    {
        var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath);
        Assert.IsNotNull(prefab, "prefab");
        var sprite = prefab.GetComponent<SpriteRenderer>().sprite;
        Assert.IsTrue(sprite != null, "The prefab lost its sprite.");
        Assert.AreEqual(SpriteName, sprite.name);
        Assert.AreEqual(PropSheet, AssetDatabase.GetAssetPath(sprite));

        var clip = prefab.GetComponent<Animation>().clip;
        Assert.IsTrue(clip != null, "The prefab lost its clip.");
        Assert.AreEqual(ClipPath, AssetDatabase.GetAssetPath(clip));
        var keys = AnimationUtility.GetObjectReferenceCurveBindings(clip)
            .SelectMany(binding => AnimationUtility.GetObjectReferenceCurve(clip, binding)).ToArray();
        foreach (var key in keys)
        {
            Assert.IsTrue(key.value is Sprite s && s != null, "A clip key lost its sprite.");
            Assert.AreEqual(CharacterSheet, AssetDatabase.GetAssetPath(key.value));
        }
        // The importer may add one key that holds the last frame.
        CollectionAssert.AreEqual(want.clipFrames, keys.Take(want.clipFrames.Length).Select(key => key.value.name));
    }

    [Test]
    public void Stage1ImportsAndLinksAPrefab()
    {
        AssetDatabase.DeleteAsset(LumaSpriteUnityImporter.CollectionAssetRoot);
        AssetDatabase.DeleteAsset("Assets/LinkCheck");
        Import("1-first.zip", Root);

        var sprite = AssetDatabase.LoadAllAssetsAtPath(PropSheet).OfType<Sprite>().Single(s => s.name == SpriteName);
        var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(ClipPath);
        Assert.IsTrue(clip != null, "clip");
        AssetDatabase.CreateFolder("Assets", "LinkCheck");
        var go = new GameObject("Linked");
        try
        {
            go.AddComponent<SpriteRenderer>().sprite = sprite;
            go.AddComponent<Animation>().clip = clip;
            PrefabUtility.SaveAsPrefabAsset(go, PrefabPath);
        }
        finally { UnityEngine.Object.DestroyImmediate(go); }
        AssetDatabase.SaveAssets();
        AssertLinks();
        Assert.IsFalse(Has(PropSheet, want.newProp) || Has(CharacterSheet, want.newCharacter), "The marks must be new in version 2.");
    }

    [Test]
    public void Stage2KeepsLinksAfterRename()
    {
        AssertLinks();
        Import("2-renamed.zip", Root);
        AssertLinks();
    }

    [Test]
    public void Stage3KeepsLinksAfterNewVersion()
    {
        AssertLinks();
        Import("3-replaced.zip", Root);
        AssertLinks();
        Assert.IsTrue(Has(PropSheet, want.newProp), "The new prop pixels are not in the sheet.");
        Assert.IsTrue(Has(CharacterSheet, want.newCharacter), "The new character pixels are not in the sheet.");
    }

    [Test]
    public void Stage4DraftLeavesTheApprovedFolderAlone()
    {
        AssertLinks();
        var before = Snapshot(Root);
        string draft = Path.Combine(dir, "4-draft.zip");
        var refused = Assert.Throws<InvalidDataException>(() => LumaSpriteUnityImporter.ImportPackage(draft, Root));
        StringAssert.Contains("DRAFT_NEEDS_DRAFT_FOLDER", refused.Message);
        Import("4-draft.zip", Root + "-draft");
        Assert.IsTrue(Has(PropSheet.Replace(Root, Root + "-draft"), want.draftProp), "The draft folder does not hold the draft pixels.");
        Assert.IsFalse(Has(PropSheet, want.draftProp));
        foreach (string suffix in new[] { "-draft", "-DRAFT" })
        {
            refused = Assert.Throws<InvalidDataException>(() => LumaSpriteUnityImporter.ImportPackage(Path.Combine(dir, "3-replaced.zip"), Root + suffix));
            StringAssert.Contains("APPROVED_IN_DRAFT_FOLDER", refused.Message);
        }
        CollectionAssert.AreEquivalent(before, Snapshot(Root));
        AssertLinks();
    }

    [Test]
    public void Stage5KeepsPicturesAfterInsertedFramesAndRenamedTags()
    {
        AssertLinks();
        Import("5-frames.zip", Root);
        AssertLinks();
        Assert.IsTrue(Has(PropSheet, want.newProp), "The linked sprite shows another frame.");
        Assert.AreEqual(1, AssetDatabase.FindAssets("t:AnimationClip " + want.character + "_" + want.clip, new[] { Root + "/Clips" })
            .Select(AssetDatabase.GUIDToAssetPath).Count(path => path == ClipPath));
        Assert.IsFalse(File.Exists(Physical(Root + "/Clips/" + want.character + "_" + want.renamedTag + ".anim")), "The renamed tag made a second clip.");
    }

    [Test]
    public void Stage6DeletedFrameGoesMissingInsteadOfShowingAnother()
    {
        AssertLinks();
        Import("6-deleted.zip", Root);
        var sprites = AssetDatabase.LoadAllAssetsAtPath(PropSheet).OfType<Sprite>().ToArray();
        Assert.Greater(sprites.Length, 1);
        Assert.IsFalse(sprites.Any(s => s.name == SpriteName));
        var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath);
        Assert.IsTrue(prefab.GetComponent<SpriteRenderer>().sprite == null, "The prefab silently shows another frame.");
        Assert.IsTrue(prefab.GetComponent<Animation>().clip != null);
    }
}
