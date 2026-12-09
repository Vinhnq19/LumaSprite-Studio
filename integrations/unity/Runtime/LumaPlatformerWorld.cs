using System;
using System.Collections.Generic;
using System.Reflection;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using UnityEngine.Tilemaps;

public sealed class LumaPlatformerWorld
{
    public const int SolidLayer = 8;
    public const int OneWayLayer = 9;

    public readonly string ResourcePrefix;
    public readonly string ResolvedShaderName;
    public readonly LumaPackageManifestData Manifest;
    public readonly LumaMapData Map;
    public readonly Scene Scene;
    public readonly GameObject Root;
    public readonly Material SharedMaterial;

    public readonly LumaCharacterData KnightData;
    public readonly GameObject KnightObject;
    public readonly SpriteRenderer KnightRenderer;
    public readonly Dictionary<string, Sprite> KnightSprites = new Dictionary<string, Sprite>(StringComparer.Ordinal);
    public readonly Dictionary<string, LumaClipData> KnightClips = new Dictionary<string, LumaClipData>(StringComparer.Ordinal);

    public readonly LumaCharacterData HalberdierData;
    public readonly GameObject HalberdierObject;
    public readonly SpriteRenderer HalberdierRenderer;
    public readonly Dictionary<string, Sprite> HalberdierSprites = new Dictionary<string, Sprite>(StringComparer.Ordinal);
    public readonly Dictionary<string, LumaClipData> HalberdierClips = new Dictionary<string, LumaClipData>(StringComparer.Ordinal);

    public readonly List<Tilemap> LayerTilemaps = new List<Tilemap>();
    public readonly List<ParallaxTrack> ParallaxLayers = new List<ParallaxTrack>();
    public readonly List<UnityEngine.Object> Transient = new List<UnityEngine.Object>();

    public sealed class ParallaxTrack
    {
        public string Name;
        public float Factor;
        public float WidthUnits;
        public GameObject Root;
        public float BaseX;
    }

    public Vector2 KnightPos { get; private set; }
    public Vector2 KnightVelocity { get; private set; }
    public bool IsGrounded { get; private set; }
    public bool IsGroundedOnOneWay { get; private set; }
    public bool KnightFacingRight { get; private set; } = true;
    public string KnightClipName { get; private set; } = "idle-right";
    public int KnightFrameIndex { get; private set; }
    public bool IsAttacking { get; private set; }
    public bool IsDashing { get; private set; }

    public Vector2 HalberdierPos { get; private set; }
    public bool HalberdierFacingRight { get; private set; }
    public string HalberdierClipName { get; private set; } = "idle-right";
    public int HalberdierFrameIndex { get; private set; }
    public int EnemyHp { get; private set; } = 3;
    public int EnemyHitsTaken { get; private set; }
    public float CameraX { get; private set; }

    double knightAnimMs;
    double halberdierAnimMs;
    float dashRemainingSec;
    int lastHitSwingFrame = -1;
    bool movingThisStep;
    readonly int mapPxW;
    readonly int mapPxH;

    public LumaPlatformerWorld(string resourcePrefix = "LumaPlatformer", Scene? targetScene = null)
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
            : SceneManager.CreateScene("LumaPlatformer-" + (++E8World.sceneSeq));
        Root = new GameObject("LumaPlatformer");
        SceneManager.MoveGameObjectToScene(Root, Scene);

        AttachGlobalLight2DIfUrp();
        BuildParallax();
        BuildTilemaps();

        E8Assets.Check(Manifest.characters.Count >= 2, "Expected 2 characters (sallet_knight, crypt_halberdier) in platformer package");
        KnightData = Manifest.characters[0];
        LoadSprites(KnightData.sheet, KnightSprites);
        foreach (var c in KnightData.clips) KnightClips[c.name] = c;

        KnightObject = ChildObj("SalletKnight");
        KnightRenderer = KnightObject.AddComponent<SpriteRenderer>();
        if (SharedMaterial != null) KnightRenderer.sharedMaterial = SharedMaterial;
        KnightRenderer.sortingOrder = 50;

        HalberdierData = Manifest.characters[1];
        LoadSprites(HalberdierData.sheet, HalberdierSprites);
        foreach (var c in HalberdierData.clips) HalberdierClips[c.name] = c;

