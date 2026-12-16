using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using UnityEngine;

namespace LumaMeasure
{
    public sealed class MeasureProbe : MonoBehaviour
    {
        [Serializable]
        sealed class Report
        {
            public string unityVersion, graphicsDeviceName;
            public int screenWidth, screenHeight;
            public List<RunResult> runs = new List<RunResult>();
        }

        [Serializable]
        sealed class RunResult
        {
            public string actor, requestedMode, finalSnapshot, snapshotSha256, screenshot;
            public string[] stepSnapshotSha256;
            public int frames;
            public double displayRefreshHz, measuredSeconds, averageFps, onePercentLowFps;
            public double longestFrameMs, droppedMs, minClipClockLagMs, maxClipClockLagMs;
        }

        string directory;
        bool failed;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Install()
        {
            if (Application.isEditor) return;
            string[] args = Environment.GetCommandLineArgs();
            int index = Array.IndexOf(args, "-luma-probe");
            if (index < 0) return;

            string output = null;
            try
            {
                if (index + 1 == args.Length || string.IsNullOrWhiteSpace(args[index + 1]) ||
                    args[index + 1].StartsWith("-", StringComparison.Ordinal))
                    throw new ArgumentException("-luma-probe requires an output directory.");
                output = Path.GetFullPath(args[index + 1]);
                Directory.CreateDirectory(output);
                var probe = new GameObject("Measure Probe").AddComponent<MeasureProbe>();
                probe.directory = output;
                probe.StartCoroutine(probe.GuardedRun());
            }
            catch (Exception error)
            {
                WriteFailure(output, error.ToString());
            }
        }

        IEnumerator GuardedRun()
        {
            Application.logMessageReceived += OnLog;
            var run = Run();
            while (!failed)
            {
                object next;
                try
                {
                    if (!run.MoveNext()) break;
                    next = run.Current;
                }
                catch (Exception error)
                {
                    Fail(error.ToString());
                    break;
                }
                yield return next;
            }
            Application.logMessageReceived -= OnLog;
        }

        IEnumerator Run()
        {
            var view = FindFirstObjectByType<MeasureView>();
            if (view == null || view.Sim == null || view.ManualStep)
                throw new InvalidOperationException("The probe needs an initialized MeasureView running real-time steps.");
            view.ProbeActive = true;

            var report = new Report
            {
                unityVersion = Application.unityVersion,
                graphicsDeviceName = SystemInfo.graphicsDeviceName,
                screenWidth = Screen.width,
                screenHeight = Screen.height
            };
            int expectedSteps = 0;
            foreach (var part in MeasureView.DemoInput()) expectedSteps += part.steps;
            var captures = new List<string>();
            var endOfFrame = new WaitForEndOfFrame();

            foreach (string actor in new[] { "Ranger", "Knight" })
                for (int cap = 0; cap < MeasureView.FrameCapCount; cap++)
                {
                    view.Select(actor);
                    view.SetFrameCap(cap);
                    string mode = MeasureView.FrameCapName(cap);
                    string capture = mode == "60" ? Path.Combine(directory, actor + "-60.png") : null;
                    if (capture != null) File.Delete(capture);
                    yield return new WaitForSecondsRealtime(1);

                    var result = new RunResult
                    {
                        actor = actor,
                        requestedMode = mode,
                        displayRefreshHz = Screen.currentResolution.refreshRateRatio.value,
                        minClipClockLagMs = double.PositiveInfinity,
                        maxClipClockLagMs = double.NegativeInfinity
                    };
                    var snapshots = new List<string>(expectedSteps);
                    var frameTimes = new List<double>();
                    double start = Time.unscaledTimeAsDouble, previous = start;
                    double timeout = Time.realtimeSinceStartupAsDouble + expectedSteps * MeasureSim.StepMs / 1000.0 + 30;
                    double droppedBefore = view.DroppedMs;
                    view.StartDemo(snapshots);
                    do
                    {
                        // A null yield resumes after the next Update, including the frame that finishes the demo.
                        yield return null;
                        double now = Time.unscaledTimeAsDouble;
                        frameTimes.Add(now - previous);
                        previous = now;
                        result.measuredSeconds = now - start;
                        double lag = snapshots.Count * MeasureSim.StepMs - result.measuredSeconds * 1000;
                        result.minClipClockLagMs = Math.Min(result.minClipClockLagMs, lag);
                        result.maxClipClockLagMs = Math.Max(result.maxClipClockLagMs, lag);

                        if (capture != null && result.screenshot == null && result.measuredSeconds >= 3)
                        {
                            yield return endOfFrame;
                            ScreenCapture.CaptureScreenshot(capture);
                            result.screenshot = Path.GetFileName(capture);
                            captures.Add(capture);
                        }
                        if (Time.realtimeSinceStartupAsDouble >= timeout)
                            throw new TimeoutException("Demo timed out for " + actor + " at " + mode + ".");
                    } while (view.DemoRunning);

                    if (snapshots.Count != expectedSteps || result.measuredSeconds <= 0 ||
                        (capture != null && result.screenshot == null))
                        throw new InvalidOperationException("Incomplete run for " + actor + " at " + mode + ".");
                    result.droppedMs = view.DroppedMs - droppedBefore;
                    FinishRun(result, frameTimes, snapshots);
                    report.runs.Add(result);
                }

            double captureTimeout = Time.realtimeSinceStartupAsDouble + 10;
            foreach (string capture in captures)
                while (!File.Exists(capture) || new FileInfo(capture).Length == 0)
                {
                    if (Time.realtimeSinceStartupAsDouble >= captureTimeout)
                        throw new IOException("Screenshot was not written: " + capture);
                    yield return null;
                }

            File.WriteAllText(Path.Combine(directory, "probe.json"), JsonUtility.ToJson(report, true));
            Application.Quit(0);
        }

        static void FinishRun(RunResult result, List<double> frameTimes, List<string> snapshots)
        {
            frameTimes.Sort();
            result.frames = frameTimes.Count;
            result.averageFps = result.frames / result.measuredSeconds;
            result.longestFrameMs = frameTimes[result.frames - 1] * 1000;
            int slowestCount = (result.frames + 99) / 100;
            double slowestSeconds = 0;
            for (int i = result.frames - slowestCount; i < result.frames; i++) slowestSeconds += frameTimes[i];
            result.onePercentLowFps = slowestCount / slowestSeconds;
            result.finalSnapshot = snapshots[snapshots.Count - 1];
            using (var sha = SHA256.Create())
            {
                result.stepSnapshotSha256 = new string[snapshots.Count];
                for (int i = 0; i < snapshots.Count; i++)
                    result.stepSnapshotSha256[i] = Digest(sha, snapshots[i]);
                result.snapshotSha256 = Digest(sha, string.Join("\n", snapshots));
            }
        }

        static string Digest(SHA256 sha, string value) =>
            BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(value))).Replace("-", "").ToLowerInvariant();

        void OnLog(string message, string stackTrace, LogType type)
        {
            if (type == LogType.Exception) Fail(message + Environment.NewLine + stackTrace);
        }

        void Fail(string error)
        {
            if (failed) return;
            failed = true;
            Application.logMessageReceived -= OnLog;
            WriteFailure(directory, error);
        }

        static void WriteFailure(string output, string error)
        {
            try
            {
                if (output != null) File.WriteAllText(Path.Combine(output, "probe-error.txt"), error);
                Debug.LogError(error);
            }
            catch (Exception writeError)
            {
                Debug.LogError(error + Environment.NewLine + writeError);
            }
            finally { Application.Quit(1); }
        }
    }
}
