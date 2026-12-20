using System;
using System.Collections.Generic;
using System.Linq;
using LumaMeasure;
using UnityEngine;
using UnityEngine.Tilemaps;

/// <summary>Raises the events of the Mistfen house (T16G): what the player does, what actors and props report, and the beds of day,
/// night and rain. What is seen and heard then is the table's business.</summary>
public sealed class MarshCues : MonoBehaviour
{
    /// <summary>The swing is heard this long before the blade reaches out. Dust rises this far ahead of the pivot for a step and behind it for a dash.</summary>
    public const int SwingLeadMs = 60, HeelPx = 6;
    /// <summary>The simulation skips this many 10 ms steps when a blow lands.</summary>
    public const int FreezeSteps = 5;
    /// <summary>Shorter hops between steps of a stair are no landing.</summary>
    const int LandingSteps = 5;
    static readonly float[] Volumes = { 1, 0.5f, 0 };

    public LumaCuePlayer Player { get; private set; }
    public float Volume => Volumes[volume];

    MarshBoot boot;
    MeasureManifest data;
    Tilemap[] maps;
    readonly Dictionary<LumaActor, int> silence = new Dictionary<LumaActor, int>();
    readonly HashSet<GameObject> known = new HashSet<GameObject>();
    readonly System.Random random = new System.Random();
    int volume;

    MeasureSim sim;
    MeasureState state;
    int steps, stateSteps, liftoff, falls, swung, airborne;
    bool grounded;
    string contacts;
    double lastX, lastY;

    /// <summary>Null for a package without a cue table.</summary>
    public static MarshCues Create(MarshBoot boot, string folder)
    {
        var table = Resources.Load<LumaCueTable>(folder + "/Cues/cues");
        if (!table || table.cues.Length == 0) return null;
        var go = new GameObject("Cues");
        go.transform.SetParent(boot.transform, false);
        var cues = go.AddComponent<MarshCues>();
        cues.boot = boot;
        cues.data = MeasureManifest.Load();
        cues.Player = go.AddComponent<LumaCuePlayer>();
        cues.Player.Table = table;
        if (!FindAnyObjectByType<AudioListener>()) go.AddComponent<AudioListener>();
        AudioListener.volume = cues.Volume;
        cues.Rebind();
        cues.Sync(boot.View.Sim);
        cues.Player.ListenerX = cues.sim.X;
        boot.View.Stepped += cues.Watch;
        cues.Beds();
        return cues;
    }

    /// <summary>The map has changed. Its actors and props are listened to from the first visit on.</summary>
    public void Rebind()
    {
        // The topmost tile under a foot is the one that sounds.
        maps = boot.Map.GetComponentsInChildren<Tilemap>().OrderByDescending(m => m.GetComponent<TilemapRenderer>().sortingOrder).ToArray();
        Player.Clear(false);
        if (known.Add(boot.Map))
        {
            foreach (var actor in boot.Actors) { var who = actor; who.Raised += name => At(who, name); }
            foreach (var prop in boot.Props) { var what = prop; what.Turned += now => Turned(what, now); }
        }
        foreach (var actor in boot.Actors) { actor.Flash(false); silence[actor] = Pause(); }
    }

    void OnDestroy()
    {
        if (boot && boot.View) boot.View.Stepped -= Watch;
        AudioListener.volume = 1;
    }

    public string NextVolume()
    {
        volume = (volume + 1) % Volumes.Length;
        AudioListener.volume = Volume;
        return Volume == 0 ? "Tắt tiếng" : "Âm lượng " + Mathf.RoundToInt(Volume * 100) + "%";
    }

    /// <summary>An event at the player's feet, or of the interface.</summary>
    public void Here(string name, int ahead = 0) =>
        Player.Play(name, Math.Floor(sim.X + 0.5) + sim.Facing * ahead, sim.Y, sim.Facing, Ground(sim.X, sim.Y));

    public void On(string name, Vector2 mapPx) => Player.Play(name, mapPx.x, mapPx.y);

    void At(LumaActor actor, string name) =>
        Player.Play(name, actor.PixelX, actor.PixelY - 1, actor.Facing, Ground(actor.X, actor.PixelY - 1), actor.assetId);

    /// <summary>The blow lands where the two boxes meet.</summary>
    public void Strike(LumaActor actor, RectInt meet)
    {
        Player.Play("strike", meet.x + meet.width / 2, meet.y + meet.height / 2, sim.Facing, null, actor.assetId);
        actor.Flash(true);
        boot.View.Freeze(FreezeSteps);
    }

    void Turned(LumaStateProp prop, string now)
    {
        // The sound belongs to the start of the movement; a door that has come to rest says "opened", which no row answers.
        string name = prop.assetId + "-" + now switch { "opening" => "open", "closing" => "close", "open" => "opened", _ => now };
        Vector2 at = prop.transform.localPosition * 32;
        // Over the open chest, not at its foot.
        Player.Play(name, at.x, at.y + (prop.assetId == "chest" ? 18 : 0), 1, Ground(at.x, at.y - 1), prop.assetId);
    }

    // ---- the player, after every simulation step

    MeasureClip Clip => data.Clip(boot.View.Actor, sim.ClipName);

