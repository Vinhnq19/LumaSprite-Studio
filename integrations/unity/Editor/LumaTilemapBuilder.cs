using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.U2D.Sprites;
using UnityEngine;
using UnityEngine.Tilemaps;

/// <summary>Turns the tilesets and the map of a Studio collection into Tile assets and one Tilemap prefab.</summary>
public static class LumaTilemapBuilder
{
    /// <summary>Overhead layers start here. Characters belong between the layer count of a map and this order.</summary>
    public const int OverheadOrder = 100;

    public static void Build(LumaPackageManifestData manifest, string root, string physicalRoot)
    {
        var tiles = new Dictionary<string, Dictionary<int, LumaTile>>(StringComparer.Ordinal);
        foreach (string path in manifest.fileHashes.Keys.Where(k => k.StartsWith("tilesets/", StringComparison.Ordinal)
            && k.EndsWith("/tileset.json", StringComparison.Ordinal)).OrderBy(k => k, StringComparer.Ordinal))
        {
            var set = LumaSpritePackage.ParseTilesetJson(File.ReadAllText(Path.Combine(physicalRoot, path)));
            // Frame images (and night copies) must be part of this package, never a stale file from an older import.
            string dir = path.Substring(0, path.Length - "tileset.json".Length);
            foreach (string rel in set.frameImages.Values.Append("image.png"))
                foreach (string file in manifest.night ? new[] { dir + rel, LumaPackageManifestData.NightPath(dir + rel) } : new[] { dir + rel })
                    if (!manifest.fileHashes.ContainsKey(file)) throw new InvalidOperationException("Tileset image missing from the package: " + file);
            tiles[set.id] = BuildTiles(set, root, root + "/" + path.Substring(0, path.Length - "tileset.json".Length), manifest.ppu, manifest.night);
        }
        LumaMapData map = null;
        if (!string.IsNullOrEmpty(manifest.map))
        {
            map = LumaSpritePackage.ParseMapJson(File.ReadAllText(Path.Combine(physicalRoot, manifest.map)));
            BuildMap(map, tiles, root, manifest.ppu);
        }
        LumaPropBuilder.Build(manifest, map, root);
        LumaActorBuilder.Build(manifest, map, root);
        LumaTopdownBuilder.Build(manifest, map, root);
        LumaBackdropBuilder.Build(manifest, map, root);
        AssetDatabase.SaveAssets();
    }

