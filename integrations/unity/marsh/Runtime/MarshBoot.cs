using System;
using System.Collections.Generic;
using LumaMeasure;
using UnityEngine;
using UnityEngine.Tilemaps;

/// <summary>Plays the imported Mistfen map with the T15 controller and the settings the owner chose there and in T16B.</summary>
// Reads its keys before MeasureView moves the player, so opening the bag stops the same frame's step.
[DefaultExecutionOrder(-10)]
public sealed class MarshBoot : MonoBehaviour
{
    public const string MapPath = "LumaSprite/mistfen-marsh/Maps/mistfen-marsh", Village = "LumaSprite/village-draft";
    public const int StartX = 40;
    public bool ManualStep, House;
    /// <summary>The house with the interface of T16F: talk, bag, HUD and items. Needs a package that brings them.</summary>
    public bool Interface;
    /// <summary>Effects, sounds and the freeze of a blow (T16G). Needs a package with a cue table.</summary>
    public bool Effects;
    /// <summary>The finished stage of two areas joined by a door (T17). Brings the interface and the effects with it.</summary>
    public bool Areas;
    /// <summary>How near the player must stand to talk, and how far away the talk ends, in pixels.</summary>
    public const int TalkReach = 28, TalkBreak = 48;
    /// <summary>Shown by the play builds before T16F; the interface has the approved lines.</summary>
    const string Line = "“Sương xuống rồi. Muốn qua đầm thì đợi tôi thắp đèn.”";
    public LumaActor[] Actors { get; private set; }
    readonly HashSet<LumaActor> struck = new HashSet<LumaActor>();
    MeasureSim swinger;
    int swing;
    LumaStateProp[] props;

    void Update()
    {
        if (ManualStep) return;
        if (Cues)
        {
            if (Input.GetKeyDown(KeyCode.V)) { string said = Cues.NextVolume(); if (Ui) Ui.Notice(said); }
            Cues.Advance(Time.deltaTime * 1000);
        }
        if (!House) { if (Cues && Input.GetKeyDown(KeyCode.R)) Cues.StartOver(); return; }
        if (Ui) { if (Stage) Stage.ReadKeys(); else Ui.ReadKeys(); Ui.Advance(Time.unscaledDeltaTime * 1000); return; }
        // The player goes back to the start later this frame, so an E pressed with it would act from the old place.
        if (Input.GetKeyDown(KeyCode.R)) { foreach (var actor in Actors) actor.ResetActor(); if (Cues) Cues.StartOver(); return; }
        var point = new Vector2((float)View.Sim.X,(float)View.Sim.Y+1)/32;
        var target = LumaStateProp.Nearest(props,point);
        var npc = NearestNpc();
        // One key, one target: whoever stands closer.
        if (npc && target && Far(target.transform.localPosition.x * 32, target.transform.localPosition.y * 32) < Far(npc.X, npc.PixelY)) npc = null;
        bool press = Input.GetKeyDown(KeyCode.E);
        if (npc)
        {
            if (press) Interact(npc);
            View.InteractionHint = npc.Talking ? npc.displayName + ": " + Line + "  (E · Thôi)" : "E · Nói chuyện với " + npc.displayName;
            return;
        }
        if (target && press) target.Press();
        View.InteractionHint = target == null ? "Đến gần cửa, rương, đèn" + (Actors.Length > 0 ? " hoặc người để tương tác" : " để tương tác") :
            target.name switch {
                "door" => target.Current == "open" ? "E · Đóng cửa" : "E · Mở cửa",
                "chest" => target.Current == "empty" ? "Rương trống" : target.Current == "full" ? "E · Lấy đồ" : "E · Mở rương",
                "lamp" => target.Current == "on" ? "E · Tắt đèn" : "E · Bật đèn",
                _ => "Biển chỉ đường"
            };
    }

    /// <summary>The closest NPC the player can talk to from here.</summary>
    public LumaActor NearestNpc()
    {
        LumaActor best = null;
        foreach (var actor in Actors)
            if (actor.isActiveAndEnabled && actor.role == "npc" && Near(actor, TalkReach) && (best == null || Far(actor.X, actor.PixelY) < Far(best.X, best.PixelY))) best = actor;
        return best;
    }

    /// <summary>Squared distance from the player. An actor's and a prop's pivot sits one pixel above the sole line.</summary>
    public double Far(double x, double y) => Math.Pow(x - View.Sim.X, 2) + Math.Pow(y - 1 - View.Sim.Y, 2);

    bool Near(LumaActor actor, int reach) => Math.Abs(actor.X - View.Sim.X) <= reach && Math.Abs(actor.PixelY - 1 - View.Sim.Y) <= 24;

    public void Interact(LumaActor npc)
    {
        if (npc.Talking) npc.StopTalking();
        else npc.Talk(View.Sim.X);
    }

    public LumaStateProp[] Props => props;
    public MarshInterface Ui { get; private set; }
    public MarshCues Cues { get; private set; }
    public MarshStage Stage { get; private set; }

