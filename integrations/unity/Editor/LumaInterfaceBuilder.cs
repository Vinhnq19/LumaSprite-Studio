using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;

/// <summary>Fonts and items of a Studio package as assets (T16F). They keep their path, so their GUID survives a new version.</summary>
public static class LumaInterfaceBuilder
{
    public static Dictionary<string, LumaItem> Build(LumaPackageManifestData manifest, string root)
    {
        LumaCanvas.Forget(); // the sheets may have new pixels
        Dictionary<string, Sprite> Sprites(string sheet) =>
            AssetDatabase.LoadAllAssetsAtPath(root + "/" + sheet).OfType<Sprite>().ToDictionary(s => s.name, StringComparer.Ordinal);
        foreach (var p in manifest.props.Where(p => p.font != null))
        {
            var sprites = Sprites(p.sheet);
            Save<LumaFont>(root, "Fonts", p.id, font => font.Fill(p.font.lineHeight, p.font.baseline,
                p.font.glyphs.Select(g => new LumaFont.Glyph { character = g.character, sprite = sprites[g.frame], advance = g.advance }).ToArray()));
        }
        var items = new Dictionary<string, LumaItem>(StringComparer.Ordinal);
        foreach (var p in manifest.props.Where(p => p.icon != ""))
        {
            var icon = manifest.props.Find(i => i.id == p.icon);
            items[p.id] = Save<LumaItem>(root, "Items", p.id, item =>
            {
                item.id = p.id;
                item.displayName = p.name;
                item.sprite = Sprites(p.sheet)[p.frames[0].name];
                item.night = manifest.night && !p.unlit ? Sprites(LumaPackageManifestData.NightPath(p.sheet))[p.frames[0].name] : null;
                item.icon = Sprites(icon.sheet)[icon.frames[0].name];
            });
        }
        return items;
    }

    internal static T Save<T>(string root, string folder, string id, Action<T> fill) where T : ScriptableObject
    {
        if (!AssetDatabase.IsValidFolder(root + "/" + folder)) AssetDatabase.CreateFolder(root, folder);
        string path = root + "/" + folder + "/" + id + ".asset";
        var asset = AssetDatabase.LoadAssetAtPath<T>(path);
        bool isNew = asset == null;
        if (isNew) asset = ScriptableObject.CreateInstance<T>();
        string before = isNew ? "" : EditorJsonUtility.ToJson(asset);
        fill(asset);
        asset.name = id;
        if (isNew) AssetDatabase.CreateAsset(asset, path);
        else if (EditorJsonUtility.ToJson(asset) != before) EditorUtility.SetDirty(asset);
        return asset;
    }
}