    static Dictionary<int, LumaTile> BuildTiles(LumaMapTilesetData set, string root, string folderPath, int ppu, bool night)
    {
        LumaSpritePackage.ValidateSafeIdentifier(set.id, "tileset.id");
        int size = set.tileSize;
        string imagePath = folderPath + "image.png";
        var frames = set.tiles.Select(t => new LumaFrameData { index = t.id, name = Name(t.id), x = t.x, y = t.y, w = size, h = size, durationMs = 100 }).ToList();
        Dictionary<string, Sprite> Slice(string path, bool shapes)
        {
            LumaSpriteUnityImporter.ConfigureSpriteSheet(path, ppu, new Vector2(0.5f, 0.5f), frames, null, stableNames: true);
            // Night and animation sheets need the same physics outlines, or slopes collide differently at night.
            SetShapes(path, set);
            return AssetDatabase.LoadAllAssetsAtPath(path).OfType<Sprite>().ToDictionary(s => s.name, StringComparer.Ordinal);
        }
        var sprites = Slice(imagePath, true);
        var nightSprites = night ? Slice(LumaPackageManifestData.NightPath(imagePath), false) : null;
        // Animated sets: every frame image in animationFrameIds order (T16D water). The base frame is image.png.
        var cycle = set.animationFrameIds.Select(id => folderPath + (set.frameImages.TryGetValue(id, out string rel) ? rel : "image.png")).ToList();
        var cycleSprites = cycle.Select(p => p == imagePath ? sprites : Slice(p, false)).ToList();
        var cycleNight = night ? cycle.Select(p => p == imagePath ? nightSprites : Slice(LumaPackageManifestData.NightPath(p), false)).ToList() : null;
        string folder = Folder(Folder(root, "Tiles"), set.id);
        var built = new Dictionary<int, LumaTile>();
        foreach (var t in set.tiles)
        {
            string path = folder + "/" + Name(t.id) + ".asset";
            var tile = AssetDatabase.LoadAssetAtPath<LumaTile>(path);
            bool isNew = tile == null;
            if (isNew) tile = ScriptableObject.CreateInstance<LumaTile>();
            string before = isNew ? "" : EditorJsonUtility.ToJson(tile);
            tile.name = Name(t.id);
            tile.sprite = sprites[Name(t.id)];
            tile.nightSprite = nightSprites?[Name(t.id)];
            tile.frames = cycleSprites.Select(d => d[Name(t.id)]).ToArray();
            tile.nightFrames = cycleNight?.Select(d => d[Name(t.id)]).ToArray() ?? new Sprite[0];
            tile.frameMs = set.frameDurationMs;
            tile.color = Color.white;
            tile.tileId = t.id;
            tile.collision = t.collision;
            tile.floorLeft = t.collision == "empty" ? 0 : t.floorLeft;
            tile.floorRight = t.collision == "empty" ? 0 : t.floorRight;
            tile.colliderType = t.collision == "empty" ? Tile.ColliderType.None : Tile.ColliderType.Sprite;
            tile.attributes = (t.attributes ?? new Dictionary<string, object>()).OrderBy(a => a.Key, StringComparer.Ordinal)
                .Select(a => new LumaTile.Attribute { key = a.Key, value = Convert.ToString(a.Value, CultureInfo.InvariantCulture) }).ToList();
            if (isNew) AssetDatabase.CreateAsset(tile, path);
            else if (EditorJsonUtility.ToJson(tile) != before) EditorUtility.SetDirty(tile);
            built[t.id] = tile;
        }
        return built;
    }

    static string Name(int id) => "tile-" + id.ToString("00", CultureInfo.InvariantCulture);

    /// <summary>Physics outlines are measured in pixels from the centre of the sprite.</summary>
    static void SetShapes(string imagePath, LumaMapTilesetData set)
    {
        var importer = (TextureImporter)AssetImporter.GetAtPath(imagePath);
        var factories = new SpriteDataProviderFactories();
        factories.Init();
        var provider = factories.GetSpriteEditorDataProviderFromObject(importer);
        provider.InitSpriteEditorDataProvider();
        var outlines = provider.GetDataProvider<ISpritePhysicsOutlineDataProvider>();
        bool changed = false;
        foreach (var rect in provider.GetSpriteRects())
        {
            var tile = set.tiles.Find(t => Name(t.id) == rect.name);
            var shape = tile == null || tile.collision == "empty" ? new List<Vector2[]>() : new List<Vector2[]> { Shape(tile, set.tileSize) };
            var old = outlines.GetOutlines(rect.spriteID) ?? new List<Vector2[]>();
            if (old.Count == shape.Count && old.Zip(shape, (a, b) => a.SequenceEqual(b)).All(same => same)) continue;
            outlines.SetOutlines(rect.spriteID, shape);
            changed = true;
        }
        if (!changed) return;
        provider.Apply();
        importer.SaveAndReimport();
    }

    static Vector2[] Shape(LumaMapTileData tile, int size)
    {
        float half = size / 2f, left = tile.floorLeft - half, right = tile.floorRight - half;
        // A platform only needs its walking edge. A thin strip never catches a character from the side.
        if (tile.collision == "one-way") return new[] { new Vector2(-half, left - 2), new Vector2(-half, left), new Vector2(half, right), new Vector2(half, right - 2) };
        var points = new List<Vector2> { new Vector2(-half, -half) };
        if (left > -half) points.Add(new Vector2(-half, left));
        if (right > -half) points.Add(new Vector2(half, right));
        points.Add(new Vector2(half, -half));
        return points.ToArray();
    }

