#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.TestTools;

/// <summary>Run by run-topdown.ps1 after LumaTopdownImportTests.</summary>
[Category("LumaTopdown")]
public sealed class LumaTopdownPlayModeTests
{
    static readonly Vector2[] Keys = { new Vector2(0, -1), new Vector2(1, -1), new Vector2(1, 0), new Vector2(1, 1), new Vector2(0, 1), new Vector2(-1, 1), new Vector2(-1, 0), new Vector2(-1, -1) };

    /// <summary>A character left in the scene would stand in the way of the next test.</summary>
    [TearDown]
    public void Clear()
    {
        foreach (var actor in UnityEngine.Object.FindObjectsByType<LumaTopdownActor>(FindObjectsSortMode.None)) UnityEngine.Object.DestroyImmediate(actor.gameObject);
        foreach (var camera in UnityEngine.Object.FindObjectsByType<Camera>(FindObjectsSortMode.None)) UnityEngine.Object.DestroyImmediate(camera.gameObject);
    }

    static LumaTopdownActor Spawn(Vector3 at)
    {
        string path = AssetDatabase.FindAssets("t:Prefab", new[] { "Assets" }).Select(AssetDatabase.GUIDToAssetPath).FirstOrDefault(p => p.Contains("/TopdownPrefabs/"));
        if (path == null) Assert.Ignore("Run LumaTopdownImportTests first, see run-topdown.ps1.");
        var actor = UnityEngine.Object.Instantiate(AssetDatabase.LoadAssetAtPath<GameObject>(path), at, Quaternion.identity).GetComponent<LumaTopdownActor>();
        actor.ManualStep = true;
        return actor;
    }

    [UnityTest]
    public IEnumerator WalksInEightDirectionsAtTheSpeedOfItsFeet()
    {
        for (int d = 0; d < 8; d++)
        {
            var actor = Spawn(Vector3.zero);
            actor.Move = Keys[d];
            float pass = actor.walk[d].ms.Sum() / 1000f, ground = actor.pixelsPerSecond * pass / actor.ppu;
            var seen = new System.Collections.Generic.HashSet<Sprite>();
            for (int i = 0; i < 100; i++)
            {
                actor.Advance(pass / 100);
                Assert.AreEqual("walk-" + LumaTopdownActor.Directions[d], actor.Current.name);
                Assert.AreSame(actor.Current.frames[actor.Frame], actor.body.sprite);
                seen.Add(actor.body.sprite);
            }
            Assert.AreEqual(actor.walk[d].frames.Distinct().Count(), seen.Count, "every frame shows in one pass");
            var way = Keys[d].normalized;
            Assert.AreEqual(way.x * ground, actor.transform.position.x, 0.51f / actor.ppu);
            Assert.AreEqual(way.y * ground * actor.depth, actor.transform.position.y, 0.51f / actor.ppu);

            actor.Move = Vector2.zero;
            actor.Advance(0.01f);
            Assert.AreEqual("idle-" + LumaTopdownActor.Directions[d], actor.Current.name, "stands facing the way it walked");
            UnityEngine.Object.DestroyImmediate(actor.gameObject);
        }
        yield return null;
    }

    [UnityTest]
    public IEnumerator TurningKeepsTheStep()
    {
        var actor = Spawn(Vector3.zero);
        actor.Move = Keys[2];
        actor.Advance(actor.walk[2].ms.Take(3).Sum() / 1000f + 0.01f);
        int frame = actor.Frame;
        Assert.AreEqual(3, frame);
        actor.Move = Keys[3];
        actor.Advance(0.001f);
        Assert.AreEqual("walk-NE", actor.Current.name);
        Assert.AreEqual(frame, actor.Frame);
        UnityEngine.Object.DestroyImmediate(actor.gameObject);
        yield return null;
    }

