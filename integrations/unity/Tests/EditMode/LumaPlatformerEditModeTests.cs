using System.Linq;
using NUnit.Framework;
using UnityEditor;
using UnityEngine;

public sealed class LumaPlatformerEditModeTests
{
    const string Root = "Assets/Resources/LumaPlatformer";

    [Test]
    public void PlatformerPackageImportsBothCharactersAnimationEventsAndParallax()
    {
        var manifestAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(Root + "/unity-package.json");
        Assert.IsNotNull(manifestAsset, "Missing imported Platformer unity-package.json");
        var manifest = LumaSpritePackage.ParsePackageManifest(manifestAsset.text);
        Assert.AreEqual(16, manifest.ppu);
        Assert.AreEqual(16, manifest.tileSize);
        Assert.AreEqual(2, manifest.characters.Count);

        var knight = manifest.characters[0];
        Assert.AreEqual("sallet_knight", knight.id);
        Assert.AreEqual(8, knight.clips.Count);
        Assert.AreEqual(new Vector2Int(32, 54), knight.pivotPx);

        var halberdier = manifest.characters[1];
        Assert.AreEqual("crypt_halberdier", halberdier.id);
        Assert.AreEqual(5, halberdier.clips.Count);
        Assert.AreEqual(new Vector2Int(32, 54), halberdier.pivotPx);

        foreach (string clipName in new[] { "idle-right", "run-right", "attack-right", "jump-right", "fall-right", "dash-right", "hurt-right", "death-right" })
        {
            var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>($"{Root}/Clips/sallet_knight_{clipName}.anim");
            Assert.IsNotNull(clip, $"Missing clip sallet_knight_{clipName}.anim");
            if (clipName == "attack-right")
            {
                var events = AnimationUtility.GetAnimationEvents(clip);
                Assert.IsTrue(events.Any(e => e.stringParameter == "attack_hit"), "Sallet Knight attack clip must emit attack_hit event");
            }
        }

        foreach (string clipName in new[] { "idle-right", "run-right", "attack-right", "hurt-right", "death-right" })
        {
            var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>($"{Root}/Clips/crypt_halberdier_{clipName}.anim");
            Assert.IsNotNull(clip, $"Missing clip crypt_halberdier_{clipName}.anim");
        }

        foreach (string layer in new[] { "sky", "far", "mid", "near" })
        {
            var tex = AssetDatabase.LoadAssetAtPath<Texture2D>($"{Root}/tilesets/platformer_parallax/{layer}.png");
            Assert.IsNotNull(tex, $"Missing parallax texture {layer}.png");
            Assert.AreEqual(FilterMode.Point, tex.filterMode);
            Assert.AreEqual(TextureWrapMode.Repeat, tex.wrapMode);
        }

        var tilesTex = AssetDatabase.LoadAssetAtPath<Texture2D>(Root + "/tilesets/platformer_tiles/image.png");
        Assert.IsNotNull(tilesTex, "Missing platformer tileset texture");
        Assert.AreEqual(FilterMode.Point, tilesTex.filterMode);

        Assert.IsNotNull(AssetDatabase.LoadAssetAtPath<SceneAsset>("Assets/LumaPlatformer.unity"), "Missing saved LumaPlatformer scene");
        Assert.IsTrue(LumaSpritePackage.IsUrp2DRendererActive(), "URP 2D Renderer must be active");
    }
}
