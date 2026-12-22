using System;
using UnityEngine;

/// <summary>A top-down character with idle and walk clips in 8 directions (T24). Prefabs come from LumaTopdownBuilder.
/// Set <see cref="Move"/> from any input, or leave <see cref="readKeyboard"/> on for WASD and the arrow keys.</summary>
[DisallowMultipleComponent, RequireComponent(typeof(Rigidbody2D), typeof(CapsuleCollider2D))]
public sealed class LumaTopdownActor : MonoBehaviour
{
    /// <summary>Clockwise as seen on screen from south, the order of the clip arrays.</summary>
    public static readonly string[] Directions = { "S", "SE", "E", "NE", "N", "NW", "W", "SW" };

    [Serializable]
    public class Clip
    {
        public string name;
        public Sprite[] frames;
        public int[] ms;
    }

    public string assetId, displayName;
    public int ppu = 32;
    public Clip[] idle, walk;
    /// <summary>Ground pixels a second when walking sideways. At this speed planted feet do not slide.</summary>
    public float pixelsPerSecond;
    /// <summary>How much shorter a step up or down the screen is, "depth" in the character's profile. Feet only stand still when both are the same. 1 walks as fast in every direction.</summary>
    [Range(0.1f, 1f)] public float depth = 1f;
    /// <summary>Speeds up the walk and its clip together.</summary>
    [Min(0.1f)] public float rate = 1f;
    public bool readKeyboard = true;
    public SpriteRenderer body;
    /// <summary>What stops the character. Triggers, one-way platforms (side view only) and its own colliders never do.</summary>
    public LayerMask obstacles = ~0;

    [NonSerialized] public bool ManualStep;
    /// <summary>Wanted direction, y up. Its length does not matter.</summary>
    public Vector2 Move { get; set; }
    public int Direction { get; private set; }
    public bool Walking { get; private set; }
    public int Frame { get; private set; }
    /// <summary>Something stood in the way of the last step, also when the character slid along it.</summary>
    public bool Blocked { get; private set; }
    public Clip Current => (Walking ? walk : idle)[Direction];

    /// <summary>Kept free between the feet and a wall, so that a slide does not catch on it.</summary>
    const float Skin = 0.01f;
    static readonly RaycastHit2D[] hits = new RaycastHit2D[16];
    static readonly Collider2D[] touching = new Collider2D[16];

    CapsuleCollider2D feet;
    double elapsed;
    Vector2 exact;
    Vector3 shown;

    /// <summary>The nearest of the 8 directions.</summary>
    public static int DirectionOf(Vector2 move) =>
        (Mathf.RoundToInt(Mathf.Atan2(move.x, -move.y) * Mathf.Rad2Deg / 45f) + 8) % 8;

    void OnEnable()
    {
        feet = GetComponent<CapsuleCollider2D>();
        exact = transform.position;
        Place();
        Show();
    }

    /// <summary>Puts the character somewhere at once, through walls.</summary>
    public void Teleport(Vector2 position)
    {
        exact = position;
        Place();
    }

    void Update()
    {
        if (ManualStep) return;
        if (readKeyboard) Move = new Vector2(Input.GetAxisRaw("Horizontal"), Input.GetAxisRaw("Vertical"));
        Advance(Time.deltaTime);
    }

    public void Advance(float seconds)
    {
        bool walking = Move.sqrMagnitude > 0.01f;
        if (walking != Walking) { Walking = walking; elapsed = 0; }
        // Turning keeps the time in the clip, so the same leg goes on.
        if (walking) Direction = DirectionOf(Move);
        var clip = Current;
        int total = 0;
        foreach (int ms in clip.ms) total += ms;
        elapsed = (elapsed + seconds * 1000.0 * (walking ? rate : 1f)) % total;
        double left = elapsed;
        int frame = 0;
        while (left >= clip.ms[frame]) left -= clip.ms[frame++];
        Frame = frame;
        if (walking)
        {
            if (transform.position != shown) exact = transform.position; // moved by something else
            float angle = Direction * Mathf.PI / 4f, step = pixelsPerSecond * rate * seconds / ppu;
            Physics2D.SyncTransforms();
            StepOut();
            Slide(new Vector2(Mathf.Sin(angle), -Mathf.Cos(angle) * depth) * step);
            Place();
        }
        else Blocked = false;
        Show();
    }

    void Place()
    {
        float y = Mathf.Round(exact.y * ppu) / ppu;
        transform.position = new Vector3(Mathf.Round(exact.x * ppu) / ppu, y, LumaTopdownSort.Depth(y));
        shown = transform.position;
    }

    ContactFilter2D Filter()
    {
        var filter = new ContactFilter2D { useTriggers = false };
        filter.SetLayerMask(obstacles);
        return filter;
    }

    bool Solid(Collider2D other) => !other.usedByEffector && other.transform != transform && !other.transform.IsChildOf(transform);

    /// <summary>Moves until something is hit, then spends the rest of the step along its surface.</summary>
    void Slide(Vector2 step)
    {
        Blocked = false;
        var wanted = step;
        for (int turn = 0; turn < 3 && step.sqrMagnitude > 1e-10f; turn++)
        {
            float length = step.magnitude;
            var way = step / length;
            int count = Physics2D.CapsuleCast(exact + feet.offset, feet.size, feet.direction, 0, way, Filter(), hits, length + Skin);
            int near = -1;
            for (int i = 0; i < count; i++)
                if (Solid(hits[i].collider) && Vector2.Dot(hits[i].normal, way) < -1e-4f && (near < 0 || hits[i].distance < hits[near].distance)) near = i;
            if (near < 0) { exact += step; return; }
            Blocked = true;
            float free = Mathf.Clamp(hits[near].distance - Skin, 0, length);
            exact += way * free;
            step -= way * free;
            step -= hits[near].normal * Vector2.Dot(step, hits[near].normal);
            if (Vector2.Dot(step, wanted) <= 0) return; // a corner: do not shake between its two sides
        }
    }

    /// <summary>A door that closed on the feet, or a start inside a wall, pushes the character out.</summary>
    void StepOut()
    {
        var size = feet.size - Vector2.one * (1.5f / ppu); // standing against a wall is not inside it
        int count = Physics2D.OverlapCapsule(exact + feet.offset, size, feet.direction, 0, Filter(), touching);
        for (int i = 0; i < count; i++)
        {
            if (!Solid(touching[i])) continue;
            var gap = feet.Distance(touching[i]);
            if (gap.isValid && gap.isOverlapped) exact += gap.normal * gap.distance;
        }
    }

    void Show()
    {
        if (body && idle != null && idle.Length == 8) body.sprite = Current.frames[Frame];
    }
}