    static void BuildMap(LumaMapData map, Dictionary<string, Dictionary<int, LumaTile>> tiles, string root, int ppu)
    {
        LumaSpritePackage.ValidateSafeIdentifier(map.id, "map.id");
        var go = new GameObject(map.id);
        try
        {
            var grid = go.AddComponent<Grid>();
            grid.cellSize = new Vector3(map.tileSize / (float)ppu, map.tileSize / (float)ppu, 0);
            for (int i = 0; i < map.layers.Count; i++)
            {
                var layer = map.layers[i];
                var set = map.tilesets.Find(t => t.id == layer.tilesetId);
                int order = i + (layer.drawClass == "overhead" ? OverheadOrder : 0);
                // The layer ID keeps two layers with one name apart, and keeps references when a layer is renamed.
                var solid = Layer(go, layer.id, layer, order);
                Tilemap oneWay = null;
                foreach (var chunk in layer.chunks)
                    for (int c = 0; c < chunk.tiles.Length; c++)
                    {
                        if (chunk.tiles[c] == 0) continue;
                        int x = chunk.x * map.chunkSize + c % chunk.width, y = chunk.y * map.chunkSize + c / chunk.width;
                        var data = set.tiles.Find(t => t.id == chunk.tiles[c]);
                        int shown = LumaSpritePackage.PickVariant(data, layer.seed, x, y, layer.id);
                        var tile = tiles[set.id][shown];
                        bool platform = layer.collision && data.collision == "one-way";
                        if (platform && oneWay == null) oneWay = Layer(go, layer.id + "-one-way", layer, order);
                        (platform ? oneWay : solid).SetTile(new Vector3Int(x, map.height - 1 - y, 0), tile);
                    }
                if (layer.collision) AddSolid(solid.gameObject);
                if (oneWay != null) AddOneWay(oneWay.gameObject);
            }
            string path = Folder(root, "Maps") + "/" + map.id + ".prefab";
            PrefabUtility.SaveAsPrefabAsset(go, path, out bool saved);
            E8Assets.Check(saved, "SAVE_MAP_PREFAB " + path);
        }
        finally { UnityEngine.Object.DestroyImmediate(go); }
    }

    static Tilemap Layer(GameObject parent, string name, LumaMapLayerData layer, int order)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent.transform, false);
        go.SetActive(layer.visible);
        var tilemap = go.AddComponent<Tilemap>();
        tilemap.color = new Color(1, 1, 1, layer.opacity / 255f);
        go.AddComponent<TilemapRenderer>().sortingOrder = order;
        return tilemap;
    }

    static void AddSolid(GameObject go)
    {
        if (!HasCollision(go.GetComponent<Tilemap>())) return;
        var collider = go.AddComponent<TilemapCollider2D>();
        go.AddComponent<Rigidbody2D>().bodyType = RigidbodyType2D.Static;
        var composite = go.AddComponent<CompositeCollider2D>();
        composite.geometryType = CompositeCollider2D.GeometryType.Polygons;
        collider.compositeOperation = Collider2D.CompositeOperation.Merge;
    }

    static void AddOneWay(GameObject go)
    {
        go.AddComponent<TilemapCollider2D>().usedByEffector = true;
        go.AddComponent<PlatformEffector2D>().surfaceArc = 170;
    }

    static bool HasCollision(Tilemap tilemap)
    {
        var used = new TileBase[tilemap.GetUsedTilesCount()];
        tilemap.GetUsedTilesNonAlloc(used);
        return used.OfType<LumaTile>().Any(t => t.collision != "empty");
    }

    static string Folder(string parent, string name)
    {
        string path = parent + "/" + name;
        if (!AssetDatabase.IsValidFolder(path)) AssetDatabase.CreateFolder(parent, name);
        return path;
    }
}
