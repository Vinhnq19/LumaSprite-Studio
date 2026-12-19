using System;
using UnityEngine;

// Contract between export-data.ts and the T15 measuring scene. Pixel units, image origin top-left.
namespace LumaMeasure
{
    [Serializable] public sealed class MeasureFrame
    {
        public int ms, dy;
        public string contacts;                  // "", "N", "F" or "NF"
        public int footNX, footNY, footFX, footFY; // ankle joints, cell pixels
        public int left, top, right, bottom;     // opaque bounds, inclusive, cell pixels
        public int hitX, hitY, hitW, hitH;       // Attack only: cell pixels the weapon covers while it strikes; hitW 0 means none
    }

    [Serializable] public sealed class MeasureClip
    {
        public string id, actor, name, image, hash, end;
        public int w, h;
        public int pivotX;   // column of the body centre
        public int soleEdge; // lower edge of the sole row: source pivot.y + 1
        public int[] ranges; // Jump only: launch, rise, apex, fall, land as first,last pairs (10 numbers)
        public int[] travel; // Dash and Slide only: distance from the start, one entry per 20 ms
        public MeasureFrame[] frames;
    }

    [Serializable] public sealed class MeasureImage
    {
        public string name, sha256; // sha256 of raw RGBA bytes, top row first
        public int w, h;
        public bool temporary;
        public string origin;
    }

    [Serializable] public sealed class MeasureTile { public string name; public int x, y, w, h; }

    [Serializable] public sealed class MeasureManifest
    {
        public int version, ppu, cameraW, cameraH;
        public MeasureClip[] clips;
        public MeasureImage[] images;
        public MeasureTile[] tiles;        // rects inside image "tiles"
        public int chestPivotX, chestPivotY; // edge coordinates inside the 32x32 chest cell

        public static MeasureManifest Load()
        {
            var text = Resources.Load<TextAsset>("T15/manifest");
            if (text == null) throw new InvalidOperationException("Missing Resources/T15/manifest. Run run-measure.ps1.");
            return JsonUtility.FromJson<MeasureManifest>(text.text);
        }

        public MeasureClip Clip(string actor, string name)
        {
            foreach (var c in clips) if (c.actor == actor && c.name == name) return c;
            throw new ArgumentException("Missing clip " + actor + "/" + name);
        }
    }
}
