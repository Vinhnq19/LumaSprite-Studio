using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using LumaMeasure;
using NUnit.Framework;
using UnityEngine;
using static LumaMeasure.MeasureButtons;

/// <summary>T17A3: both areas against Studio's pixels, the whole way there and back on foot, and what the importer says to a wrong door.
/// The rules of the stage one by one are in StageRuleTests.cs.</summary>
public sealed partial class StageTests
{
    MarshBoot boot;
    readonly List<string> heard = new List<string>();

    static string Inputs => Environment.GetEnvironmentVariable("LUMA_MARSH_IN") ?? "";
    static string Results => Environment.GetEnvironmentVariable("LUMA_MARSH_OUT") ?? "";

    [Serializable] class Seen { public string area; public int[] cameras; }
    [Serializable] class Expected { public Seen[] areas; }

    MarshStage Stage => boot.Stage;
    MarshInterface Ui => boot.Ui;
    MeasureSim Sim => boot.View.Sim;

    [SetUp]
    public void Setup()
    {
        if (!File.Exists(Path.Combine(Inputs, "areas-expected.json"))) Assert.Ignore("Run run-marsh.ps1 -Areas");
        Open();
    }

    void Open()
    {
        var go = new GameObject("Stage test");
        go.SetActive(false);
        boot = go.AddComponent<MarshBoot>();
        boot.ManualStep = boot.Areas = true;
        go.SetActive(true);
        heard.Clear();
        boot.Cues.Player.Played += (cue, take) => { if (string.IsNullOrEmpty(cue.asset)) heard.Add(cue.eventName); };
    }

    [TearDown]
    public void Cleanup()
    {
        LumaNight.Set(false);
        LumaBackdrop.Rain = false;
        if (boot) UnityEngine.Object.DestroyImmediate(boot.gameObject);
    }

    // ---- helpers

    void Step(MeasureButtons held = None, int count = 1) { for (int i = 0; i < count; i++) boot.View.Step(held); }
    int Count(string name) => heard.Count(h => h == name);
    LumaStateProp Prop(string id) => boot.Props.Single(p => p.name == id);
    LumaActor Toad => boot.Actors.Single(a => a.role == "creature");
    /// <summary>Puts the player on the ground at a column of this area, without walking there.</summary>
    void Put(double x) { boot.Enter(boot.Map, (int)x); Step(None, 2); }
    /// <summary>Lets a door, a fade or a death run to its end.</summary>
    void Pass() { for (int i = 0; i < 2000 && !Stage.Playing; i++) Step(); Assert.IsTrue(Stage.Playing, "the stage plays again"); }
    /// <summary>The lid and the lamps move by the clock of the picture, which stands still in these tests.</summary>
    void TakeChest() { Put(526); Stage.Press(KeyCode.E); Prop("chest").Advance(150); Stage.Press(KeyCode.E); Assert.AreEqual("empty", Prop("chest").Current); }
    /// <summary>From area 1, with the key out of the chest in the bag.</summary>
    void GoToArea2() { TakeChest(); Put(688); Stage.Press(KeyCode.E); Pass(); Assert.AreEqual("area-2", Stage.Area); }

    Color32[] Shot()
    {
        boot.Backdrop.CameraLeftPx = boot.View.CameraLeft;
        boot.Backdrop.Apply();
        var t = boot.View.Capture();
        var all = t.GetPixels32();
        UnityEngine.Object.DestroyImmediate(t);
        return all;
    }

    // ---- pictures

    [Test]
    public void BothAreasLookAsStudioDrawsThem()
    {
        var expected = JsonUtility.FromJson<Expected>(File.ReadAllText(Path.Combine(Inputs, "areas-expected.json")));
        Ui.gameObject.SetActive(false);
        var player = boot.View.transform.Find("Actor").GetComponent<SpriteRenderer>();
        int rounded = 0, pictures = 0;
        foreach (var want in expected.areas)
        {
            if (want.area != Stage.Area) { Ui.gameObject.SetActive(true); GoToArea2(); Ui.gameObject.SetActive(false); boot.Cues.Player.Clear(); }
            player.enabled = false;
            boot.Backdrop.Manual = true;
            boot.Backdrop.ElapsedMs = 0;
            foreach (string look in new[] { "day", "night", "rain" })
            {
                boot.View.SetNight(look == "night"); LumaNight.Set(look == "night"); LumaBackdrop.Rain = look == "rain";
                foreach (int camera in want.cameras)
                {
                    // The camera follows the player, who goes along unseen. Things stand as in their first frame.
                    boot.Enter(boot.Map, camera + 160);
                    foreach (var actor in boot.Actors) actor.ResetActor();
                    foreach (var prop in boot.Props) prop.SetState(prop.initial);
                    var got = Shot();
                    Assert.AreEqual(camera, boot.View.CameraLeft);
                    var picture = new Texture2D(2, 2, TextureFormat.RGBA32, false);
                    string name = $"{want.area}-{camera}-{look}.png";
                    Assert.IsTrue(picture.LoadImage(File.ReadAllBytes(Path.Combine(Inputs, name))), name);
                    var right = picture.GetPixels32();
                    UnityEngine.Object.DestroyImmediate(picture);
                    // Half-clear fog is mixed by the graphics card, which may round a channel by one.
                    int wrong = 0;
                    for (int i = 0; i < right.Length; i++)
                    {
                        int off = Math.Max(Math.Abs(got[i].r - right[i].r), Math.Max(Math.Abs(got[i].g - right[i].g), Math.Abs(got[i].b - right[i].b)));
                        if (off > 1) wrong++; else if (off == 1) rounded++;
                    }
                    if (wrong > 0)
                    {
                        var bad = new Texture2D(320, 208, TextureFormat.RGBA32, false);
                        bad.SetPixels32(got); bad.Apply();
                        File.WriteAllBytes(Path.Combine(Results, "differs-" + name), bad.EncodeToPNG());
                        UnityEngine.Object.DestroyImmediate(bad);
                    }
                    Assert.AreEqual(0, wrong, name + ": pixels that differ from Studio");
                    pictures++;
                }
            }
        }
        Debug.Log($"LUMA_MARSH_NOTE {pictures} pictures equal Studio's, {rounded} pixels rounded by one");
    }

