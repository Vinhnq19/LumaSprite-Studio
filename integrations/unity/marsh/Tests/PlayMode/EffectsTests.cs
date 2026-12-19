using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using LumaMeasure;
using NUnit.Framework;
using UnityEngine;
using static LumaMeasure.MeasureButtons;

/// <summary>T16G3: effects against Studio's pixels, the cue table against Studio's rules, one event for one thing that happens, the
/// freeze of a blow, and the beds of day, night and rain.</summary>
public sealed class EffectsTests
{
    MarshBoot boot;
    MarshCues cues;
    readonly List<string> heard = new List<string>();

    static string Inputs => Environment.GetEnvironmentVariable("LUMA_MARSH_IN") ?? "";
    static string Results => Environment.GetEnvironmentVariable("LUMA_MARSH_OUT") ?? "";

    [Serializable] class Frame { public int ms; public string day, night; }
    [Serializable] class Effect { public string id; public int w, h, pivotX, pivotY; public Frame[] frames; }
    [Serializable] class Row { public string @event, surface, asset; public int row; }
    [Serializable] class Take { public int count, last, take; public double roll; }
    [Serializable] class Sound { public string id; public int samples; public bool loop; public double peak; }
    [Serializable] class Expected { public Effect[] effects; public Row[] rows; public Take[] takes; public Sound[] sounds; }
    static Expected Studio() => JsonUtility.FromJson<Expected>(File.ReadAllText(Path.Combine(Inputs, "effects-expected.json")));

    [SetUp]
    public void Setup()
    {
        if (!File.Exists(Path.Combine(Inputs, "effects-expected.json"))) Assert.Ignore("Run run-marsh.ps1 -Effects");
        Open();
    }

    void Open(bool house = true)
    {
        var go = new GameObject("Effects test");
        go.SetActive(false);
        boot = go.AddComponent<MarshBoot>();
        boot.ManualStep = boot.Effects = true;
        boot.House = boot.Interface = house;
        go.SetActive(true);
        cues = boot.Cues;
        heard.Clear();
        // The ferryman and the toad walk about by themselves: their rows carry their ID and are kept apart.
        cues.Player.Played += (cue, take) => heard.Add(string.IsNullOrEmpty(cue.asset) ? cue.eventName : cue.asset + ":" + cue.eventName);
    }

    [TearDown]
    public void Cleanup()
    {
        LumaNight.Set(false);
        LumaBackdrop.Rain = false;
        if (boot) UnityEngine.Object.DestroyImmediate(boot.gameObject);
    }

    MeasureSim Sim => boot.View.Sim;
    void Step(MeasureButtons held, int count = 1) { for (int i = 0; i < count; i++) boot.View.Step(held); }
    int Count(string name) => heard.Count(h => h == name);
    int Players => heard.Count(h => !h.Contains(":"));
    const string ToadId = "mistfen-bog-toad:";
    LumaActor Toad => boot.Actors.Single(a => a.role == "creature");
    LumaActor Ferryman => boot.Actors.Single(a => a.role == "npc");

    /// <summary>Walks on foot, over the steps of the house, to a column.</summary>
    void WalkTo(double x)
    {
        for (int i = 0; i < 4000 && Math.Abs(Sim.X - x) > 1; i++) Step(Sim.X < x ? Right : Left);
        Step(None, 40);
        Assert.AreEqual(x, Sim.X, 3, "walked to the place");
    }

    static Color32 Ink(string hex, int i) { uint v = Convert.ToUInt32(hex.Substring(i * 8, 8), 16); return new Color32((byte)(v >> 24), (byte)(v >> 16), (byte)(v >> 8), (byte)v); }
    static bool Same(Color32 a, Color32 b) => a.r == b.r && a.g == b.g && a.b == b.b;

    Color32[] Shot() { var t = boot.View.Capture(); var all = t.GetPixels32(); UnityEngine.Object.DestroyImmediate(t); return all; }

