using UnityEngine;

/// <summary>An item of a Studio package (T16F): its picture in the world and the separate icon for the bag.</summary>
public sealed class LumaItem : ScriptableObject
{
    /// <summary>Export ID, the same in every version of the asset and after renaming it.</summary>
    public string id;
    public string displayName;
    /// <summary><see cref="night"/> is null when the package has no night copy.</summary>
    public Sprite sprite, night, icon;
}
