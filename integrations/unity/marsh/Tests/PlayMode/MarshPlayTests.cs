using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using LumaMeasure;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.Tilemaps;
using static LumaMeasure.MeasureButtons;

public sealed class MarshPlayTests
{
    static readonly string[] Actors = { "Ranger", "Knight" };
    static readonly List<string> Notes = new List<string>();
    static string In => Environment.GetEnvironmentVariable("LUMA_MARSH_IN");
    static string Out => Environment.GetEnvironmentVariable("LUMA_MARSH_OUT");

    MarshBoot boot;
    MeasureManifest data;

    [UnitySetUp]
    public IEnumerator Load()
    {
        var go = new GameObject("Marsh test");
        go.SetActive(false);
        boot = go.AddComponent<MarshBoot>();
        boot.ManualStep = true;
        go.SetActive(true);
        data = MeasureManifest.Load();
        yield return null;
        Physics2D.SyncTransforms();
    }

    [TearDown]
    public void Unload()
    {
        UnityEngine.Object.DestroyImmediate(boot.gameObject);
        File.WriteAllLines(Path.Combine(Out, "notes.txt"), Notes);
    }

    static void Note(FormattableString line) { string text = line.ToString(CultureInfo.InvariantCulture); Notes.Add(text); Debug.Log("LUMA_MARSH_NOTE " + text); }

    MeasureSim Sim(string actor, int startX = MarshBoot.StartX)
    {
        var sim = new MeasureSim(data, actor, MarshBoot.ReadTerrain(boot.Map, startX)) { AuthoredJump = true, Anticipation = true, Links = true };
        sim.Reset();
        return sim;
    }

    static void Hold(MeasureSim sim, MeasureButtons buttons, int steps, Action each = null)
    {
        for (int i = 0; i < steps; i++) { sim.Step(buttons); each?.Invoke(); }
    }

    [Test]
    public void EveryCameraPositionShowsTheStudioMap()
    {
        var expected = new Texture2D(2, 2, TextureFormat.RGBA32, false);
        expected.LoadImage(File.ReadAllBytes(Path.Combine(In, "marsh-1.png")));
        Assert.AreEqual((960, 208), (expected.width, expected.height));
        boot.View.gameObject.SetActive(false);
        var camera = new GameObject("Probe camera").AddComponent<Camera>();
        camera.transform.SetParent(boot.transform, false);
        camera.orthographic = true;
        camera.orthographicSize = 208 / 64f;
        camera.aspect = 320f / 208;
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = Color.clear;
        camera.allowHDR = camera.allowMSAA = false;
        var target = new RenderTexture(320, 208, 24, RenderTextureFormat.ARGB32) { filterMode = FilterMode.Point };
        camera.targetTexture = target;
        var shot = new Texture2D(320, 208, TextureFormat.RGBA32, false);
        var want = expected.GetPixels32();
        long wrong = 0;
        string first = "";
        for (int left = 0; left <= 640; left++)
        {
            camera.transform.localPosition = new Vector3((left + 160) / 32f, 104 / 32f, -10);
            camera.Render();
            RenderTexture.active = target;
            shot.ReadPixels(new Rect(0, 0, 320, 208), 0, 0);
            var got = shot.GetPixels32();
            for (int y = 0; y < 208; y++)
                for (int x = 0; x < 320; x++)
                {
                    Color32 a = got[y * 320 + x], b = want[y * 960 + left + x];
                    if (a.a == b.a && (b.a == 0 || a.r == b.r && a.g == b.g && a.b == b.b)) continue;
                    if (wrong++ == 0) first = $"camera {left}, pixel {x},{y}: Unity {a}, Studio {b}";
                }
        }
        RenderTexture.active = null;
        camera.targetTexture = null;
        target.Release();
        Note($"Khớp hình: 641 vị trí camera, {wrong} pixel lệch");
        Assert.AreEqual(0, wrong, first);
    }

    /// <summary>Reads {"solid":[[..],..],"oneWay":[[..],..]}. JsonUtility has no nested arrays.</summary>
    static double[][] Columns(string json, string key)
    {
        int from = json.IndexOf("\"" + key + "\":[[", StringComparison.Ordinal) + key.Length + 5, to = json.IndexOf("]]", from, StringComparison.Ordinal);
        return json.Substring(from, to - from).Split(new[] { "],[" }, StringSplitOptions.None)
            .Select(c => c.Length == 0 ? new double[0] : c.Split(',').Select(v => double.Parse(v, CultureInfo.InvariantCulture)).ToArray()).ToArray();
    }