    [Test]
    public void TheTableAnswersAsStudioDoes()
    {
        var studio = Studio();
        var table = cues.Player.Table;
        foreach (var q in studio.rows) Assert.AreEqual(q.row, Array.IndexOf(table.cues, table.Find(q.@event, q.surface, q.asset)), $"{q.@event} on '{q.surface}' by '{q.asset}'");
        foreach (var q in studio.takes) Assert.AreEqual(q.take, LumaCueTable.NextTake(q.count, q.last, q.roll), $"{q.count} {q.last} {q.roll}");
        var clips = table.cues.SelectMany(c => c.sounds).Distinct().ToDictionary(c => c.name);
        foreach (var s in studio.sounds) Assert.AreEqual(s.samples, clips[s.id].samples, s.id);
        foreach (var c in table.cues) Assert.AreEqual(c.sounds.Length == 1 && studio.sounds.First(s => s.id == c.sounds[0].name).loop, c.loop, c.eventName);
    }

    /// <summary>One fault each; nothing of such a package may reach the disk.</summary>
    [Test]
    public void TheImporterRefusesBrokenSoundsAndRows()
    {
        var zips = Directory.GetFiles(Path.Combine(Inputs, "broken"), "*.zip");
        Assert.AreEqual(12, zips.Length);
        foreach (string zip in zips)
        {
            string name = Path.GetFileNameWithoutExtension(zip), folder = Path.Combine(Application.temporaryCachePath, "luma-" + Guid.NewGuid().ToString("N") + "-draft");
            try
            {
                if (name == "good") { Assert.Greater(LumaSpritePackage.ImportUnityPackageZip(zip, folder).WrittenFiles, 5); continue; }
                var error = Assert.Catch(() => LumaSpritePackage.ImportUnityPackageZip(zip, folder), name);
                StringAssert.Contains(name + (name == "CUES_WITHOUT_SOUNDS" ? "" : " "), error.Message);
                Assert.IsFalse(Directory.Exists(folder), name);
            }
            finally { if (Directory.Exists(folder)) Directory.Delete(folder, true); }
        }
    }

    [Test]
    public void ShortSoundsKeepTheirLevel()
    {
        var clips = cues.Player.Table.cues.SelectMany(c => c.sounds).Distinct().ToDictionary(c => c.name);
        foreach (var s in Studio().sounds.Where(s => !s.loop))
        {
            var data = new float[s.samples];
            Assert.IsTrue(clips[s.id].GetData(data, 0), s.id);
            Assert.AreEqual(s.peak, data.Max(v => Math.Abs(v)), 1e-4, s.id);
            Assert.AreEqual(0, data[0], 1e-6, s.id); Assert.AreEqual(0, data[^1], 1e-6, s.id);
        }
    }

    /// <summary>Every frame of every effect, by day and night, facing both ways, in the picture the player sees.</summary>
    [Test]
    public void EveryEffectIsPixelForPixelStudios([Values(false, true)] bool night)
    {
        LumaNight.Set(night);
        boot.View.SetNight(night);
        boot.Backdrop.Manual = true;
        boot.View.Apply();
        // In the open sky of the picture, away from the HUD, so nothing stands in front.
        cues.Player.SortingOrder = 900;
        const int x = 200, up = 120;
        var before = Shot();
        int width = 320, left = boot.View.CameraLeft, seen = 0;
        foreach (var effect in Studio().effects)
            foreach (int facing in new[] { 1, -1 })
            {
                var row = cues.Player.Table.cues.First(c => c.effect && c.effect.name == effect.id);
                Assert.IsTrue(cues.Player.Play(row.eventName, left + x, up, facing, row.surface, row.asset));
                for (int f = 0; f < effect.frames.Length; f++)
                {
                    var now = Shot();
                    string want = night ? effect.frames[f].night : effect.frames[f].day;
                    var expected = (Color32[])before.Clone();
                    for (int i = 0; i < effect.w * effect.h; i++)
                    {
                        var ink = Ink(want, i);
                        if (ink.a == 0) continue;
                        int column = x + facing * (i % effect.w - effect.pivotX), line = up + effect.pivotY - 1 - i / effect.w;
                        expected[line * width + column] = ink;
                        seen++;
                    }
                    int wrong = Enumerable.Range(0, now.Length).Count(i => !Same(now[i], expected[i]));
                    Assert.AreEqual(0, wrong, $"{effect.id} frame {f} facing {facing}");
                    cues.Player.Advance(effect.frames[f].ms);
                }
                Assert.AreEqual(0, cues.Player.EffectsOn, effect.id + " is over");
            }
        Assert.Greater(seen, 5000);
    }

