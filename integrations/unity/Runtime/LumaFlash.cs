using System.Collections.Generic;
using UnityEngine;

/// <summary>The picture of a struck creature (T16G): the same shape in one light colour inside its own dark outline.</summary>
public static class LumaFlash
{
    static readonly Color32 Light = new Color32(0xff, 0xef, 0xae, 255);
    static readonly Dictionary<Sprite, Sprite> Made = new Dictionary<Sprite, Sprite>();

    public static Sprite Of(Sprite sprite)
    {
        if (Made.TryGetValue(sprite, out var flash) && flash) return flash;
        int w = (int)sprite.rect.width, h = (int)sprite.rect.height, left = (int)sprite.rect.x, bottom = (int)sprite.rect.y, sheet = sprite.texture.width;
        var all = sprite.texture.GetPixels32();
        var pixels = new Color32[w * h];
        int darkest = int.MaxValue;
        static int Weight(Color32 c) => 299 * c.r + 587 * c.g + 114 * c.b;
        for (int i = 0; i < pixels.Length; i++)
        {
            pixels[i] = all[(bottom + i / w) * sheet + left + i % w];
            if (pixels[i].a > 0) darkest = Mathf.Min(darkest, Weight(pixels[i]));
        }
        for (int i = 0; i < pixels.Length; i++) if (pixels[i].a > 0 && Weight(pixels[i]) > darkest) pixels[i] = Light;
        var texture = new Texture2D(w, h, TextureFormat.RGBA32, false) { name = sprite.name + " flash", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
        texture.SetPixels32(pixels);
        texture.Apply(false);
        return Made[sprite] = Sprite.Create(texture, new Rect(0, 0, w, h), sprite.pivot / sprite.rect.size, sprite.pixelsPerUnit, 0, SpriteMeshType.FullRect);
    }
}
