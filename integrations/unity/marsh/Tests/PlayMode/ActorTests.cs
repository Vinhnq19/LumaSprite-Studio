using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using LumaMeasure;
using NUnit.Framework;
using UnityEngine;
using static LumaMeasure.MeasureButtons;

/// <summary>T16E2: the ferryman, the bog toad and the hand lamp as imported, against what Studio draws and says.</summary>
public sealed class ActorTests
{
    MarshBoot boot;
    LumaActor npc, toad;

    static string Inputs => Environment.GetEnvironmentVariable("LUMA_MARSH_IN") ?? "";
    static string Results => Environment.GetEnvironmentVariable("LUMA_MARSH_OUT") ?? "";

    [Serializable] class Spot { public string frame, name, kind; public int x, y, w, h; }
    [Serializable] class Shot { public string action, name; public int frame; }
    [Serializable] class StudioActor { public string id, placement; public int pivotX; public Shot[] order; public Spot[] points, boxes; }
    [Serializable] class Expected { public int cell, atX, atY; public StudioActor[] actors; }
    static Expected Studio() => JsonUtility.FromJson<Expected>(File.ReadAllText(Path.Combine(Inputs, "actors-expected.json")));

    [SetUp]
    public void Setup()
    {
        if (!File.Exists(Path.Combine(Inputs, "house-5-again.zip"))) Assert.Ignore("Run run-marsh.ps1 -Actors");
        var go = new GameObject("Actor test");
        go.SetActive(false);
        boot = go.AddComponent<MarshBoot>();
        boot.ManualStep = boot.House = true;
        go.SetActive(true);
        npc = boot.Actors.Single(a => a.name == "ferryman");
        toad = boot.Actors.Single(a => a.name == "toad");
    }

    [TearDown]
    public void Cleanup()
    {
        LumaNight.Set(false);
        if (boot) UnityEngine.Object.DestroyImmediate(boot.gameObject);
    }

    static LumaActor.Clip Clip(LumaActor actor, string action) => actor.clips.Single(c => c.action == action);

    [Test]
    public void EveryFrameMatchesStudioInBothDirectionsDayAndNight()
    {
        var studio = Studio();
        int cell = studio.cell;
        var camera = new GameObject("Cell camera").AddComponent<Camera>();
        var target = new RenderTexture(cell, cell, 24, RenderTextureFormat.ARGB32) { filterMode = FilterMode.Point, antiAliasing = 1 };
        var read = new Texture2D(cell, cell, TextureFormat.RGBA32, false);
        var sheet = new Texture2D(2, 2, TextureFormat.RGBA32, false);
        try
        {
            camera.transform.SetParent(boot.transform, false);
            camera.orthographic = true;
            camera.orthographicSize = cell / 64f;
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = Color.clear;
            camera.allowHDR = camera.allowMSAA = false;
            camera.targetTexture = target;
            camera.cullingMask = 1 << 31;
            int frames = 0;
            foreach (var want in studio.actors)
            {
                var actor = boot.Actors.Single(a => a.name == want.placement);
                actor.range = 0; // stands still, so only the picture changes
                Assert.IsTrue(sheet.LoadImage(File.ReadAllBytes(Path.Combine(Inputs, "actor-" + want.id + ".png"))));
                var all = sheet.GetPixels32();
                Assert.AreEqual(actor.clips.Sum(c => c.frames.Length), want.order.Length);
                foreach (var t in actor.GetComponentsInChildren<Transform>()) t.gameObject.layer = 31;
                camera.transform.localPosition = new Vector3((actor.PixelX - studio.atX + cell / 2) / 32f, (actor.PixelY + studio.atY - cell / 2) / 32f, -10);
                for (int row = 0; row < 4; row++)
                {
                    LumaNight.Set(row >= 2);
                    for (int n = 0; n < want.order.Length; n++)
                    {
                        var shot = want.order[n];
                        actor.Play(shot.action);
                        for (int i = 0; i < shot.frame; i++) actor.Advance(actor.Current.ms);
                        Assert.AreEqual(shot.name, actor.Current.name);
                        actor.Face(row % 2 == 0 ? 1 : -1);
                        camera.Render();
                        var old = RenderTexture.active;
                        RenderTexture.active = target;
                        read.ReadPixels(new Rect(0, 0, cell, cell), 0, 0);
                        RenderTexture.active = old;
                        var got = read.GetPixels32();
                        int wrong = 0;
                        for (int y = 0; y < cell; y++) for (int x = 0; x < cell; x++)
                        {
                            var a = got[y * cell + x];
                            var b = all[(sheet.height - (row + 1) * cell + y) * sheet.width + n * cell + x];
                            if (a.a != b.a || (b.a > 0 && (a.r != b.r || a.g != b.g || a.b != b.b))) wrong++;
                        }
                        if (wrong > 0) File.WriteAllBytes(Path.Combine(Results, $"differs-{want.id}-{row}-{n}.png"), read.EncodeToPNG());
                        Assert.AreEqual(0, wrong, $"{want.id} {shot.action} frame {shot.frame} row {row}: pixels that differ from Studio");
                        frames++;
                    }
                }
                foreach (var t in actor.GetComponentsInChildren<Transform>()) t.gameObject.layer = 0;
            }
            Assert.AreEqual(160, frames);
        }
        finally
        {
            camera.targetTexture = null;
            foreach (var o in new UnityEngine.Object[] { camera.gameObject, target, read, sheet }) UnityEngine.Object.DestroyImmediate(o);
        }
    }

