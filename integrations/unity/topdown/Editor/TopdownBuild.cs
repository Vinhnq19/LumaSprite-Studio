using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>Imports the yard package and builds it as a Windows player. Run by run-topdown.ps1 -Play.</summary>
public static class TopdownBuild
{
    const string ScenePath = "Assets/TopdownYard.unity";

    static string Arg(string name)
    {
        var all = Environment.GetCommandLineArgs();
        int at = Array.IndexOf(all, name);
        return at >= 0 && at + 1 < all.Length ? all[at + 1] : throw new ArgumentException("Missing " + name);
    }

    static GameObject Prefab(string part) => AssetDatabase.FindAssets("t:Prefab", new[] { "Assets" }).Select(AssetDatabase.GUIDToAssetPath)
        .Where(p => p.Contains(part)).Select(AssetDatabase.LoadAssetAtPath<GameObject>).Single();

    public static void Build()
    {
        try
        {
            LumaSpriteUnityImporter.ImportPackage(Arg("-luma-zip"));
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var yard = new GameObject("Yard").AddComponent<TopdownYard>();
            yard.map = Prefab("/Maps/");
            yard.hero = Prefab("/TopdownPrefabs/");
            if (!EditorSceneManager.SaveScene(scene, ScenePath)) throw new IOException("Save " + ScenePath);
            PlayerSettings.productName = "Luma Topdown";
            PlayerSettings.companyName = "LumaSprite";
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.defaultScreenWidth = 960;
            PlayerSettings.defaultScreenHeight = 716;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.runInBackground = true;
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
                { scenes = new[] { ScenePath }, locationPathName = Arg("-luma-out"), target = BuildTarget.StandaloneWindows64, options = BuildOptions.None });
            if (report.summary.result != BuildResult.Succeeded) throw new Exception("Windows player " + report.summary.result);
            Debug.Log("LUMA_TOPDOWN_BUILD_PASS");
        }
        catch (Exception e)
        {
            Debug.LogException(e);
            EditorApplication.Exit(1);
        }
    }
}
