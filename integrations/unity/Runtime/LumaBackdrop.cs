using System;
using UnityEngine;

/// <summary>Parallax backdrop of a Studio scene (T16D). Lives on the map prefab; positions are map pixels with the
/// map's bottom-left at the origin, like the props. The game sets <see cref="CameraLeftPx"/> every frame.
/// Placement matches Studio's scene preview: a layer trails the camera by round(cameraLeft × factor) px on screen and
/// moves round(drift × seconds) px on its own.</summary>
public sealed class LumaBackdrop : MonoBehaviour
{
    [Serializable]
    public class Layer
    {
        public string id, only, weather;
        public Sprite[] day = new Sprite[0], night = new Sprite[0];
        public int[] frameMs = new int[0];
        public int w, h, y;
        public double factor, drift;
        public bool front;
    }

    public Layer[] layers = new Layer[0];
    public int ppu = 32, mapHeight, viewWidth = 320;
    /// <summary>The scene's start time from the package.</summary>
    public bool startsAtNight;

    /// <summary>Shared like the tiles' and props'; see <see cref="LumaNight.Set"/>.</summary>
    public static bool Night;
    public static bool Rain;

    public int CameraLeftPx;
    public float ElapsedMs;
    /// <summary>Tests advance <see cref="ElapsedMs"/> themselves.</summary>
    public bool Manual;

    SpriteRenderer[][] copies;

    void Awake() => Build();

    void Build()
    {
        if (copies != null) return;
        copies = new SpriteRenderer[layers.Length][];
        for (int i = 0; i < layers.Length; i++)
        {
            var layer = layers[i];
            // Enough copies to cover the view wherever the first one starts.
            int count = viewWidth / Math.Max(1, layer.w) + 2;
            copies[i] = new SpriteRenderer[count];
            for (int k = 0; k < count; k++)
            {
                var go = new GameObject($"Backdrop_{layer.id}_{k}");
                go.transform.SetParent(transform, false);
                var image = go.AddComponent<SpriteRenderer>();
                image.sortingOrder = layer.front ? 250 + i : -100 + i;
                copies[i][k] = image;
            }
        }
    }

    void Update()
    {
        if (!Manual) ElapsedMs += Time.deltaTime * 1000;
        Apply();
    }

    public static int Pixel(double value) => (int)Math.Floor(value + 0.5);

    /// <summary>Map-pixel x of the first copy of a layer. Copies follow every <c>w</c> px.</summary>
    public static int Shift(int cameraLeftPx, double factor, double drift, double elapsedMs) =>
        cameraLeftPx - Pixel(cameraLeftPx * factor) + Pixel(drift * elapsedMs / 1000);

    public static int FirstCopyX(int cameraLeftPx, double factor, double drift, double elapsedMs, int w)
    {
        int shift = Shift(cameraLeftPx, factor, drift, elapsedMs);
        return shift + (int)Math.Floor((cameraLeftPx - shift) / (double)w) * w;
    }

    public void Apply()
    {
        Build();
        for (int i = 0; i < layers.Length; i++)
        {
            var layer = layers[i];
            bool visible = (string.IsNullOrEmpty(layer.only) || (layer.only == "night") == Night) && (string.IsNullOrEmpty(layer.weather) || Rain);
            int frame = FrameAt(layer, ElapsedMs);
            var sprite = Night && layer.night.Length == layer.day.Length ? layer.night[frame] : layer.day[frame];
            int start = FirstCopyX(CameraLeftPx, layer.factor, layer.drift, ElapsedMs, layer.w);
            for (int k = 0; k < copies[i].Length; k++)
            {
                var image = copies[i][k];
                image.enabled = visible;
                image.sprite = sprite;
                image.transform.localPosition = new Vector3((start + k * layer.w) / (float)ppu, (mapHeight - layer.y - layer.h) / (float)ppu, 0);
            }
        }
    }

    static int FrameAt(Layer layer, float elapsedMs)
    {
        if (layer.day.Length < 2) return 0;
        int total = 0;
        foreach (int ms in layer.frameMs) total += Math.Max(1, ms);
        float t = elapsedMs % total;
        for (int f = 0; f < layer.frameMs.Length; f++)
        {
            t -= Math.Max(1, layer.frameMs[f]);
            if (t < 0) return f;
        }
        return 0;
    }
}
