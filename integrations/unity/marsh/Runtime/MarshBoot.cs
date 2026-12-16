using System;
using LumaMeasure;
using UnityEngine;
using UnityEngine.Tilemaps;

/// <summary>Plays the imported Mistfen map with the T15 controller and the settings the owner chose there and in T16B.</summary>
public sealed class MarshBoot : MonoBehaviour
{
    public const string MapPath = "LumaSprite/mistfen-marsh/Maps/mistfen-marsh";
    public const int StartX = 40;
    public bool ManualStep;
    public MeasureView View { get; private set; }
    public MeasureTerrain Terrain { get; private set; }
    public GameObject Map { get; private set; }

    void Awake()
    {
        var prefab = Resources.Load<GameObject>(MapPath);
        if (prefab == null) throw new InvalidOperationException("Missing map prefab " + MapPath);
        Map = Instantiate(prefab, transform, false);
        Terrain = ReadTerrain(Map, StartX);
        var go = new GameObject("View");
        go.SetActive(false);
        go.transform.SetParent(transform, false);
        View = go.AddComponent<MeasureView>();
        View.Terrain = Terrain;
        View.Night = true;
        View.ManualStep = ManualStep;
        go.SetActive(true);
        View.Sim.AuthoredJump = View.Sim.Anticipation = View.Sim.Links = View.Sim.StepUp = true;
    }

    /// <summary>Reads only what the importer put in the Tilemaps, so a wrong import shows up as wrong movement.</summary>
    public static MeasureTerrain ReadTerrain(GameObject map, int startX)
    {
        int cols = 0, rows = 0;
        var tilemaps = map.GetComponentsInChildren<Tilemap>();
        foreach (var t in tilemaps)
        {
            t.CompressBounds();
            cols = Math.Max(cols, t.cellBounds.xMax);
            rows = Math.Max(rows, t.cellBounds.yMax);
        }
        var terrain = new MeasureTerrain(cols, rows, startX);
        foreach (var t in tilemaps)
        {
            bool blocks = t.GetComponent<TilemapCollider2D>() != null;
            foreach (var cell in t.cellBounds.allPositionsWithin)
            {
                var tile = t.GetTile<LumaTile>(cell);
                if (tile == null) continue;
                terrain.Add(cell.x, cell.y, blocks ? tile.collision : "empty", tile.floorLeft, tile.floorRight, tile.Get("depth") == "deep");
            }
        }
        return terrain;
    }
}
