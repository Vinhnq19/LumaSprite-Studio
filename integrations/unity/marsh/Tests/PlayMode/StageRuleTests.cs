using System;
using System.Collections.Generic;
using System.Linq;
using LumaMeasure;
using NUnit.Framework;
using UnityEngine;
using static LumaMeasure.MeasureButtons;

public sealed partial class StageTests
{
    string AreaSnapshot() => string.Join("\n",
        "props=" + string.Join(",", boot.Map.GetComponentsInChildren<LumaStateProp>(true)
            .Where(p => !p.GetComponent<LumaPickup>())
            .OrderBy(p => p.name, StringComparer.Ordinal)
            .Select(p => p.name + ":" + p.Current)),
        "pickups=" + string.Join(",", Ui.Pickups
            .Where(p => p.gameObject.activeSelf)
            .Select(p => p.name)
            .OrderBy(n => n, StringComparer.Ordinal)),
        $"toad={Toad.Defeated} life={Ui.Life} bag={Ui.Bag.Count(Ui.Key)}/{Ui.Bag.Count(Ui.Coin)}/{Ui.Bag.Count(Ui.Potion)} night={boot.View.Night} rain={LumaBackdrop.Rain}");

    /// <summary>Where the dock ends and deep water begins to the right, in area 1 and in area 2.</summary>
    const int Shore1 = 358, Shore2 = 404;

    void FallOnce(int shore)
    {
        Put(shore);
        for (int i = 0; i < 100 && Sim.Falls < 1; i++) Step(Sim.Grounded ? Right : None);
        Assert.AreEqual(1, Sim.Falls, $"fell into the water after x {shore}");
    }

    /// <summary>On foot: from above one lands on the bench, next to the lamp.</summary>
    void TakePotion() { Put(120); Walk(166, 100); Stage.Press(KeyCode.E); Assert.AreEqual(1, Ui.Bag.Count(Ui.Potion), "potion taken"); }

    void DieInWater(int shore)
    {
        while (Ui.Life > 1) FallOnce(shore);
        Assert.AreEqual(1, Ui.Life, "one notch left");
        FallOnce(shore);
        Assert.AreEqual(0, Ui.Life, "last notch lost");
        for (int i = 0; i < 200 && Sim.State != MeasureState.Death; i++) Step();
        Assert.AreEqual(MeasureState.Death, Sim.State, "reached Death state");
        Pass();
    }

    void TalkThrough(string[] expectedLines)
    {
        Put(312);
        if (!boot.NearestNpc()) Put(boot.Actors.Single(a => a.role == "npc").PixelX);
        Assert.IsNotNull(boot.NearestNpc(), "ferryman in reach");
        Stage.Press(KeyCode.E);
        Assert.IsNotNull(Ui.Speaker, "talk started");
        for (int i = 0; i < expectedLines.Length; i++)
        {
            Assert.AreEqual(i, Ui.Line, $"line {i}");
            Assert.AreEqual(expectedLines[i], Ui.Words);
            Ui.Advance(100000);
            Assert.AreEqual(Ui.Font.Set(expectedLines[i], 221).glyphs.Count, Ui.Letters, $"full line {i}");
            Stage.Press(KeyCode.E);
        }
        Assert.IsNull(Ui.Speaker, "talk ended");
    }

    [Test]
    public void ALockedDoorSaysWhatItWants()
    {
        Put(688);
        Stage.Press(KeyCode.E);
        Assert.AreEqual("area-1", Stage.Area, "stays in area 1");
        Assert.IsTrue(Stage.Playing, "still playing");
        Assert.AreEqual(1, Count("door-locked"), "locked cue once");
        Assert.AreEqual("Cửa khóa. Cần chìa khóa bến.", Ui.Said);
        Ui.Advance(2000); Assert.IsNotEmpty(Ui.Said, "long enough to read");
        Ui.Advance(1000); Assert.IsEmpty(Ui.Said);
        Assert.AreEqual("closed", Prop("boathouse").Current, "door stays closed");

        TakeChest();
        Put(688);
        Stage.Press(KeyCode.E);
        Assert.AreEqual(1, Count("door-unlock"), "unlock cue heard");
        Assert.AreEqual(0, Ui.Bag.Count(Ui.Key), "key spent");
        Pass();
        Assert.AreEqual("area-2", Stage.Area, "crossed to area 2");
        Assert.AreEqual(128, (int)Math.Round(Sim.X), "arrived at x 128");

        Stage.Press(KeyCode.E);
        Pass();
        Assert.AreEqual("area-1", Stage.Area, "returned to area 1");

        Stage.Press(KeyCode.E);
        Pass();
        Assert.AreEqual("area-2", Stage.Area, "crossed again without key");
        Assert.AreEqual(1, Count("door-unlock"), "unlock cue still once");
        Assert.AreEqual(1, Count("door-locked"), "locked cue still once");
    }

