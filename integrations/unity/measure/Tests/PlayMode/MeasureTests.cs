using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using NUnit.Framework;
using UnityEngine;
using static LumaMeasure.MeasureButtons;

namespace LumaMeasure
{
    public sealed class MeasureTests
    {
        [Serializable]
        sealed class Row
        {
            public string id, actor, result, value, unit, expected, evidence, note;
        }

        const int Width = 320, Height = 208, Ppu = 32, Step = 10;
        const double Epsilon = 0.00001;
        const BindingFlags Private = BindingFlags.Instance | BindingFlags.NonPublic;
        static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;
        static readonly MethodInfo Advance = typeof(MeasureView).GetMethod("Advance", Private);
        static readonly MethodInfo ActorSprite = typeof(MeasureView).GetMethod("ActorSprite", Private);
        static readonly MeasureButtons[] Hurts = { Hurt, HurtAuto };
        static readonly (int x, int y, int w, int h)[] Solids =
        {
            MeasureSim.GroundLeft, MeasureSim.GroundRight, MeasureSim.StepA, MeasureSim.StepB,
            MeasureSim.LowCeiling, MeasureSim.CeilingFill, MeasureSim.DoorLintel
        };

        readonly List<Row> rows = new List<Row>();
        readonly List<string> failures = new List<string>();
        MeasureManifest data;
        string output, actor;
        GameObject root;
        MeasureView view;
        MeasureSim Sim => view.Sim;
        Camera Camera => root.GetComponentInChildren<Camera>();
        SpriteRenderer Player => Renderer("Actor");
        SpriteRenderer Renderer(string name) => root.transform.Find(name).GetComponent<SpriteRenderer>();

        [OneTimeSetUp]
        public void Load()
        {
            output = Environment.GetEnvironmentVariable("LUMA_MEASURE_OUT");
            data = MeasureManifest.Load();
        }

        [SetUp]
        public void StartCase()
        {
            actor = "All";
            failures.Clear();
        }

        [TearDown]
        public void FinishCase()
        {
            var test = TestContext.CurrentContext;
            if (test.Result.FailCount != 0)
                Record(test.Test.MethodName, "FAIL", "", "", "", test.Test.Name, test.Result.Message);
            if (root != null) UnityEngine.Object.DestroyImmediate(root);
            root = null;
            if (failures.Count > 0) Assert.Fail(string.Join("\n", failures.Take(20)));
        }

        [OneTimeTearDown]
        public void WriteResults() =>
            Write("measure.json", "[\n" + string.Join(",\n", rows.Select(row => JsonUtility.ToJson(row))) + "\n]");

        void Record(string id, string result, object value, string unit = "", object expected = null,
            string evidence = "", string note = "")
        {
            rows.Add(new Row
            {
                id = id, actor = actor, result = result, value = Format(value), unit = unit,
                expected = Format(expected),
                evidence = string.IsNullOrEmpty(evidence) ? TestContext.CurrentContext.Test.Name : evidence,
                note = note
            });
        }

        void Check(string id, bool valid, object value, object expected, string unit = "", string evidence = "", string note = "")
        {
            Record(id, valid ? "PASS" : "FAIL", value, unit, expected, evidence, note);
            if (!valid) failures.Add($"{id}: {Format(value)} (expected {Format(expected)}) {note}");
        }

        static string Format(object value) => Convert.ToString(value, Invariant) ?? "";
        static string Hash(byte[] bytes)
        {
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
        }

        string OutputPath(string name)
        {
            if (string.IsNullOrWhiteSpace(output)) return null;
            var path = Path.Combine(output, name);
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            return path;
        }

        void Write(string name, string contents)
        {
            var path = OutputPath(name);
            if (path != null) File.WriteAllText(path, contents);
        }

        void Save(string name, Texture2D image)
        {
            var path = OutputPath(name);
            if (path != null) File.WriteAllBytes(path, image.EncodeToPNG());
        }

        void NewView(string name)
        {
            actor = name;
            root = new GameObject("Measure test");
            root.SetActive(false);
            view = root.AddComponent<MeasureView>();
            view.Actor = name;
            view.ManualStep = true;
            root.SetActive(true);
            foreach (var child in root.GetComponentsInChildren<Transform>()) child.gameObject.layer = 31;
            Camera.cullingMask = 1 << 31;
        }

        void Reset(bool anticipation = false, bool links = false, bool authored = false)
        {
            view.Select(actor);
            Sim.Anticipation = anticipation;
            Sim.Links = links;
            Sim.AuthoredJump = authored;
            Sim.Reset();
        }

        // Position isolated fixtures independently of the input path under test.
        void Place(double x, double y = MeasureSim.GroundTop)
        {
            typeof(MeasureSim).GetProperty(nameof(MeasureSim.X)).SetValue(Sim, x);
            typeof(MeasureSim).GetProperty(nameof(MeasureSim.Y)).SetValue(Sim, y);
        }

        void Hold(MeasureButtons buttons, int steps)
        {
            for (int i = 0; i < steps; i++) Sim.Step(buttons);
        }

        bool Until(Func<bool> done, MeasureButtons buttons = None, int limit = 400)
        {
            for (int i = 0; i < limit && !done(); i++) Sim.Step(buttons);
            return done();
        }

        IEnumerable<MeasureButtons> HurtButtons() => actor == "Ranger" ? Hurts : Hurts.Take(1);
        static int Duration(MeasureClip clip) => clip.frames.Sum(frame => frame.ms);
        static int Pixel(double value) => (int)Math.Floor(value + 0.5);
        static Texture2D Source(string name) => Resources.Load<Texture2D>("T15/" + name);
        static Sprite ImportedSprite(string name) => Resources.Load<Sprite>("T15/" + name);

        [Test]
        public void Import()
        {
            Check("ppu", data.ppu == Ppu, data.ppu, Ppu);
            foreach (var image in data.images)
            {
                var texture = Source(image.name);
                var sprite = ImportedSprite(image.name);
                var path = "Resources/T15/" + image.name + ".png";
                bool settings = texture != null && texture.isReadable && texture.filterMode == FilterMode.Point &&
                    texture.mipmapCount == 1 && texture.format == TextureFormat.RGBA32 &&
                    texture.width == image.w && texture.height == image.h && sprite != null && sprite.pixelsPerUnit == Ppu;
                Check("import/" + image.name, settings, texture == null ? "missing" :
                    $"{texture.width}x{texture.height}, {texture.filterMode}, {texture.mipmapCount}, {texture.format}, {sprite?.pixelsPerUnit}",
                    $"{image.w}x{image.h}, Point, 1, RGBA32, {Ppu}", evidence: path);
                if (texture == null || !texture.isReadable) continue;
                var rgba = new byte[texture.width * texture.height * 4];
                var pixels = texture.GetPixels32();
                for (int y = 0; y < texture.height; y++)
                    for (int x = 0; x < texture.width; x++)
                    {
                        var c = pixels[(texture.height - 1 - y) * texture.width + x];
                        int p = (y * texture.width + x) * 4;
                        rgba[p] = c.r; rgba[p + 1] = c.g; rgba[p + 2] = c.b; rgba[p + 3] = c.a;
                    }
                string hash = Hash(rgba);
                Check("pixels/" + image.name, hash == image.sha256, hash, image.sha256, "sha256", path);
            }
        }

