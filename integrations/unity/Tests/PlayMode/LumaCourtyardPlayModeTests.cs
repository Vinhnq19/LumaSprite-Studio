using System.Collections;
using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using UnityEngine.Tilemaps;

public sealed class LumaCourtyardPlayModeTests
{
    [UnityTest]
    public IEnumerator CourtyardTilemapCollisionWaterAnimationAndTileAttributesWork()
    {
        var world = new LumaCourtyardWorld();
        try
        {
            yield return new WaitForFixedUpdate();

            Assert.GreaterOrEqual(world.LayerTilemaps.Count, 4);
            // Floor layers sort behind wall layer.
            int grassOrder = world.LayerTilemaps[0].GetComponent<TilemapRenderer>().sortingOrder;
            int wallOrder = world.LayerTilemaps[world.LayerTilemaps.Count - 1].GetComponent<TilemapRenderer>().sortingOrder;
            Assert.Less(grassOrder, wallOrder);

            // Solid cliff wall blocks movement via TilemapCollider2D.
            Assert.IsNotNull(world.LayerTilemaps[world.LayerTilemaps.Count - 1].GetComponent<TilemapCollider2D>());
            world.PlaceKnight(new Vector2Int(24, 136));
            bool stepIntoWall = false;
            for (int i = 0; i < 20; i++) stepIntoWall |= world.MoveKnight(new Vector2Int(-1, 0));
            Assert.Greater(world.KnightPx.x, 12, "Knight must be stopped by cliff TilemapCollider2D before reaching x<=12");

            // Animated water-foam swaps tile sprites over Tick().
            Assert.AreEqual(1, world.AnimatedTilemaps.Count);
            var waterAnim = world.AnimatedTilemaps[0];
            var cell0 = waterAnim.Positions[0];
            var beforeSprite = waterAnim.Tilemap.GetSprite(cell0);
            world.Tick((waterAnim.FrameDurationMs + 50) / 1000f);
            var afterSprite = waterAnim.Tilemap.GetSprite(cell0);
            Assert.AreNotSame(beforeSprite, afterSprite, "water-foam animated tile must advance sprite frame");

            // Tile attributes preserved from Courtyard export.
            Assert.IsTrue(world.TryGetTileAttributes("Courtyard Stone", new Vector2Int(10, 8), out var attrs));
            Assert.AreEqual("stone", attrs["surface"]);
        }
        finally { world.Deactivate(); world.Release(); }
        yield return SceneManager.UnloadSceneAsync(world.Scene);
    }

    [UnityTest]
    public IEnumerator RoundTreeSplitsTrunkColliderAndDynamicCanopyYSorting()
    {
        var world = new LumaCourtyardWorld();
        try
        {
            yield return new WaitForFixedUpdate();

            var tree = world.Props.First(p => p.Spec.id == "round-tree");
            Assert.IsNotNull(tree.MainRenderer);
            Assert.IsNotNull(tree.CanopyRenderer);
            Assert.IsNotNull(tree.Collider);

            // Walk north behind canopy (tree pivot sits at y=160).
            world.PlaceKnight(new Vector2Int(96, 136));
            Assert.Less(world.KnightRenderer.sortingOrder, tree.CanopyRenderer.sortingOrder,
                "Knight north of tree should render behind canopy");

            // Walk south in front of canopy.
            world.PlaceKnight(new Vector2Int(96, 180));
            Assert.Greater(world.KnightRenderer.sortingOrder, tree.CanopyRenderer.sortingOrder,
                "Knight south of tree should render in front of canopy");

            // Trunk collider blocks Knight walking directly into (96, 155).
            Assert.IsTrue(world.IsBlockedAt(new Vector2Int(96, 156)));
        }
        finally { world.Deactivate(); world.Release(); }
        yield return SceneManager.UnloadSceneAsync(world.Scene);
    }