    [Test]
    public void ARunStepsOnceForEveryFootThatComesDown()
    {
        WalkTo(16);
        heard.Clear();
        // 8 frames of 80 ms, a foot in frames 3 and 7, over three loops of the clip and then cut off in the middle.
        int steps = 0, frame = -1;
        for (int i = 0; i < 64 * 3 + 30; i++)
        {
            Step(Right);
            if (Sim.ClipName == "Run" && Sim.Frame != frame) { frame = Sim.Frame; if (frame is 3 or 7) steps++; }
        }
        Assert.GreaterOrEqual(steps, 6);
        Step(None, 60);
        Assert.AreEqual(steps, Count("step"));
    }

    [Test]
    public void GroundTellsWoodFromGrassAndGivesOneSoundAtTheEdge()
    {
        WalkTo(10);
        Assert.AreEqual("grass", cues.Ground(Sim.X, Sim.Y));
        var answers = new List<string>();
        cues.Player.Played += (cue, take) => { if (cue.eventName == "step" && cue.asset == "") answers.Add(cue.surface); };
        for (int i = 0; i < 1200 && Sim.X < 160; i++) { int before = Players; Step(Right); Assert.LessOrEqual(Players - before, 1, "one event in one step of the simulation"); }
        Assert.AreEqual("wood", cues.Ground(Sim.X, Sim.Y));
        Assert.AreEqual("grass", answers.First());
        Assert.AreEqual("wood", answers.Last());
        Assert.IsTrue(answers.All(a => a == "grass" || a == "wood" || a == ""), string.Join(",", answers));
    }

    /// <summary>The same input at 30 and 144 FPS and in long frames raises the same events in the same order.</summary>
    [Test]
    public void EventsDoNotDependOnTheFrameRate()
    {
        List<string> Play(double fps)
        {
            UnityEngine.Object.DestroyImmediate(boot.gameObject);
            Open();
            double t = 0;
            (double from, double to, MeasureButtons held, MeasureButtons once)[] script =
            {
                (0.2, 1.4, Right, None), (1.5, 1.5, None, Jump), (3.2, 3.2, None, Attack), (4.6, 4.6, None, Dash), (6, 6, None, Hurt), (7, 7, None, Slide), (8.2, 8.2, None, Jump),
            };
            var sent = new HashSet<int>();
            while (t < 10)
            {
                double dt = Math.Min(1 / fps, 0.25);
                var held = None; var pressed = None;
                for (int i = 0; i < script.Length; i++)
                {
                    if (t >= script[i].from && t < script[i].to) held |= script[i].held;
                    if (t >= script[i].from && sent.Add(i)) pressed |= script[i].once;
                }
                boot.View.Advance(dt, held, pressed);
                cues.Advance((float)(dt * 1000));
                t += dt;
            }
            return heard.Where(h => !h.Contains(":")).ToList();
        }
        var slow = Play(30);
        foreach (string name in new[] { "step", "jump", "land", "swing", "dash", "slide", "hurt" }) Assert.Greater(slow.Count(h => h == name), 0, name);
        Assert.AreEqual(2, slow.Count(h => h == "jump")); Assert.AreEqual(1, slow.Count(h => h == "swing")); Assert.AreEqual(1, slow.Count(h => h == "dash")); Assert.AreEqual(1, slow.Count(h => h == "hurt"));
        // The walk ends on the tick of a frame, so its last step may differ; what is pressed once must not.
        string Once(List<string> all) => string.Join(",", all.Where(h => h != "step"));
        Assert.AreEqual(Once(slow), Once(Play(144)));
        Assert.AreEqual(Once(slow), Once(Play(4))); // 250 ms, the longest frame the view takes whole
    }