    [Test]
    public void EverythingIsRememberedAcrossCrossings()
    {
        TakeChest();
        TakePotion();
        Put(616);
        Stage.Press(KeyCode.E);
        Assert.AreEqual("off", Prop("lamp-2").Current, "lamp-2 off");
        for (int i = 0; i < 3; i++) { Toad.Hit(); Step(None, 60); }
        Assert.IsTrue(Toad.Defeated, "toad defeated");
        boot.View.SetNight(true);
        LumaBackdrop.Rain = true;

        Put(688);
        Assert.AreEqual((1, MarshInterface.ChestCoins, 1), (Ui.Bag.Count(Ui.Key), Ui.Bag.Count(Ui.Coin), Ui.Bag.Count(Ui.Potion)), "bag before leaving");
        string before = AreaSnapshot();

        Stage.Press(KeyCode.E);
        Pass();
        Assert.AreEqual("area-2", Stage.Area, "entered area 2");
        Put(456);
        Stage.Press(KeyCode.E);
        Assert.AreEqual(MarshInterface.ChestCoins + 1, Ui.Bag.Count(Ui.Coin), "took coin-2 in area 2");
        Put(128);
        Toad.Hit(); Step(None, 120);
        string second = AreaSnapshot();
        Stage.Press(KeyCode.E);
        Pass();
        Assert.AreEqual("area-1", Stage.Area, "back in area 1");

        string after = AreaSnapshot();
        string expectedAfter = before.Replace($"bag=1/{MarshInterface.ChestCoins}/1", $"bag=0/{MarshInterface.ChestCoins + 1}/1");
        Assert.AreEqual(expectedAfter, after, "area 1 remembered after round trip");

        int spritesAt4 = 0;
        for (int trip = 1; trip <= 25; trip++)
        {
            Stage.Press(KeyCode.E);
            Pass();
            Stage.Press(KeyCode.E);
            Pass();
            if (trip == 1) spritesAt4 = boot.GetComponentsInChildren<SpriteRenderer>(true).Length;
        }
        Assert.AreEqual("area-1", Stage.Area, "ends in area 1");
        Stage.Press(KeyCode.E);
        for (int i = 0; i < 400 && Stage.Area == "area-1"; i++) Step();
        Assert.AreEqual((504, 0), (Toad.PixelX, Toad.Hits), "the living toad of area 2 stands unhurt at its first place");
        Pass();
        Assert.AreEqual(second, AreaSnapshot(), "area 2 is remembered too");
        Stage.Press(KeyCode.E); Pass();
        Assert.AreEqual(after, AreaSnapshot(), "snapshot unchanged after 50 crossings");
        Assert.LessOrEqual(boot.GetComponentsInChildren<AudioSource>(true).Length, LumaCuePlayer.MaxSounds + 5, "no more sources than the pool and the beds");
        Assert.AreEqual(spritesAt4, boot.GetComponentsInChildren<SpriteRenderer>(true).Length, "SpriteRenderer count stable");
    }