    [UnityTest]
    public IEnumerator KnightRunsFourDirectionsAndSlashHitboxBreaksBarrelAndCrate()
    {
        var world = new LumaCourtyardWorld();
        try
        {
            yield return new WaitForFixedUpdate();

            // Verify 4-direction run cycles select corresponding clips & advance frames.
            foreach (var dir in new[] {
                (delta: new Vector2Int(2, 0), expect: "walk-right"),
                (delta: new Vector2Int(-2, 0), expect: "walk-left"),
                (delta: new Vector2Int(0, -2), expect: "walk-up"),
                (delta: new Vector2Int(0, 2), expect: "walk-down"),
            })
            {
                world.PlaceKnight(world.Manifest.spawnPx);
                world.MoveKnight(dir.delta);
                Assert.AreEqual(dir.expect, world.ActiveClipName);
            }

            var eventsFired = new List<string>();
            world.OnAnimationEvent += ev => eventsFired.Add(ev);

            // Walk right from spawn (160, 136) toward barrel at (192, 136) until stopped by collider, then Slash!
            world.PlaceKnight(new Vector2Int(160, 136));
            for (int i = 0; i < 20; i++) world.MoveKnight(new Vector2Int(1, 0));
            Assert.Less(world.KnightPx.x, 192, "Intact barrel collider must block Knight");

            var barrel = world.Props.First(p => p.Spec.id == "wooden-barrel");
            Assert.IsFalse(barrel.IsBroken);
            var intactSprite = barrel.MainRenderer.sprite;

            Assert.IsTrue(world.TriggerSlash("right"));
            int totalBroken = 0;
            for (int t = 0; t < 12; t++) totalBroken += world.Tick(0.06f);

            Assert.AreEqual(1, totalBroken, "Slash hitbox must break wooden barrel");
            Assert.IsTrue(barrel.IsBroken);
            Assert.IsFalse(barrel.Collider.enabled);
            Assert.AreNotSame(intactSprite, barrel.MainRenderer.sprite);
            Assert.IsTrue(eventsFired.Contains("windup"));
            Assert.IsTrue(eventsFired.Contains("hit_start"));

            // Knight can now walk right through the cleared barrel tile!
            Assert.IsTrue(world.MoveKnight(new Vector2Int(8, 0)));

            // Now turn left and break wooden-crate at (128, 136).
            world.PlaceKnight(new Vector2Int(152, 136));
            var crate = world.Props.First(p => p.Spec.id == "wooden-crate");
            Assert.IsFalse(crate.IsBroken);
            Assert.IsTrue(world.TriggerSlash("left"));
            int crateBroken = world.Tick(1.5f); // Large single tick spanning full slash duration must flush hitboxes & events.
            Assert.AreEqual(1, crateBroken);
            Assert.IsTrue(crate.IsBroken);
            Assert.IsFalse(world.IsSlashing);
            Assert.IsTrue(eventsFired.Contains("hit_end"));
            Assert.IsTrue(eventsFired.Contains("recover"));
        }
        finally { world.Deactivate(); world.Release(); }
        yield return SceneManager.UnloadSceneAsync(world.Scene);
    }

    [UnityTest]
    public IEnumerator BrazierTorchPointLight2DAndFactionTintWork()
    {
        var world = new LumaCourtyardWorld();
        try
        {
            yield return new WaitForFixedUpdate();

            Assert.IsTrue(LumaSpritePackage.IsUrp2DRendererActive(), "Active URP 2D Renderer pipeline asset must be assigned");
            Assert.AreEqual(LumaSpritePackage.UrpLitShader, world.ResolvedShaderName);
            Assert.AreEqual(LumaSpritePackage.UrpLitShader, world.SharedMaterial.shader.name);
            Assert.GreaterOrEqual(world.Lights.Count, 4);
            foreach (var lightAnchor in world.Lights)
            {
                Assert.Greater(lightAnchor.Intensity, 0f);
                Assert.Greater(lightAnchor.Radius, 0f);
                Assert.IsTrue(lightAnchor.HasUrpLight2D, "URP Light2D must be attached to glowing brazier/torch");
            }

            // Apply faction tint: switches to normalized sheet_tint sprites + sets SpriteRenderer.color.
            var origSprite = world.KnightRenderer.sprite;
            var factionColor = new Color(0.25f, 0.55f, 0.95f, 1f);
            world.ApplyFactionTint(factionColor);
            Assert.IsTrue(world.IsUsingTintBase);
            Assert.AreEqual(factionColor, world.KnightRenderer.color);
            Assert.AreNotSame(origSprite, world.KnightRenderer.sprite);

            // Real baked structures present in scene.
            Assert.IsTrue(world.Structures.ContainsKey("bridge_main"));
            Assert.IsTrue(world.Structures.ContainsKey("gate_north"));
        }
        finally { world.Deactivate(); world.Release(); }
        yield return SceneManager.UnloadSceneAsync(world.Scene);
    }

