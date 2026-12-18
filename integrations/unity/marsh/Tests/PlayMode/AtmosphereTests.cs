using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Tilemaps;

/// <summary>T16D: the Mistfen backdrop, night copies and animated water as imported from the Studio package.</summary>
public sealed class AtmosphereTests
{
    MarshBoot boot;

    [SetUp]
    public void Setup()
    {
        // Ordinary marsh and T16C runs have no T16D package: do not build a house scene there.
        if (!File.Exists(Path.Combine(Inputs, "backdrop-expected.json"))) Assert.Ignore("Run run-marsh.ps1 -Atmosphere");
        var go = new GameObject("Atmosphere test");
        go.SetActive(false);
        boot = go.AddComponent<MarshBoot>();
        boot.ManualStep = boot.House = true;
        go.SetActive(true);
        Assert.IsTrue(boot.Backdrop, "The T16D package was imported, so the house map must carry its backdrop");
        boot.Backdrop.Manual = true;
    }

    [TearDown]
    public void Cleanup()
    {
        LumaNight.Set(false);
        LumaBackdrop.Rain = false;
        if (boot) UnityEngine.Object.DestroyImmediate(boot.gameObject);
    }

    static IEnumerable<(Tilemap map, Vector3Int cell, LumaTile tile)> Cells(GameObject root)
    {
        foreach (var map in root.GetComponentsInChildren<Tilemap>())
            foreach (var cell in map.cellBounds.allPositionsWithin)
            {
                var tile = map.GetTile<LumaTile>(cell);
                if (tile != null) yield return (map, cell, tile);
            }
    }

    static string Inputs => Environment.GetEnvironmentVariable("LUMA_MARSH_IN") ?? "";

    [Serializable] class ExpectedLayer { public string id; public int[] shifts; }
    [Serializable] class Expected { public int[] cameras; public float[] times; public ExpectedLayer[] layers; }

    /// <summary>Shifts written by Studio's own backdropShift() (scripts/mistfen-atmosphere.ts): shifts[t × cameras + c].</summary>
    static Expected StudioExpectations() => JsonUtility.FromJson<Expected>(File.ReadAllText(Path.Combine(Inputs, "backdrop-expected.json")));

    [Test]
    public void BackdropCopiesFollowStudioAndCoverTheCameraWithoutGapsOrOverlap()
    {
        var b = boot.Backdrop;
        Assert.AreEqual(7, b.layers.Length);
        var expected = StudioExpectations();
        var studio = expected.layers.ToDictionary(l => l.id, l => l.shifts);
        int[] cameras = expected.cameras; float[] times = expected.times;
        Assert.AreEqual(b.layers.Length, studio.Count);
        foreach (var layer in b.layers)
            for (int t = 0; t < times.Length; t++)
                for (int c = 0; c < cameras.Length; c++)
                {
                    int camera = cameras[c]; float ms = times[t], want = studio[layer.id][t * cameras.Length + c];
                    Assert.AreEqual(want, LumaBackdrop.Shift(camera, layer.factor, layer.drift, ms), $"{layer.id} camera {camera} at {ms} ms: Unity shift equals Studio's");
                    b.CameraLeftPx = camera; b.ElapsedMs = ms;
                    b.Apply();
                    var copies = b.GetComponentsInChildren<SpriteRenderer>(true).Where(r => r.name.StartsWith($"Backdrop_{layer.id}_", StringComparison.Ordinal))
                        .Select(r => r.transform.localPosition).OrderBy(p => p.x).ToArray();
                    int first = Mathf.RoundToInt(copies[0].x * b.ppu), shift = (int)want;
                    Assert.AreEqual(0, ((first - shift) % layer.w + layer.w) % layer.w, $"{layer.id} camera {camera}: copies sit on Studio's tiling");
                    Assert.LessOrEqual(first, camera, $"{layer.id} camera {camera}: left edge covered");
                    Assert.GreaterOrEqual(first + copies.Length * layer.w, camera + b.viewWidth, $"{layer.id} camera {camera}: right edge covered");
                    for (int k = 1; k < copies.Length; k++)
                        Assert.AreEqual(layer.w, Mathf.RoundToInt((copies[k].x - copies[k - 1].x) * b.ppu), $"{layer.id}: copies touch");
                    Assert.AreEqual(b.mapHeight - layer.y - layer.h, Mathf.RoundToInt(copies[0].y * b.ppu), $"{layer.id}: bottom-aligned at its map row");
                }
    }

