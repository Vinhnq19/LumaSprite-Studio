using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.Tilemaps;

public sealed class LumaPropRuntime
{
    public string InstanceId;
    public LumaPropData Spec;
    public GameObject Root;
    public SpriteRenderer MainRenderer;
    public SpriteRenderer CanopyRenderer;
    public BoxCollider2D Collider;
    public bool IsBroken;
    public readonly Dictionary<string, Sprite[]> StateSprites = new Dictionary<string, Sprite[]>(StringComparer.Ordinal);
}

public sealed class LumaAnimatedTilemap
{
    public Tilemap Tilemap;
    public List<Vector3Int> Positions = new List<Vector3Int>();
    public List<int> TileIds = new List<int>();
    public List<Dictionary<int, Tile>> FrameTiles = new List<Dictionary<int, Tile>>();
    public int FrameDurationMs;
    public int CurrentFrame;
}

public sealed class LumaCourtyardWorld
{
    public const int SolidLayer = 8;

    public readonly string ResourcePrefix;
    public readonly string ResolvedShaderName;
    public readonly LumaPackageManifestData Manifest;
    public readonly LumaMapData Map;
    public readonly Scene Scene;
    public readonly GameObject Root;
    public readonly Material SharedMaterial;

    public readonly SpriteRenderer KnightRenderer;
    public readonly GameObject KnightObject;
    public readonly LumaCharacterData KnightData;
    public readonly Dictionary<string, Sprite> KnightSprites = new Dictionary<string, Sprite>(StringComparer.Ordinal);
    public readonly Dictionary<string, Sprite> KnightTintSprites = new Dictionary<string, Sprite>(StringComparer.Ordinal);
    public readonly Dictionary<string, LumaClipData> KnightClips = new Dictionary<string, LumaClipData>(StringComparer.Ordinal);

    public readonly List<Tilemap> LayerTilemaps = new List<Tilemap>();
    public readonly List<LumaAnimatedTilemap> AnimatedTilemaps = new List<LumaAnimatedTilemap>();
    public readonly List<LumaPropRuntime> Props = new List<LumaPropRuntime>();
    public readonly Dictionary<string, SpriteRenderer> Structures = new Dictionary<string, SpriteRenderer>(StringComparer.Ordinal);
    public readonly List<LumaPointLightAnchor> Lights = new List<LumaPointLightAnchor>();
    public readonly List<UnityEngine.Object> Transient = new List<UnityEngine.Object>();

    readonly Dictionary<string, Dictionary<Vector2Int, Dictionary<string, object>>> tileAttributesByLayer =
        new Dictionary<string, Dictionary<Vector2Int, Dictionary<string, object>>>(StringComparer.Ordinal);

    public Vector2Int KnightPx { get; private set; }
    public string Facing { get; private set; } = "down";
    public bool IsSlashing { get; private set; }
    public bool IsUsingTintBase { get; private set; }
    public string ActiveClipName { get; private set; }
    public int ActiveFrameIndex { get; private set; }

    double animElapsedMs;
    double worldClockMs;
    int lastSlashHitFrame = -1;
    bool movingThisTick;
    int mapPxW, mapPxH;

    public event Action<string> OnAnimationEvent;