    [Test]
    public void JumpLandDashAndSwingComeAtTheirMoment()
    {
        WalkTo(160);
        heard.Clear();
        Step(Jump);
        Step(None, 24); Assert.AreEqual(0, Count("jump"), "still crouching for the leap");
        Step(None, 4); Assert.AreEqual(1, Count("jump")); Assert.IsFalse(Sim.Grounded);
        Step(None, 70); Assert.AreEqual(0, Count("land"));
        Step(None, 20); Assert.AreEqual(1, Count("land")); Assert.IsTrue(Sim.Grounded);
        Step(None, 60); Assert.AreEqual(2, Players, string.Join(",", heard));
        Step(Attack);
        int sound = 0, blade = 0;
        for (int i = 1; blade == 0 && i < 100; i++) { Step(None); if (sound == 0 && Count("swing") == 1) sound = i; if (Sim.HitBox.w > 0) blade = i; }
        Assert.Greater(sound, 0); Assert.AreEqual(MarshCues.SwingLeadMs, (blade - sound) * MeasureSim.StepMs, "the sound leads the blade, link or not");
        Step(None, 80); Assert.AreEqual(1, Count("swing"));
        Step(Dash); Assert.AreEqual(1, Count("dash"));
        Step(None, 110); Assert.AreEqual(1, Count("dash"));
    }

    /// <summary>One blow: a spark where the boxes meet, 50 ms of stillness, one colour, then the toad goes on.</summary>
    [Test]
    public void ABlowFreezesFiveSteps()
    {
        var toad = Toad;
        WalkTo(toad.PixelX - 30);
        for (int i = 0; i < 400 && Math.Abs(toad.PixelX - Sim.X) > 34; i++) Step(toad.PixelX > Sim.X ? Right : Left);
        Step(toad.PixelX > Sim.X ? Right : Left);
        Step(None, 30);
        heard.Clear();
        boot.View.Advance(0.01, Attack, Attack);
        for (int i = 0; i < 80 && !boot.View.Frozen; i++) boot.View.Advance(0.01, Attack, None);
        Assert.IsTrue(boot.View.Frozen, "the blow landed");
        Assert.AreEqual(1, Count(ToadId + "strike"));
        Assert.AreEqual(1, toad.Hits);
        var flash = toad.body.sprite;
        Assert.IsTrue(flash.name == "" || flash.texture.name.EndsWith("flash"), "one light colour");
        Assert.LessOrEqual(flash.texture.GetPixels32().Where(c => c.a > 0).Distinct().Count(), 2);
        string still = Sim.Snapshot();
        var (bx, by, bw, bh) = Sim.HitBox;
        var spark = cues.GetComponentsInChildren<SpriteRenderer>().Single(s => s.enabled && s.sprite.name.StartsWith("mistfen-fx-hit")).transform.localPosition * 32;
        Assert.IsTrue(spark.x >= bx && spark.x <= bx + bw + 1 && spark.y >= by && spark.y <= by + bh, $"spark {spark} in the blade {Sim.HitBox}");
        // The blow changes the toad's pose but not its place, so the box it was struck on is one of its hop.
        var centres = toad.clips.Single(c => c.action == "move").frames.SelectMany(f => f.hurt).Select(toad.OnMap).Where(b => b.Overlaps(new RectInt(bx, by, bw, bh)))
            .Select(b => { b.ClampToBounds(new RectInt(bx, by, bw, bh)); return new Vector2Int(b.x + b.width / 2, b.y + b.height / 2); }).ToArray();
        var hit = new Vector2Int(Mathf.RoundToInt(spark.x) - (Sim.Facing < 0 ? 1 : 0), Mathf.RoundToInt(spark.y));
        CollectionAssert.Contains(centres, hit, "the middle of where the two boxes meet");
        int x = toad.PixelX, effects = cues.Player.EffectsOn;
        Assert.Greater(effects, 0);
        boot.View.Advance(0.04, None, None);
        Assert.AreEqual(still, Sim.Snapshot()); Assert.AreEqual(x, toad.PixelX); Assert.IsTrue(boot.View.Frozen);
        cues.Advance(40);
        boot.View.Advance(0.01, None, None);
        Assert.AreEqual(still, Sim.Snapshot(), "five steps of 10 ms"); Assert.IsFalse(boot.View.Frozen);
        boot.View.Advance(0.01, None, None);
        Assert.AreNotEqual(still, Sim.Snapshot());
        Assert.IsFalse(toad.body.sprite.texture.name.EndsWith("flash"));
        for (int i = 0; i < 60; i++) boot.View.Advance(0.01, None, None);
        Assert.AreEqual(1, Count(ToadId + "strike"), "one swing, one blow");
    }