    [Test]
    public void PointsAndBoxesMirrorLikeStudio()
    {
        foreach (var want in Studio().actors)
        {
            var actor = boot.Actors.Single(a => a.name == want.placement);
            Assert.AreEqual(want.pivotX, actor.pivotX);
            var frames = actor.clips.SelectMany(c => c.frames).ToDictionary(f => f.name);
            Assert.AreEqual(want.points.Length, frames.Values.Sum(f => f.points.Length));
            Assert.AreEqual(want.boxes.Length, frames.Values.Sum(f => f.hurt.Length + f.hit.Length));
            foreach (var p in want.points)
            {
                var own = frames[p.frame].points.Single(q => q.name == p.name);
                Assert.AreEqual((p.x, p.y), (LumaActor.MirrorX(actor.pivotX, own.x), own.y), p.frame + " " + p.name);
            }
            foreach (var b in want.boxes)
            {
                var own = (b.kind == "hurt" ? frames[b.frame].hurt : frames[b.frame].hit).Single();
                Assert.AreEqual((b.x, b.y, b.w, b.h), (LumaActor.MirrorX(actor.pivotX, own.x, own.width), own.y, own.width, own.height), b.frame);
                actor.Face(-1);
                Assert.AreEqual(new RectInt(actor.PixelX - actor.pivotX + b.x, actor.PixelY + actor.pivotY - b.y - b.h, b.w, b.h), actor.OnMap(own));
            }
        }
    }

    /// <summary>Event names with the frame and the time they should start at, from the clip data alone.</summary>
    static List<(string frame, string name, int at)> Schedule(LumaActor.Clip clip, int from, int until)
    {
        var list = new List<(string, string, int)>();
        for (int t = from; t <= until;)
            foreach (var f in clip.frames)
            {
                if (t > until) break;
                foreach (string e in f.events) list.Add((f.name, e, t));
                t += f.ms;
            }
        return list;
    }

    [Test]
    public void EventsComeOncePerFrameStartThroughLoopsInterruptionsNightAndLongSteps()
    {
        foreach (var (actor, action) in new[] { (npc, "walk"), (npc, "talk"), (toad, "move") })
        {
            var clip = Clip(actor, action);
            int length = clip.frames.Sum(f => f.ms), cut = length * 2 + clip.frames[0].ms + 5;
            actor.range = 0;
            var want = Schedule(clip, 0, cut).Concat(Schedule(clip, cut, cut + length * 3)).ToList();
            Assert.Greater(want.Count, 4);
            foreach (int step in new[] { 1, 10, 16, 33, 250, 5000 })
            {
                int now = 0;
                var got = new List<(string frame, string name, int at)>();
                Action<string> log = e => got.Add((actor.Current.name, e, now));
                actor.Raised += log;
                actor.Play(action);
                void Run(int until)
                {
                    while (now < until)
                    {
                        int by = Math.Min(step, until - now);
                        now += by;
                        actor.Advance(by);
                        bool night = now / 100 % 2 == 1; // switching the light must not repeat or lose one
                        if (night != LumaNight.On) { LumaTile.Night = night; actor.Show(); } // what LumaNight.Set does to an actor, without redrawing the map
                    }
                }
                Run(cut);
                actor.Play(action); // cut off in the middle of the second frame
                Run(cut + length * 3);
                actor.Raised -= log;
                CollectionAssert.AreEqual(want.Select(w => (w.frame, w.name)), got.Select(g => (g.frame, g.name)), $"{action} in steps of {step} ms");
                for (int i = 0; i < want.Count; i++) Assert.IsTrue(got[i].at >= want[i].at && got[i].at < want[i].at + step, $"{action} event {i} at {got[i].at}, expected {want[i].at}");
            }
        }
        // One-shot clips: hit on the first frame, defeated once on the last, and the body stays on it.
        var names = new List<string>();
        toad.Raised += names.Add;
        for (int i = 0; i < LumaActor.HitsToDefeat; i++) { Assert.IsTrue(toad.Hit()); toad.Advance(50); }
        toad.Advance(60000);
        CollectionAssert.AreEqual(new[] { "hit", "hit", "defeated" }, names);
        Assert.AreEqual(Clip(toad, "defeat").frames.Last().name, toad.Current.name);
        Assert.IsFalse(toad.Hit(), "a defeated creature takes no more");
    }

