using System;
using System.Collections.Generic;
using System.Linq;
using LumaMeasure;
using UnityEngine;

/// <summary>The stage of two Mistfen areas (T17): doors with a fade, the locked boathouse, toads that hurt, water that costs life,
/// death and coming back, and the end when the second lamp is lit. It counts simulation steps, so it does not depend on the frame rate.
/// An area stays alive, asleep, while the player is elsewhere. That is how its chest, doors, lamps and items are remembered.</summary>
public sealed class MarshStage : MonoBehaviour
{
    public const string First = "area-1", Home = "home", Goal = "goal-lamp";
    /// <summary>In simulation steps of 10 ms. The bolt is heard before the door moves; a toad cannot hurt again for <see cref="Safe"/>,
    /// which is longer than the player's Hurt clip (400 ms).</summary>
    public const int Bolt = 45, Swing = 16, Fade = 25, Safe = 100, Rest = 40, Glow = 80;

    enum Phase { Play, Waiting, Out, In, Dying, Over }

    readonly Dictionary<string, GameObject> areas = new Dictionary<string, GameObject>();
    readonly HashSet<LumaDoor> unlocked = new HashSet<LumaDoor>();
    MarshBoot boot;
    Phase phase;
    /// <summary>Steps left in the phase, and what happens then: after waiting, or at full black.</summary>
    int left, safe, falls, deathSteps, deathLength;
    Action next;
    /// <summary>Where the player came into this area, and comes back to after a death.</summary>
    int entry;
    MeasureSim sim;
    SpriteRenderer black;

    public bool Playing => phase == Phase.Play;
    /// <summary>Steps of the simulation since the start, without those after the end and those of a picture coming back.</summary>
    public int Steps { get; private set; }
    /// <summary>The time on the card of the end; empty before it.</summary>
    public string Score { get; private set; } = "";
    /// <summary>The ferryman has another thing to say from then on. The key itself is gone once the door is open.</summary>
    public bool KeyFound => unlocked.Count > 0 || boot.Ui.Bag.Count(boot.Ui.Key) > 0;
    public string Area => boot.Map.name;
    /// <summary>0 is the open picture, 1 is black.</summary>
    public float Darkness => phase == Phase.Out ? 1 - left / (float)Fade : phase == Phase.In ? left / (float)Fade : 0;

    public static string MapOf(string area) => MarshBoot.Village + "/Maps/" + area;

    static LumaStateProp Thing(GameObject map, string id)
    {
        var place = map.transform.Find(id);
        if (!place) throw new InvalidOperationException(map.name + " has no " + id);
        return place.GetComponent<LumaStateProp>();
    }

    public static int ColumnOf(GameObject map, string id) => Mathf.RoundToInt(Thing(map, id).transform.localPosition.x * 32);

    public static MarshStage Create(MarshBoot boot)
    {
        var go = new GameObject("Stage");
        go.transform.SetParent(boot.transform, false);
        var stage = go.AddComponent<MarshStage>();
        stage.boot = boot;
        stage.entry = ColumnOf(boot.Map, Home);
        stage.Know(boot.Map);
        stage.deathLength = MeasureManifest.Load().Clip(boot.View.Actor, "Death").frames.Sum(f => f.ms) / MeasureSim.StepMs + Rest;
        var dot = new Texture2D(1, 1) { filterMode = FilterMode.Point };
        dot.SetPixel(0, 0, Color.white);
        dot.Apply();
        stage.black = go.AddComponent<SpriteRenderer>();
        stage.black.sprite = Sprite.Create(dot, new Rect(0, 0, 1, 1), Vector2.zero, 1);
        stage.black.sortingOrder = 900; // over the rain, under the interface
        stage.transform.localScale = new Vector3(MarshInterface.Width / 32f, MarshInterface.Height / 32f, 1);
        stage.Draw();
        boot.View.Stepped += stage.Step; // last, after the actors, the life bar and the sounds have seen the step
        return stage;
    }

    void OnDestroy()
    {
        if (boot && boot.View) boot.View.Stepped -= Step;
        if (!black) return;
        Destroy(black.sprite.texture);
        Destroy(black.sprite);
    }

    void Know(GameObject map)
    {
        areas.Add(map.name, map);
        var goal = map.transform.Find(Goal);
        if (goal) goal.GetComponent<LumaStateProp>().Turned += now =>
        {
            if (now != "on" || !Playing) return;
            int seconds = Steps / 100;
            Go(Phase.Waiting, Glow, () => { Score = $"{seconds / 60}:{seconds % 60:00}"; Go(Phase.Over); });
        };
    }

    // ---- keys

    public void ReadKeys()
    {
        foreach (var key in MarshInterface.Keys)
        {
            if (!Input.GetKeyDown(key)) continue;
            Press(key);
            if (key == KeyCode.R) return;
        }
    }

    /// <summary>Between two pictures, while dying and while a door opens no key does anything.</summary>
    public void Press(KeyCode key)
    {
        if (phase != Phase.Play && phase != Phase.Over) return;
        if (key == KeyCode.N) boot.View.SetNight(!boot.View.Night);
        else if (key == KeyCode.R) StartOver(boot.View.Night);
        else if (phase == Phase.Play) boot.Ui.Press(key);
        else if (key == KeyCode.E) StartOver(!boot.View.Night);
    }