        HalberdierObject = ChildObj("CryptHalberdier");
        HalberdierRenderer = HalberdierObject.AddComponent<SpriteRenderer>();
        if (SharedMaterial != null) HalberdierRenderer.sharedMaterial = SharedMaterial;
        HalberdierRenderer.sortingOrder = 45;
        HalberdierRenderer.flipX = true;
        HalberdierFacingRight = false;

        Physics2D.SyncTransforms();

        Vector3 kStart = WorldPoint(Manifest.spawnPx.x, Manifest.spawnPx.y);
        KnightPos = new Vector2(kStart.x, kStart.y);
        KnightObject.transform.position = kStart;
        IsGrounded = true;
        SetKnightClip("idle-right", true);

        Vector3 eStart = WorldPoint(mapPxW * 0.68f, Manifest.spawnPx.y);
        HalberdierPos = new Vector2(eStart.x, eStart.y);
        HalberdierObject.transform.position = eStart;
        SetHalberdierClip("idle-right", true);

        UpdateParallax(12f);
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

    void AttachGlobalLight2DIfUrp()
    {
        if (!LumaSpritePackage.IsUrp2DRendererActive()) return;
        Type light2dType = Type.GetType("UnityEngine.Rendering.Universal.Light2D, Unity.RenderPipelines.Universal.2D.Runtime")
            ?? Type.GetType("UnityEngine.Rendering.Universal.Light2D, Unity.RenderPipelines.Universal.Runtime");
        if (light2dType == null) return;
        var lightGo = ChildObj("GlobalLight2D");
        var comp = lightGo.AddComponent(light2dType);
        var lightTypeProp = light2dType.GetProperty("lightType");
        if (lightTypeProp != null)
        {
            object globalEnum = Enum.Parse(lightTypeProp.PropertyType, "Global");
            lightTypeProp.SetValue(comp, globalEnum);
        }
        light2dType.GetProperty("color")?.SetValue(comp, Color.white);
        light2dType.GetProperty("intensity")?.SetValue(comp, 1f);
    }

    void LoadSprites(string relPath, Dictionary<string, Sprite> target)
    {
        var loaded = Resources.LoadAll<Sprite>(ResourcePrefix + "/" + StripExtension(relPath));
        foreach (var sp in loaded) target[sp.name] = sp;
    }

    void BuildParallax()
    {
        var specs = new (string name, float factor, int order)[]
        {
            ("sky", 0f, -400),
            ("far", 0.15f, -350),
            ("mid", 0.40f, -300),
            ("near", 0.70f, -250),
        };

        float yAnchor = (mapPxH - 180f) / Manifest.ppu; // 180px scene anchored flush to map bottom (ground below y=180)
        float arenaCenterX = mapPxW / (2f * Manifest.ppu);
        foreach (var spec in specs)
        {
            var tex = Resources.Load<Texture2D>(ResourcePrefix + "/tilesets/platformer_parallax/" + spec.name);
            E8Assets.Check(tex != null, "Missing parallax texture " + spec.name);
            float wUnits = tex.width / (float)Manifest.ppu;
            var trackRoot = ChildObj("Parallax_" + spec.name);
            trackRoot.transform.position = new Vector3(arenaCenterX, yAnchor, 0f);
            var sprite = Own(Sprite.Create(tex, new Rect(0, 0, tex.width, tex.height), new Vector2(0.5f, 0f), Manifest.ppu, 0, SpriteMeshType.FullRect));
            for (int copy = -1; copy <= 1; copy++)
            {
                var tileGo = ChildObj(spec.name + "_" + copy, trackRoot.transform);
                tileGo.transform.localPosition = new Vector3(copy * wUnits, 0f, 0f);
                var sr = tileGo.AddComponent<SpriteRenderer>();
                if (SharedMaterial != null) sr.sharedMaterial = SharedMaterial;
                sr.sprite = sprite;
                sr.sortingOrder = spec.order;
            }
            ParallaxLayers.Add(new ParallaxTrack
            {
                Name = spec.name,
                Factor = spec.factor,
                WidthUnits = wUnits,
                Root = trackRoot,
                BaseX = arenaCenterX,
            });
        }
    }

    public void UpdateParallax(float cameraWorldX)
    {
        CameraX = cameraWorldX;
        foreach (var layer in ParallaxLayers)
        {
            float shift = Mathf.Repeat(cameraWorldX * layer.Factor, layer.WidthUnits);
            layer.Root.transform.position = new Vector3(cameraWorldX - shift, layer.Root.transform.position.y, 0f);
        }
    }

