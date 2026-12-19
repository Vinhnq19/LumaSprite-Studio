using System;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor;

public static class LumaPropBuilder
{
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
                go.transform.localPosition = new Vector3(i.x/ppu,(map.height*map.tileSize-i.y)/ppu,0);
                var prop = go.GetComponent<LumaStateProp>();
                if (!string.IsNullOrEmpty(i.state)) prop.initial = i.state;
                prop.SetState(prop.initial);
                go.GetComponent<SpriteRenderer>().sortingOrder = i.front ? 200 : Math.Max(6,map.layers.Count);
                foreach (var c in go.GetComponents<Component>()) PrefabUtility.RecordPrefabInstancePropertyModifications(c);
            }
            PrefabUtility.SaveAsPrefabAsset(scene,path,out bool saved);
            if (!saved) throw new InvalidOperationException("Save props " + path);
        }
        finally { PrefabUtility.UnloadPrefabContents(scene); }
    }
}