    [Test]
    public void AListenerMayStartAnotherClipAndADefeatStaysDown()
    {
        toad.range = 0;
        var move = Clip(toad, "move");
        move.frames[0].events = new[] { "first", "second" };
        var log = new List<string>();
        var from = new List<string>();
        bool cut = false;
        toad.Raised += e => { log.Add(e); from.Add(toad.Action); if (e == "first" && !cut) { cut = true; toad.Play("react"); } };
        toad.Advance(0);
        CollectionAssert.AreEqual(new[] { "first", "second", "hit" }, log);
        CollectionAssert.AreEqual(new[] { "move", "move", "react" }, from, "both events belong to the frame that sent them");
        Assert.AreEqual("react", toad.Action);
        int react = Clip(toad, "react").frames.Sum(f => f.ms);
        toad.Advance(react);
        Assert.AreEqual("move", toad.Action);
        CollectionAssert.AreEqual(new[] { "first", "second", "hit", "first", "second" }, log);
        Clip(toad, "defeat").loop = true;
        toad.Play("defeat");
        toad.Advance(60000);
        Assert.AreEqual(1, log.Count(e => e == "defeated"));

        // Turning in the middle of a step keeps the place.
        npc.Play("walk");
        npc.Advance(300);
        double x = npc.X;
        npc.Face(-1);
        npc.Advance(0);
        Assert.AreEqual(x, npc.X, 1e-9);
        npc.Advance(100);
        Assert.Less(npc.X, x);

        // A listener that resets the actor: the rest of the step plays the scene's start, events included.
        log.Clear();
        toad.Play("react");
        void Reset(string e) { if (e == "hit") toad.ResetActor(); }
        toad.Raised += Reset;
        toad.Play("react");
        toad.Advance(1);
        toad.Raised -= Reset;
        CollectionAssert.AreEqual(new[] { "hit", "hit", "first", "second" }, log);

        // The same in the middle of one long step: 100 ms are left for the start clip.
        int left = 100, late = move.frames.Sum(f => f.ms) + left;
        log.Clear();
        toad.ResetActor();
        void Again(string e) { if (log.Count == 4) toad.ResetActor(); } // the second pass, at its first event
        toad.Raised += Again;
        move.frames[7].events = new string[0];
        toad.Advance(late);
        toad.Raised -= Again;
        CollectionAssert.AreEqual(new[] { "first", "second", "first", "second", "first", "second" }, log);
        Assert.AreEqual(move.frames[0].name, toad.Current.name);
        toad.Advance(move.frames[0].ms - left - 1);
        Assert.AreEqual(move.frames[0].name, toad.Current.name);
        toad.Advance(1);
        Assert.AreEqual(move.frames[1].name, toad.Current.name, "the rest of the step counted");

        // Turned around in the air, the toad still lands inside its range.
        toad.range = 24;
        toad.ResetActor();
        int length = move.frames.Sum(f => f.ms);
        toad.Advance(length + 600);
        toad.Face(1);
        for (int i = 0; i < length * 4; i++) { toad.Advance(1); Assert.That(toad.X, Is.InRange(272 - 24.0, 272 + 24.0)); }
    }