        RectInt OpaqueBounds(Texture2D image, int x0 = 0, int x1 = Width)
        {
            int left = image.width, bottom = image.height, right = -1, top = -1;
            var pixels = image.GetPixels32();
            for (int y = 0; y < image.height; y++)
                for (int x = x0; x < x1; x++)
                    if (pixels[y * image.width + x].a != 0)
                    {
                        left = Math.Min(left, x); right = Math.Max(right, x);
                        bottom = Math.Min(bottom, y); top = Math.Max(top, y);
                    }
            return new RectInt(left, bottom, right - left + 1, top - bottom + 1);
        }

        Texture2D ReadCamera()
        {
            var previous = RenderTexture.active;
            try
            {
                Camera.Render();
                RenderTexture.active = view.Target;
                var image = new Texture2D(Width, Height, TextureFormat.RGBA32, false);
                image.ReadPixels(new Rect(0, 0, Width, Height), 0, 0);
                image.Apply();
                return image;
            }
            finally { RenderTexture.active = previous; }
        }

        void IsolateActor()
        {
            foreach (var renderer in root.GetComponentsInChildren<SpriteRenderer>())
                renderer.enabled = renderer == Player;
            Camera.backgroundColor = Color.clear;
        }

        static RectInt RelativeBounds(MeasureClip clip, int i, bool left)
        {
            var frame = clip.frames[i];
            int x = left ? clip.pivotX - frame.right - 1 : frame.left - clip.pivotX;
            return new RectInt(x, clip.soleEdge - frame.bottom - 1, frame.right - frame.left + 1,
                frame.bottom - frame.top + 1);
        }