    [UnityTest]
    public IEnumerator PlayableSceneLaunchesBehaviourAndHandlesKeyboardStepAndSlash()
    {
        yield return SceneManager.LoadSceneAsync("LumaCourtyard", LoadSceneMode.Single);
        yield return null;
        yield return new WaitForFixedUpdate();

        var cam = Camera.main;
        Assert.IsNotNull(cam, "Playable LumaCourtyard scene must include orthographic MainCamera");
        Assert.IsTrue(cam.orthographic);

        var host = UnityEngine.Object.FindFirstObjectByType<LumaCourtyardBehaviour>();
        Assert.IsNotNull(host);
        Assert.IsNotNull(host.World);
        var barrel = host.World.Props.First(p => p.Spec.id == "wooden-barrel");
        Assert.IsFalse(barrel.IsBroken);

        for (int i = 0; i < 6; i++) host.StepInput(1, 0, false, 0.05f);
        host.StepInput(0, 0, true, 0.01f);
        int broken = 0;
        for (int i = 0; i < 12; i++) broken += host.StepInput(0, 0, false, 0.06f);

        Assert.GreaterOrEqual(broken, 1, "Playable scene LumaCourtyardBehaviour must walk & slash break barrel");
        Assert.IsTrue(barrel.IsBroken);
    }

    [UnityTest]
    public IEnumerator PlayableSceneAdditiveLoadUnloadAndReloadLeavesNoOrphanSceneOrColliders()
    {
        var anchor = SceneManager.CreateScene("AdditiveAnchor-" + (++E8World.sceneSeq));
        SceneManager.SetActiveScene(anchor);
        int sceneCountBefore = SceneManager.sceneCount;

        yield return SceneManager.LoadSceneAsync("LumaCourtyard", LoadSceneMode.Additive);
        yield return null;
        yield return new WaitForFixedUpdate();

        Assert.AreEqual(sceneCountBefore + 1, SceneManager.sceneCount);
        var host1 = UnityEngine.Object.FindFirstObjectByType<LumaCourtyardBehaviour>();
        Assert.IsNotNull(host1);
        Assert.IsNotNull(host1.World);
        Assert.AreEqual(host1.gameObject.scene, host1.World.Scene);

        yield return SceneManager.UnloadSceneAsync(host1.gameObject.scene);
        yield return null;
        yield return new WaitForFixedUpdate();

        Assert.AreEqual(sceneCountBefore, SceneManager.sceneCount);
        Assert.IsNull(UnityEngine.Object.FindFirstObjectByType<LumaCourtyardBehaviour>());
        Assert.IsNull(GameObject.Find("LumaCourtyard"));
        Assert.AreEqual(0, Physics2D.OverlapBoxAll(Vector2.zero, new Vector2(100f, 100f), 0f).Length);

        yield return SceneManager.LoadSceneAsync("LumaCourtyard", LoadSceneMode.Additive);
        yield return null;
        yield return new WaitForFixedUpdate();

        var host2 = UnityEngine.Object.FindFirstObjectByType<LumaCourtyardBehaviour>();
        Assert.IsNotNull(host2);
        Assert.AreEqual(host2.gameObject.scene, host2.World.Scene);
        for (int i = 0; i < 6; i++) host2.StepInput(1, 0, false, 0.05f);
        host2.StepInput(0, 0, true, 0.01f);
        int broken = 0;
        for (int i = 0; i < 12; i++) broken += host2.StepInput(0, 0, false, 0.06f);
        Assert.GreaterOrEqual(broken, 1, "Reloaded additive courtyard scene must break barrel");

        yield return SceneManager.UnloadSceneAsync(host2.gameObject.scene);
        yield return null;
        Assert.AreEqual(sceneCountBefore, SceneManager.sceneCount);

        if (anchor.IsValid() && SceneManager.sceneCount > 1)
        {
            yield return SceneManager.UnloadSceneAsync(anchor);
        }
    }
}
