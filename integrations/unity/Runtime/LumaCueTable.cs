using System;
using UnityEngine;

/// <summary>What the events of a Studio package show and play (T16G). Built by the importer, the same rules as src/studio/sound.ts.</summary>
public sealed class LumaCueTable : ScriptableObject
{
    [Serializable]
    public class Cue
    {
        public string eventName;
        /// <summary>Empty means any ground, and any asset.</summary>
        public string surface, asset;
        /// <summary>Prefab whose first state is played once. Null for a cue that only sounds.</summary>
        public LumaStateProp effect;
        /// <summary>Takes: one is played each time, never the same twice running.</summary>
        public AudioClip[] sounds = new AudioClip[0];
        public float gain = 1, pitch;
        /// <summary>The one sound is a bed that goes on until it is switched off.</summary>
        public bool loop;
    }

    public Cue[] cues = new Cue[0];

    /// <summary>The most exact row wins: asset and surface, then asset, then surface, then the event alone.</summary>
    public Cue Find(string eventName, string surface = null, string asset = null)
    {
        Cue best = null;
        int score = -1;
        foreach (var cue in cues)
        {
            bool owned = !string.IsNullOrEmpty(cue.asset), grounded = !string.IsNullOrEmpty(cue.surface);
            if (cue.eventName != eventName || (owned && cue.asset != asset) || (grounded && cue.surface != surface)) continue;
            int exact = (owned ? 2 : 0) + (grounded ? 1 : 0);
            if (exact > score) (best, score) = (cue, exact);
        }
        return best;
    }

    /// <summary>Index of the next take; <paramref name="roll"/> is 0..1. Never <paramref name="last"/> again while there is another.</summary>
    public static int NextTake(int count, int last, double roll)
    {
        if (count < 2 || last < 0 || last >= count) return Math.Min(count - 1, (int)Math.Floor(roll * count));
        int pick = Math.Min(count - 2, (int)Math.Floor(roll * (count - 1)));
        return pick < last ? pick : pick + 1;
    }
}