    [Test]
    public void NoKeyDoesAnythingInTheDark()
    {
        TakeChest();
        Put(688);
        Stage.Press(KeyCode.E);
        Assert.IsFalse(Stage.Playing, "crossing started");
        bool night = boot.View.Night;
        var bag = (Ui.Bag.Count(Ui.Key), Ui.Bag.Count(Ui.Coin), Ui.Bag.Count(Ui.Potion));

        for (int i = 0; i < 2000 && !Stage.Playing; i++)
        {
            Stage.Press(KeyCode.E);
            Stage.Press(KeyCode.R);
            Stage.Press(KeyCode.N);
            Stage.Press(KeyCode.I);
            Assert.IsTrue(boot.View.InputLocked, "the keys that move the player are not read either");
            Step();
        }
        Assert.IsTrue(Stage.Playing, "crossing finished");
        Assert.AreEqual("area-2", Stage.Area, "exactly one crossing to area 2");
        Assert.AreEqual(night, boot.View.Night, "night unchanged");
        Assert.IsFalse(Ui.BagOpen, "bag closed");
        Assert.AreEqual(bag, (Ui.Bag.Count(Ui.Key), Ui.Bag.Count(Ui.Coin), Ui.Bag.Count(Ui.Potion)), "bag unchanged");
        Assert.AreEqual("", Stage.Score, "score empty");
    }

    [Test]
    public void StandingInAToadHurtsEverySecond()
    {
        var losses = new List<int>();
        int life = Ui.Life;
        Put(Toad.PixelX);
        if (Ui.Life < life) { losses.Add(2); life = Ui.Life; }

        for (int s = 3; s <= 300; s++)
        {
            double dx = Toad.X - Sim.X;
            Step(Math.Abs(dx) > 6 ? (dx > 0 ? Right : Left) : None);
            if (Ui.Life < life) { losses.Add(s); life = Ui.Life; }
        }
        Assert.AreEqual(3, MarshInterface.FullLife - Ui.Life, "3 life lost in 3 seconds");
        Assert.AreEqual(3, losses.Count, "3 blows recorded");
        for (int i = 1; i < losses.Count; i++)
            Assert.That(losses[i] - losses[i - 1], Is.InRange(100, 110), $"gap between blow {i} and {i + 1}");
    }

    [Test]
    public void AReactingOrDefeatedToadDoesNoHarm()
    {
        boot.Enter(boot.Map, Toad.PixelX);
        Assert.IsTrue(Toad.Hit(), "hit toad");
        Assert.AreEqual("react", Toad.Action, "toad reacting");
        int reactSteps = 0;
        for (int i = 0; i < 200 && Toad.Action == "react"; i++) { Step(); reactSteps++; }
        Assert.Greater(reactSteps, 0, "stepped through react");
        Assert.AreEqual(MarshInterface.FullLife, Ui.Life, "no loss while reacting");

        Put(112);
        for (int i = 0; i < 5 && !Toad.Defeated; i++) { Toad.Hit(); Step(None, 60); }
        Assert.IsTrue(Toad.Defeated, "toad defeated");
        int life = Ui.Life;
        Put(Toad.PixelX);
        Step(None, 300);
        Assert.AreEqual(life, Ui.Life, "no loss inside defeated toad");
    }

    [Test]
    public void WaterAlwaysCostsOneNotchAfterABlow()
    {
        Put(Toad.PixelX);
        for (int i = 0; i < 200 && Ui.Life == MarshInterface.FullLife; i++)
        {
            double dx = Toad.X - Sim.X;
            Step(Math.Abs(dx) > 6 ? (dx > 0 ? Right : Left) : None);
        }
        Assert.AreEqual(MarshInterface.FullLife - 1, Ui.Life, "toad hurt once");

        FallOnce(Shore1);
        Assert.AreEqual(MarshInterface.FullLife - 2, Ui.Life, "water costs one more notch");
    }