    void BuildTilemaps()
    {
        var grid = ChildObj("Platformer Grid").AddComponent<Grid>();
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
            tmr.sortingOrder = layer.name == "Pillars" ? -120 : -50 + layerIdx * 10;
            LayerTilemaps.Add(tm);

            string imgPath = !string.IsNullOrEmpty(ts.image) ? ts.image : ("tilesets/" + ts.id + "/image.png");
            var tex = Resources.Load<Texture2D>(ResourcePrefix + "/" + StripExtension(imgPath));
            E8Assets.Check(tex != null, "Missing tileset texture " + imgPath);

            var tileAssets = new Dictionary<int, Tile>();
            foreach (var t in ts.tiles)
            {
                var tile = Own(ScriptableObject.CreateInstance<Tile>());
                tile.sprite = Own(Sprite.Create(tex, new Rect(t.x, tex.height - t.y - ts.tileSize, ts.tileSize, ts.tileSize), new Vector2(0.5f, 0.5f), Manifest.ppu, 0, SpriteMeshType.FullRect));
                tile.colliderType = layer.collision && (t.collision == "solid" || t.collision == "one-way")
                    ? Tile.ColliderType.Grid
                    : Tile.ColliderType.None;
                tileAssets[t.id] = tile;
            }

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
                        if (tileAssets.TryGetValue(id, out Tile tileAsset))
                            tm.SetTile(new Vector3Int(tx, Map.height - 1 - ty, 0), tileAsset);
                    }
                }
            }

            if (layer.collision)
            {
                bool oneWay = string.Equals(layer.name, "OneWay Ledges", StringComparison.OrdinalIgnoreCase);
                layerGo.layer = oneWay ? OneWayLayer : SolidLayer;
                var col = layerGo.AddComponent<TilemapCollider2D>();
                if (oneWay)
                {
                    col.usedByEffector = true;
                    var effector = layerGo.AddComponent<PlatformEffector2D>();
                    effector.useOneWay = true;
                    effector.surfaceArc = 140f;
                }
            }
        }
    }

    public void PlaceKnightPx(int pxX, int pxY)
    {
        Vector3 p = WorldPoint(pxX, pxY);
        KnightPos = new Vector2(p.x, p.y);
        KnightVelocity = Vector2.zero;
        KnightObject.transform.position = p;
        Physics2D.SyncTransforms();
    }

    public void MoveHorizontal(float dir, float deltaSec)
    {
        if (Mathf.Abs(dir) < 0.01f || IsAttacking || IsDashing) return;
        KnightFacingRight = dir > 0f;
        KnightRenderer.flipX = !KnightFacingRight;
        movingThisStep = true;
        float speed = 6.5f;
        Vector2 next = new Vector2(Mathf.Clamp(KnightPos.x + Mathf.Sign(dir) * speed * deltaSec, 1.5f, mapPxW / (float)Manifest.ppu - 1.5f), KnightPos.y);
        KnightPos = next;
        KnightObject.transform.position = new Vector3(next.x, next.y, 0f);
        if (IsGrounded) SetKnightClip("run-right", false);
    }

    public bool Jump()
    {
        if (!IsGrounded || IsAttacking) return false;
        IsGrounded = false;
        IsGroundedOnOneWay = false;
        KnightVelocity = new Vector2(KnightVelocity.x, 10.5f);
        SetKnightClip("jump-right", true);
        return true;
    }

    public bool TriggerDash()
    {
        if (IsDashing || IsAttacking) return false;
        IsDashing = true;
        dashRemainingSec = 0.24f;
        SetKnightClip("dash-right", true);
        return true;
    }

    public bool TriggerAttack()
    {
        if (IsAttacking) return false;
        IsAttacking = true;
        lastHitSwingFrame = -1;
        SetKnightClip("attack-right", true);
        return true;
    }

    public int Tick(float deltaSec)
    {
        float dt = Math.Max(0f, deltaSec);
        double dtMs = dt * 1000.0;

        if (IsDashing)
        {
            dashRemainingSec -= dt;
            float sign = KnightFacingRight ? 1f : -1f;
            KnightPos = new Vector2(Mathf.Clamp(KnightPos.x + sign * 12f * dt, 1.5f, mapPxW / (float)Manifest.ppu - 1.5f), KnightPos.y);
            KnightObject.transform.position = new Vector3(KnightPos.x, KnightPos.y, 0f);
            if (dashRemainingSec <= 0f) IsDashing = false;
        }

        // Vertical gravity + ground / one-way platform landing check
        if (!IsGrounded || KnightVelocity.y > 0f)
        {
            float vy = KnightVelocity.y - 26f * dt;
            float prevY = KnightPos.y;
            float nextY = prevY + vy * dt;

            if (vy <= 0f)
            {
                int mask = (1 << SolidLayer) | (1 << OneWayLayer);
                RaycastHit2D hit = Physics2D.Raycast(new Vector2(KnightPos.x, prevY + 0.1f), Vector2.down, (prevY - nextY) + 0.15f, mask);
                if (hit.collider != null && (hit.collider.gameObject.layer != OneWayLayer || prevY >= hit.point.y - 0.08f))
                {
                    nextY = hit.point.y;
                    vy = 0f;
                    IsGrounded = true;
                    IsGroundedOnOneWay = hit.collider.gameObject.layer == OneWayLayer;
                }
            }
            else
            {
                IsGrounded = false;
            }
            KnightVelocity = new Vector2(KnightVelocity.x, vy);
            KnightPos = new Vector2(KnightPos.x, nextY);
            KnightObject.transform.position = new Vector3(KnightPos.x, KnightPos.y, 0f);
        }

        // Clip selection
        if (!IsAttacking && !IsDashing)
        {
            if (!IsGrounded)
                SetKnightClip(KnightVelocity.y >= 0f ? "jump-right" : "fall-right", false);
            else if (!movingThisStep)
                SetKnightClip("idle-right", false);
        }
        movingThisStep = false;

        // Advance knight clip & resolve attack hitbox vs Halberdier
        int hitsLanded = 0;
        if (KnightClips.TryGetValue(KnightClipName, out var clip) && clip.frames.Count > 0)
        {
            knightAnimMs += dtMs;
            double total = clip.TotalDurationMs;
            if (IsAttacking && knightAnimMs >= total)
            {
                IsAttacking = false;
                SetKnightClip(IsGrounded ? "idle-right" : "fall-right", true);
            }
            else
            {
                double loopMs = clip.loop ? (knightAnimMs % total) : Math.Min(knightAnimMs, total - 1.0);
                int idx = ResolveFrameIndex(clip, loopMs);
                if (idx != KnightFrameIndex)
                {
                    KnightFrameIndex = idx;
                    ApplySprite(KnightData, KnightClips[KnightClipName], KnightFrameIndex, KnightSprites, KnightRenderer);
                }
                if (IsAttacking && clip.frames[KnightFrameIndex].hasHitbox && lastHitSwingFrame != KnightFrameIndex)
                {
                    lastHitSwingFrame = KnightFrameIndex;
                    if (CheckKnightHitboxHitsHalberdier(clip.frames[KnightFrameIndex].hitbox))
                    {
                        hitsLanded++;
                        ApplyDamageToHalberdier(1);
                    }
                }
            }
        }

        // Advance halberdier clip
        if (HalberdierClips.TryGetValue(HalberdierClipName, out var eClip) && eClip.frames.Count > 0)
        {
            halberdierAnimMs += dtMs;
            double eTotal = eClip.TotalDurationMs;
            if (!eClip.loop && halberdierAnimMs >= eTotal)
            {
                if (HalberdierClipName == "hurt-right")
                {
                    SetHalberdierClip(EnemyHp > 0 ? "idle-right" : "death-right", true);
                }
                else
                {
                    HalberdierFrameIndex = eClip.frames.Count - 1;
                }
            }
            else
            {
                double eLoop = eClip.loop ? (halberdierAnimMs % eTotal) : Math.Min(halberdierAnimMs, eTotal - 1.0);
                int eIdx = ResolveFrameIndex(eClip, eLoop);
                if (eIdx != HalberdierFrameIndex)
                {
                    HalberdierFrameIndex = eIdx;
                    ApplySprite(HalberdierData, eClip, HalberdierFrameIndex, HalberdierSprites, HalberdierRenderer);
                }
            }
        }

        UpdateParallax(Mathf.Clamp(KnightPos.x + 2.5f, 10f, mapPxW / (float)Manifest.ppu - 10f));
        return hitsLanded;
    }

    public void SetKnightClip(string clipName, bool reset)
    {
        if (!KnightClips.ContainsKey(clipName)) return;
        if (KnightClipName != clipName || reset)
        {
            KnightClipName = clipName;
            knightAnimMs = 0;
            KnightFrameIndex = 0;
            ApplySprite(KnightData, KnightClips[clipName], 0, KnightSprites, KnightRenderer);
        }
    }

    public void SetHalberdierClip(string clipName, bool reset)
    {
        if (!HalberdierClips.ContainsKey(clipName)) return;
        if (HalberdierClipName != clipName || reset)
        {
            HalberdierClipName = clipName;
            halberdierAnimMs = 0;
            HalberdierFrameIndex = 0;
            ApplySprite(HalberdierData, HalberdierClips[clipName], 0, HalberdierSprites, HalberdierRenderer);
        }
    }

    void ApplyDamageToHalberdier(int dmg)
    {
        EnemyHitsTaken++;
        EnemyHp = Math.Max(0, EnemyHp - dmg);
        SetHalberdierClip(EnemyHp <= 0 ? "death-right" : "hurt-right", true);
    }

    bool CheckKnightHitboxHitsHalberdier(RectInt hitboxPx)
    {
        float sign = KnightFacingRight ? 1f : -1f;
        float relCenterX = (hitboxPx.x + hitboxPx.width * 0.5f - KnightData.pivotPx.x) * sign / Manifest.ppu;
        float relCenterY = (KnightData.pivotPx.y - (hitboxPx.y + hitboxPx.height * 0.5f)) / Manifest.ppu;
        Rect attackRect = new Rect(
            KnightPos.x + relCenterX - hitboxPx.width / (2f * Manifest.ppu),
            KnightPos.y + relCenterY - hitboxPx.height / (2f * Manifest.ppu),
            hitboxPx.width / (float)Manifest.ppu,
            hitboxPx.height / (float)Manifest.ppu);
        Rect enemyHurt = new Rect(HalberdierPos.x - 0.65f, HalberdierPos.y, 1.3f, 2.25f);
        return attackRect.Overlaps(enemyHurt);
    }

    static int ResolveFrameIndex(LumaClipData clip, double elapsedMs)
    {
        double acc = 0;
        for (int i = 0; i < clip.frames.Count; i++)
        {
            acc += clip.frames[i].durationMs;
            if (elapsedMs < acc) return i;
        }
        return clip.frames.Count - 1;
    }

    static void ApplySprite(LumaCharacterData data, LumaClipData clip, int frameIdx, Dictionary<string, Sprite> sprites, SpriteRenderer sr)
    {
        int i = Mathf.Clamp(frameIdx, 0, clip.frames.Count - 1);
        if (sprites.TryGetValue(clip.frames[i].name, out Sprite sp)) sr.sprite = sp;
    }

    public bool CaptureScreenshot(string outputPath, int width = 960, int height = 540)
    {
        if (string.IsNullOrEmpty(outputPath) || SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null)
            return false;

        var camGo = ChildObj("CaptureCamera");
        var cam = camGo.AddComponent<Camera>();
        cam.orthographic = true;
        cam.orthographicSize = 5.625f;
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color32(19, 25, 42, 255);
        cam.cullingMask = ~0;
        cam.allowHDR = false;
        cam.allowMSAA = false;
        cam.transform.position = new Vector3(CameraX, 6.25f, -10f);

        var rt = new RenderTexture(width, height, 24, RenderTextureFormat.ARGB32);
        rt.filterMode = FilterMode.Point;
        cam.targetTexture = rt;
        var prevActive = RenderTexture.active;
        var tex = new Texture2D(width, height, TextureFormat.RGBA32, false);
        try
        {
            cam.Render();
            RenderTexture.active = rt;
            tex.ReadPixels(new Rect(0, 0, width, height), 0, 0);
            tex.Apply();
            byte[] png = ImageConversion.EncodeToPNG(tex);
            LumaSpritePackage.WriteIfChanged(outputPath, png);
            return true;
        }
        finally
        {
            RenderTexture.active = prevActive;
            cam.targetTexture = null;
            UnityEngine.Object.DestroyImmediate(tex);
            UnityEngine.Object.DestroyImmediate(rt);
            UnityEngine.Object.DestroyImmediate(camGo);
        }
    }

    public void Deactivate()
    {
        if (Root != null) Root.SetActive(false);
    }

    public void Release()
    {
        if (Root != null)
        {
            if (Application.isPlaying) UnityEngine.Object.Destroy(Root);
            else UnityEngine.Object.DestroyImmediate(Root);
        }
        foreach (var asset in Transient)
        {
            if (asset != null) UnityEngine.Object.DestroyImmediate(asset);
        }
        Transient.Clear();
    }
}
