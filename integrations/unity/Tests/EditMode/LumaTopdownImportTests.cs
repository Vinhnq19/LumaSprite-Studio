using System;
using System.Linq;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;

/// <summary>Run by run-topdown.ps1: imports a package made by scripts/topdown8-studio.ts into a real project.</summary>
[Category("LumaTopdown")]
public sealed class LumaTopdownImportTests
{
    [Test]
    public void ImportsEightDirectionsAsAPrefab()
    {
        string zip = Environment.GetEnvironmentVariable("LUMA_TOPDOWN_ZIP");
        if (string.IsNullOrEmpty(zip)) Assert.Ignore("Set LUMA_TOPDOWN_ZIP, see run-topdown.ps1.");
        var receipt = LumaSpriteUnityImporter.ImportPackage(zip);
        string path = AssetDatabase.FindAssets("t:Prefab", new[] { "Assets" }).Select(AssetDatabase.GUIDToAssetPath).Single(p => p.Contains("/TopdownPrefabs/"));
        var actor = AssetDatabase.LoadAssetAtPath<GameObject>(path).GetComponent<LumaTopdownActor>();
        var ch = receipt.Manifest.characters.Single();
        Assert.AreEqual(ch.id, actor.assetId);
        Assert.AreEqual(receipt.Manifest.ppu, actor.ppu);
        Assert.Greater(actor.pixelsPerSecond, 0);
        if (actor.run.Length > 0) Assert.Greater(actor.runPixelsPerSecond, actor.pixelsPerSecond);
        foreach (var cut in actor.attack) Assert.GreaterOrEqual(cut.hit, 0, cut.name + " says when it lands");
        foreach (var (set, action) in new[] { (actor.idle, "idle"), (actor.walk, "walk"), (actor.run, "run"), (actor.attack, "attack") })
        {
            if (set.Length == 0 && !ch.clips.Any(c => c.name.StartsWith(action + "-"))) continue; // run and attack are optional
            Assert.AreEqual(8, set.Length);
            for (int d = 0; d < 8; d++)
            {
                Assert.AreEqual(action + "-" + LumaTopdownActor.Directions[d], set[d].name);
                var clip = ch.clips.Find(c => c.name == set[d].name);
                CollectionAssert.AreEqual(clip.frames.Select(f => f.name), set[d].frames.Select(s => s.name));
                CollectionAssert.AreEqual(clip.frames.Select(f => f.durationMs), set[d].ms);
                foreach (var s in set[d].frames)
                {
                    Assert.AreEqual(new Vector2(ch.w, ch.h), s.rect.size);
                    Assert.AreEqual(ch.pivotPx.x, s.pivot.x, 0.01f);
                    Assert.AreEqual(ch.h - ch.pivotPx.y, s.pivot.y, 0.01f);
                    Assert.AreEqual(FilterMode.Point, s.texture.filterMode);
                }
            }
        }
    }
}
