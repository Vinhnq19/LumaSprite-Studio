using UnityEngine;

/// <summary>Where a door of a Studio scene leads (T17). Only data: the game decides what opening it means.</summary>
public sealed class LumaDoor : MonoBehaviour
{
    /// <summary>The map prefab behind the door, and the name of the prop in it that receives the player.</summary>
    public string map, to;
    /// <summary>What opens it the first time; none for a door that is never locked.</summary>
    public LumaItem item;
}
