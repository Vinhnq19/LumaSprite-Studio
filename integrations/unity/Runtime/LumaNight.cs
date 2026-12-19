using UnityEngine;
using UnityEngine.Tilemaps;

/// <summary>Day or night for every Luma tile, state prop, actor and backdrop (T16D). Night pixels come from the package's
/// "_night.png" copies; nothing is tinted at runtime.</summary>
public static class LumaNight
{
    public static bool On => LumaTile.Night;

    public static void Set(bool night)
    {
        LumaTile.Night = night;
        LumaStateProp.Night = night;
        LumaBackdrop.Night = night;
        // Tilemaps cache tile data, so they must be asked again.
        foreach (var map in Object.FindObjectsByType<Tilemap>(FindObjectsSortMode.None)) map.RefreshAllTiles();
        // Props switch now, not on their next Update, so nothing is a frame behind the tiles.
        foreach (var prop in Object.FindObjectsByType<LumaStateProp>(FindObjectsSortMode.None)) if (prop.states != null && prop.states.Length > 0) prop.Show();
        foreach (var actor in Object.FindObjectsByType<LumaActor>(FindObjectsSortMode.None)) actor.Show();
    }
}