    [Test]
    public void TheLastNotchInTheWaterReturnsToEntry()
    {
        TakeChest();
        DieInWater(Shore1);
        Assert.AreEqual("area-1", Stage.Area, "respawned in area 1");
        Assert.AreEqual(112, (int)Math.Round(Sim.X), "respawned at area 1 entry");
        Assert.AreEqual(MarshInterface.FullLife, Ui.Life, "life full");
        Assert.AreEqual((1, MarshInterface.ChestCoins), (Ui.Bag.Count(Ui.Key), Ui.Bag.Count(Ui.Coin)), "bag kept");
        Assert.AreEqual("empty", Prop("chest").Current, "opened chest kept");

        Put(688);
        Stage.Press(KeyCode.E);
        Pass();
        Assert.AreEqual("area-2", Stage.Area, "entered area 2");

        DieInWater(Shore2);
        Assert.AreEqual("area-2", Stage.Area, "respawned in area 2");
        Assert.AreEqual(128, (int)Math.Round(Sim.X), "respawned at area 2 entry");
        Assert.AreEqual(MarshInterface.FullLife, Ui.Life, "life full in area 2");
        Assert.AreEqual(MarshInterface.ChestCoins, Ui.Bag.Count(Ui.Coin), "coins kept in area 2");

        Stage.Press(KeyCode.E);
        Pass();
        Assert.AreEqual("empty", Prop("chest").Current, "chest still empty");
        Stage.Press(KeyCode.E);
        Pass();
        Assert.AreEqual("area-2", Stage.Area, "unlocked door kept after death");
        Assert.AreEqual(0, Count("door-locked"), "door never re-locked");
    }

    [Test]
    public void TheLastBlowCountsMoreThanTheDoorAndTheLamp()
    {
        GoToArea2();
        for (int i = 0; i < 4; i++) Ui.Lose();
        Put(712);
        boot.View.Force(Hurt); // the touch of the step before
        Stage.Press(KeyCode.E);
        Assert.AreEqual("on", Prop(MarshStage.Goal).Current);
        Step(None, 5);
        Assert.AreEqual(0, Ui.Life);
        Pass();
        Assert.AreEqual(("", MarshInterface.FullLife, 128), (Stage.Score, Ui.Life, (int)Sim.X), "died, and came back at the door");
        Assert.AreEqual("off", Prop(MarshStage.Goal).Current, "the lamp still has to be lit");

        for (int i = 0; i < 4; i++) Ui.Lose();
        Put(128);
        boot.View.Force(Hurt);
        Stage.Press(KeyCode.E);
        Step(None, 5);
        Assert.AreEqual(0, Ui.Life);
        Pass();
        Assert.AreEqual(("area-2", MarshInterface.FullLife), (Stage.Area, Ui.Life), "died in front of the door, not behind it");
    }

    [Test]
    public void TheKeyIsPaidOnce()
    {
        TakeChest();
        DieInWater(Shore1);
        Assert.AreEqual("empty", Prop("chest").Current, "chest still empty");
        int coins = Ui.Bag.Count(Ui.Coin);
        Put(526);
        Stage.Press(KeyCode.E);
        Prop("chest").Advance(150);
        Stage.Press(KeyCode.E);
        Assert.AreEqual("empty", Prop("chest").Current, "empty chest unchanged");
        Assert.AreEqual(1, Ui.Bag.Count(Ui.Key), "key count stays 1");
        Assert.AreEqual(coins, Ui.Bag.Count(Ui.Coin), "coins unchanged");

        Stage.Press(KeyCode.N); Step();
        Stage.Press(KeyCode.N); Step();
        Assert.AreEqual(1, Ui.Bag.Count(Ui.Key), "key count still 1 after day/night switch");
    }

    [Test]
    public void TheFerrymansWordsFollowTheKey()
    {
        Assert.AreEqual(4, MarshInterface.StageLines.Length, "four stage lines");
        Assert.AreEqual(1, MarshInterface.KeyLines.Length, "one key line");
        Assert.AreEqual("Có chìa rồi thì mở nhà bến cuối bờ mà qua. Sang bên kia thắp giùm tôi ngọn đèn.", MarshInterface.StageLines[3]);
        Assert.AreEqual("Chìa đó mở nhà bến cuối bờ đấy. Nhớ thắp đèn bên kia giùm tôi.", MarshInterface.KeyLines[0]);
        foreach (string line in MarshInterface.StageLines.Concat(MarshInterface.KeyLines))
        {
            var layout = Ui.Font.Set(line, 221);
            Assert.LessOrEqual(layout.lines, 2, "at most 2 lines: " + line);
            Assert.LessOrEqual(layout.width, 221, "width <= 221: " + line);
            Assert.IsEmpty(layout.missing, "no missing glyphs: " + line);
        }

        TalkThrough(MarshInterface.StageLines);

        TakeChest();
        TalkThrough(MarshInterface.KeyLines);

        Put(688);
        Stage.Press(KeyCode.E);
        Pass();
        Stage.Press(KeyCode.E);
        Pass();
        Assert.AreEqual(0, Ui.Bag.Count(Ui.Key), "key spent");
        TalkThrough(MarshInterface.KeyLines);
    }

