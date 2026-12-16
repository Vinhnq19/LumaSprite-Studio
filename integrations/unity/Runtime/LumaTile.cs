using System;
using System.Collections.Generic;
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

    public string Get(string key)
    {
        foreach (var a in attributes) if (a.key == key) return a.value;
        return "";
    }
}