    // ---- the whole way

    /// <summary>What a player would hold now to get to a column: runs, jumps where the ground ends, and strikes a toad in the way.</summary>
    MeasureButtons Toward(double x, ref MeasureButtons last)
    {
        int way = x > Sim.X ? 1 : -1;
        var held = way > 0 ? Right : Left;
        var toad = boot.Actors.FirstOrDefault(a => a.role == "creature" && !a.Defeated);
        double gap = toad ? (toad.X - Sim.X) * way : 999;
        if (gap > -12 && gap < 44 && Math.Sign(x - Sim.X) == Math.Sign(x - toad.X) && Sim.Grounded)
            return last = (last & Attack) == 0 && Sim.State != MeasureState.Attack ? Attack | (Sim.Facing == way ? None : held) : None;
        // The body still runs on while it crouches for the jump, so the key comes early.
        bool edge = Sim.Grounded && boot.Terrain.Ground(Sim.X + way * 32, Sim.Y + 0.6, 1, double.PositiveInfinity, out _) < Sim.Y - 17;
        if (edge && (last & Jump) == 0) held |= Jump;
        return last = held;
    }

    /// <summary>Walks there one frame of a given rate at a time, as the game does.</summary>
    void Walk(double x, int fps)
    {
        var last = None;
        for (int i = 0; i < 60 * fps && Math.Abs(Sim.X - x) > 3; i++)
        {
            var before = last;
            var held = Stage.Playing ? Toward(x, ref last) : None;
            Frame(fps, held, held & ~before);
        }
        for (int i = 0; i < fps / 4; i++) Frame(fps, None, None);
        Assert.AreEqual(x, Sim.X, 8, $"{Stage.Area}: reached the column on foot, life {Ui.Life}");
    }

    void Wait(double seconds, int fps) { for (int i = 0; i < seconds * fps; i++) Frame(fps, None, None); }

    /// <summary>Set while a run is filmed: called after every frame.</summary>
    Action<int> film;
    void Frame(int fps, MeasureButtons held, MeasureButtons pressed) { boot.View.Advance(1.0 / fps, held, pressed); film?.Invoke(fps); }

    string AllTheWay(int fps, bool night)
    {
        boot.View.SetNight(night); LumaNight.Set(night);
        Assert.AreEqual(("area-1", 112), (Stage.Area, (int)Sim.X));
        Assert.AreEqual(48, Sim.Y, "in front of the door, not on the roof");
        void Press() { Stage.Press(KeyCode.E); foreach (var p in boot.Props) p.Advance(150); }
        Walk(166, fps); Press();
        Assert.AreEqual(1, Ui.Bag.Count(Ui.Potion));
        Walk(220, fps); Press();
        Walk(424, fps); Press();
        Walk(526, fps); Press(); Press();
        Assert.AreEqual(1, Ui.Bag.Count(Ui.Key));
        Walk(760, fps); Press();
        Walk(688, fps);
        Assert.AreEqual(0, Sim.Falls, "dry in area 1");
        Press();
        Wait(2, fps);
        Assert.AreEqual(("area-2", 128), (Stage.Area, (int)Sim.X));
        Assert.AreEqual(48, Sim.Y, "in front of the door, not on the roof");
        foreach (int x in new[] { 352, 456, 608 }) { Walk(x, fps); Press(); }
        Walk(712, fps); Press();
        Assert.AreEqual("", Stage.Score);
        Wait(1, fps);
        Assert.AreNotEqual("", Stage.Score);
        Assert.IsFalse(Stage.Playing);
        return $"{Ui.Bag.Count(Ui.Coin)} coins, {Ui.Bag.Count(Ui.Key)} keys, life {Ui.Life}, falls {Sim.Falls}, lamp {Prop(MarshStage.Goal).Current}, toad down {Toad.Defeated}";
    }

