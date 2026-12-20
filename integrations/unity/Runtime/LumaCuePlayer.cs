using System;
using System.Collections.Generic;
using UnityEngine;

/// <summary>Plays the cues of a <see cref="LumaCueTable"/> (T16G): effects lie in the world on their own, so cutting a character's clip
/// leaves them alone, and sounds share a fixed set of sources. Places are map pixels: x from the left, y up, like the map it sits on.</summary>
public sealed class LumaCuePlayer : MonoBehaviour
{
    /// <summary>Most effects and short sounds at once. One more takes the place of the oldest.</summary>
    public const int MaxEffects = 24, MaxSounds = 16;
    public const float FadeMs = 1500;
    /// <summary>Sounds keep their level up to <see cref="Near"/> pixels from the listener and are gone at <see cref="Far"/>.</summary>
    public const float Near = 96, Far = 360;

    public LumaCueTable Table;
    public int Ppu = 32;
    /// <summary>In front of the player (10), behind railings and other foreground (200).</summary>
    public int SortingOrder = 12;
    [NonSerialized] public double ListenerX;

    /// <summary>Every cue that was played, and its take, -1 without a sound.</summary>
    public event Action<LumaCueTable.Cue, int> Played;

    sealed class Effect { public SpriteRenderer image; public LumaStateProp.State state; public float ms; public bool on; public long age; }
    sealed class Voice { public AudioSource source; public long age; }
    sealed class Bed { public AudioSource source; public float level, gain; public bool wanted; }

    readonly List<Effect> effects = new List<Effect>();
    readonly List<Voice> voices = new List<Voice>();
    readonly Dictionary<LumaCueTable.Cue, Bed> beds = new Dictionary<LumaCueTable.Cue, Bed>();
    readonly Dictionary<LumaCueTable.Cue, int> takes = new Dictionary<LumaCueTable.Cue, int>();
    readonly System.Random random = new System.Random();
    long count;

    public int EffectsOn { get { int n = 0; foreach (var e in effects) if (e.on) n++; return n; } }
    /// <summary>How loud a bed is now, 0..1, before its own gain.</summary>
    public float BedLevel(string eventName) => Table.Find(eventName) is { } cue && beds.TryGetValue(cue, out var bed) ? bed.level : 0;

    public static float Loudness(double distance) => Mathf.Clamp01((Far - (float)Math.Abs(distance)) / (Far - Near));

    /// <summary>False when no row answers the event, which is no mistake: the table belongs to the artist. A row with a looping
    /// sound is a bed and answers only <see cref="SetBed"/>.</summary>
    public bool Play(string eventName, double x, double y, int facing = 1, string surface = null, string asset = null)
    {
        var cue = Table.Find(eventName, surface, asset);
        if (cue == null || cue.loop) return false;
        if (cue.effect) Show(cue.effect.states[0], x, y, facing);
        int take = -1;
        if (cue.sounds.Length > 0)
        {
            take = LumaCueTable.NextTake(cue.sounds.Length, takes.TryGetValue(cue, out int last) ? last : -1, random.NextDouble());
            takes[cue] = take;
            float volume = cue.gain * Loudness(x - ListenerX);
            if (volume > 0) Sound(cue.sounds[take], volume, 1 + ((float)random.NextDouble() * 2 - 1) * cue.pitch);
        }
        Played?.Invoke(cue, take);
        return true;
    }

    void Show(LumaStateProp.State state, double x, double y, int facing)
    {
        Effect free = null;
        foreach (var e in effects) if (!e.on) { free = e; break; }
        if (free == null && effects.Count < MaxEffects)
        {
            var go = new GameObject("Effect");
            go.transform.SetParent(transform, false);
            effects.Add(free = new Effect { image = go.AddComponent<SpriteRenderer>() });
        }
        if (free == null) { free = effects[0]; foreach (var e in effects) if (e.age < free.age) free = e; }
        (free.state, free.ms, free.on, free.age) = (state, 0, true, ++count);
        free.image.sortingOrder = SortingOrder;
        free.image.flipX = facing < 0;
        // flipX turns around the left edge of the pivot column, as in LumaActor.Place.
        free.image.transform.localPosition = new Vector3(((float)Math.Floor(x + 0.5) + (facing < 0 ? 1 : 0)) / Ppu, (float)Math.Floor(y + 0.5) / Ppu, 0);
        Draw(free);
    }

    static void Draw(Effect e)
    {
        float left = e.ms;
        int frame = 0;
        while (frame < e.state.milliseconds.Length && left >= e.state.milliseconds[frame]) left -= e.state.milliseconds[frame++];
        e.on = e.image.enabled = frame < e.state.milliseconds.Length;
        if (e.on) e.image.sprite = LumaNight.On && e.state.nightFrames.Length == e.state.frames.Length ? e.state.nightFrames[frame] : e.state.frames[frame];
    }

    AudioSource Source(bool loop)
    {
        var source = gameObject.AddComponent<AudioSource>();
        source.playOnAwake = false;
        source.loop = loop;
        source.spatialBlend = 0;
        return source;
    }

    void Sound(AudioClip clip, float volume, float pitch)
    {
        Voice free = null;
        foreach (var v in voices) if (!v.source.isPlaying) { free = v; break; }
        if (free == null && voices.Count < MaxSounds) voices.Add(free = new Voice { source = Source(false) });
        if (free == null) { free = voices[0]; foreach (var v in voices) if (v.age < free.age) free = v; }
        free.age = ++count;
        free.source.Stop();
        (free.source.clip, free.source.volume, free.source.pitch) = (clip, volume, pitch);
        free.source.Play();
    }

    /// <summary>Switches a bed on or off. It fades over <see cref="FadeMs"/>, so day turns into night without a cut.</summary>
    public void SetBed(string eventName, bool on)
    {
        var cue = Table.Find(eventName);
        if (cue == null || !cue.loop || cue.sounds.Length == 0) return;
        if (!beds.TryGetValue(cue, out var bed))
        {
            if (!on) return;
            beds[cue] = bed = new Bed { source = Source(true), gain = cue.gain };
            bed.source.clip = cue.sounds[0];
        }
        bed.wanted = on;
    }

    /// <summary>Effects run on their own clock: they go on while the simulation stands still for a blow.</summary>
    public void Advance(float ms)
    {
        foreach (var e in effects) if (e.on) { e.ms += ms; Draw(e); }
        foreach (var bed in beds.Values)
        {
            float was = bed.level;
            bed.level = Mathf.MoveTowards(bed.level, bed.wanted ? 1 : 0, ms / FadeMs);
            bed.source.volume = bed.level * bed.gain;
            if (was <= 0 && bed.level > 0) bed.source.Play();
            else if (was > 0 && bed.level <= 0) bed.source.Stop();
        }
    }

    /// <summary>Night pictures at once after a switch, without moving time.</summary>
    public void Redraw() { foreach (var e in effects) if (e.on) Draw(e); }

    /// <summary>Takes every effect and short sound away, for a new start. Beds go on, and through a door the sounds ring out too.</summary>
    public void Clear(bool sounds = true)
    {
        foreach (var e in effects) e.on = e.image.enabled = false;
        if (sounds) foreach (var v in voices) v.source.Stop();
    }
}