    [Test]
    public void WalkingKeepsToTheRangeAndDoesNotDependOnTheFrameRate()
    {
        foreach (var actor in new[] { npc, toad })
        {
            string Run(Func<int, int> step, out double end)
            {
                var log = new StringBuilder();
                void Note(string e) => log.Append(actor.Action).Append(' ').Append(actor.Current.name).Append(' ').Append(actor.Facing).Append(' ').Append(e).Append('\n');
                actor.ResetActor();
                actor.Raised += Note;
                int home = actor.PixelX, now = 0, facing = actor.Facing, turns = 0;
                for (int i = 0; now < 60000; i++)
                {
                    int by = Math.Min(step(i), 60000 - now);
                    now += by;
                    actor.Advance(by);
                    Assert.LessOrEqual(Math.Abs(actor.X - home), actor.range + 1e-9);
                    if (facing != actor.Facing) { facing = actor.Facing; turns++; }
                }
                actor.Raised -= Note;
                Assert.Greater(turns, 5, actor.name);
                end = actor.X;
                return log.ToString();
            }
            string fine = Run(_ => 1, out double x), steps = Run(_ => 10, out double y), rough = Run(i => 7 + i * 37 % 90, out double z);
            Assert.AreEqual(fine, steps, actor.name);
            Assert.AreEqual(fine, rough, actor.name);
            Assert.AreEqual(x, y, 1e-6);
            Assert.AreEqual(x, z, 1e-6);
        }
        // The ferryman stops and stands before he turns.
        npc.ResetActor();
        string last = npc.Action;
        int way = npc.Facing;
        for (int i = 0; i < 60000; i++)
        {
            npc.Advance(1);
            if (npc.Facing != way) { Assert.AreEqual(("idle", "walk"), (last, npc.Action)); way = npc.Facing; }
            last = npc.Action;
        }
    }

    [Test]
    public void FeetOnTheGroundStayWhereTheyAre()
    {
        var report = new StringBuilder();
        foreach (var (actor, action) in new[] { (npc, "walk"), (toad, "move") })
        {
            actor.ResetActor();
            actor.Play(action);
            var planted = new Dictionary<string, int>();
            int atStart = 0, inside = 0, clipMs = Clip(actor, action).frames.Sum(f => f.ms);
            string frame = null;
            for (int t = 0; t < clipMs; t++)
            {
                bool starts = actor.Current.name != frame;
                frame = actor.Current.name;
                foreach (string name in new[] { "footN", "footF" })
                {
                    // A lifted foot has no point, or one without contact.
                    var foot = actor.Current.points.SingleOrDefault(p => p.name == name && p.contact);
                    if (foot == null) { planted.Remove(name); continue; }
                    int x = actor.PixelX + actor.Facing * (foot.x - actor.pivotX);
                    if (!planted.TryGetValue(foot.name, out int from)) { planted[foot.name] = x; continue; }
                    if (starts) atStart = Math.Max(atStart, Math.Abs(x - from));
                    inside = Math.Max(inside, Math.Abs(x - from));
                }
                actor.Advance(1);
            }
            report.Append($"{actor.name} {action}: {atStart} px between frames, {inside} px at most while a frame stands\n");
            Assert.LessOrEqual(atStart, 1, $"{actor.name}: a planted foot slides from frame to frame");
        }
        Debug.Log("LUMA_ACTOR_FEET " + report);
        File.WriteAllText(Path.Combine(Results, "actor-feet.txt"), report.ToString());
    }

    /// <summary>Walks the player until the toad is the given distance ahead, then stands still.</summary>
    void Approach(int distance)
    {
        for (int i = 0; i < 2000 && boot.View.Sim.X < toad.PixelX - distance; i++) boot.View.Step(Right);
        for (int i = 0; i < 100; i++) boot.View.Step(None); // off the deck, down to the grass
        Assert.AreEqual(MeasureState.Idle, boot.View.Sim.State, boot.View.Sim.Snapshot());
        Assert.AreEqual(1, boot.View.Sim.Facing);
    }