    /// <summary>E at a door that leads somewhere.</summary>
    public void Open(LumaStateProp prop, LumaDoor door)
    {
        if (!Playing) return;
        Vector2 at = prop.transform.localPosition * 32;
        bool bolted = door.item && !unlocked.Contains(door);
        if (bolted && !boot.Ui.Bag.Take(door.item))
        {
            if (boot.Cues) boot.Cues.On("door-locked", at);
            string name = door.item.displayName;
            boot.Ui.Notice("Cửa khóa. Cần " + char.ToLowerInvariant(name[0]) + name.Substring(1) + ".", 2400);
            return;
        }
        if (bolted)
        {
            unlocked.Add(door);
            if (boot.Cues) boot.Cues.On("door-unlock", at);
        }
        Go(Phase.Waiting, bolted ? Bolt : 1, () =>
        {
            if (prop.Current == "closed") prop.Press();
            Go(Phase.Waiting, Swing, () => Go(Phase.Out, Fade, () =>
            {
                prop.SetState("closed");
                if (!areas.TryGetValue(door.map, out var map)) Know(map = boot.LoadMap(MapOf(door.map)));
                Thing(map, door.to).SetState("closed");
                Enter(map, ColumnOf(map, door.to));
            }));
        });
    }

    /// <summary>Everything from the beginning, by day or by night.</summary>
    void StartOver(bool night) => Go(Phase.Out, Fade, () =>
    {
        foreach (var map in areas.Values)
        {
            foreach (var actor in map.GetComponentsInChildren<LumaActor>(true)) actor.ResetActor();
            foreach (var prop in map.GetComponentsInChildren<LumaStateProp>(true)) { prop.gameObject.SetActive(true); prop.SetState(prop.initial); }
        }
        unlocked.Clear();
        Steps = 0;
        Score = "";
        boot.Ui.Empty();
        boot.View.SetNight(night);
        Enter(areas[First], ColumnOf(areas[First], Home));
    });

    void Enter(GameObject map, int column)
    {
        foreach (var other in areas.Values) other.SetActive(other == map);
        // The living stand where the scene put them; only who is down stays down.
        foreach (var actor in map.GetComponentsInChildren<LumaActor>()) if (!actor.Defeated) actor.ResetActor();
        entry = column;
        safe = 0;
        boot.Enter(map, column);
    }

    // ---- time

    void Go(Phase to, int steps = 0, Action then = null)
    {
        (phase, left, next) = (to, steps, then);
        if (to != Phase.Play) boot.Ui.Quiet();
        boot.View.InputLocked = to != Phase.Play;
    }

    void Step()
    {
        if (Score == "" && phase != Phase.In) Steps++; // a run begins and goes on when the picture is back
        if (sim != boot.View.Sim) (sim, falls) = (boot.View.Sim, 0);
        if (safe > 0) safe--;
        if (sim.Falls != falls) { falls = sim.Falls; boot.Ui.Lose(); }
        // A blow of the last step may still take the last notch after E has started something.
        if (boot.Ui.Life == 0 && (phase == Phase.Play || phase == Phase.Waiting))
        {
            deathSteps = 0;
            var goal = boot.Map.transform.Find(Goal);
            if (goal) goal.GetComponent<LumaStateProp>().SetState("off"); // not won this time
            Go(Phase.Dying);
            return;
        }
        switch (phase)
        {
            case Phase.Play: Dangers(); break;
            case Phase.Dying: Die(); break;
            case Phase.Waiting: if (--left <= 0) next(); break;
            case Phase.Out: if (--left <= 0) { next(); Go(Phase.In, Fade); } break;
            case Phase.In: if (--left <= 0) Go(Phase.Play); break;
        }
    }

    void Dangers()
    {
        if (safe > 0) return;
        var body = new RectInt((int)Math.Floor(sim.X + 0.5) - sim.ColliderHalfWidth, (int)Math.Floor(sim.Y + 0.5), 2 * sim.ColliderHalfWidth, sim.ColliderHeight);
        // One that has just been hit, or is down, does no harm.
        if (!boot.Actors.Any(a => a.role == "creature" && a.Action == "move" && a.HurtBy(body))) return;
        safe = Safe;
        boot.View.Force(MeasureButtons.Hurt);
    }

    /// <summary>The simulation holds a dying body where it is, so one in the air comes down first.</summary>
    void Die()
    {
        if (sim.State != MeasureState.Death) { if (sim.Grounded) boot.View.Force(MeasureButtons.Death); return; }
        if (++deathSteps < deathLength) return;
        Go(Phase.Out, Fade, () => { boot.Ui.Heal(); Enter(boot.Map, entry); });
    }

    public void Draw()
    {
        transform.localPosition = new Vector3(boot.View.CameraLeft / 32f, 0, 0);
        black.color = new Color(0, 0, 0, Darkness);
        black.enabled = Darkness > 0;
    }
}
