using System;
using System.Collections.Generic;
using System.Text;
using UnityEngine;

/// <summary>A pixel font drawn in Studio (T16F): one sprite per character. Sets lines by the same rules as layoutText in
/// src/studio/ui-assets.ts.</summary>
public sealed class LumaFont : ScriptableObject
{
    [Serializable] public class Glyph { public string character; public Sprite sprite; public int advance; }
    public struct Placed { public Sprite sprite; public string character; public int x, y; }
    /// <summary><see cref="width"/> is the widest line in advances; <see cref="missing"/> the characters without a glyph.</summary>
    public sealed class Layout { public List<Placed> glyphs = new List<Placed>(); public int lines, width; public List<string> missing = new List<string>(); }

    public int lineHeight, baseline;
    public Glyph[] glyphs = new Glyph[0];
    Dictionary<string, Glyph> byCharacter;

    public void Fill(int lineHeight, int baseline, Glyph[] glyphs)
    {
        (this.lineHeight, this.baseline, this.glyphs) = (lineHeight, baseline, glyphs);
        byCharacter = null;
    }

    Glyph Find(string character)
    {
        if (byCharacter == null)
        {
            byCharacter = new Dictionary<string, Glyph>(StringComparer.Ordinal);
            foreach (var g in glyphs) byCharacter[g.character] = g;
        }
        return byCharacter.TryGetValue(character, out var found) ? found : null;
    }

    static IEnumerable<string> Characters(string text)
    {
        for (int i = 0; i < text.Length; i++)
        {
            bool pair = char.IsHighSurrogate(text[i]) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]);
            yield return text.Substring(i, pair ? 2 : 1);
            if (pair) i++;
        }
    }

    public int Advance(string text)
    {
        int sum = 0;
        foreach (string c in Characters(text)) sum += Find(c)?.advance ?? 0;
        return sum;
    }

    /// <summary>Lines break at spaces and line ends. A word wider than the limit stands alone.</summary>
    public Layout Set(string text, int limit = int.MaxValue)
    {
        var lines = new List<string>();
        foreach (string paragraph in text.Normalize(NormalizationForm.FormC).Replace("\r\n", "\n").Split('\n'))
        {
            string line = null;
            foreach (string word in paragraph.Split(' '))
            {
                string longer = line == null ? word : line + " " + word;
                if (line != null && Advance(longer) > limit) { lines.Add(line); line = word; }
                else line = longer;
            }
            lines.Add(line);
        }
        var set = new Layout { lines = lines.Count };
        for (int row = 0; row < lines.Count; row++)
        {
            int x = 0;
            foreach (string c in Characters(lines[row]))
            {
                var glyph = Find(c);
                if (glyph == null) { if (!set.missing.Contains(c)) set.missing.Add(c); continue; }
                set.glyphs.Add(new Placed { sprite = glyph.sprite, character = c, x = x, y = row * lineHeight });
                x += glyph.advance;
            }
            set.width = Math.Max(set.width, x);
        }
        return set;
    }
}