    [Test]
    public void CollidersMovementAndStudioAgreeOnEverySurface()
    {
        string json = File.ReadAllText(Path.Combine(In, "marsh-1.json"));
        double[][] solid = Columns(json, "solid"), oneWay = Columns(json, "oneWay");
        Assert.AreEqual(960, solid.Length);
        double worst = 0;
        int surfaces = 0;
        for (int x = 0; x < 960; x++)
            foreach (double top in solid[x].Concat(oneWay[x]))
            {
                surfaces++;
                float wx = (x + 0.5f) / 32, wy = (float)(top / 32);
                var hit = Physics2D.Raycast(new Vector2(wx, wy + 0.1f), Vector2.down, 0.2f);
                Assert.IsTrue(hit.collider, $"No collider at column {x}, height {top}");
                worst = Math.Max(worst, Math.Abs(hit.point.y * 32 - top));
                // A half pixel wide probe reads the same line the body centre walks on.
                double walk = boot.Terrain.Ground(x + 0.5, top + 0.01, 0.25, double.PositiveInfinity, out bool deck);
                Assert.AreEqual(top, walk, 0.13, $"Movement at column {x}");
                Assert.AreEqual(oneWay[x].Contains(top) && !solid[x].Contains(top), deck, $"One-way flag at column {x}");
            }
        Note($"Khớp va chạm: {surfaces} mặt đứng trên 960 cột, collider lệch nhiều nhất {worst:F3} px");
        Assert.Less(worst, 0.6);
        // Nothing but the surfaces above may hold a body: sample open air and water.
        foreach (var t in boot.Map.GetComponentsInChildren<Tilemap>())
            foreach (var cell in t.cellBounds.allPositionsWithin)
                if (t.GetTile<LumaTile>(cell) is LumaTile tile && tile.collision == "empty")
                    Assert.IsTrue(t.GetColliderType(cell) == Tile.ColliderType.None, tile.name + " must not collide");
    }

    [Test]
    public void RandomPlayNeverGetsStuckOrFallsThrough([ValueSource(nameof(Actors))] string actor)
    {
        MeasureButtons[] keys = { Left, Right, Left, Right, Jump, Jump, Down, Dash, Slide, Attack, Hurt };
        int respawns = 0;
        for (int seed = 1; seed <= 20; seed++)
        {
            var random = new System.Random(seed);
            var sim = Sim(actor);
            sim.StepUp = seed % 2 == 0;
            var held = None;
            for (int i = 0; i < 6000; i++)
            {
                if (random.Next(12) == 0) held = keys[random.Next(keys.Length)] | (random.Next(2) == 0 ? keys[random.Next(4)] : None) | (random.Next(6) == 0 ? Down : None);
                double x = sim.X, y = sim.Y;
                bool grounded = sim.Grounded;
                int falls = sim.Falls;
                sim.Step(held);
                string at = $"{actor} seed {seed} step {i} {sim.Snapshot()}";
                Assert.IsTrue(sim.X >= 8 && sim.X <= 952 && sim.Y >= 0 && sim.Y < 208, at);
                Assert.IsTrue(boot.Terrain.Fits(sim.X, sim.Y, 8, sim.ColliderHeight), "Inside the ground. " + at);
                if (sim.Falls != falls) { respawns++; continue; }
                if (!grounded || !sim.Grounded) continue;
                double rise = Math.Abs(sim.Y - y), run = Math.Abs(sim.X - x);
                bool stepped = sim.StepUp && Math.Abs(rise - 8) <= 0.6;
                Assert.IsTrue(stepped || rise <= run * 0.5 + 0.001, $"Jitter {rise:F3} over {run:F3}. " + at);
            }
            Hold(sim, None, 300);
            double from = sim.X, far = 0;
            foreach (var way in new[] { Right, Left })
                for (int i = 0; i < 200; i++) { sim.Step(way | (i % 60 == 0 ? Jump : None)); far = Math.Max(far, Math.Abs(sim.X - from)); }
            Assert.Greater(far, 8, $"{actor} seed {seed} is stuck at {sim.Snapshot()}");
        }
        Note($"{actor}: 20 chuỗi × 6.000 bước, không kẹt, không lọt sàn, không rung. Về bờ {respawns} lần");
    }