        [TestCase("Knight"), TestCase("Ranger"), TestCase("Sample")]
        public void Pivot(string name)
        {
            bool sample = name == "Sample";
            NewView(sample ? "Ranger" : name);
            actor = name;
            Camera.backgroundColor = Color.clear;
            foreach (var renderer in root.GetComponentsInChildren<SpriteRenderer>())
                renderer.enabled = renderer.name.StartsWith("ground_top_", StringComparison.Ordinal);
            var groundImage = ReadCamera();
            int groundRow = OpaqueBounds(groundImage, MeasureSim.StartX - 16, MeasureSim.StartX + 16).yMax - 1;
            UnityEngine.Object.DestroyImmediate(groundImage);
            Check("pivot/ground-row", groundRow == MeasureSim.GroundTop - 1,
                groundRow, MeasureSim.GroundTop - 1, "px", "Resources/T15/tiles.png");
            IsolateActor();
            foreach (bool left in new[] { false, true })
            {
                Sim.Step(left ? Left : Right);
                view.Apply();
                int x = MeasureSim.StartX + (left ? -1 : 1);
                foreach (var clip in data.clips.Where(c => c.actor == actor))
                {
                    // Some cells are never reached by the state machine. Exercise its actual sprite slicer.
                    view.Actor = clip.actor;
                    for (int i = 0; i < clip.frames.Length; i++)
                    {
                        Player.sprite = (Sprite)ActorSprite.Invoke(view, new object[] { clip.name, i });
                        var image = ReadCamera();
                        var bounds = OpaqueBounds(image);
                        UnityEngine.Object.DestroyImmediate(image);
                        bounds.position -= new Vector2Int(x, MeasureSim.GroundTop);
                        var expected = RelativeBounds(clip, i, left);
                        string id = $"pivot/{clip.name}/{i}/{(left ? "L" : "R")}";
                        string evidence = $"Resources/T15/{clip.image}.png";
                        Check(id, bounds.Equals(expected), bounds, expected, "px", evidence);
                        if (clip.name == "Idle")
                        {
                            int gap = bounds.yMin + MeasureSim.GroundTop - groundRow - 1;
                            Check(id + "/sole", gap == 0, gap, 0, "px", evidence, "Negative gap means overlap");
                        }
                        if (sample)
                        {
                            var ranger = RelativeBounds(data.Clip("Ranger", clip.name), i, left);
                            Check(id + "/Ranger", bounds.Equals(ranger), bounds, ranger, "px", evidence,
                                $"Reference: Resources/T15/Ranger_{clip.name}.png");
                        }
                    }
                    view.Actor = sample ? "Ranger" : name;
                }
                Sim.Reset();
            }
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void Replay(string name)
        {
            NewView(name);
            string[] ReplayOnce()
            {
                Reset(anticipation: true);
                return DemoSteps().Select(buttons =>
                {
                    Sim.Step(buttons);
                    return Sim.Snapshot();
                }).ToArray();
            }
            var first = ReplayOnce();
            var second = ReplayOnce();
            string hash = Hash(Encoding.UTF8.GetBytes(string.Join("\n", first)));
            int differences = first.Zip(second, (a, b) => a != b).Count(different => different);
            Check("replay", differences == 0, differences, 0, "snapshot mismatches", note: $"SHA-256 {hash}");
            Record("replay/sha256", "INFO", hash, "sha256");
        }

        IEnumerable<MeasureButtons> DemoSteps() =>
            MeasureView.DemoInput().SelectMany(part =>
                Enumerable.Repeat(actor == "Knight" && part.buttons == HurtAuto ? None : part.buttons, part.steps));

        [TestCase("Ranger"), TestCase("Knight")]
        public void Accumulator(string name)
        {
            NewView(name);
            Assert.That(Advance, Is.Not.Null, "Missing MeasureView accumulator entry point");
            var keys = new[] { Right, Right | Jump, Left, None, Attack, None, Dash, None, Slide, None, Hurt, None };
            var expected = new List<string>();
            Reset(anticipation: true);
            foreach (var buttons in keys)
            {
                Hold(buttons, 500 / Step);
                expected.Add(Sim.Snapshot());
            }
            foreach (int hz in new[] { 30, 60, 120, 144 })
            {
                Reset(anticipation: true);
                var previous = None;
                for (int interval = 0; interval < keys.Length; interval++)
                {
                    var held = keys[interval];
                    for (int frame = 0; frame < hz / 2; frame++)
                        Advance.Invoke(view, new object[] { 1d / hz, held, frame == 0 ? held & ~previous : None });
                    string snapshot = Sim.Snapshot();
                    Check($"accumulator/{hz}/{(interval + 1) * 500}", snapshot == expected[interval],
                        snapshot, expected[interval], note: "Simulated frame delta");
                    previous = held;
                }
            }
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void JumpPhysics(string name)
        {
            NewView(name);
            IsolateActor();
            int CaptureSole()
            {
                var image = view.Capture();
                try { return OpaqueBounds(image).yMin; }
                finally { UnityEngine.Object.DestroyImmediate(image); }
            }
            foreach (bool authored in new[] { false, true })
                foreach (bool anticipation in new[] { false, true })
                {
                    Reset(anticipation, authored: authored);
                    string id = $"jump/{authored}/{anticipation}";
                    string path = $"csv/{actor}_jump_{authored}_{anticipation}.csv";
                    string evidence = OutputEvidence(path);
                    var csv = new StringBuilder("step,ms,state,frame,grounded,simY,visibleSole,sourceOffset,placementError,poseDelta\n");
                    string initial = $"{Sim.ClipName}/{Sim.Frame}";
                    var states = new List<MeasureState>();
                    var counts = new Dictionary<MeasureState, int>();
                    int firstState = -1, firstFrame = -1;
                    double apex = 0;
                    double? takeoffPop = null, landingPop = null;
                    int drawingError = 0, maxDrawnOffset = 0;
                    int previousSole = CaptureSole();
                    double previousY = Sim.Y;
                    csv.AppendLine(FormattableString.Invariant($"0,0,{Sim.State},{Sim.Frame},{Sim.Grounded},{Sim.Y:R},{previousSole},,,"));
                    for (int i = 0; i < 180; i++)
                    {
                        var previousState = Sim.State;
                        Sim.Step(i == 0 ? Jump : None);
                        int sole = CaptureSole();
                        int sourceOffset = RelativeBounds(data.Clip(actor, Sim.ClipName), Sim.Frame, false).yMin;
                        int placementError = sole - Pixel(Sim.Y) - sourceOffset;
                        double poseDelta = (sole - previousSole) - (Sim.Y - previousY);
                        csv.AppendLine(FormattableString.Invariant($"{Sim.Steps},{Sim.Steps * Step},{Sim.State},{Sim.Frame},{Sim.Grounded},{Sim.Y:R},{sole},{sourceOffset},{placementError},{poseDelta:R}"));
                        if (previousState != Sim.State && Sim.State == MeasureState.Rise) takeoffPop = poseDelta;
                        if (previousState != Sim.State && Sim.State == MeasureState.Land) landingPop = poseDelta;
                        previousSole = sole;
                        previousY = Sim.Y;
                        if (firstState < 0 && Sim.State != MeasureState.Idle) firstState = i;
                        if (firstFrame < 0 && $"{Sim.ClipName}/{Sim.Frame}" != initial) firstFrame = i;
                        if (states.Count == 0 || states.Last() != Sim.State)
                        {
                            states.Add(Sim.State);
                            Record(id + "/entry/" + Sim.State, "INFO", i, "steps", evidence: evidence, note: "From jump press");
                        }
                        counts.TryGetValue(Sim.State, out int steps);
                        counts[Sim.State] = steps + 1;
                        apex = Math.Max(apex, Sim.Y - MeasureSim.GroundTop);
                        if (!Sim.Grounded)
                        {
                            maxDrawnOffset = Math.Max(maxDrawnOffset, sole - Pixel(Sim.Y));
                            drawingError = Math.Max(drawingError, Math.Abs(placementError));
                        }
                        if (Sim.State == MeasureState.Idle && i > 0) break;
                    }
                    Write(path, csv.ToString());
                    double expectedApex = authored ? (actor == "Ranger" ? 15 : 13) : 40;
                    Check(id + "/apex", Math.Abs(apex - expectedApex) <= 0.5, apex, $"{expectedApex} ±0.5", "px", evidence);
                    string order = string.Join(",", states);
                    string expected = (anticipation ? "Launch," : "") + "Rise,Apex,Fall,Land,Idle";
                    Check(id + "/order", order == expected, order, expected, evidence: evidence);
                    Record(id + "/drawn-feet-above-body", "INFO", maxDrawnOffset, "px", evidence: evidence,
                        note: "Maximum visible sole offset above the snapped body position in flight");
                    Record(id + "/takeoff-pop", "INFO", takeoffPop, "px", evidence: evidence);
                    Record(id + "/landing-pop", "INFO", landingPop, "px", evidence: evidence);
                    Check(id + "/dy", drawingError == 0, drawingError, 0, "px", evidence,
                        note: "Max error after accounting for cell bounds and pixel snapping");
                    Record(id + "/latency/state", "INFO", firstState, "steps", evidence: evidence);
                    Record(id + "/latency/frame", "INFO", firstFrame, "steps", evidence: evidence);
                    Record(id + "/latency/liftoff", "INFO", Sim.LiftoffStep < 0 ? -1 : Sim.LiftoffStep - 1, "steps", evidence: evidence);
                    var clip = data.Clip(actor, "Jump");
                    foreach (var pair in counts.Where(p => p.Key >= MeasureState.Launch && p.Key <= MeasureState.Land))
                    {
                        int range = 2 * ((int)pair.Key - (int)MeasureState.Launch);
                        int ms = clip.frames.Skip(clip.ranges[range]).Take(clip.ranges[range + 1] - clip.ranges[range] + 1)
                            .Sum(frame => frame.ms);
                        int actual = pair.Value * Step;
                        if (pair.Key == MeasureState.Launch || pair.Key == MeasureState.Land)
                            Check(id + "/duration/" + pair.Key, actual == ms, actual, ms, "ms", evidence);
                        else Record(id + "/duration/" + pair.Key, "INFO", actual, "ms", ms, evidence,
                            note: "Phase duration follows physics, reference is the authored cell range");
                    }
                }
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void JumpWindowsAndTurning(string name)
        {
            NewView(name);
            // The specified 40 px jump has 300 ms up and 300 ms down on level ground.
            foreach (int early in new[] { 90, 110 })
            {
                Reset();
                Sim.Step(Jump);
                Hold(None, (600 - early) / Step - 2);
                int pressed = Sim.Steps + 1;
                Sim.Step(Jump);
                Until(() => Sim.LiftoffStep != 1 || Sim.Grounded, limit: 80);
                int actual = Sim.LiftoffStep != 1 ? Sim.LiftoffStep - pressed : -1;
                Check($"jump/early/{early}", actual == (early == 90 ? early / Step : -1), actual,
                    early == 90 ? early / Step : -1, "steps", note: "-1 means rejected");
            }
            foreach (int late in new[] { 70, 90 })
            {
                Reset();
                Place(MeasureSim.GroundLeft.w + Sim.ColliderHalfWidth - 1);
                Sim.Step(Right);
                Hold(None, late / Step - 1);
                Sim.Step(Jump);
                Check($"jump/late/{late}", (Sim.LiftoffStep == Sim.Steps) == (late == 70),
                    Sim.LiftoffStep == Sim.Steps, late == 70, "accepted");
            }
            Reset();
            Sim.Step(Right | Jump);
            double x = Sim.X;
            Sim.Step(Left);
            Check("jump/air-turn", Sim.Facing == -1 && !Sim.Grounded && Sim.X == x - 1,
                $"{Sim.Facing}/{Sim.X}", $"-1/{x - 1}");
            x = Sim.X;
            Sim.Step(None);
            Check("jump/release", Sim.X == x && Sim.VelX == 0, Sim.X - x, 0, "px");
            Hold(None, 600 / Step - Sim.Steps - 1);
            Sim.Step(Right);
            Check("jump/landing-turn", Sim.Grounded && Sim.Facing == 1 && Sim.State == MeasureState.Run,
                $"{Sim.Grounded}/{Sim.Facing}/{Sim.State}", "True/1/Run");
            Sim.Step(None);
            Check("run/release", Sim.State == MeasureState.Idle && Sim.VelX == 0,
                $"{Sim.State}/{Sim.VelX}", "Idle/0");
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void ClipTimingAndTravel(string name)
        {
            NewView(name);
            var starts = new[]
            {
                (None, "Idle"), (Right, "Run"), (Down, "Crouch"), (Attack, "Attack"),
                (Dash, "Dash"), (Slide, "Slide"), (Death, "Death")
            }.Concat(HurtButtons().Select(button => (button, button.ToString())));
            foreach (var (button, clipName) in starts)
            {
                Reset();
                var clip = data.Clip(actor, clipName);
                int count = clipName == "Crouch" ? 3 : clip.frames.Length;
                var before = $"{Sim.ClipName}/{Sim.Frame}";
                var stateBefore = Sim.State;
                MeasureButtons held = button == Right || button == Down ? button : None;
                int ms = 0, firstState = -1, firstFrame = -1, badFrames = 0;
                bool travel = button == Dash || button == Slide;
                double maxTravelError = 0;
                for (int frame = 0; frame < count; frame++)
                    for (int elapsed = 0; elapsed < clip.frames[frame].ms; elapsed += Step, ms += Step)
                    {
                        Sim.Step(ms == 0 ? button : held);
                        if (Sim.ClipName != clipName || Sim.Frame != frame) badFrames++;
                        if (firstState < 0 && Sim.State != stateBefore) firstState = ms / Step;
                        if (firstFrame < 0 && $"{Sim.ClipName}/{Sim.Frame}" != before) firstFrame = ms / Step;
                        if (travel)
                        {
                            int time = ms + Step;
                            int lo = Math.Min(time / 20, clip.travel.Length - 1);
                            int hi = Math.Min(lo + 1, clip.travel.Length - 1);
                            double expected = (clip.travel[lo] + clip.travel[hi]) / 2d;
                            if (time % 20 == 0) expected = clip.travel[lo];
                            maxTravelError = Math.Max(maxTravelError, Math.Abs(Sim.X - MeasureSim.StartX - expected));
                        }
                    }
                Check("clock/" + clipName, badFrames == 0, badFrames, 0, "frame mismatches", note: $"{ms} ms from manifest");
                if (travel)
                {
                    Check("travel/" + clipName + "/profile", maxTravelError <= Epsilon, maxTravelError, 0, "px");
                    double distance = Sim.X - MeasureSim.StartX;
                    Hold(None, 5);
                    Check("travel/" + clipName + "/total", distance == clip.travel.Last() && Sim.X - MeasureSim.StartX == distance,
                        Sim.X - MeasureSim.StartX, clip.travel.Last(), "px");
                }
                else
                {
                    Sim.Step(held);
                    bool loop = button == None || button == Right;
                    bool holds = button == Down || button == Death;
                    bool finished = loop ? Sim.Frame == 0 && Sim.ClipName == clipName :
                        holds ? Sim.Frame == count - 1 && Sim.ClipName == clipName : Sim.State == MeasureState.Idle;
                    Check("clock/" + clipName + "/end", finished, $"{Sim.ClipName}/{Sim.Frame}",
                        loop ? clipName + "/0" : holds ? $"{clipName}/{count - 1}" : "Idle");
                }
                Record("entry/" + clipName + "/state", "INFO", firstState, "steps", note: "-1 means no change from reset");
                Record("entry/" + clipName + "/frame", "INFO", firstFrame, "steps");
            }
            Reset();
            Hold(Down, 31);
            Sim.Step(None);
            var crouch = data.Clip(actor, "Crouch");
            int badRelease = 0;
            for (int frame = 3; frame < crouch.frames.Length; frame++)
                for (int elapsed = 0; elapsed < crouch.frames[frame].ms; elapsed += Step)
                {
                    if (Sim.State != MeasureState.Crouch || Sim.Frame != frame) badRelease++;
                    Sim.Step(None);
                }
            Check("crouch/release", badRelease == 0 && Sim.State == MeasureState.Idle, $"{badRelease}/{Sim.State}", "0/Idle");
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void Interruptions(string name)
        {
            NewView(name);
            foreach (MeasureState state in Enum.GetValues(typeof(MeasureState)))
                foreach (var button in HurtButtons().Concat(new[] { Death }))
                {
                    Reset(anticipation: true);
                    MeasureButtons entry;
                    switch (state)
                    {
                        case MeasureState.Run: entry = Right; break;
                        case MeasureState.Launch:
                        case MeasureState.Rise:
                        case MeasureState.Apex:
                        case MeasureState.Fall:
                        case MeasureState.Land: entry = Jump; break;
                        case MeasureState.Crouch: entry = Down; break;
                        case MeasureState.Dash: entry = Dash; break;
                        case MeasureState.Slide: entry = Slide; break;
                        case MeasureState.Attack: entry = Attack; break;
                        case MeasureState.Hurt: entry = button == Hurt && actor == "Ranger" ? HurtAuto : Hurt; break;
                        case MeasureState.Death: entry = Death; break;
                        default: entry = None; break;
                    }
                    Sim.Step(entry);
                    if (entry == button) Sim.Step(None);
                    string id = $"interrupt/{state}/{button}";
                    bool reached = Until(() => Sim.State == state);
                    Check(id + "/setup", reached, Sim.State, state);
                    if (!reached) continue;
                    Sim.Step(button);
                    if (state == MeasureState.Death)
                    {
                        Check(id, Sim.State == MeasureState.Death && Sim.ClipName == "Death",
                            $"{Sim.State}/{Sim.ClipName}", "Death/Death");
                        continue;
                    }
                    var expected = button == Death ? MeasureState.Death : MeasureState.Hurt;
                    string clip = expected == MeasureState.Death ? "Death" : button.ToString();
                    Check(id, Sim.State == expected && Sim.ClipName == clip && Sim.StateSteps == 1,
                        $"{Sim.State}/{Sim.ClipName}/{Sim.StateSteps}",
                        $"{expected}/{clip}/1");
                }
            Reset();
            var death = data.Clip(actor, "Death");
            Sim.Step(Death);
            Hold(None, Duration(death) / Step + 1);
            Sim.Step(Right | Jump | Attack | Interact);
            Check("interrupt/Death/hold", death.end == "hold" && Sim.State == MeasureState.Death &&
                Sim.ClipName == "Death" && Sim.Frame == death.frames.Length - 1,
                $"{death.end}/{Sim.State}/{Sim.ClipName}/{Sim.Frame}", $"hold/Death/Death/{death.frames.Length - 1}");
            Sim.Reset();
            Check("interrupt/Death/reset", Sim.State == MeasureState.Idle && Sim.ClipName == "Idle",
                $"{Sim.State}/{Sim.ClipName}", "Idle/Idle");
        }

        Color32[] CapturePixels()
        {
            var image = view.Capture();
            var pixels = image.GetPixels32();
            UnityEngine.Object.DestroyImmediate(image);
            return pixels;
        }

        void Shot(string path)
        {
            if (string.IsNullOrWhiteSpace(output)) return;
            var image = view.Capture();
            try { Save(path, image); }
            finally { UnityEngine.Object.DestroyImmediate(image); }
        }

        void Strip(string path, List<Color32[]> frames)
        {
            if (frames.Count == 0) return;
            const int w = 160, h = 96;
            int width = w * frames.Count;
            var strip = new Texture2D(width, h, TextureFormat.RGBA32, false);
            try
            {
                var pixels = new Color32[width * h];
                for (int i = 0; i < frames.Count; i++)
                    for (int y = 0; y < h; y++)
                        Array.Copy(frames[i], y * w, pixels, y * width + i * w, w);
                strip.SetPixels32(pixels);
                strip.Apply();
                Save(path, strip);
            }
            finally { UnityEngine.Object.DestroyImmediate(strip); }
        }

        Vector2 ScreenAnchor(Transform item) => Camera.WorldToScreenPoint(item.position);

        Color32[] SequenceCell()
        {
            var pixels = CapturePixels();
            var anchor = ScreenAnchor(Player.transform);
            int x0 = Pixel(anchor.x) - 80, y0 = Pixel(anchor.y) + 24 - 48;
            var cell = new Color32[160 * 96];
            for (int y = 0; y < 96; y++)
                for (int x = 0; x < 160; x++)
                    if (x + x0 >= 0 && x + x0 < Width && y + y0 >= 0 && y + y0 < Height)
                        cell[y * 160 + x] = pixels[(y + y0) * Width + x + x0];
            return cell;
        }

        [TestCase("Ranger", false), TestCase("Ranger", true), TestCase("Knight", false)]
        public void Sequences(string name, bool links)
        {
            NewView(name);
            void Run(string sequence, (MeasureButtons buttons, int count)[] input,
                MeasureState[] order, int[] linkFrames)
            {
                Reset(links: links);
                string slug = $"{actor}_{(links ? "links" : "direct")}_{sequence}";
                string csvPath = "csv/" + slug + ".csv";
                string shotPath = "shots/" + slug + ".png";
                var csv = new StringBuilder("step,ms,held,x,y,velX,velY,facing,state,clip,frame,linkFrame,grounded\n");
                var frames = new List<Color32[]>();
                var seen = new List<MeasureState> { Sim.State };
                var shownLinks = new List<int>();
                void Sample(MeasureButtons buttons)
                {
                    csv.AppendLine(FormattableString.Invariant($"{Sim.Steps},{Sim.Steps * Step},{(int)buttons},{Sim.X:R},{Sim.Y:R},{Sim.VelX:R},{Sim.VelY:R},{Sim.Facing},{Sim.State},{Sim.ClipName},{Sim.Frame},{Sim.LinkFrame},{Sim.Grounded}"));
                    if (!string.IsNullOrWhiteSpace(output) && Sim.Steps * Step % 40 == 0) frames.Add(SequenceCell());
                    if (seen.Last() != Sim.State) seen.Add(Sim.State);
                    if (Sim.LinkFrame >= 0 && (shownLinks.Count == 0 || shownLinks.Last() != Sim.LinkFrame))
                        shownLinks.Add(Sim.LinkFrame);
                }
                Sample(None);
                foreach (var (buttons, count) in input)
                    for (int i = 0; i < count; i++)
                    {
                        Sim.Step(buttons);
                        Sample(buttons);
                    }
                Write(csvPath, csv.ToString());
                Strip(shotPath, frames);
                int next = 0;
                foreach (var state in seen)
                    if (next < order.Length && state == order[next]) next++;
                Check(slug, next == order.Length, string.Join(",", seen), string.Join(",", order), evidence: csvPath);
                Check(slug + "/links", shownLinks.SequenceEqual(linkFrames), string.Join(",", shownLinks),
                    string.Join(",", linkFrames), evidence: shotPath);
            }

            Run("idle_run_idle", new[] { (None, 12), (Right, 32), (None, 28) },
                new[] { MeasureState.Idle, MeasureState.Run, MeasureState.Idle }, links ? new[] { 0, 1, 2, 3 } : Array.Empty<int>());
            Run("run_jump_fall_run", new[] { (Right, 16), (Right | Jump, 1), (Right, 74) },
                new[] { MeasureState.Run, MeasureState.Rise, MeasureState.Apex, MeasureState.Fall, MeasureState.Run },
                links ? new[] { 0, 1, 4, 5 } : Array.Empty<int>());
            foreach (var hurt in HurtButtons())
                Run("run_" + hurt + "_idle", new[] { (Right, 16), (hurt, 1), (None, 65) },
                    new[] { MeasureState.Run, MeasureState.Hurt, MeasureState.Idle }, links ? new[] { 0, 1, 6, 7 } : Array.Empty<int>());
            Run("idle_attack_idle", new[] { (None, 12), (Attack, 1), (None, 119) },
                new[] { MeasureState.Idle, MeasureState.Attack, MeasureState.Idle }, links ? new[] { 8, 9 } : Array.Empty<int>());
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void FootSlide(string name)
        {
            NewView(name);
            var clip = data.Clip(actor, "Run");
            var csv = new StringBuilder("step,ms,cycle,frame,foot,worldX,withinFrameDrift,previousStanceFrame,frameChangeDelta\n");
            var origins = new double?[2];
            var maxWithin = new double[2];
            var feet = new[] { "N", "F" };
            string path = "csv/" + actor + "_foot_slide.csv";
            string evidence = OutputEvidence(path);
            Place(32);
            int lastFrame = -1;
            int stepsPerCycle = Duration(clip) / Step;
            // Include the next cycle's first step to measure the final wraparound pair.
            for (int i = 0; i <= 3 * stepsPerCycle; i++)
            {
                Sim.Step(Right);
                var frame = clip.frames[Sim.Frame];
                int cycle = i / stepsPerCycle + 1;
                for (int foot = 0; foot < 2; foot++)
                {
                    if (!frame.contacts.Contains(feet[foot])) { origins[foot] = null; continue; }
                    double x = Sim.X + (foot == 0 ? frame.footNX : frame.footFX) - clip.pivotX + 0.5;
                    double? delta = null;
                    if (Sim.Frame != lastFrame || !origins[foot].HasValue)
                    {
                        if (origins[foot].HasValue && Sim.Frame == (lastFrame + 1) % clip.frames.Length)
                        {
                            delta = x - origins[foot].Value;
                            int? reference = null;
                            if (lastFrame == 3 && Sim.Frame == 4 && foot == 1)
                                reference = actor == "Ranger" ? 0 : 2;
                            if (lastFrame == 7 && Sim.Frame == 0 && foot == 0)
                                reference = actor == "Ranger" ? 0 : 3;
                            Record("foot-slide/frame-change/" + feet[foot], "INFO", delta, "px", reference, evidence,
                                $"Cycle {cycle}, frames {lastFrame + 1}→{Sim.Frame + 1} (1-based). T13 reference is unsigned.");
                        }
                        origins[foot] = x;
                    }
                    double drift = x - origins[foot].Value;
                    maxWithin[foot] = Math.Max(maxWithin[foot], Math.Abs(drift));
                    csv.AppendLine(FormattableString.Invariant($"{Sim.Steps},{Sim.Steps * Step},{cycle},{Sim.Frame + 1},{feet[foot]},{x:R},{drift:R},{(delta.HasValue ? Format(lastFrame + 1) : "")},{delta:R}"));
                }
                lastFrame = Sim.Frame;
            }
            Write(path, csv.ToString());
            for (int foot = 0; foot < feet.Length; foot++)
                Record("foot-slide/within-frame/" + feet[foot], "INFO", maxWithin[foot], "px", evidence: evidence);
            string FrameIndices(Func<MeasureFrame, bool> matches) =>
                string.Join(",", Enumerable.Range(0, clip.frames.Length).Where(i => matches(clip.frames[i])).Select(i => i + 1));
            Record("foot-slide/stance-frames", "INFO",
                $"N={FrameIndices(f => f.contacts.Contains("N"))}; F={FrameIndices(f => f.contacts.Contains("F"))}; " +
                $"sole line={FrameIndices(f => f.bottom == clip.soleEdge - 1)}", "1-based frame indices", evidence: evidence,
                note: "Same authored indices in each of the three cycles");
        }

        bool Overlap((int x, int y, int w, int h) r)
        {
            return Sim.X + 8 > r.x + Epsilon && Sim.X - 8 < r.x + r.w - Epsilon &&
                Sim.Y + Sim.ColliderHeight > r.y + Epsilon && Sim.Y < r.y + r.h - Epsilon;
        }

        string Collision(double previousY)
        {
            if (Solids.Any(Overlap) || (!Sim.DoorOpen && Overlap(MeasureSim.DoorLeaf))) return "solid overlap";
            if (Sim.X < 8 - Epsilon || Sim.X > MeasureSim.RightWall - 8 + Epsilon) return "world wall";
            if (previousY >= MeasureSim.Platform.y + MeasureSim.Platform.h - Epsilon &&
                Sim.Y < previousY && Overlap(MeasureSim.Platform)) return "fell through platform";
            bool outsidePit = Sim.X < MeasureSim.GroundLeft.w + 8 - Epsilon ||
                Sim.X > MeasureSim.GroundRight.x - 8 + Epsilon;
            if (outsidePit && Sim.Y < MeasureSim.GroundTop - Epsilon) return "below ground outside pit";
            return "";
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void SeededCollision(string name)
        {
            NewView(name);
            var choices = new[] { None, Left, Right, Right, Right, Right | Jump, Left | Jump, Down, Slide | Right,
                Left | Slide, Right | Dash, Left | Dash, Attack, Hurt, Interact, Right | Interact };
            for (int seed = 0; seed < 20; seed++)
            {
                Reset();
                var random = new System.Random(seed);
                MeasureButtons held = None;
                int remaining = 0, bad = 0;
                string first = "";
                for (int i = 0; i < 6000; i++)
                {
                    if (remaining == 0)
                    {
                        held = choices[random.Next(choices.Length)];
                        remaining = random.Next(1, 76);
                    }
                    remaining--;
                    double y = Sim.Y;
                    Sim.Step(held);
                    string collision = Collision(y);
                    if (collision.Length == 0) continue;
                    if (bad++ == 0) first = $"Step {i + 1}: {collision}; {Sim.Snapshot()}";
                }
                Check($"collision/random/{seed}", bad == 0, bad, 0, "steps with violations", note: first);
            }
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void TargetedCollision(string name)
        {
            NewView(name);
            void Travel(MeasureButtons button, MeasureButtons direction)
            {
                Sim.Step(button | direction);
                Hold(None, Duration(data.Clip(actor, button.ToString())) / Step);
            }
            foreach (var (label, start, wall, direction) in new[]
            {
                ("left-wall", 32, 8, Left), ("right-wall", 904, MeasureSim.RightWall - 8, Right),
                ("door-left", 610, MeasureSim.DoorLeaf.x - 8, Right),
                ("door-right", 704, MeasureSim.DoorLeaf.x + MeasureSim.DoorLeaf.w + 8, Left)
            })
                foreach (var button in new[] { Dash, Slide })
                {
                    Reset();
                    Place(start);
                    int violations = 0;
                    for (int i = 0; i <= Duration(data.Clip(actor, button.ToString())) / Step; i++)
                    {
                        double y = Sim.Y;
                        Sim.Step(i == 0 ? button | direction : None);
                        if (Collision(y).Length > 0) violations++;
                    }
                    Check($"collision/{label}/{button}", Math.Abs(Sim.X - wall) < Epsilon && violations == 0,
                        $"{Sim.X}/{violations}", $"{wall}/0", "x/violations");
                }
            foreach (int side in new[] { 1, -1 })
            {
                var direction = side > 0 ? Right : Left;
                Reset();
                double start = side > 0 ? 441 : 535;
                Place(start);
                Travel(Slide, direction);
                double expected = start + side * data.Clip(actor, "Slide").travel.Last();
                Check($"gap/pass/{side}", Math.Abs(Sim.X - expected) < Epsilon && !Overlap(MeasureSim.LowCeiling), Sim.X, expected, "px");

                Reset();
                Place(side > 0 ? 390 : 585);
                Travel(Slide, direction);
                double stopped = Sim.X;
                Hold(None, 30);
                var roof = MeasureSim.LowCeiling;
                bool inside = stopped - 8 >= roof.x && stopped + 8 <= roof.x + roof.w;
                Check($"gap/stop/{side}", inside && Sim.X == stopped && Sim.ColliderHeight <= 40 &&
                    Sim.State == MeasureState.Crouch, $"{Sim.X}/{Sim.ColliderHeight}/{Sim.State}", "stationary crouch inside 40 px gap");
                Travel(Slide, direction);
                bool outside = side > 0 ? Sim.X - 8 >= roof.x + roof.w : Sim.X + 8 <= roof.x;
                Check($"gap/exit/{side}", outside && !Overlap(roof), Sim.X, "whole body clear of roof", "px");
            }
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void InteractionAndScale(string name)
        {
            NewView(name);
            var idle = data.Clip(actor, "Idle");
            for (int i = 0; i < idle.frames.Length; i++)
                Record($"scale/body/{i}", "INFO", idle.frames[i].bottom - idle.frames[i].top + 1, "px");
            var door = MeasureSim.DoorLeaf;
            Record("scale/door-width", "INFO", door.w, "px");
            Record("scale/door-height", "INFO", door.h, "px");
            foreach (var (label, surface, fromX, fromY) in new[]
            {
                ("step-a", MeasureSim.StepA, 228, MeasureSim.GroundTop),
                ("step-b", MeasureSim.StepB, 256, MeasureSim.StepA.y + MeasureSim.StepA.h),
                ("platform", MeasureSim.Platform, 292, MeasureSim.StepB.y + MeasureSim.StepB.h)
            })
            {
                int top = surface.y + surface.h;
                Record("scale/" + label, "INFO", top - MeasureSim.GroundTop, "px", note: "Top above ground");
                Reset();
                Place(fromX, fromY);
                Sim.Step(Jump | Right);
                double clearance = double.NegativeInfinity;
                bool landed = false;
                for (int i = 0; i < 100; i++)
                {
                    if (Sim.X + 8 > surface.x && Sim.X - 8 < surface.x + surface.w)
                    {
                        clearance = Math.Max(clearance, Sim.Y - top);
                        landed |= Sim.Grounded && Math.Abs(Sim.Y - top) < Epsilon;
                    }
                    if (Sim.Grounded) break;
                    Sim.Step(Right);
                }
                Record("clearance/" + label, "INFO", double.IsNegativeInfinity(clearance) ? "no crossing" : Format(clearance),
                    "px", note: $"Max sole clearance while overlapping the surface horizontally. Landed={landed}");
            }
            foreach (int side in new[] { -1, 1 })
                foreach (int distance in new[] { 24, 25 })
                {
                    Reset();
                    Place(MeasureSim.ChestX + side * distance);
                    Sim.Step(Interact);
                    Check($"interact/chest/{side}/{distance}", Sim.ChestOpen == (distance == 24), Sim.ChestOpen,
                        distance == 24, "opened",
                        note: "Distance measured from chest pivot");
                    Reset();
                    int edge = side < 0 ? door.x : door.x + door.w;
                    Place(edge + side * distance);
                    Sim.Step(Interact);
                    Check($"interact/door/{side}/{distance}", Sim.DoorOpen == (distance == 24), Sim.DoorOpen,
                        distance == 24, "opened");
                }
            var attack = data.Clip(actor, "Attack");
            for (int i = 0; i < attack.frames.Length; i++)
                Record("attack/reach/" + i, "INFO", attack.frames[i].right + 1 - attack.pivotX, "px",
                    note: "Forward opaque edge relative to body centre");
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void Occlusion(string name)
        {
            NewView(name);
            foreach (var (label, source, x, y, originX, originY, actorInFront, open) in new[]
            {
                ("chest", "chest_closed", MeasureSim.ChestX, MeasureSim.GroundTop,
                    MeasureSim.ChestX - data.chestPivotX, MeasureSim.GroundTop - 32 + data.chestPivotY, true, false),
                ("foreground", "foreground", 208, MeasureSim.GroundTop, 192, MeasureSim.GroundTop, false, false),
                ("door-back", "door_frame_back", MeasureSim.DoorX - 8, MeasureSim.GroundTop,
                    MeasureSim.DoorX - 8, MeasureSim.GroundTop, true, false),
                ("door-front", "door_frame_front", MeasureSim.DoorX + 40, MeasureSim.GroundTop,
                    MeasureSim.DoorX - 8, MeasureSim.GroundTop, false, true)
            })
            {
                Reset();
                if (open)
                {
                    Place(MeasureSim.DoorX - 24);
                    Sim.Step(Interact);
                }
                Place(x, y);
                var capture = CapturePixels();
                string evidence = $"shots/{actor}_occlusion_{label}.png";
                Shot(evidence);
                var clip = data.Clip(actor, "Idle");
                var sheet = Source(clip.image);
                var playerPixels = sheet.GetPixels32();
                var prop = Source(source);
                var propPixels = prop.GetPixels32();
                int left = Math.Max(0, Math.Min(MeasureSim.WorldWidth - Width, x - Width / 2));
                int actorLeft = x - clip.pivotX, actorBottom = y + clip.soleEdge - clip.h;
                int tested = 0, mismatches = 0;
                for (int py = 0; py < prop.height; py++)
                    for (int px = 0; px < prop.width; px++)
                    {
                        int wx = originX + px, wy = originY + py;
                        int ax = wx - actorLeft, ay = wy - actorBottom;
                        if (ax < 0 || ax >= clip.w || ay < 0 || ay >= clip.h || wx < left || wx >= left + Width) continue;
                        var body = playerPixels[ay * sheet.width + ax + Sim.Frame * clip.w];
                        var obstacle = propPixels[py * prop.width + px];
                        if (body.a != 255 || obstacle.a != 255 || Pack(body) == Pack(obstacle)) continue;
                        tested++;
                        if (Pack(capture[wy * Width + wx - left]) != Pack(actorInFront ? body : obstacle)) mismatches++;
                    }
                Check("occlusion/" + label, tested > 0 && mismatches == 0, $"{mismatches}/{tested}",
                    "0 mismatches, at least 1 distinguishable opaque overlap", evidence: OutputEvidence(evidence));
            }
        }

        static uint Pack(Color32 color) => (uint)(color.r | color.g << 8 | color.b << 16 | color.a << 24);

        [TestCase("Ranger", false), TestCase("Ranger", true), TestCase("Knight", false), TestCase("Knight", true)]
        public void CameraGridAndPalette(string name, bool night)
        {
            NewView(name);
            view.SetNight(night);
            var colors = new HashSet<uint>(data.images.SelectMany(image => Source(image.name).GetPixels32()).Select(Pack));
            var tiles = root.GetComponentsInChildren<SpriteRenderer>()
                .Where(sprite => sprite.sprite != null && sprite.sprite.texture == Source("tiles")).ToArray();
            var offPalette = new HashSet<uint>();
            Vector2Int[] ChestShadow(string source)
            {
                var texture = Source(source);
                var pixels = texture.GetPixels32();
                var shadow = Enumerable.Range(0, pixels.Length).Where(i => pixels[i].a > 0 && pixels[i].a < 255).ToArray();
                string alphaCounts = string.Join(", ", shadow.GroupBy(i => pixels[i].a).OrderBy(group => group.Key)
                    .Select(group => $"alpha {group.Key}: {group.Count()}"));
                Record("camera/chest-shadow", "INFO", shadow.Length, "source pixels",
                    evidence: $"Resources/T15/{source}.png", note: $"{(night ? "Night" : "Day")}: {alphaCounts}");
                return shadow.Select(i => new Vector2Int(i % texture.width, i / texture.width)).ToArray();
            }
            var closedShadow = ChestShadow("chest_closed");
            var openShadow = ChestShadow("chest_open");
            var chestBottomLeft = new Vector3((MeasureSim.ChestX - data.chestPivotX) / (float)Ppu,
                (MeasureSim.GroundTop - 32 + data.chestPivotY) / (float)Ppu, 0);
            var shadowOnScreen = new HashSet<int>();
            int offGrid = 0, frames = 0;
            void Sample()
            {
                view.Apply();
                foreach (var item in tiles.Select(tile => tile.transform).Append(Player.transform))
                {
                    var pixel = ScreenAnchor(item);
                    if (Math.Abs(pixel.x - Pixel(pixel.x)) > 0.0002 || Math.Abs(pixel.y - Pixel(pixel.y)) > 0.0002) offGrid++;
                }
                if (Sim.Steps * Step % 40 != 0) return;
                frames++;
                var chest = Camera.WorldToScreenPoint(chestBottomLeft);
                int left = Pixel(chest.x), bottom = Pixel(chest.y);
                shadowOnScreen.Clear();
                foreach (var offset in Sim.ChestOpen ? openShadow : closedShadow)
                {
                    int x = left + offset.x, y = bottom + offset.y;
                    if (x >= 0 && x < Width && y >= 0 && y < Height) shadowOnScreen.Add(y * Width + x);
                }
                var pixels = CapturePixels();
                for (int i = 0; i < pixels.Length; i++)
                {
                    uint color = Pack(pixels[i]);
                    if (!colors.Contains(color) && !shadowOnScreen.Contains(i)) offPalette.Add(color);
                }
            }
            void MoveTo(int x, MeasureButtons activity = Right)
            {
                for (int i = 0; i < 320 && Sim.X < x; i++)
                {
                    Sim.Step(i == 0 ? activity : Right);
                    Sample();
                }
            }
            Place(8);
            Sample();
            MoveTo(231);
            MoveTo(441, Jump | Right);
            MoveTo(548, Slide | Right);
            MoveTo(620);
            MoveTo(745, Interact | Right);
            MoveTo(MeasureSim.RightWall - 8, Jump | Right);
            string id = "camera/" + (night ? "night" : "day");
            Check(id + "/dimensions", view.Target.width == Width && view.Target.height == Height,
                $"{view.Target.width}x{view.Target.height}", $"{Width}x{Height}", "px");
            Check(id + "/route", Sim.X >= MeasureSim.RightWall - 8 && Sim.Falls == 0, $"{Sim.X}/{Sim.Falls}",
                $"{MeasureSim.RightWall - 8}/0", "x/pit resets");
            Check(id + "/grid", tiles.Length > 0 && offGrid == 0, offGrid, 0, "fractional positions");
            Check(id + "/palette", offPalette.Count == 0, offPalette.Count, 0, "unique off-palette colors",
                note: $"{frames} captures. First colors (packed ABGR): {string.Join(",", offPalette.Take(10).Select(c => c.ToString("X8")))}");
        }

        [TestCase("Ranger"), TestCase("Knight")]
        public void Shots(string name)
        {
            NewView(name);
            var locations = new[]
            {
                ("start", MeasureSim.StartX, MeasureSim.GroundTop),
                ("chest", MeasureSim.ChestX, MeasureSim.GroundTop),
                ("steps", MeasureSim.StepA.x + 16, MeasureSim.StepA.y + MeasureSim.StepA.h),
                ("gap", MeasureSim.LowCeiling.x + 24, MeasureSim.GroundTop),
                ("door", MeasureSim.DoorX - 8, MeasureSim.GroundTop),
                ("platform", MeasureSim.Platform.x + 32, MeasureSim.Platform.y + MeasureSim.Platform.h)
            };
            int frame = 0;
            string FramePath(int index) => $"shots/demo_{actor}/{index:D4}.png";
            foreach (bool night in new[] { true, false })
            {
                view.SetNight(night);
                string light = night ? "night" : "day";
                foreach (var (location, x, y) in locations)
                {
                    Reset();
                    Place(x, y);
                    if (location == "gap") Sim.Step(Down);
                    string path = $"shots/{actor}_{light}_{location}.png";
                    Shot(path);
                    Record("shot/" + light + "/" + location, "INFO", "320x208", "px", evidence: OutputEvidence(path));
                }
                Reset(anticipation: true);
                int firstFrame = frame;
                Shot(FramePath(frame++));
                foreach (var buttons in DemoSteps())
                {
                    Sim.Step(buttons);
                    if (Sim.Steps * Step % 50 == 0) Shot(FramePath(frame++));
                }
                Record("shot/demo/" + light, "INFO", frame - firstFrame, "frames", evidence: OutputEvidence(FramePath(firstFrame)),
                    note: "One frame every 50 ms from time zero");
            }
        }

        string OutputEvidence(string path) => string.IsNullOrWhiteSpace(output) ? "" : path;
    }
}