    [Test]
    public void AKeyPressedAgainDuringTheFreezeIsANewPress()
    {
        WalkTo(160);
        heard.Clear();
        boot.View.Advance(0.01, Jump, Jump);
        for (int i = 0; i < 140; i++) boot.View.Advance(0.01, Jump, None);
        Assert.AreEqual(1, Count("jump")); Assert.IsTrue(Sim.Grounded);
        boot.View.Freeze(5);
        boot.View.Advance(0.02, None, None);
        boot.View.Advance(0.03, Jump, Jump); // up and down again, held on
        for (int i = 0; i < 40; i++) boot.View.Advance(0.01, Jump, None);
        Assert.AreEqual(2, Count("jump"));
    }

    [Test]
    public void ThreeBlowsTurnTheToadIntoMudOnce()
    {
        var toad = Toad;
        Step(None, 1200);
        Assert.Greater(Count(ToadId + "croak"), 0, "it calls while it lives");
        heard.Clear();
        for (int i = 0; i < 3; i++) { Assert.IsTrue(toad.Hit()); Step(None, 70); }
        Assert.IsTrue(toad.Defeated);
        Step(None, 300);
        Assert.AreEqual(1, Count(ToadId + "defeated"));
        heard.Clear();
        Step(None, 1200);
        Assert.AreEqual(0, Count(ToadId + "croak"), "a toad that is gone is silent");
    }

    /// <summary>The deck of the house has no gap, so the fall happens between the docks of the marsh map, with the same table.</summary>
    [Test]
    public void AFallIntoDeepWaterSplashesOnceOnTheWaterLine()
    {
        for (int x = 88; x < 232; x += 13) Assert.AreEqual(21, cues.WaterTop(x, 15), "house: row 187 of 208 from the top, at " + x);
        Assert.IsNull(cues.WaterTop(30, 30), "no water in the bank");
        UnityEngine.Object.DestroyImmediate(boot.gameObject);
        Open(false);
        double low = 0, column = 0;
        for (int i = 0; i < 6000 && Sim.Falls == 0; i++)
        {
            (low, column) = (Sim.Y, Sim.X);
            // Jumps over the mud step in the shallows and walks off the first dock.
            Step(Sim.X < 480 && i % 90 == 0 ? Right | Jump : Right);
        }
        Assert.AreEqual(1, Sim.Falls);
        Assert.AreEqual(1, Count("splash"), string.Join(",", heard));
        var picture = cues.GetComponentsInChildren<SpriteRenderer>().First(s => s.enabled && s.sprite.name.StartsWith("mistfen-fx-splash"));
        var at = picture.transform.localPosition * 32;
        Debug.Log($"LUMA_SPLASH at {at.x},{at.y}; the body went under at {column:F1},{low:F1}");
        Assert.AreEqual(column, at.x, 1.5);
        Assert.AreEqual(cues.WaterTop(column, low), Mathf.RoundToInt(at.y));
        Assert.Greater(at.y, low);
        Step(Right, 5);
        Assert.AreEqual(1, Count("splash"));
    }

