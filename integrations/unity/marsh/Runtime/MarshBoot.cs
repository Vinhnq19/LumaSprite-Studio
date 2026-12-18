using System;
using LumaMeasure;
using UnityEngine;
using UnityEngine.Tilemaps;

/// <summary>Plays the imported Mistfen map with the T15 controller and the settings the owner chose there and in T16B.</summary>
public sealed class MarshBoot : MonoBehaviour
{
    public const string MapPath = "LumaSprite/mistfen-marsh/Maps/mistfen-marsh";
    public const int StartX = 40;
    public bool ManualStep, House;
    LumaStateProp[] props;
    void Update()
    {
        if (!House || ManualStep) return;
        var point = new Vector2((float)View.Sim.X,(float)View.Sim.Y+1)/32;
        var target = LumaStateProp.Nearest(props,point);
        if (target && Input.GetKeyDown(KeyCode.E)) target.Press();
        View.InteractionHint = target == null ? "Đến gần cửa, rương hoặc đèn để tương tác" :
            target.name switch {
                "door" => target.Current == "open" ? "E · Đóng cửa" : "E · Mở cửa",
                "chest" => target.Current == "empty" ? "Rương trống" : target.Current == "full" ? "E · Lấy đồ" : "E · Mở rương",
                "lamp" => target.Current == "on" ? "E · Tắt đèn" : "E · Bật đèn",
                _ => "Biển chỉ đường"
            };
    }
    /// <summary>The scene's own backdrop (T16D), when the package has one.</summary>
    public LumaBackdrop Backdrop { get; private set; }

    void LateUpdate()
    {
        if (!Backdrop) return;
        if (!ManualStep && Input.GetKeyDown(KeyCode.M)) LumaBackdrop.Rain = !LumaBackdrop.Rain;
        // MeasureView owns the N key and its HUD; the tiles, props and backdrop follow its flag.
        if (LumaNight.On != View.Night) LumaNight.Set(View.Night);
        Backdrop.CameraLeftPx = View.CameraLeft;
        Backdrop.Apply();
    }

    public MeasureView View { get; private set; }
    public MeasureTerrain Terrain { get; private set; }
    public GameObject Map { get; private set; }

    void Awake()
    {
        var prefab = Resources.Load<GameObject>(House ? "LumaSprite/village-draft/Maps/house-5" : MapPath);
        if (prefab == null) throw new InvalidOperationException("Missing map prefab " + MapPath);
        Map = Instantiate(prefab, transform, false);
        props = Map.GetComponentsInChildren<LumaStateProp>();
        Terrain = ReadTerrain(Map, StartX);
        var go = new GameObject("View");
        go.SetActive(false);
        go.transform.SetParent(transform, false);
        View = go.AddComponent<MeasureView>();
        View.Terrain = Terrain;
        View.House = House;
        Backdrop = Map.GetComponent<LumaBackdrop>();
        View.OwnBackdrop = Backdrop;
        View.Night = Backdrop ? Backdrop.startsAtNight : !House;
        LumaBackdrop.Rain = false;
        LumaNight.Set(Backdrop && View.Night);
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
        foreach (var prop in map.GetComponentsInChildren<LumaStateProp>())
        {
            var box = prop.GetComponent<BoxCollider2D>();
            if (!box.enabled) continue;
            Vector2 centre = (Vector2)prop.transform.localPosition + box.offset;
            terrain.Platform((centre.x-box.size.x/2)*32,(centre.x+box.size.x/2)*32,(centre.y+box.size.y/2)*32);
        }
        return terrain;
    }
}
