using System;
using System.IO;
using System.Linq;
using LumaMeasure;
using NUnit.Framework;
using UnityEngine;
using static LumaMeasure.MeasureButtons;

/// <summary>T16F3: frames and lines against Studio, the approved pictures, and the talk, bag, chest and HUD of the play build.</summary>
public sealed class InterfaceTests
{
    MarshBoot boot;
    MarshInterface ui;

    static string Inputs => Environment.GetEnvironmentVariable("LUMA_MARSH_IN") ?? "";
    static string Results => Environment.GetEnvironmentVariable("LUMA_MARSH_OUT") ?? "";

    [Serializable] class StudioFrame { public string id; public int w, h; }
    [Serializable] class StudioText { public string text, missing; public int limit, lines, width; }
    [Serializable] class Expected { public StudioFrame[] frames; public StudioText[] texts; }
    static Expected Studio() => JsonUtility.FromJson<Expected>(File.ReadAllText(Path.Combine(Inputs, "interface-expected.json")));

    [SetUp]
    public void Setup()
    {
        if (!File.Exists(Path.Combine(Inputs, "interface-expected.json"))) Assert.Ignore("Run run-marsh.ps1 -Interface");
        var go = new GameObject("Interface test");
        go.SetActive(false);
        boot = go.AddComponent<MarshBoot>();
        boot.ManualStep = boot.House = boot.Interface = true;
        go.SetActive(true);
        ui = boot.Ui;
    }

    [TearDown]
    public void Cleanup()
    {
        LumaNight.Set(false);
        if (boot) UnityEngine.Object.DestroyImmediate(boot.gameObject);
    }

    static Color32[] Read(string file, out int w, out int h)
    {
        var picture = new Texture2D(2, 2, TextureFormat.RGBA32, false);
        Assert.IsTrue(picture.LoadImage(File.ReadAllBytes(Path.Combine(Inputs, file))), file);
        (w, h) = (picture.width, picture.height);
        var all = picture.GetPixels32();
        UnityEngine.Object.DestroyImmediate(picture);
        return all;
    }

