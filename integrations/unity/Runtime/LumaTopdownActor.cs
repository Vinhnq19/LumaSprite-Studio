using System;
using UnityEngine;

/// <summary>A top-down character that stands and walks in 8 directions, and runs and attacks if it has those clips (T24, T29).
/// Prefabs come from LumaTopdownBuilder. Set <see cref="Move"/> and <see cref="Run"/> and call <see cref="Attack"/> from any input,
/// or leave <see cref="readKeyboard"/> on for WASD or the arrow keys, Shift and J.</summary>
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
        /// <summary>The frame in which an attack lands (event "hit" in Studio), -1 for none.</summary>
        public int hit = -1;

        public int Total { get { int sum = 0; foreach (int one in ms) sum += one; return sum; } }
        public int StartOf(int frame) { int sum = 0; for (int i = 0; i < frame; i++) sum += ms[i]; return sum; }
    }

    public string assetId, displayName;
    public int ppu = 32;
    public Clip[] idle, walk;
    /// <summary>Empty when the character has no such clips.</summary>
    public Clip[] run = new Clip[0], attack = new Clip[0];
    /// <summary>Ground pixels a second when walking sideways. At this speed planted feet do not slide.</summary>
    public float pixelsPerSecond, runPixelsPerSecond;
    /// <summary>How much shorter a step up or down the screen is, "depth" in the character's profile. Feet only stand still when both are the same. 1 walks as fast in every direction.</summary>
    [Range(0.1f, 1f)] public float depth = 1f;
    /// <summary>Speeds up the walk or run and its clip together.</summary>
    [Min(0.1f)] public float rate = 1f;
    public bool readKeyboard = true;
    public SpriteRenderer body;
    /// <summary>What stops the character. Triggers, one-way platforms (side view only) and its own colliders never do.</summary>
    public LayerMask obstacles = ~0;

    [NonSerialized] public bool ManualStep;
    /// <summary>Wanted direction, y up. Its length does not matter.</summary>
    public Vector2 Move { get; set; }
    /// <summary>Runs instead of walking, if there is a run.</summary>
    public bool Run { get; set; }
    /// <summary>The attack lands now. <see cref="Ahead"/> gives the place to look for a target.</summary>
    public event Action Hit;
    public int Direction { get; private set; }
    /// <summary>Moving, at a walk or a run.</summary>
    public bool Walking { get; private set; }
    public bool Running => Walking && set == run;
    public bool Attacking { get; private set; }
    public int Frame { get; private set; }
    /// <summary>Something stood in the way of the last step, also when the character slid along it.</summary>
    public bool Blocked { get; private set; }
    public Clip Current => set[Direction];

    /// <summary>Kept free between the feet and a wall, so that a slide does not catch on it.</summary>
    const float Skin = 0.01f;
    static readonly RaycastHit2D[] hits = new RaycastHit2D[16];
    static readonly Collider2D[] touching = new Collider2D[16];

    CapsuleCollider2D feet;
    Clip[] set;
    double elapsed;
    bool landed;
    Vector2 exact;
    Vector3 shown;

    /// <summary>The nearest of the 8 directions.</summary>
    public static int DirectionOf(Vector2 move) =>
        (Mathf.RoundToInt(Mathf.Atan2(move.x, -move.y) * Mathf.Rad2Deg / 45f) + 8) % 8;

    void OnEnable()
    {
        feet = GetComponent<CapsuleCollider2D>();
        set = idle;
        elapsed = 0;
        Attacking = Walking = false;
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
        if (readKeyboard)
        {
            Move = new Vector2(Input.GetAxisRaw("Horizontal"), Input.GetAxisRaw("Vertical"));
            Run = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift);
            if (Input.GetKeyDown(KeyCode.J)) Attack();
        }
        Advance(Time.deltaTime);
    }

    /// <summary>Starts an attack the way <see cref="Move"/> points, or ahead. The character stands still until it is over.
    /// Returns false when it has no attack or one is under way.</summary>
    public bool Attack()
    {
        if (Attacking || attack.Length != 8) return false;
        if (Move.sqrMagnitude > 0.01f) Direction = DirectionOf(Move);
        Attacking = true;
        Walking = Blocked = landed = false;
        set = attack;
        elapsed = 0;
        Frame = 0;
        Show();
        return true;
    }

    /// <summary>The place this many sheet pixels in front of the feet.</summary>
    public Vector2 Ahead(float pixels)
    {
        float angle = Direction * Mathf.PI / 4f;
        return (Vector2)transform.position + new Vector2(Mathf.Sin(angle), -Mathf.Cos(angle)) * pixels / ppu;
    }

    public void Advance(float seconds)
    {
        if (Attacking)
        {
            var cut = Current;
            elapsed += seconds * 1000.0;
            if (!landed && cut.hit >= 0 && elapsed >= cut.StartOf(cut.hit)) { landed = true; Hit?.Invoke(); }
            if (elapsed < cut.Total) { Pick(cut); Show(); return; }
            // The rest of the time belongs to what comes next.
            seconds = (float)((elapsed - cut.Total) / 1000.0);
            Attacking = false;
            set = idle;
            elapsed = 0;
        }
        bool walking = Move.sqrMagnitude > 0.01f;
        var next = !walking ? idle : Run && run.Length == 8 ? run : walk;
        if (next != set)
        {
            // Walk and run lead with the same leg, so a change of pace goes on from the same part of the step.
            elapsed = walking && Walking ? elapsed / Current.Total * next[Direction].Total : 0;
            set = next;
        }
        Walking = walking;
        // Turning keeps the time in the clip, so the same leg goes on.
        if (walking) Direction = DirectionOf(Move);
        var clip = Current;
        elapsed = (elapsed + seconds * 1000.0 * (walking ? rate : 1f)) % clip.Total;
        Pick(clip);
        if (walking)
        {
            if (transform.position != shown) exact = transform.position; // moved by something else
            float angle = Direction * Mathf.PI / 4f, step = (set == run ? runPixelsPerSecond : pixelsPerSecond) * rate * seconds / ppu;
            Physics2D.SyncTransforms();
            StepOut();
            Slide(new Vector2(Mathf.Sin(angle), -Mathf.Cos(angle) * depth) * step);
            Place();
        }
        else Blocked = false;
        Show();
    }

    void Pick(Clip clip)
    {
        double left = elapsed;
        int frame = 0;
        while (frame < clip.ms.Length - 1 && left >= clip.ms[frame]) left -= clip.ms[frame++];
        Frame = frame;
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
        if (body && set != null && set.Length == 8) body.sprite = Current.frames[Frame];
    }
}