    [TestCase("Ranger")]
    [TestCase("Knight")]
    public void EachSwingHitsOnceOnlyInReachAndOnlyWhileItStrikes(string actor)
    {
        boot.View.Select(actor);
        boot.View.Sim.StepUp = true;
        toad.range = 0;
        toad.ResetActor(); // hops on the spot
        Approach(62);
        void Swing(Func<bool> each = null)
        {
            boot.View.Step(Attack);
            for (int i = 0; i < 400 && boot.View.Sim.State == MeasureState.Attack; i++) { each?.Invoke(); boot.View.Step(None); }
            Assert.AreEqual(MeasureState.Idle, boot.View.Sim.State, boot.View.Sim.Snapshot());
        }
        Swing();
        Assert.AreEqual(0, toad.Hits, "out of reach");

        Approach(20); // on the grass, beside it
        int struckAt = -1, strikes = 0;
        Swing(() =>
        {
            if (boot.View.Sim.HitBox.w > 0) strikes++;
            if (toad.Hits > 0 && struckAt < 0) struckAt = boot.View.Sim.Frame;
            return true;
        });
        Assert.AreEqual(1, toad.Hits, "one swing, one hit");
        Assert.AreEqual(5, struckAt, "the first strike frame");
        Assert.AreEqual(14, strikes, "two frames of 70 ms");

        // One slow picture runs 25 steps; three of them hold the whole swing.
        boot.View.Advance(0.25, None, Attack);
        for (int i = 0; i < 6; i++) boot.View.Advance(0.25, None, None);
        Assert.AreEqual(2, toad.Hits, "a strike between two pictures still hits, once");

        // Facing away.
        for (int i = 0; i < 3; i++) boot.View.Step(Left);
        for (int i = 0; i < 20; i++) boot.View.Step(None);
        Swing();
        Assert.AreEqual(2, toad.Hits, "behind the player");

        for (int i = 0; i < 4; i++) boot.View.Step(Right);
        for (int i = 0; i < 20; i++) boot.View.Step(None);
        Swing();
        Assert.IsTrue(toad.Defeated, "the third hit");
        Swing();
        Assert.AreEqual(3, toad.Hits);
        for (int i = 0; i < 500; i++) boot.View.Step(None);
        Assert.IsTrue(toad.Defeated);
        toad.ResetActor();
        Assert.AreEqual(("move", 0), (toad.Action, toad.Hits));
        // From the right, facing left: the box ends exactly where the mirrored picture does.
        for (int i = 0; i < 200 && boot.View.Sim.X < toad.PixelX + 38; i++) boot.View.Step(Right);
        for (int i = 0; i < 3; i++) boot.View.Step(Left);
        for (int i = 0; i < 20; i++) boot.View.Step(None);
        Assert.AreEqual(-1, boot.View.Sim.Facing);
        Swing(() =>
        {
            var (bx, by, bw, bh) = boot.View.Sim.HitBox;
            if (bw == 0) return true;
            var sprite = boot.View.GetComponentsInChildren<SpriteRenderer>().Single(r => r.name == "Actor");
            boot.View.Apply();
            var cell = sprite.sprite.rect;
            var pixels = sprite.sprite.texture.GetPixels((int)cell.x, (int)cell.y, (int)cell.width, (int)cell.height);
            int right = Enumerable.Range(0, (int)cell.width).Last(c => Enumerable.Range(0, (int)cell.height).Any(r => pixels[r * (int)cell.width + c].a > 0));
            int pivot = Mathf.RoundToInt(sprite.transform.localPosition.x * 32);
            Assert.AreEqual(pivot - (right + 1 - Mathf.RoundToInt(sprite.sprite.pivot.x)), bx, "left edge of the weapon on screen");
            return true;
        });
        Assert.AreEqual(1, toad.Hits, "hit facing left");
        toad.ResetActor();
        boot.View.Sim.Reset();
        // A new player character starts counting swings again; its first one must still hit.
        boot.View.Select(actor);
        Approach(20); // on the grass, beside it
        Swing();
        Assert.AreEqual(1, toad.Hits);
    }

    [Test]
    public void TalkingTurnsToThePlayerPutsTheLampBehindAndEndsWhenHeLeaves()
    {
        var sim = boot.View.Sim;
        Assert.IsNull(boot.NearestNpc(), "too far at the start");
        for (int i = 0; i < 1000 && !boot.NearestNpc(); i++) boot.View.Step(Right);
        Assert.AreSame(npc, boot.NearestNpc());
        var lamp = npc.accessories.Single().image;
        Assert.Greater(lamp.sortingOrder, npc.body.sortingOrder);
        boot.Interact(npc);
        Assert.IsTrue(npc.Talking);
        Assert.AreEqual(sim.X < npc.X ? -1 : 1, npc.Facing);
        Assert.Less(lamp.sortingOrder, npc.body.sortingOrder, "the talk clip carries the lamp behind the body");
        double x = npc.X;
        for (int i = 0; i < 500; i++) boot.View.Step(None);
        Assert.IsTrue(npc.Talking && npc.X == x, "he talks and stays while the player does");
        Save("actors-talk-day.png");
        boot.Interact(npc);
        Assert.AreEqual("idle", npc.Action);
        boot.Interact(npc);
        for (int i = 0; i < 1000 && npc.Talking; i++) boot.View.Step(Left);
        Assert.AreEqual("idle", npc.Action);
        Assert.Greater(Math.Abs(sim.X - npc.X), MarshBoot.TalkBreak);
        Assert.IsFalse(toad.Talking);
    }