    /// <summary>Pixels that differ. With a background the canvas lies on top of it, as in the game.</summary>
    static int Wrong(LumaCanvas canvas, Color32[] want, int w, int h, Color32[] under = null)
    {
        int wrong = 0;
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++)
        {
            int i = (h - 1 - y) * w + x;
            var got = canvas[x, y];
            if (under != null && got.a == 0) got = under[i];
            if (got.a != want[i].a || (got.a > 0 && (got.r != want[i].r || got.g != want[i].g || got.b != want[i].b))) wrong++;
        }
        return wrong;
    }

    static Sprite Piece(string id) => Resources.Load<GameObject>("LumaSprite/village-draft/PropPrefabs/" + id).GetComponent<LumaStateProp>().states[0].frames[0];

    /// <summary>Puts the player on a spot of the map.</summary>
    void Stand(double x) { for (int i = 0; i < 2000 && Math.Abs(boot.View.Sim.X - x) > 2; i++) boot.View.Step(boot.View.Sim.X < x ? Right : Left); Settle(); }
    void Settle() { for (int i = 0; i < 60; i++) boot.View.Step(None); }
    LumaStateProp Chest => boot.Props.Single(p => p.name == "chest");
    LumaActor Npc => boot.Actors.Single(a => a.name == "ferryman");
    void StandByNpc() { for (int i = 0; i < 2000 && Math.Abs(boot.View.Sim.X - Npc.X) > 3; i++) boot.View.Step(boot.View.Sim.X < Npc.X ? Right : Left); }
    void StandByChest() { Npc.gameObject.SetActive(false); Stand(128); }

    [Test]
    public void FramesMatchStudioAtEverySize()
    {
        var studio = Studio();
        Assert.Greater(studio.frames.Length, 20);
        using (var canvas = new LumaCanvas(320, 208, 32))
            foreach (var f in studio.frames)
            {
                canvas.Clear();
                canvas.Frame(Piece(f.id), 0, 0, f.w, f.h);
                var want = Read($"frame-{f.id}-{f.w}x{f.h}.png", out int w, out int h);
                Assert.AreEqual((f.w, f.h), (w, h));
                Assert.AreEqual(0, Wrong(canvas, want, w, h), $"{f.id} {w}x{h}");
            }
        using (var small = new LumaCanvas(8, 8, 32)) Assert.Throws<ArgumentException>(() => small.Frame(Piece("mistfen-ui-panel"), 0, 0, 31, 40));
    }

    [Test]
    public void LinesMatchStudioLetterByLetter()
    {
        var studio = Studio();
        using (var canvas = new LumaCanvas(320, 208, 32))
            for (int n = 0; n < studio.texts.Length; n++)
            {
                var t = studio.texts[n];
                var set = ui.Font.Set(t.text, t.limit);
                Assert.AreEqual((t.lines, t.width, t.missing), (set.lines, set.width, string.Concat(set.missing)), t.text);
                canvas.Clear();
                foreach (var g in set.glyphs) canvas.Draw(g.sprite, g.x, g.y);
                Assert.AreEqual(0, Wrong(canvas, Read($"text-{n}.png", out int w, out int h), w, h), t.text);
            }
    }

    [Test]
    public void TalkAndBagLookLikeTheApprovedPictures()
    {
        ui.Canvas.Clear();
        var line = ui.Font.Set(MarshInterface.Lines[0], 221);
        ui.DrawTalk("Ông lái đò", line, line.glyphs.Count, "Talk");
        Assert.AreEqual(0, Wrong(ui.Canvas, Read("approved-talk.png", out int w, out int h), w, h, Read("scene-day.png", out _, out _)), "talk");

        ui.Canvas.Clear();
        var bag = new LumaBag();
        bag.Add(ui.Key, 1); bag.Add(ui.Potion, 9); bag.Add(ui.Coin, 99);
        // The approved picture still has the old sentence of the key.
        ui.DrawBag(bag, 0, ui.Key.displayName, "Mở rương ở nhà sàn. Dùng một lần.", false);
        Assert.AreEqual(0, Wrong(ui.Canvas, Read("approved-bag.png", out w, out h), w, h, Read("scene-night.png", out _, out _)), "bag");
    }

    [Test]
    public void EveryLineAndNameFitsItsFrame()
    {
        Assert.AreEqual(4, MarshInterface.Lines.Length);
        foreach (string line in MarshInterface.Lines)
        {
            var set = ui.Font.Set(line, 221);
            Assert.LessOrEqual(set.lines, 2, line);
            Assert.LessOrEqual(set.width, 221, line);
            Assert.IsEmpty(set.missing, line);
        }
        foreach (var item in new[] { ui.Key, ui.Potion, ui.Coin }) Assert.LessOrEqual(ui.Font.Advance(item.displayName), 117, item.displayName);
    }

    [Test]
    public void TalkTypesThenGoesOnAndEndsAfterTheLastLine()
    {
        StandByNpc();
        Assert.IsNull(ui.Speaker);
        ui.Use();
        Assert.AreSame(Npc, ui.Speaker);
        Assert.IsTrue(Npc.Talking);
        for (int n = 0; n < MarshInterface.Lines.Length; n++)
        {
            int all = ui.Font.Set(MarshInterface.Lines[n], 221).glyphs.Count;
            Assert.AreEqual((n, 0), (ui.Line, ui.Letters));
            ui.Advance(MarshInterface.LetterMs * 5 + 1);
            Assert.AreEqual(5, ui.Letters);
            if (n % 2 == 0) { ui.Use(); Assert.AreEqual((n, all), (ui.Line, ui.Letters), "the first press shows the whole line"); }
            else { ui.Advance(100000); Assert.AreEqual(all, ui.Letters); }
            ui.Use();
        }
        Assert.IsNull(ui.Speaker);
        Assert.IsFalse(Npc.Talking);

        ui.Use();
        Assert.AreEqual((0, 0), (ui.Line, ui.Letters), "a new talk starts at the first line");
        ui.ToggleBag();
        Assert.IsFalse(ui.BagOpen, "no bag over a talk");
        double at = Npc.X;
        for (int i = 0; i < 400 && Npc.Talking; i++) boot.View.Step(at > 160 ? Left : Right);
        ui.Advance(10);
        Assert.IsNull(ui.Speaker, "walking away ends the talk");
    }

    [Test]
    public void ChestPaysOncePerOpeningThroughAHundredRounds()
    {
        StandByChest();
        for (int round = 0; round < 100; round++)
        {
            Assert.AreEqual("closed", Chest.Current);
            ui.Use(); ui.Use(); ui.Use();
            Assert.AreEqual("opening", Chest.Current);
            Assert.AreEqual(0, ui.Bag.Count(ui.Key) + ui.Bag.Count(ui.Coin));
            if (round % 3 == 0) LumaNight.Set(round % 2 == 0);
            Chest.Advance(150);
            Assert.AreEqual("full", Chest.Current);
            if (round % 3 == 1) LumaNight.Set(round % 2 == 0);
            for (int i = 0; i < 4; i++) { ui.Use(); ui.Advance(50); }
            Assert.AreEqual("empty", Chest.Current);
            Assert.AreEqual((1, MarshInterface.ChestCoins), (ui.Bag.Count(ui.Key), ui.Bag.Count(ui.Coin)), "round " + round);
            ui.StartOver();
            Assert.AreEqual(0, ui.Bag.Count(ui.Key) + ui.Bag.Count(ui.Coin));
        }
    }

    [Test]
    public void PressingOnWhileTheLidMovesNeverStartsATalk()
    {
        for (int i = 0; i < 2000 && Math.Abs(boot.View.Sim.X - 128) > 2; i++) boot.View.Step(Right);
        Assert.AreSame(Npc, boot.NearestNpc(), "the ferryman is in reach too");
        for (int i = 0; i < 5; i++) ui.Use();
        Assert.AreEqual("opening", Chest.Current);
        Assert.IsNull(ui.Speaker);
    }

    [Test]
    public void AChestStaysFullWhenTheBagHasNoRoom()
    {
        StandByChest();
        Assert.IsTrue(ui.Bag.Add(ui.Potion, 99 * 11));
        ui.Use(); Chest.Advance(150); ui.Use();
        Assert.AreEqual("full", Chest.Current);
        Assert.AreEqual((0, 0), (ui.Bag.Count(ui.Key), ui.Bag.Count(ui.Coin)));
        while (ui.Bag.TakeOne(10)) { }
        ui.Use();
        Assert.AreEqual("empty", Chest.Current);
        Assert.AreEqual((1, MarshInterface.ChestCoins), (ui.Bag.Count(ui.Key), ui.Bag.Count(ui.Coin)));
    }

    [Test]
    public void AnEmptyChestLeavesTheDoorToTheKey()
    {
        StandByChest();
        ui.Use(); Chest.Advance(150); ui.Use();
        Stand(143);
        ui.Use();
        Assert.AreEqual("opening", boot.Props.Single(p => p.name == "door").Current);
    }

    [Test]
    public void ItemsFlyIntoTheHudAndOnlyThenCount()
    {
        StandByChest();
        ui.Use(); Chest.Advance(150); ui.Use();
        Assert.AreEqual(1, ui.Bag.Count(ui.Key), "in the bag at once, so nothing gets lost on the way");
        Assert.AreEqual((0, 0), (ui.Counted(ui.Key), ui.Counted(ui.Coin)));
        // The key is blue-white steel, the HUD and the prompts are not drawn between chest and HUD.
        int Seen() { ui.Draw(); int n = 0; for (int y = 60; y < 150; y++) for (int x = 60; x < 140; x++) if (ui.Canvas[x, y].a > 0) n++; return n; }
        ui.Advance(MarshInterface.FlightMs * .4f);
        Assert.Greater(Seen(), 60, "both pictures are on their way");
        ui.Advance(MarshInterface.FlightMs * .6f - 1);
        Assert.AreEqual(0, ui.Counted(ui.Key));
        ui.Advance(2);
        Assert.AreEqual((1, MarshInterface.ChestCoins), (ui.Counted(ui.Key), ui.Counted(ui.Coin)));
        Assert.AreEqual(0, Seen(), "nothing stays in the air");
    }

    [Test]
    public void ThingsOnTheGroundAreTakenOnceAndComeBackWithAReset()
    {
        var potion = ui.Pickups.Single(p => p.item == ui.Potion);
        Assert.IsNotNull(ui.Potion.night);
        Assert.AreEqual(2, ui.Pickups.Length);
        Npc.gameObject.SetActive(false);
        Stand(214);
        ui.Use(); ui.Use();
        Assert.AreEqual(1, ui.Bag.Count(ui.Potion));
        Assert.IsFalse(potion.gameObject.activeSelf);
        ui.StartOver();
        Assert.IsTrue(potion.gameObject.activeSelf);
        Assert.AreEqual(0, ui.Bag.Count(ui.Potion));
    }

    [Test]
    public void ABlowCostsLifeOnceAndThePotionGivesItBack()
    {
        Npc.gameObject.SetActive(false);
        Stand(214);
        ui.Use();
        for (int blow = 1; blow <= 3; blow++)
        {
            boot.View.Step(Hurt);
            for (int i = 0; i < 200; i++) boot.View.Step(None);
            Assert.AreEqual(MarshInterface.FullLife - blow, ui.Life);
        }
        ui.ToggleBag();
        Assert.IsTrue(boot.View.InputLocked);
        ui.Use();
        Assert.AreEqual((4, 0), (ui.Life, ui.Bag.Count(ui.Potion)));
        ui.Use();
        Assert.AreEqual(4, ui.Life, "an empty place gives nothing");
        ui.ToggleBag();
        Assert.IsFalse(boot.View.InputLocked);
        boot.View.Step(Death);
        for (int i = 0; i < 50; i++) boot.View.Step(None);
        Assert.AreEqual(0, ui.Life);
        boot.View.Sim.Reset(); ui.StartOver(); boot.View.Step(None);
        Assert.AreEqual(MarshInterface.FullLife, ui.Life);
    }

    [Test]
    public void TheBagPilesUpToNinetyNineAndRefusesWhatDoesNotFit()
    {
        var bag = new LumaBag();
        Assert.IsTrue(bag.Add(ui.Coin, 98) && bag.Add(ui.Key, 1) && bag.Add(ui.Coin, 3));
        Assert.AreEqual((99, 1, 2), (bag[0].count, bag[1].count, bag[2].count));
        Assert.IsTrue(bag.Add(ui.Potion, 99 * 9));
        Assert.IsFalse(bag.Add(ui.Potion, 1));
        Assert.IsFalse(bag.Add(ui.Coin, 98), "all or nothing");
        Assert.AreEqual(101, bag.Count(ui.Coin));
        Assert.IsFalse(bag.Add((ui.Coin, 97), (ui.Key, 99)), "a chest gives everything or nothing");
        Assert.AreEqual((101, 1), (bag.Count(ui.Coin), bag.Count(ui.Key)));
        Assert.Throws<ArgumentException>(() => bag.Add((ui.Key, 1), (ui.Coin, 0)));
        Assert.AreEqual(1, bag.Count(ui.Key));
        Assert.IsTrue(bag.TakeOne(1) && !bag[1].item && !bag.TakeOne(1));
        for (int i = 0; i < 40; i++) ui.Pick(1, 0);
        for (int i = 0; i < 40; i++) ui.Pick(0, 1);
        Assert.AreEqual(LumaBag.Places - 1, ui.Picked);
        for (int i = 0; i < 40; i++) ui.Pick(-1, -1);
        Assert.AreEqual(0, ui.Picked);
    }

    [Test]
    public void TheInterfaceKeepsItsColoursAtNightAndLiesOnTheCameraPixels()
    {
        Npc.gameObject.SetActive(false);
        Stand(128);
        foreach (bool night in new[] { false, true })
        {
            boot.View.SetNight(night); LumaNight.Set(night);
            ui.StartOver(); ui.ToggleBag(); ui.Draw();
            var shot = boot.View.Capture();
            try
            {
                File.WriteAllBytes(Path.Combine(Results, night ? "interface-night.png" : "interface-day.png"), shot.EncodeToPNG());
                var got = shot.GetPixels32();
                int wrong = 0, drawn = 0;
                for (int y = 0; y < 208; y++) for (int x = 0; x < 320; x++)
                {
                    var want = ui.Canvas[x, y];
                    if (want.a == 0) continue;
                    drawn++;
                    var pixel = got[(207 - y) * 320 + x];
                    if (pixel.r != want.r || pixel.g != want.g || pixel.b != want.b) wrong++;
                }
                Assert.Greater(drawn, 10000);
                Assert.AreEqual(0, wrong, night ? "night" : "day");
            }
            finally { UnityEngine.Object.DestroyImmediate(shot); }
        }
    }
}
