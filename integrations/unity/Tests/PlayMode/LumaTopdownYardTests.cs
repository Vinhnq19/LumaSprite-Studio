#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.TestTools;

/// <summary>Walks the character through the yard of scripts/topdown8-yard.ts. Positions are map pixels, y up: the north wall
/// starts at 160, the pond covers x 224-288 and y 48-96, the chest blocks x 84-108 and y 80-88, the tree stands at (48, 80).</summary>
[Category("LumaTopdown")]
public sealed class LumaTopdownYardTests
{
    GameObject yard;
    LumaTopdownActor actor;

    static GameObject Prefab(string part) => AssetDatabase.FindAssets("t:Prefab", new[] { "Assets" }).Select(AssetDatabase.GUIDToAssetPath)
        .Where(p => p.Contains(part)).Select(AssetDatabase.LoadAssetAtPath<GameObject>).FirstOrDefault();

    [UnitySetUp]
    public IEnumerator Open()
    {
        var map = Prefab("/Maps/yard-map.prefab");
        if (map == null) Assert.Ignore("Import the package of scripts/topdown8-yard.ts, see run-topdown.ps1.");
        yard = UnityEngine.Object.Instantiate(map);
        actor = UnityEngine.Object.Instantiate(Prefab("/TopdownPrefabs/")).GetComponent<LumaTopdownActor>();
        actor.ManualStep = true;
        yield return null;
    }

    [UnityTearDown]
    public IEnumerator Close()
    {
        if (actor) UnityEngine.Object.DestroyImmediate(actor.gameObject);
        if (yard) UnityEngine.Object.DestroyImmediate(yard);
        yield return null;
    }

    Vector2 At => (Vector2)actor.transform.position * actor.ppu;
    Transform Prop(string name) => yard.GetComponentsInChildren<Transform>().Single(t => t.name == name);

    void Walk(float x, float y, Vector2 move, float seconds, float step = 1 / 60f)
    {
        actor.Teleport(new Vector2(x, y) / actor.ppu);
        actor.Move = move;
        for (float t = 0; t < seconds; t += step) actor.Advance(step);
    }

    static void Near(float wanted, float real, string what) => Assert.AreEqual(wanted, real, 1.5f, what);

    [UnityTest]
    public IEnumerator WallStopsAndSlides()
    {
        Walk(150, 120, Vector2.up, 5);
        Near(155, At.y, "feet end under the wall");
        Near(150, At.x, "no drift");
        Assert.IsTrue(actor.Blocked);
        float y = At.y;

        Walk(100, y, new Vector2(1, 1), 2);
        Assert.AreEqual(100 + 2 * actor.pixelsPerSecond * Mathf.Sqrt(0.5f), At.x, 2f, "slides along the wall at its own sideways speed");
        Near(y, At.y, "stays under the wall");

        Walk(100, y, Vector2.down, 1);
        Assert.Less(At.y, y - 10, "walks away from the wall");
        Assert.IsFalse(actor.Blocked);
        yield return null;
    }

    [UnityTest]
    public IEnumerator PondStopsEvenAHugeStep()
    {
        Walk(196, 72, Vector2.right, 3);
        Near(216, At.x, "stops at the shore");
        Walk(196, 72, Vector2.right, 10, 10);
        Near(216, At.x, "one step of ten seconds does not jump over");
        yield return null;
    }

    [UnityTest]
    public IEnumerator PropBlocksFromBothSidesAndLiesInOrder()
    {
        var chest = Prop("treasure-chest-1");
        Walk(96, 50, Vector2.up, 3);
        Near(75, At.y, "stops below the chest");
        Assert.Less(actor.transform.position.z, chest.position.z, "in front of the chest");
        Walk(96, 115, Vector2.down, 3);
        Near(89, At.y, "stops behind the chest");
        Assert.Greater(actor.transform.position.z, chest.position.z, "behind the chest");
        Assert.AreEqual(actor.body.sortingOrder, chest.GetComponent<SpriteRenderer>().sortingOrder, "one order, so depth decides");
        yield return null;
    }

    [UnityTest]
    public IEnumerator RoundsTheEndOfAProp()
    {
        // Seven of the sixteen pixels of the feet overlap the chest: the round end of the feet slips past it.
        Walk(115, 60, Vector2.up, 4);
        Assert.Greater(At.y, 95, "slips past the corner");
        yield return null;
    }

    [UnityTest]
    public IEnumerator CharactersStopEachOther()
    {
        var other = UnityEngine.Object.Instantiate(Prefab("/TopdownPrefabs/"), yard.transform).GetComponent<LumaTopdownActor>();
        other.ManualStep = true;
        other.Teleport(new Vector2(190, 120) / other.ppu);
        Walk(150, 120, Vector2.right, 3);
        Near(174, At.x, "sixteen pixels of feet apart");
        yield return null;
    }

    [UnityTest]
    public IEnumerator StepsOutOfAProp()
    {
        var box = Prop("treasure-chest-1").GetComponent<Collider2D>();
        foreach (var way in new[] { Vector2.up, Vector2.down, Vector2.left, Vector2.right })
        {
            Walk(98, 83, way, 2);
            Physics2D.SyncTransforms();
            var gap = actor.GetComponent<Collider2D>().Distance(box);
            Assert.Greater(gap.distance, -0.5f / actor.ppu, way + " leaves the chest");
        }
        yield return null;
    }

    [UnityTest]
    public IEnumerator DrawsTheYard()
    {
        string file = Environment.GetEnvironmentVariable("LUMA_TOPDOWN_SHOT");
        if (string.IsNullOrEmpty(file)) Assert.Ignore("Set LUMA_TOPDOWN_SHOT to write the picture.");
        // One behind the tree, one behind the chest, one in front of the barrel, one at the wall, one at the pond.
        foreach (var (x, y, d) in new[] { (60f, 96f, Vector2.left), (96f, 89f, Vector2.down), (144f, 72f, Vector2.up), (190f, 140f, Vector2.up), (214f, 72f, Vector2.right) })
        {
            var one = UnityEngine.Object.Instantiate(Prefab("/TopdownPrefabs/")).GetComponent<LumaTopdownActor>();
            one.transform.SetParent(yard.transform);
            one.ManualStep = true;
            one.Teleport(new Vector2(x, y) / one.ppu);
            one.Move = d;
            for (int i = 0; i < 30; i++) one.Advance(1 / 60f);
        }
        UnityEngine.Object.DestroyImmediate(actor.gameObject);
        const int W = 960, H = 672;
        var camera = new GameObject("Camera").AddComponent<Camera>();
        camera.transform.SetParent(yard.transform);
        camera.orthographic = true;
        camera.orthographicSize = 3.5f;
        camera.transform.position = new Vector3(5, 3.5f, -10);
        var target = new RenderTexture(W, H, 24);
        camera.targetTexture = target;
        yield return null;
        camera.Render();
        RenderTexture.active = target;
        var shot = new Texture2D(W, H, TextureFormat.RGBA32, false);
        shot.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        RenderTexture.active = null;
        File.WriteAllBytes(Path.ChangeExtension(file, null) + "-yard.png", shot.EncodeToPNG());
        Assert.Greater(shot.GetPixels32().Distinct().Count(), 20);
    }
}
#endif