    [Test]
    public void LightingTheGoalLampEndsAndRestarts()
    {
        foreach (var (key, flipsNight) in new[] { (KeyCode.E, true), (KeyCode.R, false) })
        {
            TakePotion();
            FallOnce(Shore1);
            GoToArea2();
            Assert.IsTrue(Ui.Pickups.All(p => p.gameObject.activeSelf), "area 2 pickups active");
            Put(398);
            Stage.Press(KeyCode.E);
            bool nightBefore = boot.View.Night;

            Put(712);
            Stage.Press(KeyCode.E);
            Assert.AreEqual("on", Prop("goal-lamp").Current, "goal lamp on");
            Step(None, 100);
            Assert.IsNotEmpty(Stage.Score, "score set");
            Assert.IsFalse(Stage.Playing, "stopped playing at end");

            Stage.Press(key);
            Pass();
            Assert.AreEqual("area-1", Stage.Area, $"{key} restarts in area 1");
            Assert.AreEqual(112, (int)Math.Round(Sim.X), $"{key} returns to x 112");
            Assert.AreEqual(flipsNight ? !nightBefore : nightBefore, boot.View.Night, $"{key} night setting");
            Assert.AreEqual(MarshInterface.FullLife, Ui.Life, $"{key} restores full life");
            Assert.AreEqual((0, 0, 0), (Ui.Bag.Count(Ui.Key), Ui.Bag.Count(Ui.Coin), Ui.Bag.Count(Ui.Potion)), $"{key} empties bag");
            Assert.AreEqual("closed", Prop("chest").Current, $"{key} closes chest");
            Assert.IsTrue(Ui.Pickups.All(p => p.gameObject.activeSelf), $"{key} reactivates pickups");
            Assert.AreEqual("", Stage.Score, $"{key} clears score");

            int locked = Count("door-locked");
            Put(688);
            Stage.Press(KeyCode.E);
            Assert.AreEqual(locked + 1, Count("door-locked"), $"{key} re-locks boathouse");
        }
    }

    [Test]
    public void RStartsOverKeepingNightAndIgnoresRepeat()
    {
        foreach (bool night in new[] { false, true })
        {
            boot.View.SetNight(night);
            GoToArea2();
            Stage.Press(KeyCode.R);
            Assert.IsFalse(Stage.Playing, "restart fade started");
            Pass();
            Assert.AreEqual("area-1", Stage.Area, "R returns to area 1");
            Assert.AreEqual(112, (int)Math.Round(Sim.X), "R returns to x 112");
            Assert.AreEqual(night, boot.View.Night, $"R keeps night={night}");
            Assert.AreEqual(0, Ui.Bag.Count(Ui.Coin), "bag cleared");
            Assert.AreEqual("closed", Prop("chest").Current, "chest closed");
        }

        TakeChest();
        Stage.Press(KeyCode.R);
        Stage.Press(KeyCode.R);
        int steps = 0;
        for (int i = 0; i < 10; i++) { Step(); steps++; }
        float darkness = Stage.Darkness;
        Stage.Press(KeyCode.R);
        Assert.AreEqual(darkness, Stage.Darkness, "repeat R ignored mid-fade");
        for (int i = 0; i < 200 && !Stage.Playing; i++) { Step(); steps++; }
        Assert.IsTrue(Stage.Playing, "restart finished");
        Assert.AreEqual(2 * MarshStage.Fade, steps, "started over once");
    }

