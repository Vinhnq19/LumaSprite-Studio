using System;
using UnityEngine;

/// <summary>An NPC or a creature of a Studio scene (T16E). Plays the package's clips frame by frame without an Animator,
/// carries its accessories on the body's points and walks to and fro around where the scene put it.
/// Positions are whole map pixels: x from the left, y up, like the map prefab it belongs to.</summary>
public sealed class LumaActor : MonoBehaviour
{
    [Serializable] public class Point { public string name; public int x, y; public bool front, contact; }
    [Serializable]
    public class Frame
    {
        public string name;
        /// <summary><see cref="night"/> is null when the package has no night copy.</summary>
        public Sprite day, night;
        public int ms;
        public string[] events;
        public Point[] points;
        /// <summary>Sheet pixels facing right, y down from the top of the frame.</summary>
        public RectInt[] hurt, hit;
    }
    [Serializable]
    public class Clip
    {
        public string name, action;
        public bool loop;
        /// <summary>Distance of one pass; <see cref="stepPx"/> splits it over the frames when the body moves unevenly, else it is empty.</summary>
        public int travelPx;
        public int[] stepPx;
        public Frame[] frames;
    }
    [Serializable]
    public class Accessory
    {
        public string point;
        public SpriteRenderer image;
        public Sprite[] day, night;
        public int[] ms;
        public bool loop;
        [NonSerialized] public int frame;
        [NonSerialized] public double elapsed;
    }

    /// <summary>Idle passes before a wandering NPC walks again, and hits a creature takes before it stays down.</summary>
    public const int RestPasses = 2, HitsToDefeat = 3;

    /// <summary><see cref="assetId"/> is the export ID of the character, the same for every copy in a scene.</summary>
    public string assetId, displayName, role, startAction;
    public int ppu = 32, pivotX, pivotY, range;
    public Clip[] clips;
    public SpriteRenderer body;
    public Accessory[] accessories = new Accessory[0];
    /// <summary>Someone else calls <see cref="Advance"/>, for example once per simulation step.</summary>
    [NonSerialized] public bool ManualStep;

    /// <summary>The name of an event, once each time the frame that carries it starts.</summary>
    public event Action<string> Raised;

    public string Action => clips[clip].action;
    public Frame Current => clips[clip].frames[frame];
    public int Facing { get; private set; } = 1;
    /// <summary>Exact column of the pivot. What is drawn and tested is <see cref="PixelX"/>.</summary>
    public double X { get; private set; }
    public int PixelX => (int)Math.Floor(X + 0.5);
    public int PixelY { get; private set; }
    public int Hits { get; private set; }
    public bool Talking => role == "npc" && Action == "talk";
    public bool Defeated => Action == "defeat";

    int clip, frame, passes, homeX, wanted = -1;
    double elapsed, passX;
    bool placed, started, advancing, raising, restart, moving, flashing;

    void Awake()
    {
        homeX = Mathf.RoundToInt(transform.localPosition.x * ppu);
        PixelY = Mathf.RoundToInt(transform.localPosition.y * ppu);
        placed = true;
        ResetActor();
    }

    /// <summary>Back to where and how the scene placed it. The first frame's events go out with the next <see cref="Advance"/>,
    /// when listeners have had time to subscribe. From a listener it waits, like <see cref="Play"/>.</summary>
    public void ResetActor()
    {
        if (raising) { restart = true; return; }
        Restart();
        started = false;
    }

    void Restart()
    {
        Facing = 1;
        X = homeX;
        Hits = 0;
        foreach (var held in accessories) { held.frame = 0; held.elapsed = 0; }
        Begin(Find(startAction));
        Show();
    }

    int Find(string action) => Array.FindIndex(clips, c => c.action == action);
    string Rest => role == "npc" && Find("idle") >= 0 ? "idle" : role == "creature" && Find("move") >= 0 ? "move" : startAction;