    [Test]
    public void RainShowsOnlyWhenOnAndStaysInFrontOfTheScene()
    {
        var b = boot.Backdrop;
        var rain = b.layers.Single(l => l.weather == "rain");
        Assert.IsTrue(rain.front);
        Assert.AreEqual(4, rain.day.Length);
        SpriteRenderer[] Copies() => b.GetComponentsInChildren<SpriteRenderer>(true).Where(r => r.name.StartsWith($"Backdrop_{rain.id}_", StringComparison.Ordinal)).ToArray();
        b.Apply();
        Assert.IsTrue(Copies().All(r => !r.enabled));
        LumaBackdrop.Rain = true;
        b.Apply();
        Assert.IsTrue(Copies().All(r => r.enabled && r.sortingOrder >= 250));
        // 80 ms frames: 100 ms is the second frame.
        b.ElapsedMs = 100; b.Apply();
        Assert.AreSame(rain.day[1], Copies()[0].sprite);
        Assert.IsTrue(b.layers.Where(l => !l.front).SelectMany(l => b.GetComponentsInChildren<SpriteRenderer>(true).Where(r => r.name.StartsWith($"Backdrop_{l.id}_", StringComparison.Ordinal)))
            .All(r => r.sortingOrder < 0), "back layers stay behind the terrain");
    }

    [Test]
    public void NightSwapsTilesPropsAndBackdropAndKeepsThePlayingFrame()
    {
        var (map, cell, tile) = Cells(boot.Map).First(t => t.tile.frames.Length < 2);
        Assert.IsNotNull(tile.nightSprite);
        Assert.AreSame(tile.sprite, map.GetSprite(cell));

        // A state with several frames that does not hand over to another state when it ends.
        var door = boot.Map.GetComponentsInChildren<LumaStateProp>().First(p => p.states.Any(s => s.frames.Length > 1 && s.trigger != "end"));
        var opening = door.states.First(s => s.frames.Length > 1 && s.trigger != "end");
        door.SetState(opening.name);
        Assert.AreEqual(opening.frames.Length, opening.nightFrames.Length);
        door.Advance(opening.milliseconds[0] + 1);
        var image = door.GetComponent<SpriteRenderer>();
        int frame = Array.IndexOf(opening.frames, image.sprite);
        Assert.AreEqual(1, frame, $"{door.name}.{opening.name} is on its second frame");

        LumaNight.Set(true);
        Assert.AreSame(tile.nightSprite, map.GetSprite(cell), "tile in night colours");
        Assert.AreSame(opening.nightFrames[frame], image.sprite, "same frame in night colours at once, not on the next update");
        boot.Backdrop.Apply();
        var sky = boot.Backdrop.layers[0];
        Assert.AreSame(sky.night[0], boot.Backdrop.GetComponentsInChildren<SpriteRenderer>(true).First(r => r.name.StartsWith($"Backdrop_{sky.id}_", StringComparison.Ordinal)).sprite);

        LumaNight.Set(false);
        Assert.AreSame(tile.sprite, map.GetSprite(cell));
        Assert.AreSame(opening.frames[frame], image.sprite);
    }

    [Test]
    public void WaterTilesAnimateFourFramesAtTheStudioDuration()
    {
        var water = Cells(boot.Map).Where(t => t.tile.frames.Length > 1).ToArray();
        Assert.IsNotEmpty(water, "the house scene has animated water");
        foreach (var (map, cell, tile) in water)
        {
            Assert.AreEqual(4, tile.frames.Length);
            Assert.AreEqual(4, tile.nightFrames.Length);
            Assert.AreEqual(250, tile.frameMs);
            Assert.AreEqual("water", tile.Get("surface"));
            Assert.AreEqual(4, map.GetAnimationFrameCount(cell));
            Assert.AreSame(tile.sprite, tile.frames[0], "frame 0 is the T16C water");
        }
    }
}
