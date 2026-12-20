using System;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor;

public static class LumaPropBuilder
{
    /// <summary>Things with the same sorting order lie as in Studio: what was placed later is a little nearer to the camera.</summary>
    internal static float Depth(LumaPackageManifestData manifest, LumaInstanceData i) => -0.001f * manifest.instances.IndexOf(i);

    public static void Build(LumaPackageManifestData manifest, LumaMapData map, string root)
    {
        if (manifest.props.Count == 0) return;
        string folder = root + "/PropPrefabs";
        if (!AssetDatabase.IsValidFolder(folder)) AssetDatabase.CreateFolder(root,"PropPrefabs");
        var prefabs = new Dictionary<string,GameObject>();
        float ppu = manifest.ppu;
        var items = LumaInterfaceBuilder.Build(manifest, root);
        foreach (var p in manifest.props)
        {
            LumaSpritePackage.ValidateSafeIdentifier(p.id,"prop.id");
            var sprites = AssetDatabase.LoadAllAssetsAtPath(root + "/" + p.sheet).OfType<Sprite>().ToDictionary(s=>s.name);
            var night = manifest.night && !p.unlit ? AssetDatabase.LoadAllAssetsAtPath(root + "/" + LumaPackageManifestData.NightPath(p.sheet)).OfType<Sprite>().ToDictionary(s=>s.name) : null;
            Rect Local(RectInt r) => new Rect((r.x-p.pivotPx.x)/ppu, (p.pivotPx.y-r.yMax)/ppu, r.width/ppu, r.height/ppu);
            var go = new GameObject(p.id);
            try
            {
                var prop = go.AddComponent<LumaStateProp>();
                prop.states = p.states.Select(s=>new LumaStateProp.State {
                    name=s.name, trigger=s.trigger, next=s.next, loop=s.loop,
                    frames=s.frames.Select(f=>sprites[f.name]).ToArray(),
                    nightFrames=night==null ? new Sprite[0] : s.frames.Select(f=>night[f.name]).ToArray(),
                    milliseconds=s.frames.Select(f=>Math.Max(1,f.durationMs)).ToArray(),
                    interaction=Local(s.interaction), collision=Local(s.hasCollision?s.collision:p.collisionRect)
                }).ToArray();
                prop.assetId = p.id;
                prop.initial = prop.states[0].name;
                prop.SetState(prop.initial);
                if (items.TryGetValue(p.id, out var item)) go.AddComponent<LumaPickup>().item = item;
                prefabs.Add(p.id,PrefabUtility.SaveAsPrefabAsset(go,folder+"/"+p.id+".prefab"));
            }
            finally { UnityEngine.Object.DestroyImmediate(go); }
        }
        if (map == null) return;
        string path = root + "/Maps/" + map.id + ".prefab";
        var scene = PrefabUtility.LoadPrefabContents(path);
        try
        {
            foreach (var i in manifest.instances.Where(i=>i.kind=="prop"))
            {
                var go = (GameObject)PrefabUtility.InstantiatePrefab(prefabs[i.refId],scene.transform);
                go.name = i.id;
                go.transform.localPosition = new Vector3(i.x/ppu,(map.height*map.tileSize-i.y)/ppu,Depth(manifest,i));
                var prop = go.GetComponent<LumaStateProp>();
                if (!string.IsNullOrEmpty(i.state)) prop.initial = i.state;
                prop.SetState(prop.initial);
                // Over the ground, under actors (8) and the player (10). Overhead layers have their own orders and do not push it up.
                go.GetComponent<SpriteRenderer>().sortingOrder = i.front ? 200 : Math.Max(6,1+map.layers.FindLastIndex(l=>l.drawClass!="overhead"));
                if (i.linkMap != "")
                {
                    var door = go.AddComponent<LumaDoor>();
                    (door.map, door.to, door.item) = (i.linkMap, i.linkTo, i.linkItem == "" ? null : items[i.linkItem]);
                }
                foreach (var c in go.GetComponents<Component>()) PrefabUtility.RecordPrefabInstancePropertyModifications(c);
            }
            PrefabUtility.SaveAsPrefabAsset(scene,path,out bool saved);
            if (!saved) throw new InvalidOperationException("Save props " + path);
        }
        finally { PrefabUtility.UnloadPrefabContents(scene); }
    }
}