    /// <summary>Starts an action from its first frame, cutting off the one that plays. From a listener it starts as soon as
    /// the frame that is out has sent all its events.</summary>
    public void Play(string action)
    {
        int index = Find(action);
        if (index < 0) throw new ArgumentException(name + " has no action " + action);
        if (raising) { wanted = index; return; }
        Begin(index);
        Show();
        started = true;
        Raise();
    }

    void Begin(int index)
    {
        clip = index;
        frame = passes = 0;
        // From an event the rest of the running Advance belongs to the new clip.
        if (!advancing) elapsed = 0;
        StartPass();
    }

    /// <summary>A step clip (a hop) only starts a pass that ends inside the range. An even walk may stop anywhere, so it checks while it moves.</summary>
    void StartPass()
    {
        var c = clips[clip];
        passX = X;
        moving = c.travelPx > 0 && range > 0;
        if (!moving) return;
        bool Fits(int way) => c.stepPx.Length > 0 ? way * (X - homeX) + c.travelPx <= range : way * (X - homeX) < range;
        if (Fits(Facing)) return;
        if (Fits(-Facing)) Facing = -Facing;
        else moving = false;
    }

    void Raise()
    {
        raising = true;
        try
        {
            while (true)
            {
                foreach (string e in Current.events) Raised?.Invoke(e);
                if (restart)
                {
                    Restart();
                    foreach (var held in accessories) AdvanceHeld(held, elapsed);
                }
                else if (wanted >= 0) { Begin(wanted); Show(); }
                else return;
                restart = false;
                wanted = -1;
            }
        }
        finally { raising = false; }
    }

    void Update() { if (!ManualStep) Advance(Time.deltaTime * 1000.0); }

    /// <summary>Plays on. Every frame passed on the way raises its events, however long the step is.</summary>
    public void Advance(double milliseconds)
    {
        if (advancing) return;
        advancing = true;
        try
        {
            elapsed += milliseconds;
            foreach (var held in accessories) AdvanceHeld(held, milliseconds);
            if (!started) { started = true; Raise(); }
            while (true)
            {
                var c = clips[clip];
                bool ends = frame + 1 == c.frames.Length;
                if (ends && Defeated && elapsed >= Current.ms) { elapsed = Current.ms; break; } // stays down, loop or not
                bool full = elapsed >= Current.ms;
                if (Travel(full ? Current.ms : elapsed)) { Play(Rest); continue; }
                if (!full) break;
                elapsed -= Current.ms;
                if (!ends) { frame++; Raise(); continue; }
                passes++;
                if (!c.loop || (Action == "idle" && role == "npc" && passes >= RestPasses && range > 0 && Find("walk") >= 0))
                {
                    Play(c.loop ? "walk" : Rest);
                    continue;
                }
                frame = 0;
                StartPass();
                Raise();
            }
        }
        finally { advancing = false; }
        Show();
    }

    /// <summary>Moves the body to where it is this far into the frame. True when an even walk reached the end of its range.</summary>
    bool Travel(double into)
    {
        if (!moving) return false;
        var c = clips[clip];
        double done = 0, total = 0;
        if (c.stepPx.Length > 0)
        {
            for (int i = 0; i < frame; i++) done += c.stepPx[i];
            done += c.stepPx[frame] * into / Current.ms;
            X = passX + Facing * done;
            return false;
        }
        for (int i = 0; i < c.frames.Length; i++) { if (i < frame) done += c.frames[i].ms; total += c.frames[i].ms; }
        X = passX + Facing * c.travelPx * (done + into) / total;
        if (Facing * (X - homeX) < range) return false;
        // Time past the edge goes to the rest that follows.
        elapsed = Math.Max(0, elapsed - into + Facing * (X - homeX - Facing * range) * total / c.travelPx);
        X = homeX + Facing * range;
        return true;
    }

    static void AdvanceHeld(Accessory held, double milliseconds)
    {
        held.elapsed += milliseconds;
        while (held.elapsed >= held.ms[held.frame])
        {
            if (held.frame + 1 == held.ms.Length && !held.loop) { held.elapsed = 0; return; }
            held.elapsed -= held.ms[held.frame];
            held.frame = (held.frame + 1) % held.ms.Length;
        }
    }