    [Test]
    public void SlopesKeepSpeedAndFollowTheGround([ValueSource(nameof(Actors))] string actor)
    {
        // Flat grass, up the slope at 96-128, plateau at 80 px.
        var sim = Sim(actor);
        Assert.AreEqual(64, sim.Y, 1e-6);
        Hold(sim, Right, 100);
        Assert.AreEqual(140, sim.X, 0.01);
        Assert.AreEqual(80, sim.Y, 1e-6);
        Assert.AreEqual(MeasureState.Run, sim.State);
        Hold(sim, Left, 70, () => Assert.IsTrue(sim.Grounded && sim.State != MeasureState.Fall, "Must not leave the ground going down"));
        Assert.AreEqual(64, sim.Y, 1e-6);

        foreach (var (button, distance) in new[] { (Dash, 132), (Slide, 106) })
        {
            sim = Sim(actor, 236);
            double start = sim.X;
            sim.Step(button | Right);
            Hold(sim, None, 130, () => Assert.IsTrue(sim.Grounded, $"{button} must stay on the slope"));
            Assert.AreEqual(distance, sim.X - start, 1.01, $"{button} distance over a downhill slope");
            Assert.AreEqual(64, sim.Y, 1e-6);
        }
    }

    [Test]
    public void JumpsWorkAtTheFootMiddleAndTopOfASlope([ValueSource(nameof(Actors))] string actor)
    {
        double apex = actor == "Ranger" ? 15 : 13;
        foreach (int x in new[] { 96, 104, 112, 120, 128 })
            foreach (var way in new[] { None, Right, Left })
            {
                var sim = Sim(actor, x);
                double ground = sim.Y, high = ground;
                sim.Step(Jump);
                Hold(sim, None, 27);
                for (int i = 0; i < 110; i++) { sim.Step(i < 60 ? way : None); high = Math.Max(high, sim.Y); }
                Assert.IsTrue(sim.Grounded, $"{actor} from {x} {way}");
                Assert.GreaterOrEqual(high - ground, apex - 0.6, $"{actor} from {x} {way}");
            }
    }

    [Test]
    public void HalfStepNeedsAJumpUnlessStepUpIsOn([ValueSource(nameof(Actors))] string actor)
    {
        var sim = Sim(actor, 140);
        Hold(sim, Right, 60);
        Assert.AreEqual(152, sim.X, 0.01, "Stops at the 8 px step");
        sim.Step(Jump | Right);
        Hold(sim, Right, 95);
        Assert.Greater(sim.X, 170);
        Assert.AreEqual(88, sim.Y, 1e-6);

        sim = Sim(actor, 140);
        sim.StepUp = true;
        double drawn = sim.Y;
        Hold(sim, Right, 40, () =>
        {
            double next = sim.Y - sim.Lift;
            Assert.LessOrEqual(next - drawn, 1.001, "The drawn body rises smoothly");
            drawn = next;
        });
        Assert.AreEqual(180, sim.X, 0.01);
        Assert.AreEqual(88, sim.Y, 1e-6);
    }

    [Test]
    public void WalkingOntoTheDockNeedsNoJump([ValueSource(nameof(Actors))] string actor)
    {
        Assert.IsTrue(boot.View.Sim.StepUp, "The owner chose automatic steps");
        var sim = Sim(actor, 390);
        sim.StepUp = true;
        double drawn = sim.Y;
        Hold(sim, Right, 160, () =>
        {
            Assert.LessOrEqual(sim.Y - sim.Lift - drawn, 1.001, "The drawn body rises smoothly");
            drawn = sim.Y - sim.Lift;
        });
        Assert.AreEqual((0, 550, 64), (sim.Falls, (int)Math.Round(sim.X), (int)sim.Y));
    }

    [Test]
    public void DockCanBeDroppedThroughAndDeepWaterReturnsToSafeGround([ValueSource(nameof(Actors))] string actor)
    {
        var sim = Sim(actor, 520);
        Assert.AreEqual(64, sim.Y, 1e-6);
        Assert.IsTrue(sim.Grounded);
        Hold(sim, None, 5);
        Hold(sim, Jump, 1);
        Hold(sim, None, 120);
        Assert.AreEqual(64, sim.Y, 1e-6, "A jump lands on the dock again");
        Hold(sim, Down, 10);
        sim.Step(Down | Jump);
        double low = sim.Y;
        int steps = 0;
        while (sim.Falls == 0 && steps++ < 200) { sim.Step(None); low = Math.Min(low, sim.Y); }
        Assert.AreEqual(1, sim.Falls, "Deep water sends the body back");
        Assert.Less(low, 55);
        Assert.AreEqual(520, sim.X, 1.01);
        Assert.AreEqual(64, sim.Y, 1e-6);

        // Shallow water is ordinary ground at 48 px.
        sim = Sim(actor, 390);
        Hold(sim, Right, 200);
        Assert.AreEqual(0, sim.Falls);
        Assert.AreEqual(48, sim.Y, 1e-6);
        Assert.AreEqual(408, sim.X, 0.01, "Stops at the mud step in the water");

        // The gap between the docks: a running jump clears it, walking off does not.
        sim = Sim(actor, 500);
        Hold(sim, Right, 120);
        Assert.GreaterOrEqual(sim.Falls, 1);
        sim = Sim(actor, 500);
        for (int i = 0; sim.X < 536 && i < 100; i++) sim.Step(Right);
        sim.Step(Right | Jump);
        Hold(sim, Right, 90);
        Assert.AreEqual(0, sim.Falls, "Running jump across the gap");
        Assert.Greater(sim.X, 592);
    }

