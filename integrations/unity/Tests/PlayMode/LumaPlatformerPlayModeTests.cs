using System;
using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

public sealed class LumaPlatformerPlayModeTests
{
    [UnityTest]
    public IEnumerator PlatformerMovementJumpParallaxCombatAndScreenshotsWork()
    {
        var world = new LumaPlatformerWorld("LumaPlatformer");
        try
        {
            yield return new WaitForFixedUpdate();

            string shotDir = Environment.GetEnvironmentVariable("LUMA_PLATFORMER_SCREENSHOT_DIR");

            // 1. Verify Grounded Idle & Parallax baseline, capture idle URP 2D screenshot
            Assert.IsTrue(world.IsGrounded);
            Assert.AreEqual("idle-right", world.KnightClipName);
            float farStartX = world.ParallaxLayers[1].Root.transform.position.x;

            if (!string.IsNullOrEmpty(shotDir))
            {
                world.CaptureScreenshot(Path.Combine(shotDir, "m6-unity-platformer-idle.png"));
            }

            // 2. Verify Jump + Landing onto solid Ground
            Assert.IsTrue(world.Jump());
            Assert.AreEqual("jump-right", world.KnightClipName);
            for (int i = 0; i < 45; i++) world.Tick(0.02f);
            Assert.IsTrue(world.IsGrounded, "Sallet Knight must land cleanly back onto solid Ground tilemap");

            // 3. Move right toward Halberdier & verify parallax tracking + Run clip
            float startX = world.KnightPos.x;
            for (int i = 0; i < 30; i++)
            {
                world.MoveHorizontal(1f, 0.02f);
                world.Tick(0.02f);
            }
            Assert.Greater(world.KnightPos.x, startX + 2.5f);
            Assert.AreNotEqual(farStartX, world.ParallaxLayers[1].Root.transform.position.x, "Parallax layer must track camera motion");

            // 4. Close into melee range and execute Attack hitbox vs Crypt Halberdier
            world.PlaceKnightPx(234, 144);
            world.Tick(0.02f);

            int startHp = world.EnemyHp;
            bool capturedCombat = false;
            for (int swing = 0; swing < startHp && world.EnemyHp > 0; swing++)
            {
                Assert.IsTrue(world.TriggerAttack());
                Assert.AreEqual("attack-right", world.KnightClipName);
                for (int step = 0; step < 80; step++)
                {
                    world.Tick(0.03f);
                    if (!capturedCombat && world.KnightFrameIndex == 5 && !string.IsNullOrEmpty(shotDir))
                    {
                        capturedCombat = true;
                        world.CaptureScreenshot(Path.Combine(shotDir, "m6-unity-platformer-combat.png"));
                    }
                    if (!world.IsAttacking) break;
                }
                world.Tick(0.03f);
            }

            Assert.AreEqual(0, world.EnemyHp, "Sallet Knight attack hitboxes must deplete Crypt Halberdier HP to 0");
            Assert.AreEqual("death-right", world.HalberdierClipName, "Depleted Halberdier must enter death-right clip");

            if (!capturedCombat && !string.IsNullOrEmpty(shotDir))
            {
                world.CaptureScreenshot(Path.Combine(shotDir, "m6-unity-platformer-combat.png"));
            }
        }
        finally
        {
            world.Deactivate();
            world.Release();
        }
        yield return SceneManager.UnloadSceneAsync(world.Scene);
    }
}
