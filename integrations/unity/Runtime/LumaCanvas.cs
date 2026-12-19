using System;
using System.Collections.Generic;
using UnityEngine;

/// <summary>A picture the size of the pixel camera that interface pieces are copied onto, pixel for pixel (T16F).
/// x from the left, y down from the top, like Studio. Frames follow nineSlice in src/studio/ui-assets.ts; Unity's own tiled
/// sprites repeat from the bottom instead of the top, so they would not match the preview.
/// shortcut: copies on the CPU and has no half-transparent pixels, fine for one 320 x 208 screen; use meshes for a large one.</summary>
public sealed class LumaCanvas : IDisposable
{
    public readonly int Width, Height;
    public readonly Texture2D Texture;
    public readonly Sprite Sprite;
    readonly Color32[] pixels;
    static readonly Dictionary<Texture2D, Color32[]> sheets = new Dictionary<Texture2D, Color32[]>();

    public LumaCanvas(int width, int height, int ppu)
    {
        Width = width;
        Height = height;
        pixels = new Color32[width * height];
        Texture = new Texture2D(width, height, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
        Sprite = Sprite.Create(Texture, new Rect(0, 0, width, height), new Vector2(0, 1), ppu, 0, SpriteMeshType.FullRect);
    }

    public void Dispose()
    {
        UnityEngine.Object.Destroy(Sprite);
        UnityEngine.Object.Destroy(Texture);
    }

    public void Clear() => Array.Clear(pixels, 0, pixels.Length);
    public void Show() { Texture.SetPixels32(pixels); Texture.Apply(false); }
    /// <summary>Alpha 0 where nothing was drawn.</summary>
    public Color32 this[int x, int y] => pixels[(Height - 1 - y) * Width + x];

    public void Dot(int x, int y, Color32 ink)
    {
        if (ink.a > 0 && x >= 0 && y >= 0 && x < Width && y < Height) pixels[(Height - 1 - y) * Width + x] = ink;
    }

    static Color32[] Sheet(Sprite sprite)
    {
        var texture = sprite.texture;
        if (!sheets.TryGetValue(texture, out var sheet)) sheets[texture] = sheet = texture.GetPixels32();
        return sheet;
    }

    /// <summary>Sheets are read once. An importer that changes one in the editor calls this.</summary>
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
    public static void Forget() => sheets.Clear();

    /// <summary>Copies a rectangle given in the sprite's own pixels, y down.</summary>
    void Copy(Sprite sprite, Func<int, int> column, Func<int, int> row, int x, int y, int w, int h, Color32? tint = null)
    {
        var sheet = Sheet(sprite);
        int width = sprite.texture.width, left = (int)sprite.rect.x, top = (int)sprite.rect.yMax - 1;
        for (int j = Math.Max(0, -y); j < h && y + j < Height; j++)
        {
            int line = (top - row(j)) * width + left;
            for (int i = Math.Max(0, -x); i < w && x + i < Width; i++)
            {
                var ink = sheet[line + column(i)];
                if (ink.a > 0) pixels[(Height - 1 - y - j) * Width + x + i] = tint ?? ink;
            }
        }
    }

    public void Draw(Sprite sprite, int x, int y, Color32? tint = null) =>
        Copy(sprite, i => i, j => j, x, y, (int)sprite.rect.width, (int)sprite.rect.height, tint);

    /// <summary>Corners keep their pixels; edges and centre repeat from the left and the top.</summary>
    public void Frame(Sprite sprite, int x, int y, int w, int h)
    {
        var b = sprite.border;
        int left = (int)b.x, bottom = (int)b.y, right = (int)b.z, top = (int)b.w, sw = (int)sprite.rect.width, sh = (int)sprite.rect.height;
        if (w < left + right || h < top + bottom) throw new ArgumentException($"{sprite.name} cannot be smaller than {left + right} x {top + bottom}");
        int From(int i, int size, int source, int start, int end) => i < start ? i : i >= size - end ? source - (size - i) : start + (i - start) % (source - start - end);
        Copy(sprite, i => From(i, w, sw, left, right), j => From(j, h, sh, top, bottom), x, y, w, h);
    }

    /// <summary>Draws the first <paramref name="shown"/> characters of a text whose lines are already set, so a word never jumps while it types.</summary>
    public void Text(LumaFont.Layout text, int x, int y, Color32 ink, int shown = int.MaxValue)
    {
        for (int i = 0; i < text.glyphs.Count && i < shown; i++) Draw(text.glyphs[i].sprite, x + text.glyphs[i].x, y + text.glyphs[i].y, ink);
    }
}