    [Test]
    public void MusicGoesOnThroughTheDoorAndChangesWithTheNight()
    {
        var player = boot.Cues.Player;
        void Level(float day, float night, string when)
        {
            Assert.AreEqual(day, player.BedLevel("music-day"), 1e-3, when);
            Assert.AreEqual(night, player.BedLevel("music-night"), 1e-3, when);
        }
        boot.Cues.Advance(LumaCuePlayer.FadeMs);
        Level(1, 0, "by day");
        var beds = boot.GetComponentsInChildren<AudioSource>().Where(s => s.loop && s.volume > 0).ToArray();
        Assert.AreEqual(2, beds.Length, "the marsh and the music");
        foreach (var bed in beds) bed.timeSamples = 44100; // a bed that starts again is back at zero
        TakeChest(); Put(688); Stage.Press(KeyCode.E);
        for (int i = 0; i < 400 && !Stage.Playing; i++) { Step(); boot.Cues.Advance(10); Level(1, 0, "behind the fade"); }
        Assert.AreEqual("area-2", Stage.Area);
        foreach (var bed in beds) Assert.GreaterOrEqual(bed.timeSamples, 44100, "never started again");
        Assert.IsTrue(beds.All(b => b.isPlaying), "still playing");
        Stage.Press(KeyCode.N); LumaNight.Set(boot.View.Night);
        boot.Cues.Advance(LumaCuePlayer.FadeMs / 2);
        Level(0.5f, 0.5f, "half way into the night");
        boot.Cues.Advance(LumaCuePlayer.FadeMs / 2);
        Level(0, 1, "by night");
    }

    [Test]
    public void FeetOnMudSoundLikeMud()
    {
        Put(470);
        Assert.AreEqual("mud", boot.Cues.Ground(Sim.X, Sim.Y));
        var found = new List<string>();
        boot.Cues.Player.Played += (cue, take) => { if (cue.eventName == "step" && string.IsNullOrEmpty(cue.asset)) found.Add(cue.surface); };
        for (int i = 0; i < 40; i++) Step(Left);
        for (int i = 0; i < 40; i++) Step(Right);
        Assert.IsNotEmpty(found);
        Assert.Contains("mud", found);
        Put(345);
        Assert.AreEqual("wood", boot.Cues.Ground(Sim.X, Sim.Y));
    }


    [Test]
    public void TheHangingLampIsReachedFromTheFloor()
    {
        GoToArea2();
        Put(656);
        while (Sim.X < 712) Step(Right);
        Step(None, 20);
        Assert.AreEqual(48, Sim.Y, "on the floor of the house");
        Assert.AreEqual(64, Mathf.RoundToInt(Prop(MarshStage.Goal).transform.localPosition.y * 32), "the lamp hangs above it");
        Stage.Press(KeyCode.E);
        Assert.AreEqual("on", Prop(MarshStage.Goal).Current);
    }

    /// <summary>Nothing in the areas hangs over the player's head, so there must be room to stand wherever the ground carries them.
    /// The play build once stayed crouched for good where a slope ran down into a higher step.</summary>
    [Test]
    public void RandomPlayFindsNoPlaceWhereThePlayerCannotStandUp([Values("area-1", "area-2")] string area)
    {
        if (area == "area-2") GoToArea2();
        MeasureButtons[] keys = { Left, Right, Left, Right, Left, Right, Jump, Down, Dash, Slide, Attack, Hurt };
        var data = MeasureManifest.Load();
        var bad = new SortedDictionary<int, string>();
        for (int seed = 1; seed <= 40; seed++)
        {
            var random = new System.Random(seed);
            var terrain = MarshBoot.ReadTerrain(boot.Map, 20 + (seed - 1) * (boot.Terrain.Width - 40) / 39);
            var sim = new MeasureSim(data, "Ranger", terrain) { AuthoredJump = true, Anticipation = true, Links = true, StepUp = true };
            var held = None;
            for (int i = 0; i < 4000; i++)
            {
                if (random.Next(12) == 0) held = keys[random.Next(keys.Length)] | (random.Next(2) == 0 ? keys[random.Next(6)] : None);
                sim.Step(held);
                if (sim.Grounded && !terrain.Fits(sim.X, sim.Y, sim.ColliderHalfWidth, 52)) bad[(int)sim.X] = $"x {sim.X:F2} y {sim.Y:F2} {sim.State}";
            }
        }
        Assert.IsEmpty(bad, string.Join("\n", bad.Values));
    }
}
