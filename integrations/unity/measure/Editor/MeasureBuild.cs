using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

namespace LumaMeasure
{
    public sealed class MeasureTextureImport : AssetPostprocessor
    {
        internal const string Root = "Assets/Resources/T15";

        void OnPreprocessTexture()
        {
            if (!assetPath.StartsWith(Root + "/", StringComparison.Ordinal)) return;
            var importer = (TextureImporter)assetImporter;
            importer.textureType = TextureImporterType.Sprite;
            importer.spriteImportMode = SpriteImportMode.Single;
            importer.spritePixelsPerUnit = 32;
            importer.filterMode = FilterMode.Point;
            importer.mipmapEnabled = false;
            importer.textureCompression = TextureImporterCompression.Uncompressed;
            importer.crunchedCompression = false;
            importer.isReadable = true;
            importer.npotScale = TextureImporterNPOTScale.None;
            importer.alphaSource = TextureImporterAlphaSource.FromInput;
            importer.alphaIsTransparency = false;
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.maxTextureSize = 8192;

            var settings = importer.GetDefaultPlatformTextureSettings();
            settings.format = TextureImporterFormat.RGBA32;
            settings.maxTextureSize = 8192;
            settings.textureCompression = TextureImporterCompression.Uncompressed;
            settings.crunchedCompression = false;
            importer.SetPlatformTextureSettings(settings);
            foreach (string platform in new[] { "Standalone", "Server", "iPhone", "Android", "WebGL",
                "Windows Store Apps", "tvOS", "VisionOS", "PS4", "PS5", "XboxOne", "GameCoreXboxOne",
                "GameCoreXboxSeries", "Nintendo Switch", "Nintendo Switch 2", "EmbeddedLinux",
                "LinuxHeadlessSimulation", "QNX" })
                if (importer.GetPlatformTextureSettings(platform).overridden)
                    importer.ClearPlatformTextureSettings(platform);
        }
    }

    public static class MeasureBuild
    {
        const string ScenePath = "Assets/T15.unity";

        public static void Setup()
        {
            var settings = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset");
            var serialized = new SerializedObject(settings[0]);
            var input = serialized.FindProperty("activeInputHandler");
            if (input == null) throw new InvalidOperationException("Missing activeInputHandler in Player Settings.");
            input.intValue = 0;
            serialized.ApplyModifiedPropertiesWithoutUndo();

            PlayerSettings.colorSpace = ColorSpace.Gamma;
            PlayerSettings.runInBackground = true;
            PlayerSettings.fullScreenMode = FullScreenMode.Windowed;
            PlayerSettings.defaultScreenWidth = 1280;
            PlayerSettings.defaultScreenHeight = 832;
            PlayerSettings.resizableWindow = true;
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Standalone, ScriptingImplementation.Mono2x);
            GraphicsSettings.defaultRenderPipeline = null;
            QualitySettings.renderPipeline = null;
            QualitySettings.antiAliasing = 0;

            foreach (string guid in AssetDatabase.FindAssets("t:Texture2D", new[] { MeasureTextureImport.Root }))
                AssetDatabase.ImportAsset(AssetDatabase.GUIDToAssetPath(guid),
                    ImportAssetOptions.ForceUpdate | ImportAssetOptions.ForceSynchronousImport);

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            new GameObject("Luma Measure").AddComponent<MeasureView>();
            if (!EditorSceneManager.SaveScene(scene, ScenePath))
                throw new InvalidOperationException("Could not save " + ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
            Debug.Log("LUMA_MEASURE_SETUP_PASS");
        }

        public static void Build()
        {
            try
            {
                string[] args = Environment.GetCommandLineArgs();
                int arg = Array.IndexOf(args, "-luma-out");
                if (arg < 0 || arg + 1 >= args.Length || args[arg + 1].StartsWith("-", StringComparison.Ordinal))
                    throw new ArgumentException("Expected -luma-out followed by the Windows player path.");
                string output = Path.GetFullPath(args[arg + 1]);
                Directory.CreateDirectory(Path.GetDirectoryName(output));
                PlayerSettings.SetScriptingBackend(NamedBuildTarget.Standalone, ScriptingImplementation.Mono2x);
                var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
                {
                    scenes = new[] { ScenePath },
                    locationPathName = output,
                    target = BuildTarget.StandaloneWindows64,
                    options = BuildOptions.None
                });
                if (report.summary.result != BuildResult.Succeeded)
                    throw new InvalidOperationException("Windows player build " + report.summary.result);
                Debug.Log("LUMA_MEASURE_BUILD_PASS");
            }
            catch (Exception error)
            {
                Debug.LogException(error);
                EditorApplication.Exit(1);
            }
        }
    }
}