    [Test]
    public void PropsSoundWhenUsedAndNeverWhenTheSceneLoads()
    {
        // Nothing sounded while the scene came up either: no short voice was ever needed.
        Assert.IsTrue(cues.GetComponents<AudioSource>().All(s => s.loop)); Assert.AreEqual(0, cues.Player.EffectsOn);
        var door = boot.Props.Single(p => p.name == "door"); var chest = boot.Props.Single(p => p.name == "chest"); var lamp = boot.Props.Single(p => p.name == "lamp");
        door.Press(); door.Advance(200); door.Press(); door.Advance(200);
        Assert.AreEqual("door-open,door-close", string.Join(",", heard)); heard.Clear();
        chest.Press(); Assert.AreEqual("chest-open", string.Join(",", heard));
        chest.Advance(200); Assert.AreEqual("chest-open,chest-full", string.Join(",", heard));
        chest.Advance(5000); chest.Press(); Assert.AreEqual(2, heard.Count, "empty now, and silent"); heard.Clear();
        string lit = lamp.Current;
        lamp.Press(); lamp.Press();
        Assert.AreEqual(lit == "on" ? "lamp-off,lamp-on" : "lamp-on,lamp-off", string.Join(",", heard)); heard.Clear();
        boot.Ui.StartOver();
        Assert.AreEqual(0, heard.Count, "starting over is silent"); Assert.AreEqual(0, cues.Player.EffectsOn);
    }

    [Test]
    public void ActorsAreHeardFromWhereThePlayerStandsNow()
    {
        int events = 0;
        foreach (var actor in boot.Actors) actor.Raised += _ => { events++; Assert.AreEqual(Sim.X, cues.Player.ListenerX); };
        for (int i = 0; i < 8; i++) { Step(Right, 100); Step(Left, 100); }
        Assert.Greater(events, 0, "an actor stepped while the player ran");
    }

    [Test]
    public void TheInterfaceSounds()
    {
        boot.Ui.ToggleBag(); boot.Ui.Pick(1, 0); boot.Ui.Pick(0, -1); boot.Ui.ToggleBag();
        Assert.AreEqual("bag-open,slot", string.Join(",", heard), "a move against the edge is no move"); heard.Clear();
        var coin = boot.Ui.Pickups.Single(p => p.item == boot.Ui.Coin);
        WalkTo(coin.transform.localPosition.x * 32);
        heard.Clear();
        boot.Ui.Use();
        Assert.AreEqual(1, Count("pickup-coin")); Assert.IsFalse(coin.gameObject.activeSelf);
        var ferryman = Ferryman;
        for (int i = 0; i < 4000 && Math.Abs(ferryman.X - Sim.X) > 2; i++) Step(Sim.X < ferryman.X ? Right : Left);
        heard.Clear();
        boot.Ui.Use();
        Assert.IsTrue(boot.Ui.Speaker, "talking");
        boot.Ui.Advance(MarshInterface.LetterMs * 9 + 1);
        Assert.AreEqual(3, Count("talk-letter"), "every third letter");
    }

    [Test]
    public void BedsFadeFromDayToNightAndRainLiesOverThem()
    {
        var player = cues.Player;
        cues.Advance(LumaCuePlayer.FadeMs);
        Assert.AreEqual(1, player.BedLevel("ambient-day")); Assert.AreEqual(0, player.BedLevel("ambient-night")); Assert.AreEqual(0, player.BedLevel("ambient-rain"));
        LumaNight.Set(true); LumaBackdrop.Rain = true;
        float last = 1;
        for (int i = 0; i < 15; i++)
        {
            cues.Advance(100);
            float day = player.BedLevel("ambient-day"), night = player.BedLevel("ambient-night");
            Assert.Less(last - day, 0.1f, "no cut"); Assert.AreEqual(1, day + night, 1e-3);
            last = day;
        }
        Assert.AreEqual(0, player.BedLevel("ambient-day"), 1e-4); Assert.AreEqual(1, player.BedLevel("ambient-rain"), 1e-4);
        Assert.AreEqual(1, LumaCuePlayer.Loudness(0)); Assert.AreEqual(1, LumaCuePlayer.Loudness(-96)); Assert.AreEqual(0, LumaCuePlayer.Loudness(360)); Assert.AreEqual(0.5f, LumaCuePlayer.Loudness(228), 1e-4);
    }

