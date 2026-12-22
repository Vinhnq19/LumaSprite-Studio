using System;
using UnityEngine;

/// <summary>The yard of scripts/topdown8-yard.ts as a small game, to feel speed and collision by hand (T26).
/// The world is drawn at its own size and enlarged by whole numbers, so every sprite pixel stays square.</summary>
public sealed class TopdownYard : MonoBehaviour
{
    public GameObject map, hero;
    public Vector2Int size = new Vector2Int(320, 224), start = new Vector2Int(120, 48);

    LumaTopdownActor actor;
    RenderTexture view;
    GUIStyle text;
    bool trace;
    string traced;

    void Start()
    {
        trace = Array.IndexOf(Environment.GetCommandLineArgs(), "-luma-trace") >= 0;
        Instantiate(map);
        actor = Instantiate(hero).GetComponent<LumaTopdownActor>();
        float ppu = actor.ppu, w = size.x / ppu, h = size.y / ppu;
        // The map has no wall on three sides: keep the character on the picture.
        Wall(-0.5f, h / 2, 1, h + 2);
        Wall(w + 0.5f, h / 2, 1, h + 2);
        Wall(w / 2, -0.5f, w + 2, 1);
        actor.Hit += Strike;
        Restart();

        view = new RenderTexture(size.x, size.y, 24) { filterMode = FilterMode.Point };
        var world = Eye("World", ~0);
        world.orthographicSize = h / 2;
        world.transform.position = new Vector3(w / 2, h / 2, -10);
        world.targetTexture = view;
        Eye("Screen", 0); // clears the window behind the picture
    }

    static Camera Eye(string name, int layers)
    {
        var eye = new GameObject(name).AddComponent<Camera>();
        eye.orthographic = true;
        eye.clearFlags = CameraClearFlags.SolidColor;
        eye.backgroundColor = new Color32(0x1d, 0x23, 0x26, 0xff);
        eye.cullingMask = layers;
        return eye;
    }

    void Wall(float x, float y, float w, float h)
    {
        var box = new GameObject("Edge").AddComponent<BoxCollider2D>();
        box.transform.position = new Vector3(x, y, 0);
        box.size = new Vector2(w, h);
    }

    /// <summary>A barrel in front of the sword breaks.</summary>
    void Strike()
    {
        foreach (var other in Physics2D.OverlapCircleAll(actor.Ahead(16), 14f / actor.ppu))
            if (other.TryGetComponent<LumaStateProp>(out var prop) && prop.Current == "intact") prop.SetState("broken");
        if (trace) Debug.Log("YARD hit " + string.Join(",", Array.ConvertAll(FindObjectsByType<LumaStateProp>(FindObjectsSortMode.None), p => p.assetId + "=" + p.Current)));
    }

    void Restart() => actor.Teleport((Vector2)start / actor.ppu);

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.R)) Restart();
        if (Input.GetKeyDown(KeyCode.Escape)) Application.Quit();
        if (trace) Trace();
    }

    /// <summary>For the key check: one line in the player log whenever something but the position changes.</summary>
    void Trace()
    {
        string now = $"{actor.Current.name} blocked={actor.Blocked}";
        if (now == traced) return;
        traced = now;
        var at = actor.transform.position * actor.ppu;
        Debug.Log(FormattableString.Invariant($"YARD {Time.time:F2}s x={at.x:F0} y={at.y:F0} {now}"));
    }

    void OnGUI()
    {
        const int Bar = 44;
        int zoom = Mathf.Max(1, Mathf.Min(Screen.width / size.x, (Screen.height - Bar) / size.y));
        var picture = new Rect((Screen.width - size.x * zoom) / 2, Mathf.Max(0, (Screen.height - Bar - size.y * zoom) / 2), size.x * zoom, size.y * zoom);
        GUI.DrawTexture(picture, view, ScaleMode.StretchToFill, false);
        text ??= new GUIStyle(GUI.skin.label) { fontSize = 15, alignment = TextAnchor.MiddleCenter };
        GUI.Label(new Rect(0, Screen.height - Bar, Screen.width, Bar),
            "WASD hoặc phím mũi tên: đi    Shift: chạy    J: chém    R: về chỗ cũ    Esc: thoát", text);
    }
}