    /// <summary>The player as every simulation begins: standing idle. At the start, after R and after Tab, where what the first step does still counts.</summary>
    void Sync(MeasureSim next)
    {
        sim = next;
        (state, steps, stateSteps, liftoff, falls, airborne) = (MeasureState.Idle, 0, 0, -1, 0, 0);
        swung = sim.State == MeasureState.Attack ? sim.Swing - 1 : sim.Swing;
        (grounded, contacts, lastX, lastY) = (true, "NF", sim.X, sim.Y);
    }

    void Watch()
    {
        if (sim != boot.View.Sim || boot.View.Sim.Steps <= steps) Sync(boot.View.Sim);
        bool entered = sim.State != state || sim.StateSteps < stateSteps, landed = false;
        if (sim.Falls != falls) { if (WaterTop(lastX, lastY) is { } top) Player.Play("splash", lastX, top, sim.Facing); }
        else
        {
            if (sim.LiftoffStep != liftoff && sim.LiftoffStep >= 0) Here("jump");
            landed = sim.Grounded && !grounded && airborne >= LandingSteps;
            if (landed) Here("land");
        }
        if (entered && sim.State == MeasureState.Dash) Here("dash", -HeelPx);
        if (entered && sim.State == MeasureState.Slide) Here("slide", -HeelPx);
        if (entered && sim.State == MeasureState.Hurt) Here("hurt");
        if (sim.State == MeasureState.Attack && sim.Swing != swung && sim.ClipMs >= StrikeMs() - SwingLeadMs) { swung = sim.Swing; Here("swing"); }
        // Measured on the sheet: a foot comes down in the frame where the sole row fills again.
        string now = Clip.frames[sim.Frame].contacts ?? "";
        if (sim.State == MeasureState.Run && sim.Grounded && !landed && now != "" && contacts == "") Here("step", HeelPx);
        airborne = sim.Grounded ? 0 : airborne + 1;
        (state, steps, stateSteps, liftoff, falls, grounded, contacts, lastX, lastY) =
            (sim.State, sim.Steps, sim.StateSteps, sim.LiftoffStep, sim.Falls, sim.Grounded, now, sim.X, sim.Y);

        foreach (var actor in boot.Actors)
        {
            if (actor.role != "creature" || actor.Action != "move") continue;
            if ((silence[actor] -= MeasureSim.StepMs) > 0) continue;
            silence[actor] = Pause();
            At(actor, "croak");
        }
    }

    int Pause() => random.Next(4000, 9000);

    /// <summary>When the first frame that strikes starts, in the clip of the attack.</summary>
    int StrikeMs()
    {
        int ms = 0;
        // Not the clip on screen: an attack may open with a link between two poses.
        foreach (var f in data.Clip(boot.View.Actor, "Attack").frames) { if (f.hitW > 0) return ms; ms += f.ms; }
        return 0;
    }

    /// <summary>The ground under a body: its middle, then its edges. Without any tile the body stands on a prop, and those are of wood.</summary>
    public string Ground(double x, double y)
    {
        bool tile = false;
        foreach (int side in new[] { 0, -7, 7 })
        {
            var cell = new Vector3Int(Mathf.FloorToInt(((float)Math.Floor(x + 0.5) + side) / 16), Mathf.FloorToInt(((float)Math.Floor(y + 0.5) - 1) / 16), 0);
            foreach (var map in maps)
            {
                var found = map.GetTile<LumaTile>(cell);
                if (!found || found.collision == "empty") continue;
                tile = true;
                string surface = found.Get("surface");
                if (!string.IsNullOrEmpty(surface)) return surface;
            }
        }
        return tile ? null : "wood";
    }

    /// <summary>Height of the water line over a place in the water, read from the picture of the topmost water tile there.</summary>
    public int? WaterTop(double x, double y)
    {
        int column = Mathf.FloorToInt((float)x);
        LumaTile top = null;
        int row = Mathf.FloorToInt((float)y / 16), at = 0;
        // The step that drowned the player is not seen here, so the water may begin one cell lower.
        for (int r = Math.Max(0, row - 1); r < 64; r++)
        {
            var water = maps.Select(m => m.GetTile<LumaTile>(new Vector3Int(Mathf.FloorToInt(column / 16f), r, 0))).FirstOrDefault(t => t && t.Get("surface") == "water");
            if (water) (top, at) = (water, r);
            else if (top) break;
            else if (r > row) return null;
        }
        if (!top) return null;
        var rect = top.sprite.rect;
        for (int h = 15; h >= 0; h--) if (top.sprite.texture.GetPixel((int)rect.x + column % 16, (int)rect.y + h).a > 0) return at * 16 + h + 1;
        return at * 16;
    }

    // ---- time and picture

    void Beds()
    {
        Player.SetBed("ambient-day", !LumaNight.On);
        Player.SetBed("ambient-night", LumaNight.On);
        Player.SetBed("ambient-rain", LumaBackdrop.Rain);
        Player.SetBed("music-day", !LumaNight.On);
        Player.SetBed("music-night", LumaNight.On);
    }

    public void Advance(float ms)
    {
        Beds();
        Player.Advance(ms);
    }

    /// <summary>The same scene from the start.</summary>
    public void StartOver()
    {
        Player.Clear();
        foreach (var actor in boot.Actors) { actor.Flash(false); silence[actor] = Pause(); }
    }
}