    [UnityTest]
    public IEnumerator RunsAtItsOwnSpeedAndKeepsTheStep()
    {
        var actor = Spawn(Vector3.zero);
        if (actor.run.Length == 0) Assert.Ignore("This character has no run.");
        actor.Move = Keys[2];
        actor.Advance(actor.walk[2].StartOf(3) / 1000f + 0.001f);
        actor.Run = true;
        actor.Advance(0.001f);
        Assert.IsTrue(actor.Running);
        Assert.AreEqual("run-E", actor.Current.name);
        Assert.AreEqual(3, actor.Frame, "goes on from the same part of the step");
        float from = actor.transform.position.x;
        for (int i = 0; i < 60; i++) actor.Advance(1 / 60f);
        Assert.AreEqual(actor.runPixelsPerSecond / actor.ppu, actor.transform.position.x - from, 1.1f / actor.ppu);
        actor.Run = false;
        actor.Advance(0.001f);
        Assert.AreEqual("walk-E", actor.Current.name);
        yield return null;
    }

    [UnityTest]
    public IEnumerator AttacksOnceInEveryDirection()
    {
        for (int d = 0; d < 8; d++)
        {
            var actor = Spawn(Vector3.zero);
            if (actor.attack.Length == 0) Assert.Ignore("This character has no attack.");
            var cut = actor.attack[d];
            int hits = 0;
            float at = -1, time = 0;
            actor.Hit += () => { hits++; at = time; };
            actor.Move = Keys[d];
            actor.Run = true;
            Assert.IsTrue(actor.Attack());
            Assert.IsFalse(actor.Attack(), "one at a time");
            Assert.AreEqual(cut, actor.Current, "strikes the way it was going");
            for (; time < cut.Total / 1000f - 0.015f;)
            {
                time += 0.01f;
                actor.Advance(0.01f);
                Assert.IsTrue(actor.Attacking);
                Assert.AreEqual(Vector2.zero, (Vector2)actor.transform.position, "stands still");
            }
            Assert.AreEqual(1, hits);
            Assert.AreEqual(cut.StartOf(cut.hit) / 1000f, at, 0.011f, "lands with its frame");
            actor.Advance(0.03f);
            Assert.IsFalse(actor.Attacking);
            Assert.IsTrue(actor.Running, "runs on");

            actor.Move = Vector2.zero;
            actor.Attack();
            actor.Advance(5);
            Assert.AreEqual(2, hits, "a long frame still lands the blow");
            Assert.AreEqual("idle-" + LumaTopdownActor.Directions[d], actor.Current.name);
            UnityEngine.Object.DestroyImmediate(actor.gameObject);
        }
        yield return null;
    }

    /// <summary>Writes a picture of the 8 directions as Unity draws them, two screen pixels to one of the sprite.</summary>
    [UnityTest]
    public IEnumerator DrawsAllDirections()
    {
        string file = Environment.GetEnvironmentVariable("LUMA_TOPDOWN_SHOT");
        if (string.IsNullOrEmpty(file)) Assert.Ignore("Set LUMA_TOPDOWN_SHOT to write the picture.");
        const int W = 1024, H = 320;
        var camera = new GameObject("Camera").AddComponent<Camera>();
        camera.orthographic = true;
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = new Color32(0x7f, 0x9a, 0x6a, 0xff);
        camera.transform.position = new Vector3(0, 0, -10);
        for (int d = 0; d < 8; d++)
            for (int row = 0; row < 2; row++)
            {
                var actor = Spawn(Vector3.zero);
                camera.orthographicSize = H / 4f / actor.ppu;
                actor.Move = Keys[d];
                actor.Advance(0.001f);
                if (row == 0) { actor.Move = Vector2.zero; actor.Advance(0.001f); }
                actor.transform.position = new Vector3((d * 64 - 224) / (float)actor.ppu, (row == 0 ? 10 : -65) / (float)actor.ppu, 0);
            }
        var target = new RenderTexture(W, H, 24);
        camera.targetTexture = target;
        yield return null;
        camera.Render();
        RenderTexture.active = target;
        var shot = new Texture2D(W, H, TextureFormat.RGBA32, false);
        shot.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        RenderTexture.active = null;
        File.WriteAllBytes(file, shot.EncodeToPNG());
        Assert.Greater(shot.GetPixels32().Distinct().Count(), 10, "the actors are visible");
    }
}
#endif
