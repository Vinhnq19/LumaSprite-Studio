using System;
using UnityEngine;

/// <summary>A top-down character with idle and walk clips in 8 directions (T24). Prefabs come from LumaTopdownBuilder.
/// Set <see cref="Move"/> from any input, or leave <see cref="readKeyboard"/> on for WASD and the arrow keys.</summary>
[DisallowMultipleComponent]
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
    /// <summary>How much shorter a step up or down the screen is, "depth" in the character's profile. 1 walks as fast in every direction, but feet slide.</summary>
    [Range(0.1f, 1f)] public float depth = 0.5f;
    /// <summary>Speeds up the walk and its clip together.</summary>
    [Min(0.1f)] public float rate = 1f;
    public bool readKeyboard = true;
    public SpriteRenderer body;

    [NonSerialized] public bool ManualStep;
    /// <summary>Wanted direction, y up. Its length does not matter.</summary>
    public Vector2 Move { get; set; }
    public int Direction { get; private set; }
    public bool Walking { get; private set; }
    public int Frame { get; private set; }
    public Clip Current => (Walking ? walk : idle)[Direction];

    double elapsed;
    Vector2 exact;
    Vector3 shown;

    /// <summary>The nearest of the 8 directions.</summary>
    public static int DirectionOf(Vector2 move) =>
        (Mathf.RoundToInt(Mathf.Atan2(move.x, -move.y) * Mathf.Rad2Deg / 45f) + 8) % 8;

    void OnEnable()
    {
        exact = shown = transform.position;
        Show();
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
            exact += new Vector2(Mathf.Sin(angle), -Mathf.Cos(angle) * depth) * step;
            transform.position = new Vector3(Mathf.Round(exact.x * ppu) / ppu, Mathf.Round(exact.y * ppu) / ppu, transform.position.z);
            shown = transform.position;
        }
        Show();
    }

    void Show()
    {
        if (body && idle != null && idle.Length == 8) body.sprite = Current.frames[Frame];
    }
}