    [Test]
    public void CuttingAClipLeavesItsEffectAlone()
    {
        var toad = Toad;
        Assert.IsTrue(cues.Player.Play("strike", toad.PixelX, 60, 1, null, "mistfen-bog-toad"));
        cues.Here("land");
        Assert.AreEqual(2, cues.Player.EffectsOn);
        toad.Hit(); toad.Hit(); toad.ResetActor(); Step(Hurt); Step(None, 3);
        boot.View.Select("Knight"); Step(None, 3);
        Assert.AreEqual(2, cues.Player.EffectsOn);
        cues.Player.Advance(2000);
        Assert.AreEqual(0, cues.Player.EffectsOn);
    }

    [Test]
    public void ManyCuesAtOnceStayWithinThePool()
    {
        for (int i = 0; i < 200; i++) cues.Player.Play("land", i, 100, 1, "wood");
        Assert.AreEqual(LumaCuePlayer.MaxEffects, cues.Player.EffectsOn);
        Assert.LessOrEqual(cues.GetComponents<AudioSource>().Length, LumaCuePlayer.MaxSounds + 3);
        cues.Player.Advance(5000);
        Assert.AreEqual(0, cues.Player.EffectsOn);
        var takes = new List<int>();
        cues.Player.Played += (cue, take) => takes.Add(take);
        for (int i = 0; i < 200; i++) cues.Player.Play("step", 0, 0, 1, "wood");
        Assert.AreEqual(4, takes.Distinct().Count());
        for (int i = 1; i < takes.Count; i++) Assert.AreNotEqual(takes[i - 1], takes[i]);
    }

    [Test]
    public void VolumeGoesRoundAndAPackageWithoutCuesStaysQuiet()
    {
        Assert.AreEqual(1, AudioListener.volume);
        Assert.AreEqual("Âm lượng 50%", cues.NextVolume()); Assert.AreEqual(0.5f, AudioListener.volume);
        Assert.AreEqual("Tắt tiếng", cues.NextVolume()); Assert.AreEqual(0, AudioListener.volume);
        Assert.AreEqual("Âm lượng 100%", cues.NextVolume());
        Assert.IsNull(MarshCues.Create(boot, "LumaSprite/mistfen-marsh"));
    }

    /// <summary>The scene with effects, for a look by the owner. Holds Ranger: local only.</summary>
    [Test]
    public void PicturesForReview()
    {
        if (Results == "") Assert.Ignore("No output folder");
        void Save(string name) { var t = boot.View.Capture(); File.WriteAllBytes(Path.Combine(Results, name + ".png"), t.EncodeToPNG()); UnityEngine.Object.DestroyImmediate(t); }
        boot.Ui.gameObject.SetActive(false);
        WalkTo(160);
        Step(Jump); Step(None, 110);
        for (int i = 0; i < 20 && Count("land") == 0; i++) Step(None);
        cues.Player.Advance(60); Save("effects-land");
        var toad = Toad;
        WalkTo(toad.PixelX - 30);
        boot.View.Advance(0.01, Attack, Attack);
        for (int i = 0; i < 80 && !boot.View.Frozen; i++) boot.View.Advance(0.01, None, None);
        Save("effects-strike");
        LumaNight.Set(true); boot.View.SetNight(true); boot.Backdrop.Apply(); cues.Player.Redraw(); Save("effects-strike-night");
    }
}