    public LumaCourtyardWorld(string resourcePrefix = "LumaCourtyard", Scene? targetScene = null)
    {
        ResourcePrefix = resourcePrefix.Trim().TrimEnd('/');
        ResolvedShaderName = LumaSpritePackage.DetectUrpShaderName();

        Shader shader = Shader.Find(ResolvedShaderName) ?? Shader.Find("Sprites/Default");
        if (shader != null)
        {
            SharedMaterial = Own(new Material(shader));
        }

        var pkgText = Resources.Load<TextAsset>(ResourcePrefix + "/unity-package");
        E8Assets.Check(pkgText != null, "Missing unity-package JSON under Resources/" + ResourcePrefix);
        Manifest = LumaSpritePackage.ParsePackageManifest(pkgText.text);

        var mapText = Resources.Load<TextAsset>(ResourcePrefix + "/" + StripExtension(Manifest.map));
        E8Assets.Check(mapText != null, "Missing map JSON under Resources/" + ResourcePrefix);
        Map = LumaSpritePackage.ParseMapJson(mapText.text);

        mapPxW = Map.width * Map.tileSize;
        mapPxH = Map.height * Map.tileSize;

        Scene = targetScene.HasValue && targetScene.Value.IsValid()
            ? targetScene.Value
            : SceneManager.CreateScene("LumaCourtyard-" + (++E8World.sceneSeq));
        Root = new GameObject("LumaCourtyard");
        SceneManager.MoveGameObjectToScene(Root, Scene);

        BuildTilemaps();
        BuildStructures();
        BuildProps();

        E8Assets.Check(Manifest.characters.Count > 0, "Missing Knight character in Unity package");
        KnightData = Manifest.characters[0];
        LoadSprites(KnightData.sheet, KnightSprites);
        if (!string.IsNullOrEmpty(KnightData.tintSheet))
            LoadSprites(KnightData.tintSheet, KnightTintSprites);
        foreach (var c in KnightData.clips) KnightClips[c.name] = c;

        KnightObject = ChildObj("Knight");
        KnightRenderer = KnightObject.AddComponent<SpriteRenderer>();
        if (SharedMaterial != null) KnightRenderer.sharedMaterial = SharedMaterial;

        Physics2D.SyncTransforms();
        PlaceKnight(Manifest.spawnPx);
        SetClip("idle-down", true);
    }

    static string StripExtension(string p)
    {
        if (string.IsNullOrEmpty(p)) return p;
        int dot = p.LastIndexOf('.');
        return dot >= 0 ? p.Substring(0, dot) : p;
    }

    T Own<T>(T obj) where T : UnityEngine.Object
    {
        if (obj != null) Transient.Add(obj);
        return obj;
    }

