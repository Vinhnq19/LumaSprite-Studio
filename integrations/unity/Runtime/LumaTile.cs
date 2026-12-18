using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Tilemaps;

/// <summary>One Studio tile. Keeps its Studio ID, collision shape and attributes, so game code can ask a cell what it is.</summary>
public sealed class LumaTile : Tile
{
    [Serializable] public struct Attribute { public string key, value; }

    public int tileId;
    /// <summary>"empty", "solid" or "one-way".</summary>
    public string collision = "empty";
    /// <summary>Standing height in pixels at the left and right edge, counted from the bottom of the cell.</summary>
    public int floorLeft, floorRight;
    public List<Attribute> attributes = new List<Attribute>();

    /// <summary>Night copy of <see cref="Tile.sprite"/>; null when the package has no night images.</summary>
    public Sprite nightSprite;
    /// <summary>Animation frames by day and by night, empty when the tile is still. Frame 0 is the tileset's first frame.</summary>
    public Sprite[] frames = new Sprite[0], nightFrames = new Sprite[0];
    public int frameMs = 200;

    /// <summary>Shared by every Luma tile. Change it through <see cref="LumaNight.Set"/>, which refreshes the Tilemaps.</summary>
    public static bool Night;

    public override void GetTileData(Vector3Int position, ITilemap tilemap, ref TileData tileData)
    {
        base.GetTileData(position, tilemap, ref tileData);
        if (Night && nightSprite) tileData.sprite = nightSprite;
    }

    public override bool GetTileAnimationData(Vector3Int position, ITilemap tilemap, ref TileAnimationData data)
    {
        if (frames.Length < 2) return false;
        data.animatedSprites = Night && nightFrames.Length == frames.Length ? nightFrames : frames;
        data.animationSpeed = 1000f / Mathf.Max(1, frameMs);
        data.animationStartTime = 0;
        return true;
    }

    public string Get(string key)
    {
        foreach (var a in attributes) if (a.key == key) return a.value;
        return "";
    }
}