    /// <summary>Runs after each simulation step, so actors and blows do not depend on the frame rate.</summary>
    void StepActors()
    {
        var sim = View.Sim;
        if (swinger != sim || swing != sim.Swing) { swinger = sim; swing = sim.Swing; struck.Clear(); }
        if (Cues) Cues.Player.ListenerX = sim.X; // before the actors, whose events are heard from here
        var (x, y, w, h) = sim.HitBox;
        foreach (var actor in Actors)
        {
            actor.Flash(false); // the freeze of the last blow is over
            actor.Advance(MeasureSim.StepMs);
            if (actor.Talking && !Near(actor, TalkBreak)) actor.StopTalking();
            if (w <= 0 || struck.Contains(actor) || !actor.HurtBy(new RectInt(x, y, w, h), out var meet) || !actor.Hit()) continue;
            struck.Add(actor);
            if (Cues) Cues.Strike(actor, meet);
        }
    }

    /// <summary>The scene's own backdrop (T16D), when the package has one.</summary>
    public LumaBackdrop Backdrop { get; private set; }

    void LateUpdate()
    {
        if (Backdrop)
        {
            if (!ManualStep && Input.GetKeyDown(KeyCode.M)) LumaBackdrop.Rain = !LumaBackdrop.Rain;
            // MeasureView owns the N key and its HUD; the tiles, props and backdrop follow its flag.
            if (LumaNight.On != View.Night) LumaNight.Set(View.Night);
            Backdrop.CameraLeftPx = View.CameraLeft;
            Backdrop.Apply();
        }
        if (Cues) Cues.Player.Redraw();
        if (Stage) Stage.Draw();
        if (Ui) Ui.Draw(); // after the night switch, which flying items follow
    }

    public MeasureView View { get; private set; }
    public MeasureTerrain Terrain { get; private set; }
    public GameObject Map { get; private set; }

    public GameObject LoadMap(string path)
    {
        var prefab = Resources.Load<GameObject>(path);
        if (prefab == null) throw new InvalidOperationException("Missing map prefab " + path);
        var map = Instantiate(prefab, transform, false);
        map.name = prefab.name;
        foreach (var actor in map.GetComponentsInChildren<LumaActor>()) actor.ManualStep = true;
        return map;
    }

    /// <summary>Everything that asks for the map, its things and its ground gets this one from now on.</summary>
    void Use(GameObject map, int startX)
    {
        Map = map;
        props = map.GetComponentsInChildren<LumaStateProp>();
        Actors = map.GetComponentsInChildren<LumaActor>();
        Backdrop = map.GetComponent<LumaBackdrop>();
        Terrain = ReadTerrain(map, startX);
    }

    /// <summary>Puts the player into another map, standing still at a column.</summary>
    public void Enter(GameObject map, int startX)
    {
        Use(map, startX);
        View.Terrain = Terrain;
        View.Select(View.Actor);
        LumaNight.Set(View.Night); // this map slept through every switch since the last visit
        Ui.Rebind();
        if (Cues) Cues.Rebind();
    }

    void Awake()
    {
        if (Areas) House = Interface = Effects = true;
        var first = LoadMap(Areas ? MarshStage.MapOf(MarshStage.First) : House ? Village + "/Maps/house-5" : MapPath);
        Use(first, Areas ? MarshStage.ColumnOf(first, MarshStage.Home) : StartX);
        var go = new GameObject("View");
        go.SetActive(false);
        go.transform.SetParent(transform, false);
        View = go.AddComponent<MeasureView>();
        View.Terrain = Terrain;
        View.House = House;
        View.Game = Areas;
        View.OwnBackdrop = Backdrop;
        View.Night = Backdrop ? Backdrop.startsAtNight : !House;
        LumaBackdrop.Rain = false;
        LumaNight.Set(Backdrop && View.Night);
        View.ManualStep = ManualStep;
        go.SetActive(true);
        View.Stepped += StepActors;
        View.Sim.AuthoredJump = View.Sim.Anticipation = View.Sim.Links = View.Sim.StepUp = true;
        if (Interface) Ui = MarshInterface.Create(this, Village);
        if (Effects) Cues = MarshCues.Create(this, Village);
        if (Areas) Stage = MarshStage.Create(this);
    }

    /// <summary>Reads only what the importer put in the Tilemaps, so a wrong import shows up as wrong movement.</summary>
    public static MeasureTerrain ReadTerrain(GameObject map, int startX)
    {
        int cols = 0, rows = 0;
        var tilemaps = map.GetComponentsInChildren<Tilemap>();
        foreach (var t in tilemaps)
        {
            t.CompressBounds();
            cols = Math.Max(cols, t.cellBounds.xMax);
            rows = Math.Max(rows, t.cellBounds.yMax);
        }
        var terrain = new MeasureTerrain(cols, rows, startX);
        foreach (var t in tilemaps)
        {
            bool blocks = t.GetComponent<TilemapCollider2D>() != null;
            foreach (var cell in t.cellBounds.allPositionsWithin)
            {
                var tile = t.GetTile<LumaTile>(cell);
                if (tile == null) continue;
                terrain.Add(cell.x, cell.y, blocks ? tile.collision : "empty", tile.floorLeft, tile.floorRight, tile.Get("depth") == "deep");
            }
        }
        foreach (var prop in map.GetComponentsInChildren<LumaStateProp>())
        {
            var box = prop.GetComponent<BoxCollider2D>();
            if (!box.enabled) continue;
            Vector2 centre = (Vector2)prop.transform.localPosition + box.offset;
            terrain.Platform((centre.x-box.size.x/2)*32,(centre.x+box.size.x/2)*32,(centre.y+box.size.y/2)*32);
        }
        return terrain;
    }
}