    [Test]
    public void TheWholeMapCanBeCrossedBothWays([ValueSource(nameof(Actors))] string actor)
    {
        foreach (var (start, way, goal) in new[] { (40, Right, 940), (940, Left, 20) })
        {
            var sim = Sim(actor, start);
            int steps = 0;
            double last = sim.X;
            bool back = false;
            while ((way == Right ? sim.X < goal : sim.X > goal) && steps++ < 4000)
            {
                bool blocked = Math.Abs(sim.X - last) < 0.01;
                last = sim.X;
                // Jump at walls, onto the dock and shortly before the gap, as a player would. The launch covers 26 px.
                bool gap = way == Right ? sim.X > 430 && sim.X < 440 || sim.X > 532 && sim.X < 540 : sim.X > 612 && sim.X < 620;
                // Too close to the edge to launch: walk back for a run-up.
                if (sim.Grounded && sim.State != MeasureState.Launch && (way == Right ? sim.X > 541 && sim.X < 566 : sim.X > 586 && sim.X < 611)) back = true;
                if (way == Right && sim.Grounded && sim.State != MeasureState.Launch && sim.Y == 56 && sim.X > 441) back = true;
                if (way == Right ? sim.X < 515 && sim.Y > 60 || sim.X < 430 : sim.X > 637) back = false;
                if (back) { sim.Step(way == Right ? Left : Right); continue; }
                sim.Step(way | ((blocked || gap) && steps % 2 == 0 ? Jump : None));
            }
            Note($"{actor}: đi hết bản đồ sang {(way == Right ? "phải" : "trái")} trong {steps * 10 / 1000.0:F1} giây, rơi nước {sim.Falls} lần");
            Assert.Less(steps, 4000, $"{actor} {way}: {sim.Snapshot()}");
        }
    }

    [Test]
    public void FeetOnTheSlopeAreMeasured([ValueSource(nameof(Actors))] string actor)
    {
        foreach (string name in new[] { "Idle", "Run" })
        {
            var clip = data.Clip(actor, name);
            double gap = 0;
            foreach (var f in clip.frames)
                foreach (var (on, x) in new[] { (f.contacts.Contains("N"), f.footNX), (f.contacts.Contains("F"), f.footFX) })
                {
                    if (!on) continue;
                    gap = Math.Max(gap, Math.Abs(x - clip.pivotX) * 0.5);
                }
            Note($"{actor} {name}: cổ chân trụ cao hoặc thấp hơn mặt dốc nhiều nhất {gap:F1} px");
        }
        var run = data.Clip(actor, "Run");
        double drift = 0;
        for (int i = 0; i < run.frames.Length; i++)
        {
            var a = run.frames[i]; var b = run.frames[(i + 1) % run.frames.Length];
            if (a.contacts.Any(c => b.contacts.Contains(c))) drift = Math.Max(drift, a.ms / 1000.0 * 100 * 0.5);
        }
        Note($"{actor} Run: chân trụ dịch dọc theo dốc nhiều nhất {drift:F1} px giữa hai khung trụ");
    }

    [Test]
    public void Shots([ValueSource(nameof(Actors))] string actor)
    {
        boot.View.Select(actor);
        boot.View.Sim.StepUp = false;
        var sim = boot.View.Sim;
        void Shot(string name)
        {
            var shot = boot.View.Capture();
            File.WriteAllBytes(Path.Combine(Out, $"{actor}-{name}.png"), shot.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(shot);
        }
        Hold(sim, None, 5); Shot("start");
        for (int i = 0; sim.X < 108 && i < 200; i++) sim.Step(Right);
        Shot("slope-run");
        Hold(sim, None, 40); Shot("slope-idle");
        for (int i = 0; sim.X < 400 && i < 2000; i++) sim.Step(Right | (i % 50 == 0 ? Jump : None));
        Hold(sim, None, 40); Shot("shallow");
        for (int i = 0; sim.X < 500 && i < 2000; i++) sim.Step(Right | (i % 50 == 0 ? Jump : None));
        Hold(sim, None, 40); Shot("dock");
    }
}