    public void Face(int way)
    {
        way = way < 0 ? -1 : 1;
        if (way != Facing)
        {
            // The part of the pass already walked stays walked. A hop that would now land outside the range ends on the spot.
            double left = clips[clip].travelPx - Math.Abs(X - passX);
            passX = 2 * X - passX;
            if (clips[clip].stepPx.Length > 0 && way * (X - homeX) + left > range) moving = false;
        }
        Facing = way;
        Show();
    }

    /// <summary>Turns to a column and talks until <see cref="StopTalking"/>.</summary>
    public void Talk(double towardX)
    {
        if (role != "npc" || Find("talk") < 0) return;
        if (towardX != X) Facing = towardX < X ? -1 : 1;
        Play("talk");
    }

    public void StopTalking() { if (Talking) Play(Rest); }

    /// <summary>One blow. A defeated creature takes no more; false then, and for an actor that cannot be hit.</summary>
    public bool Hit()
    {
        if (role != "creature" || Defeated || Find("react") < 0) return false;
        Hits++;
        Play(Hits >= HitsToDefeat && Find("defeat") >= 0 ? "defeat" : "react");
        return true;
    }

    /// <summary>Column after facing left, the same as mirrorX in src/studio/actor.ts: the pivot column stays, a box of width w keeps its left edge on the left.</summary>
    public static int MirrorX(int pivotX, int x, int w = 1) => 2 * pivotX - x - (w - 1);

    /// <summary>A sheet box as the map pixels it covers now: x from the left, y up from its bottom edge.</summary>
    public RectInt OnMap(RectInt box) => new RectInt(
        PixelX + (Facing < 0 ? MirrorX(pivotX, box.x, box.width) : box.x) - pivotX, PixelY + pivotY - box.yMax, box.width, box.height);

    public bool HurtBy(RectInt mapBox) => HurtBy(mapBox, out _);

    /// <summary>True when the box touches a hurt box of the frame on screen; <paramref name="meet"/> is the part they share.</summary>
    public bool HurtBy(RectInt mapBox, out RectInt meet)
    {
        foreach (var box in Current.hurt)
        {
            meet = OnMap(box);
            if (!meet.Overlaps(mapBox)) continue;
            meet.ClampToBounds(mapBox);
            return true;
        }
        meet = default;
        return false;
    }

    /// <summary>One light colour inside the outline, until it is switched off.</summary>
    public void Flash(bool on) { if (flashing != on) { flashing = on; Show(); } }

    /// <summary>Draws the current frame by day or night. Never changes the frame or raises an event.</summary>
    public void Show()
    {
        var f = Current;
        bool night = LumaNight.On;
        body.sprite = night && f.night ? f.night : f.day;
        if (flashing) body.sprite = LumaFlash.Of(body.sprite);
        Place(body, 0, 0);
        foreach (var held in accessories)
        {
            var at = Array.Find(f.points, p => p.name == held.point);
            held.image.enabled = at != null;
            if (at == null) continue;
            held.image.sprite = night && held.night.Length == held.day.Length ? held.night[held.frame] : held.day[held.frame];
            Place(held.image, at.x - pivotX, pivotY - at.y);
            held.image.sortingOrder = body.sortingOrder + (at.front ? 1 : -1);
        }
        if (placed) transform.localPosition = new Vector3(PixelX / (float)ppu, PixelY / (float)ppu, transform.localPosition.z);
    }

    /// <summary>flipX turns a sprite around the left edge of its pivot column; one pixel to the right makes it turn around the column itself.</summary>
    void Place(SpriteRenderer image, int right, int up)
    {
        image.flipX = Facing < 0;
        image.transform.localPosition = new Vector3((Facing < 0 ? 1 - right : right) / (float)ppu, up / (float)ppu, 0);
    }
}
