using System;
using UnityEngine;

[RequireComponent(typeof(SpriteRenderer), typeof(BoxCollider2D))]
public sealed class LumaStateProp : MonoBehaviour
{
    [Serializable]
    public class State
    {
        public string name, trigger, next;
        public Sprite[] frames;
        /// <summary>Same frames in night colours; empty when the package has none.</summary>
        public Sprite[] nightFrames = new Sprite[0];
        public int[] milliseconds;
        public bool loop;
        public Rect interaction, collision;
    }

    /// <summary>Export ID, the same for every copy in a scene.</summary>
    public string assetId;
    public State[] states;
    public string initial;
    public string Current => states[index].name;
    public event Action<string> Changed;
    public event Action Interacted;
    /// <summary>The new state, only when a press or the end of a clip led to it. Loading, resetting and <see cref="SetState"/> stay silent.</summary>
    public event Action<string> Turned;
    /// <summary>Shared by every state prop; see <see cref="LumaNight.Set"/>.</summary>
    public static bool Night;
    int index, frame;
    float elapsed;
    bool shownNight;
    SpriteRenderer image;
    BoxCollider2D body;

    void Awake() { SetState(initial); }

    public void SetState(string key)
    {
        int target = string.IsNullOrEmpty(key) ? 0 : Array.FindIndex(states,s => s.name == key);
        if (target < 0) throw new ArgumentException("Unknown prop state " + key);
        if (!image) image = GetComponent<SpriteRenderer>();
        if (!body) body = GetComponent<BoxCollider2D>();
        index = target;
        frame = 0;
        elapsed = 0;
        var s = states[index];
        Show();
        body.enabled = s.collision.width > 0 && s.collision.height > 0;
        if (body.enabled) { body.size = s.collision.size; body.offset = s.collision.center; }
        Changed?.Invoke(s.name);
    }

    public bool Contains(Vector2 point) => states[index].interaction.Contains(transform.InverseTransformPoint(point));

    public static LumaStateProp Nearest(LumaStateProp[] props, Vector2 point)
    {
        float distance = float.PositiveInfinity;
        LumaStateProp best = null;
        foreach (var prop in props)
        {
            if (!prop || !prop.isActiveAndEnabled || !prop.Contains(point)) continue;
            float d = ((Vector2)prop.transform.position - point).sqrMagnitude;
            if (d < distance) { best = prop; distance = d; }
        }
        return best;
    }

    void Turn(string key) { SetState(key); Turned?.Invoke(key); }

    public void Press()
    {
        var s = states[index];
        if (s.trigger == "end") return;
        if (s.trigger == "press") Turn(s.next);
        Interacted?.Invoke();
    }

    /// <summary>Draws the current frame in day or night colours, so a night switch keeps the frame that is playing.</summary>
    public void Show()
    {
        var s = states[index];
        shownNight = Night;
        image.sprite = Night && s.nightFrames != null && s.nightFrames.Length == s.frames.Length ? s.nightFrames[frame] : s.frames[frame];
    }

    void Update() => Advance(Time.deltaTime * 1000);
    public void Advance(float ms)
    {
        if (shownNight != Night) Show();
        var s = states[index];
        elapsed += ms;
        while (elapsed >= s.milliseconds[frame])
        {
            elapsed -= s.milliseconds[frame];
            if (frame + 1 < s.frames.Length) frame++;
            else if (s.trigger == "end") { Turn(s.next); return; }
            else if (s.loop) frame = 0;
            else { elapsed = 0; return; }
            Show();
        }
    }
}
