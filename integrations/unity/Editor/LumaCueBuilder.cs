using System;
using System.Linq;
using UnityEditor;
using UnityEngine;

/// <summary>Sounds and the cue table of a Studio package (T16G). Files and asset keep their path, so their GUIDs survive a new version.</summary>
public static class LumaCueBuilder
{
    /// <summary>Runs after the prop prefabs are built: an effect is the prefab of its prop.</summary>
    public static void Build(LumaPackageManifestData manifest, string root)
    {
        // A collection that no longer carries the table leaves it empty instead of playing old rows.
        if (!manifest.hasCues && !AssetDatabase.LoadAssetAtPath<LumaCueTable>(root + "/Cues/cues.asset")) return;
        foreach (var sound in manifest.sounds) Configure(root + "/" + sound.file, sound.loop);
        AudioClip Clip(string id) => Load<AudioClip>(root + "/" + manifest.sounds.Find(s => s.id == id).file);
        LumaInterfaceBuilder.Save<LumaCueTable>(root, "Cues", "cues", table => table.cues = manifest.cues.Select(cue => new LumaCueTable.Cue
        {
            eventName = cue.eventName, surface = cue.surface, asset = cue.asset, gain = (float)cue.gain, pitch = (float)cue.pitch,
            effect = cue.effect == "" ? null : Load<GameObject>(root + "/PropPrefabs/" + cue.effect + ".prefab").GetComponent<LumaStateProp>(),
            sounds = cue.sounds.Select(Clip).ToArray(),
            loop = cue.sounds.Count == 1 && manifest.sounds.Find(s => s.id == cue.sounds[0]).loop,
        }).ToArray());
    }

    static T Load<T>(string path) where T : UnityEngine.Object
    {
        var asset = AssetDatabase.LoadAssetAtPath<T>(path);
        return asset ? asset : throw new InvalidOperationException("LUMA_CUE_ASSET_MISSING " + path);
    }

    /// <summary>Short sounds stay PCM and ready in memory, so a step is heard when the foot lands. Beds are long: Vorbis, decoded while they play.</summary>
    static void Configure(string path, bool loop)
    {
        if (!(AssetImporter.GetAtPath(path) is AudioImporter importer)) throw new InvalidOperationException("LUMA_SOUND_NOT_IMPORTED " + path);
        var want = importer.defaultSampleSettings;
        want.loadType = loop ? AudioClipLoadType.CompressedInMemory : AudioClipLoadType.DecompressOnLoad;
        want.compressionFormat = loop ? AudioCompressionFormat.Vorbis : AudioCompressionFormat.PCM;
        want.quality = loop ? 0.7f : 1;
        want.sampleRateSetting = AudioSampleRateSetting.PreserveSampleRate;
        want.preloadAudioData = true;
        var now = importer.defaultSampleSettings;
        if (now.loadType == want.loadType && now.compressionFormat == want.compressionFormat && Mathf.Approximately(now.quality, want.quality)
            && now.sampleRateSetting == want.sampleRateSetting && now.preloadAudioData && !importer.forceToMono && !importer.loadInBackground) return;
        importer.defaultSampleSettings = want;
        importer.forceToMono = importer.loadInBackground = false;
        importer.SaveAndReimport();
    }
}