    GameObject ChildObj(string name, Transform parent = null)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent == null ? Root.transform : parent, false);
        return go;
    }

    public Vector3 WorldPoint(float pxX, float pxY) =>
        new Vector3(pxX / Manifest.ppu, (mapPxH - pxY) / Manifest.ppu, 0f);

    public int OrderFromY(float pxY, int tie = 0) => Mathf.RoundToInt(pxY) * 16 + tie;

    void LoadSprites(string relPath, Dictionary<string, Sprite> target)
    {
        var loaded = Resources.LoadAll<Sprite>(ResourcePrefix + "/" + StripExtension(relPath));
        foreach (var sp in loaded) target[sp.name] = sp;
    }

    void BuildTilemaps()
    {
        var grid = ChildObj("Courtyard Grid").AddComponent<Grid>();
        float cellUnits = Map.tileSize / (float)Manifest.ppu;
        grid.cellSize = new Vector3(cellUnits, cellUnits, 1f);

        var tilesetsById = new Dictionary<string, LumaMapTilesetData>(StringComparer.Ordinal);
        foreach (var ts in Map.tilesets) tilesetsById[ts.id] = ts;

        for (int layerIdx = 0; layerIdx < Map.layers.Count; layerIdx++)
        {
            var layer = Map.layers[layerIdx];
            if (!layer.visible) continue;
            var ts = tilesetsById[layer.tilesetId];
            var layerGo = ChildObj("Tilemap_" + layer.name, grid.transform);
            var tm = layerGo.AddComponent<Tilemap>();
            var tmr = layerGo.AddComponent<TilemapRenderer>();
            if (SharedMaterial != null) tmr.sharedMaterial = SharedMaterial;
            tmr.sortingOrder = layer.drawClass == "overhead"
                ? 10000 + layerIdx
                : layer.drawClass == "sorted"
                    ? -50 + layerIdx
                    : -200 + layerIdx;
            LayerTilemaps.Add(tm);

            var frameTileDicts = new List<Dictionary<int, Tile>>();
            string baseImagePath = !string.IsNullOrEmpty(ts.image) ? ts.image : ("tilesets/" + ts.id + "/image.png");
            var frameImagePaths = new List<string> { baseImagePath };
            if (ts.animationFrameIds.Count > 1)
            {
                frameImagePaths.Clear();
                foreach (string fid in ts.animationFrameIds)
                {
                    if (ts.frameImages.TryGetValue(fid, out string fp) && !string.IsNullOrEmpty(fp))
                    {
                        frameImagePaths.Add(fp.StartsWith("tilesets/", StringComparison.Ordinal)
                            ? fp
                            : ("tilesets/" + ts.id + "/" + fp));
                    }
                    else
                    {
                        frameImagePaths.Add(baseImagePath);
                    }
                }
            }

            var tileLookup = new Dictionary<int, LumaMapTileData>();
            foreach (var t in ts.tiles) tileLookup[t.id] = t;

            foreach (string imgPath in frameImagePaths)
            {
                var tex = Resources.Load<Texture2D>(ResourcePrefix + "/" + StripExtension(imgPath));
                E8Assets.Check(tex != null, "Missing tileset texture " + imgPath);
                var dict = new Dictionary<int, Tile>();
                foreach (var t in ts.tiles)
                {
                    var tileAsset = Own(ScriptableObject.CreateInstance<Tile>());
                    tileAsset.sprite = Own(Sprite.Create(
                        tex,
                        new Rect(t.x, tex.height - t.y - ts.tileSize, ts.tileSize, ts.tileSize),
                        new Vector2(0.5f, 0.5f),
                        Manifest.ppu,
                        0,
                        SpriteMeshType.FullRect));
                    tileAsset.colliderType = layer.collision && t.collision == "solid"
                        ? Tile.ColliderType.Grid
                        : Tile.ColliderType.None;
                    dict[t.id] = tileAsset;
                }
                frameTileDicts.Add(dict);
            }

            var animPositions = new List<Vector3Int>();
            var animTileIds = new List<int>();
            var attrMap = new Dictionary<Vector2Int, Dictionary<string, object>>();

            foreach (var chunk in layer.chunks)
            {
                for (int cy = 0; cy < chunk.height; cy++)
                {
                    for (int cx = 0; cx < chunk.width; cx++)
                    {
                        int id = chunk.tiles[cy * chunk.width + cx];
                        if (id == 0) continue;
                        int tx = chunk.x * Map.chunkSize + cx;
                        int ty = chunk.y * Map.chunkSize + cy;
                        if (tx < 0 || ty < 0 || tx >= Map.width || ty >= Map.height) continue;
                        var cell = new Vector3Int(tx, Map.height - 1 - ty, 0);
                        if (frameTileDicts[0].TryGetValue(id, out Tile tileAsset))
                        {
                            tm.SetTile(cell, tileAsset);
                            animPositions.Add(cell);
                            animTileIds.Add(id);
                        }
                        if (tileLookup.TryGetValue(id, out LumaMapTileData td) && td.attributes != null && td.attributes.Count > 0)
                        {
                            attrMap[new Vector2Int(tx, ty)] = td.attributes;
                        }
                    }
                }
            }
            tileAttributesByLayer[layer.id] = attrMap;

            if (layer.collision)
            {
                layerGo.layer = SolidLayer;
                layerGo.AddComponent<TilemapCollider2D>();
            }
            if (frameTileDicts.Count > 1 && animPositions.Count > 0)
            {
                AnimatedTilemaps.Add(new LumaAnimatedTilemap
                {
                    Tilemap = tm,
                    Positions = animPositions,
                    TileIds = animTileIds,
                    FrameTiles = frameTileDicts,
                    FrameDurationMs = Math.Max(16, ts.frameDurationMs),
                });
            }
        }
    }

    public bool TryGetTileAttributes(string layerNameOrId, Vector2Int cell, out Dictionary<string, object> attributes)
    {
        foreach (var layer in Map.layers)
        {
            if (layer.id == layerNameOrId || layer.name == layerNameOrId)
            {
                if (tileAttributesByLayer.TryGetValue(layer.id, out var map) && map.TryGetValue(cell, out attributes))
                    return true;
            }
        }
        attributes = null;
        return false;
    }

    void BuildStructures()
    {
        var byId = new Dictionary<string, LumaStructureData>(StringComparer.Ordinal);
        foreach (var st in Manifest.structures) byId[st.id] = st;

        foreach (var inst in Manifest.instances)
        {
            if (inst.kind != "structure" || !byId.TryGetValue(inst.refId, out var st)) continue;
            var sp = Resources.Load<Sprite>(ResourcePrefix + "/" + StripExtension(st.image));
            if (sp == null) continue;
            var go = ChildObj("Structure_" + inst.id);
            go.transform.position = WorldPoint(inst.x, inst.y);
            var sr = go.AddComponent<SpriteRenderer>();
            if (SharedMaterial != null) sr.sharedMaterial = SharedMaterial;
            sr.sprite = sp;
            sr.sortingOrder = -150;
            Structures[inst.id] = sr;
        }
    }

    void BuildProps()
    {
        var propDefs = new Dictionary<string, LumaPropData>(StringComparer.Ordinal);
        foreach (var p in Manifest.props) propDefs[p.id] = p;

        foreach (var inst in Manifest.instances)
        {
            if (inst.kind != "prop" || !propDefs.TryGetValue(inst.refId, out var prop)) continue;
            var go = ChildObj("Prop_" + inst.id);
            go.transform.position = WorldPoint(inst.x, inst.y);
            var runtime = new LumaPropRuntime
            {
                InstanceId = inst.id,
                Spec = prop,
                Root = go,
                IsBroken = false,
            };

            if (prop.hasYSortSplit)
            {
                var trunkMap = new Dictionary<string, Sprite>(StringComparer.Ordinal);
                var canopyMap = new Dictionary<string, Sprite>(StringComparer.Ordinal);
                var shadowMap = new Dictionary<string, Sprite>(StringComparer.Ordinal);
                LoadSprites(prop.trunkSheet, trunkMap);
                LoadSprites(prop.canopySheet, canopyMap);
                LoadSprites(prop.shadowSheet, shadowMap);

                var shadowSr = ChildObj("shadow", go.transform).AddComponent<SpriteRenderer>();
                if (SharedMaterial != null) shadowSr.sharedMaterial = SharedMaterial;
                shadowSr.sprite = shadowMap.Values.Count > 0 ? FirstValue(shadowMap) : null;
                shadowSr.sortingOrder = -100;

                var trunkSr = ChildObj("trunk-collider", go.transform).AddComponent<SpriteRenderer>();
                if (SharedMaterial != null) trunkSr.sharedMaterial = SharedMaterial;
                trunkSr.sprite = trunkMap.Values.Count > 0 ? FirstValue(trunkMap) : null;
                trunkSr.sortingOrder = OrderFromY(inst.y, 1);

                var canopySr = ChildObj("canopy-ysort", go.transform).AddComponent<SpriteRenderer>();
                if (SharedMaterial != null) canopySr.sharedMaterial = SharedMaterial;
                canopySr.sprite = canopyMap.Values.Count > 0 ? FirstValue(canopyMap) : null;
                canopySr.sortingOrder = OrderFromY(inst.y, 3);

                runtime.MainRenderer = trunkSr;
                runtime.CanopyRenderer = canopySr;
            }
            else
            {
                var allSprites = new Dictionary<string, Sprite>(StringComparer.Ordinal);
                LoadSprites(prop.sheet, allSprites);
                foreach (var state in prop.states)
                {
                    var arr = new Sprite[state.frames.Count];
                    for (int i = 0; i < state.frames.Count; i++)
                        allSprites.TryGetValue(state.frames[i].name, out arr[i]);
                    runtime.StateSprites[state.name] = arr;
                }
                var sr = go.AddComponent<SpriteRenderer>();
                if (SharedMaterial != null) sr.sharedMaterial = SharedMaterial;
                if (prop.states.Count > 0 && runtime.StateSprites.TryGetValue(prop.states[0].name, out var first) && first.Length > 0)
                    sr.sprite = first[0];
                sr.sortingOrder = OrderFromY(inst.y, 1);
                runtime.MainRenderer = sr;
            }

            if (prop.collisionRect.width > 0 && prop.collisionRect.height > 0)
            {
                var colGo = ChildObj("collider", go.transform);
                colGo.layer = SolidLayer;
                float cx = inst.x + (prop.collisionRect.x + prop.collisionRect.width * 0.5f - prop.pivotPx.x);
                float cy = inst.y + (prop.collisionRect.y + prop.collisionRect.height * 0.5f - prop.pivotPx.y);
                colGo.transform.position = WorldPoint(cx, cy);
                var box = colGo.AddComponent<BoxCollider2D>();
                box.size = new Vector2(prop.collisionRect.width / (float)Manifest.ppu, prop.collisionRect.height / (float)Manifest.ppu);
                runtime.Collider = box;
            }

            if (inst.lightIntensity > 0f && inst.lightRadius > 0f)
            {
                var lightGo = ChildObj("light", go.transform);
                lightGo.transform.position = WorldPoint(inst.x, inst.y - 10);
                var anchor = lightGo.AddComponent<LumaPointLightAnchor>();
                anchor.LightId = inst.id;
                anchor.Radius = inst.lightRadius;
                anchor.Intensity = inst.lightIntensity;
                ColorUtility.TryParseHtmlString(string.IsNullOrEmpty(inst.lightColor) ? "#ffaa44" : inst.lightColor, out anchor.LightColor);
                anchor.HasUrpLight2D = AttachUrpPointLight(lightGo, anchor.LightColor, anchor.Intensity, anchor.Radius);
                Lights.Add(anchor);
            }

            Props.Add(runtime);
        }
    }

    static Sprite FirstValue(Dictionary<string, Sprite> dict)
    {
        foreach (var v in dict.Values) return v;
        return null;
    }

    static bool AttachUrpPointLight(GameObject target, Color color, float intensity, float radius)
    {
        Type light2dType = Type.GetType("UnityEngine.Rendering.Universal.Light2D, Unity.RenderPipelines.Universal.2D.Runtime")
            ?? Type.GetType("UnityEngine.Rendering.Universal.Light2D, Unity.RenderPipelines.Universal.Runtime");
        if (light2dType == null) return false;
        var comp = target.AddComponent(light2dType);
        var lightTypeProp = light2dType.GetProperty("lightType");
        if (lightTypeProp != null)
        {
            object pointEnum = Enum.Parse(lightTypeProp.PropertyType, "Point");
            lightTypeProp.SetValue(comp, pointEnum);
        }
        light2dType.GetProperty("color")?.SetValue(comp, color);
        light2dType.GetProperty("intensity")?.SetValue(comp, intensity);
        light2dType.GetProperty("pointLightOuterRadius")?.SetValue(comp, radius);
        return true;
    }

    public bool IsBlockedAt(Vector2Int px)
    {
        if (px.x < 8 || px.y < 8 || px.x >= mapPxW - 8 || px.y >= mapPxH - 8) return true;
        Vector2 size = new Vector2(12f / Manifest.ppu, 8f / Manifest.ppu);
        return Physics2D.OverlapBox(WorldPoint(px.x, px.y), size, 0f, 1 << SolidLayer) != null;
    }

    public void PlaceKnight(Vector2Int px)
    {
        KnightPx = px;
        KnightObject.transform.position = WorldPoint(px.x, px.y);
        KnightRenderer.sortingOrder = OrderFromY(px.y, 2);
    }

    public bool MoveKnight(Vector2Int deltaPx)
    {
        if (deltaPx == Vector2Int.zero || IsSlashing) return false;
        if (Math.Abs(deltaPx.x) >= Math.Abs(deltaPx.y))
            Facing = deltaPx.x > 0 ? "right" : "left";
        else
            Facing = deltaPx.y > 0 ? "down" : "up";

        bool moved = false;
        int sx = Math.Sign(deltaPx.x);
        for (int i = 0; i < Math.Abs(deltaPx.x); i++)
        {
            var next = KnightPx + new Vector2Int(sx, 0);
            if (IsBlockedAt(next)) break;
            PlaceKnight(next);
            moved = true;
        }
        int sy = Math.Sign(deltaPx.y);
        for (int i = 0; i < Math.Abs(deltaPx.y); i++)
        {
            var next = KnightPx + new Vector2Int(0, sy);
            if (IsBlockedAt(next)) break;
            PlaceKnight(next);
            moved = true;
        }
        movingThisTick = true;
        if (!IsSlashing) SetClip("walk-" + Facing, false);
        return moved;
    }

    public bool TriggerSlash(string directionOverride = null)
    {
        if (IsSlashing) return false;
        if (!string.IsNullOrEmpty(directionOverride)) Facing = directionOverride;
        IsSlashing = true;
        lastSlashHitFrame = -1;
        SetClip("slash-" + Facing, true);
        if (KnightClips.TryGetValue(ActiveClipName, out var clip) && clip.frames.Count > 0)
        {
            foreach (string ev in clip.frames[0].events) OnAnimationEvent?.Invoke(ev);
        }
        return true;
    }

    public void ApplyFactionTint(Color tint)
    {
        IsUsingTintBase = KnightTintSprites.Count > 0;
        KnightRenderer.color = tint;
        ApplyCurrentKnightSprite();
    }

    void SetClip(string clipName, bool resetTime)
    {
        if (!KnightClips.ContainsKey(clipName)) return;
        if (ActiveClipName != clipName || resetTime)
        {
            ActiveClipName = clipName;
            animElapsedMs = 0;
            ActiveFrameIndex = 0;
            ApplyCurrentKnightSprite();
        }
    }

    void ApplyCurrentKnightSprite()
    {
        if (string.IsNullOrEmpty(ActiveClipName) || !KnightClips.TryGetValue(ActiveClipName, out var clip) || clip.frames.Count == 0)
            return;
        var frame = clip.frames[Mathf.Clamp(ActiveFrameIndex, 0, clip.frames.Count - 1)];
        var map = IsUsingTintBase && KnightTintSprites.Count > 0 ? KnightTintSprites : KnightSprites;
        if (map.TryGetValue(frame.name, out Sprite sp)) KnightRenderer.sprite = sp;
    }

    public int Tick(float deltaSec)
    {
        double dtMs = Math.Max(0, deltaSec) * 1000.0;
        worldClockMs += dtMs;

        foreach (var anim in AnimatedTilemaps)
        {
            int nextFrame = (int)(worldClockMs / anim.FrameDurationMs) % anim.FrameTiles.Count;
            if (nextFrame == anim.CurrentFrame) continue;
            anim.CurrentFrame = nextFrame;
            var dict = anim.FrameTiles[nextFrame];
            for (int i = 0; i < anim.Positions.Count; i++)
            {
                if (dict.TryGetValue(anim.TileIds[i], out Tile tile))
                    anim.Tilemap.SetTile(anim.Positions[i], tile);
            }
        }

        if (!IsSlashing && !movingThisTick)
        {
            SetClip("idle-" + Facing, false);
        }
        movingThisTick = false;

        int brokenCount = 0;
        if (!string.IsNullOrEmpty(ActiveClipName) && KnightClips.TryGetValue(ActiveClipName, out var clip) && clip.frames.Count > 0)
        {
            animElapsedMs += dtMs;
            double total = clip.TotalDurationMs;
            if (IsSlashing && animElapsedMs >= total)
            {
                int prevFi = ActiveFrameIndex;
                for (int stepFi = prevFi; stepFi < clip.frames.Count; stepFi++)
                {
                    if (stepFi > prevFi)
                    {
                        foreach (string ev in clip.frames[stepFi].events) OnAnimationEvent?.Invoke(ev);
                    }
                    if (clip.frames[stepFi].hasHitbox && lastSlashHitFrame != stepFi)
                    {
                        lastSlashHitFrame = stepFi;
                        brokenCount += EvaluateSlashHitbox(clip.frames[stepFi].hitbox);
                    }
                }
                IsSlashing = false;
                lastSlashHitFrame = -1;
                SetClip("idle-" + Facing, true);
            }
            else
            {
                double t = animElapsedMs % total;
                int fi = 0;
                for (int i = 0; i < clip.frames.Count; i++)
                {
                    t -= clip.frames[i].durationMs;
                    if (t < 0) { fi = i; break; }
                }
                int prevFi = ActiveFrameIndex;
                if (fi != prevFi)
                {
                    for (int stepFi = prevFi + 1; stepFi <= fi; stepFi++)
                    {
                        foreach (string ev in clip.frames[stepFi].events) OnAnimationEvent?.Invoke(ev);
                        if (IsSlashing && clip.frames[stepFi].hasHitbox && lastSlashHitFrame != stepFi)
                        {
                            lastSlashHitFrame = stepFi;
                            brokenCount += EvaluateSlashHitbox(clip.frames[stepFi].hitbox);
                        }
                    }
                    ActiveFrameIndex = fi;
                    ApplyCurrentKnightSprite();
                }
                else
                {
                    var activeFrame = clip.frames[ActiveFrameIndex];
                    if (IsSlashing && activeFrame.hasHitbox && lastSlashHitFrame != ActiveFrameIndex)
                    {
                        lastSlashHitFrame = ActiveFrameIndex;
                        brokenCount += EvaluateSlashHitbox(activeFrame.hitbox);
                    }
                }
            }
        }
        return brokenCount;
    }

    int EvaluateSlashHitbox(RectInt hb)
    {
        float cx = KnightPx.x + (hb.x + hb.width * 0.5f - KnightData.pivotPx.x);
        float cy = KnightPx.y + (hb.y + hb.height * 0.5f - KnightData.pivotPx.y);
        Vector3 center = WorldPoint(cx, cy);
        Vector3 size = new Vector3(hb.width / (float)Manifest.ppu, hb.height / (float)Manifest.ppu, 2f);
        var slashBounds = new Bounds(center, size);

        int broken = 0;
        bool syncNeeded = false;
        foreach (var prop in Props)
        {
            if (!prop.Spec.destructible || prop.IsBroken || prop.Collider == null) continue;
            Bounds pb = prop.Collider.bounds;
            pb.center = new Vector3(pb.center.x, pb.center.y, center.z);
            pb.size = new Vector3(pb.size.x, pb.size.y, 2f);
            if (!slashBounds.Intersects(pb)) continue;

            prop.IsBroken = true;
            prop.Collider.enabled = false;
            syncNeeded = true;
            broken++;
            if (prop.StateSprites.TryGetValue("broken", out var brokenArr) && brokenArr.Length > 0 && brokenArr[0] != null)
            {
                prop.MainRenderer.sprite = brokenArr[0];
            }
        }
        if (syncNeeded) Physics2D.SyncTransforms();
        return broken;
    }

    public void Deactivate() { if (Root != null) Root.SetActive(false); }

    public void Release()
    {
        if (Root != null)
        {
            UnityEngine.Object.Destroy(Root);
        }
        foreach (var obj in Transient)
        {
            if (obj != null) UnityEngine.Object.Destroy(obj);
        }
        Transient.Clear();
    }
}