    [Test]
    public void NightKeepsTheFrameAndTheWarmGlassAndThePlayerFollows()
    {
        for (int i = 0; i < 180; i++) boot.View.Step(Right);
        var frame = npc.Current;
        int raised = 0;
        foreach (var actor in boot.Actors) actor.Raised += _ => raised++;
        boot.View.Night = true;
        LumaNight.Set(true);
        boot.View.Apply();
        Assert.AreSame(frame, npc.Current);
        Assert.AreSame(frame.night, npc.body.sprite, "at once, not on the next step");
        Assert.AreEqual(0, raised);
        var held = npc.accessories.Single();
        Assert.AreSame(held.night[0], held.image.sprite);
        var player = boot.View.GetComponentsInChildren<SpriteRenderer>().Single(r => r.name == "Actor");
        StringAssert.EndsWith("_night", player.sprite.texture.name);
        Save("actors-night.png");
        boot.View.Night = false;
        LumaNight.Set(false);
        boot.View.Apply();
        Assert.AreSame(frame.day, npc.body.sprite);
        StringAssert.DoesNotEndWith("_night", player.sprite.texture.name);
        Save("actors-day.png");
    }

    void Save(string file)
    {
        var shot = boot.View.Capture();
        File.WriteAllBytes(Path.Combine(Results, file), shot.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(shot);
    }

    [TestCase("\"frame\":\"mistfen-ferryman_0\"", "\"frame\":\"mistfen-ferryman_99\"", "INVALID_ACTOR_POINT")]
    [TestCase("\"kind\":\"hurt\"", "\"kind\":\"soft\"", "INVALID_ACTOR_BOX")]
    [TestCase("\"action\":\"walk\",\"clip\":\"Walk\"", "\"action\":\"walk\",\"clip\":\"Run\"", "INVALID_ACTOR_ACTION")]
    [TestCase("\"stepPx\":[0,", "\"stepPx\":[1,", "INVALID_ACTOR_STEPS")]
    [TestCase("\"role\":\"npc\"", "\"role\":\"boss\"", "INVALID_ACTOR ")]
    [TestCase("\"point\":\"hand\"", "\"point\":\"hat\"", "INVALID_ACTOR_ACCESSORY")]
    [TestCase("\"characters/mistfen-bog-toad/sheet_night.png\":", "\"characters/mistfen-bog-toad/sheet_dusk.png\":", "MISSING_ASSET")]
    public void ABrokenActorPackageStopsBeforeAnythingIsWritten(string find, string put, string error)
    {
        string dir = Path.Combine(Path.GetTempPath(), "luma-actor-" + Guid.NewGuid().ToString("N")), zip = dir + ".zip", dest = dir + "-draft";
        try
        {
            File.Copy(Path.Combine(Inputs, "house-5.zip"), zip);
            using (var archive = ZipFile.Open(zip, ZipArchiveMode.Update))
            {
                var entry = archive.GetEntry("unity-package.json");
                string json;
                using (var reader = new StreamReader(entry.Open(), Encoding.UTF8)) json = Regex.Replace(reader.ReadToEnd(), @"\n\s*", "").Replace("\": ", "\":");
                int at = json.IndexOf(find, StringComparison.Ordinal);
                Assert.GreaterOrEqual(at, 0, "the package text has " + find);
                entry.Delete();
                using var writer = new StreamWriter(archive.CreateEntry("unity-package.json").Open(), new UTF8Encoding(false));
                writer.Write(json.Substring(0, at) + put + json.Substring(at + find.Length));
            }
            var thrown = Assert.Catch(() => LumaSpritePackage.ImportUnityPackageZip(zip, dest));
            StringAssert.Contains(error, thrown.Message);
            Assert.IsFalse(Directory.Exists(dest));
        }
        finally { File.Delete(zip); if (Directory.Exists(dest)) Directory.Delete(dest, true); }
    }
}