    [Test]
    public void TheWholeStageCanBeWalkedByDayAndNightAtAnyFrameRate()
    {
        var results = new List<string>();
        foreach (var (fps, night) in new[] { (30, false), (144, false), (30, true), (144, true) })
        {
            Cleanup();
            Open();
            string result = AllTheWay(fps, night);
            Debug.Log($"LUMA_MARSH_NOTE stage {fps} FPS {(night ? "night" : "day")}: {Stage.Score}, {result}");
            results.Add(result);
        }
        Assert.AreEqual(1, results.Distinct().Count(), string.Join("\n", results));
        // The walker is no fighter and may take a blow from a toad, but the same one every time.
        StringAssert.StartsWith($"{MarshInterface.ChestCoins + 6} coins, 0 keys, life ", results[0]);
        StringAssert.Contains("falls 0, lamp on", results[0]);
    }

    [Test]
    public void TheWayBackLeadsToTheFirstHouse()
    {
        GoToArea2();
        Walk(712, 60);
        Walk(128, 60);
        Stage.Press(KeyCode.E); Wait(1, 60);
        Assert.AreEqual(("area-1", 688, 48), (Stage.Area, (int)Sim.X, (int)Sim.Y));
        Walk(112, 60);
        Assert.AreEqual(MarshStage.First, Stage.Area);
    }

    // ---- the importer

    [Test]
    public void AWrongDoorStopsTheImport()
    {
        var zips = Directory.GetFiles(Path.Combine(Inputs, "broken"), "*.zip");
        Assert.AreEqual(3, zips.Length);
        foreach (string zip in zips)
        {
            string name = Path.GetFileNameWithoutExtension(zip), folder = Path.Combine(Application.temporaryCachePath, "luma-" + Guid.NewGuid().ToString("N") + "-draft");
            try
            {
                if (name == "good") { Assert.Greater(LumaSpritePackage.ImportUnityPackageZip(zip, folder).WrittenFiles, 3); continue; }
                StringAssert.Contains(name + " ", Assert.Catch(() => LumaSpritePackage.ImportUnityPackageZip(zip, folder), name).Message);
                Assert.IsFalse(Directory.Exists(folder), name);
            }
            finally { if (Directory.Exists(folder)) Directory.Delete(folder, true); }
        }
    }

    /// <summary>The whole way as pictures, ten a second, and the list of what happened. Holds Ranger: local only.</summary>
    [Test]
    public void FilmOfTheWholeStage()
    {
        string folder = Environment.GetEnvironmentVariable("LUMA_STAGE_FILM") ?? "";
        if (folder == "") Assert.Ignore("Set LUMA_STAGE_FILM to a folder");
        foreach (bool night in new[] { false, true })
        {
            Cleanup();
            Open();
            string here = Path.Combine(folder, night ? "night" : "day");
            Directory.CreateDirectory(here);
            var log = new List<string>();
            boot.Cues.Player.Played += (cue, take) =>
                log.Add($"{Stage.Steps / 100.0:F2}s {Stage.Area} x {Sim.X:F0} {cue.eventName} {cue.surface} {cue.asset} | life {Ui.Life} coins {Ui.Bag.Count(Ui.Coin)} key {Ui.Bag.Count(Ui.Key)}");
            int frame = 0;
            film = fps =>
            {
                float ms = 1000f / fps;
                Ui.Advance(ms); boot.Cues.Advance(ms);
                foreach (var prop in boot.Props) prop.Advance(ms);
                if (frame++ % 3 != 0) return;
                boot.Backdrop.CameraLeftPx = boot.View.CameraLeft; boot.Backdrop.Apply(); Stage.Draw(); Ui.Draw();
                var t = boot.View.Capture();
                File.WriteAllBytes(Path.Combine(here, $"{frame / 3:0000}.png"), t.EncodeToPNG());
                UnityEngine.Object.DestroyImmediate(t);
            };
            try { log.Add(AllTheWay(30, night)); } finally { film = null; }
            File.WriteAllLines(Path.Combine(here, "events.txt"), log);
            Assert.Greater(frame, 600);
        }
    }

    /// <summary>The card of the end and the locked door, for a look. Holds Ranger: local only.</summary>
    [Test]
    public void PicturesForReview()
    {
        if (Results == "") Assert.Ignore("No output folder");
        void Save(string name)
        {
            boot.Backdrop.CameraLeftPx = boot.View.CameraLeft; boot.Backdrop.Apply(); Stage.Draw(); Ui.Draw();
            var t = boot.View.Capture();
            File.WriteAllBytes(Path.Combine(Results, name + ".png"), t.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(t);
        }
        Save("stage-start");
        Put(312); Stage.Press(KeyCode.E); Ui.Advance(60000); Save("stage-talk");
        Put(688); Stage.Press(KeyCode.E); Save("stage-locked");
        GoToArea2(); Save("stage-area-2");
        Put(712); Save("stage-goal");
        Stage.Press(KeyCode.E); Step(None, 100); Save("stage-end-day");
        Stage.Press(KeyCode.N); LumaNight.Set(true); Save("stage-end-night");
        Stage.Press(KeyCode.R); Step(None, 12); Save("stage-fade");
    }
}
