using System;
using System.Collections.Generic;
using UnityEngine;
using static LumaMeasure.MeasureButtons;

namespace LumaMeasure
{
    public sealed class MeasureView : MonoBehaviour
    {
        public MeasureSim Sim;
        public string Actor = "Ranger";
        public bool Night, ManualStep, House;
        /// <summary>The scene brings its own backdrop (T16D): no Gothic layers, no temporary sky; Night is only a flag.</summary>
        public bool OwnBackdrop;
        /// <summary>Left edge of the camera in map pixels, set every frame.</summary>
        public int CameraLeft { get; private set; }
        public string InteractionHint;
        /// <summary>A finished game (T17): it reads R and N itself, and the keys that only measure are off.</summary>
        public bool Game;
        /// <summary>After every simulation step, so a short strike frame is never skipped between two pictures.</summary>
        public event Action Stepped;
        SpriteRenderer mistfen;
        public RenderTexture Target;
        /// <summary>Set before the view wakes up to play on a map instead of the T15 measuring course.</summary>
        public MeasureTerrain Terrain;

        internal bool ProbeActive { get; set; }
        internal bool DemoRunning => demo != null;
        internal double DroppedMs => droppedMs;
        internal static int FrameCapCount => Caps.Length;

        static readonly string[] LayerNames = { "sky", "far", "mid", "near" };
        static readonly double[] Parallax = { 0, 0.2, 0.45, 0.7 };
        static readonly int[] Caps = { -1, 30, 60, 120 };
        static readonly (KeyCode key, MeasureButtons button)[] Keys =
        {
            (KeyCode.A, Left), (KeyCode.LeftArrow, Left), (KeyCode.D, Right), (KeyCode.RightArrow, Right),
            (KeyCode.S, Down), (KeyCode.DownArrow, Down), (KeyCode.Space, Jump), (KeyCode.LeftShift, Dash),
            (KeyCode.C, Slide), (KeyCode.J, Attack), (KeyCode.E, Interact), (KeyCode.Alpha1, Hurt),
            (KeyCode.Alpha2, HurtAuto), (KeyCode.Alpha3, Death)
        };

        readonly Dictionary<string, Texture2D> textures = new Dictionary<string, Texture2D>();
        readonly Dictionary<string, Sprite> sprites = new Dictionary<string, Sprite>();
        readonly Dictionary<string, bool> nightActors = new Dictionary<string, bool>();
        readonly SpriteRenderer[,] backgrounds = new SpriteRenderer[4, 2];
        readonly Queue<double> frameTimes = new Queue<double>();
        MeasureManifest data;
        Camera worldCamera;
        RenderTexture ownedTarget;
        SpriteRenderer player, chest, door;
        Sprite chestClosed, chestOpen, doorClosed, doorOpen;
        /// <summary>The measuring text over the picture, H. A game with its own HUD starts without it.</summary>
        [NonSerialized] public bool DebugHud = true;
        /// <summary>The player stands still while a menu has the keys. R, N, Tab and Esc keep working.</summary>
        public bool InputLocked { get => inputLocked; set { inputLocked = value; if (value) pending = None; } }
        bool inputLocked;
        /// <summary>Skips this many simulation steps, for a blow that lands. Nothing calls it in the T15 course, so its numbers stay.
        /// A key pressed meanwhile counts with the first step after it.</summary>
        public void Freeze(int steps) => frozen = Math.Max(frozen, steps);
        public bool Frozen => frozen > 0;
        int frozen;
        bool thawed;
        MeasureButtons lastHeld, forced;
        /// <summary>The game presses a button for one step, for example Hurt when something touches the player.</summary>
        public void Force(MeasureButtons button) => forced |= button;
        bool shownNight;
        int cap, demoIndex, demoLeft;
        double accumulatedMs, droppedMs, fpsSeconds;
        MeasureButtons pending;
        List<(MeasureButtons buttons, int steps)> demo;
        List<string> demoSnapshots;

        void Awake()
        {
            data = MeasureManifest.Load();
            worldCamera = new GameObject("Pixel camera").AddComponent<Camera>();
            worldCamera.transform.SetParent(transform, false);
            worldCamera.orthographic = true;
            worldCamera.orthographicSize = data.cameraH / (2f * data.ppu);
            worldCamera.aspect = (float)data.cameraW / data.cameraH;
            worldCamera.clearFlags = CameraClearFlags.SolidColor;
            worldCamera.backgroundColor = Color.black;
            worldCamera.allowHDR = false;
            worldCamera.allowMSAA = false;
            if (Target == null || Target.width != data.cameraW || Target.height != data.cameraH || Target.depth != 24)
                Target = ownedTarget = new RenderTexture(data.cameraW, data.cameraH, 24, RenderTextureFormat.ARGB32);
            Target.filterMode = FilterMode.Point;
            Target.antiAliasing = 1;
            Target.useMipMap = false;
            Target.wrapMode = TextureWrapMode.Clamp;
            worldCamera.targetTexture = Target;

            if (!OwnBackdrop)
            {
                for (int i = 0; i < LayerNames.Length; i++)
                    for (int j = 0; j < backgrounds.GetLength(1); j++)
                        backgrounds[i, j] = Place(LayerNames[i], null, 0, 0, -100 + i * 10);
                if (House) mistfen = Place("Mistfen", Image("mistfen", Vector2.zero), 0, 0, -1);
            }
            SetNight(Night);
            if (Terrain == null) DrawCourse();
            player = Place("Actor", null, 0, 0, 10);
            Select(Actor);
        }

        void DrawCourse()
        {
            DrawGround(MeasureSim.GroundLeft);
            DrawGround(MeasureSim.GroundRight);
            DrawGround(MeasureSim.StepA);
            DrawGround(MeasureSim.StepB);
            DrawFill(MeasureSim.CeilingFill);
            DrawFill(MeasureSim.DoorLintel);

            var platform = MeasureSim.Platform;
            for (int i = 0; i < platform.w / 16; i++)
            {
                string tile = i == 0 ? "platform_l" : i == platform.w / 16 - 1 ? "platform_r" : "platform_m";
                Place(tile, Tile(tile, platform.h), platform.x + i * 16, platform.y, -10);
            }

            var roof = MeasureSim.LowCeiling;
            Place("low_ceiling", Image("low_ceiling", Vector2.zero), roof.x, roof.y, -10);
            var leaf = MeasureSim.DoorLeaf;
            var bottomCenter = new Vector2(0.5f, 0);
            var chestPivot = new Vector2(data.chestPivotX / 32f, (32 - data.chestPivotY) / 32f);
            chestClosed = Image("chest_closed", chestPivot);
            chestOpen = Image("chest_open", chestPivot);
            doorClosed = Image("door_closed", Vector2.zero);
            doorOpen = Image("door_open", Vector2.zero);
            Place("door_frame_back", Image("door_frame_back", bottomCenter), leaf.x + leaf.w / 2, leaf.y, -20);
            Place("door_frame_front", Image("door_frame_front", bottomCenter), leaf.x + leaf.w / 2, leaf.y, 20);
            door = Place("Door leaf", doorClosed, leaf.x, leaf.y, -5);
            chest = Place("Chest", chestClosed, MeasureSim.ChestX, MeasureSim.GroundTop, 0);
            var foreground = Image("foreground", bottomCenter);
            Place("Foreground", foreground, 208, MeasureSim.GroundTop, 21);
            Place("Foreground", foreground, 704, MeasureSim.GroundTop, 21);
        }

        void Start()
        {
            if (!ManualStep) ApplyCap();
        }

        public void Select(string actor)
        {
            if (data == null) { Actor = actor; return; }
            var next = new MeasureSim(data, actor, Terrain);
            if (Sim != null)
            {
                next.AuthoredJump = Sim.AuthoredJump;
                next.Anticipation = Sim.Anticipation;
                next.Links = Sim.Links;
                next.StepUp = Sim.StepUp;
            }
            Actor = actor;
            Sim = next;
            ClearInput();
            Apply();
        }

        public void SetNight(bool night)
        {
            Night = night;
            if (data == null) return;
            shownNight = night;
            if (mistfen) mistfen.enabled = !night;
            for (int i = 0; i < LayerNames.Length && !OwnBackdrop; i++)
            {
                var sprite = Image(LayerNames[i] + (Night ? "_night" : "_day"), Vector2.zero);
                for (int j = 0; j < backgrounds.GetLength(1); j++) backgrounds[i, j].sprite = sprite;
            }
        }

        public void Apply()
        {
            if (shownNight != Night) SetNight(Night);
            player.sprite = ActorSprite(Sim.ClipName, Sim.Frame);
            player.flipX = Sim.Facing < 0;
            Move(player.transform, Sim.X, Sim.Y - Sim.Lift, 0);
            if (Terrain == null)
            {
                chest.sprite = Sim.ChestOpen ? chestOpen : chestClosed;
                door.sprite = Sim.DoorOpen ? doorOpen : doorClosed;
            }

            int halfWidth = data.cameraW / 2;
            int centre = Mathf.Clamp(Pixel(Sim.X), halfWidth, (Terrain == null ? MeasureSim.WorldWidth : Terrain.Width) - halfWidth);
            Move(worldCamera.transform, centre, MeasureSim.WorldHeight / 2, -10);
            int left = centre - halfWidth;
            CameraLeft = left;
            for (int i = 0; i < LayerNames.Length && !OwnBackdrop; i++)
            {
                int width = (int)backgrounds[i, 0].sprite.rect.width;
                int start = left - Pixel(left * Parallax[i]) % width;
                for (int j = 0; j < backgrounds.GetLength(1); j++)
                    Move(backgrounds[i, j].transform, start + j * width, 0, 0);
            }
        }

        public Texture2D Capture()
        {
            Apply();
            var old = RenderTexture.active;
            try
            {
                worldCamera.Render();
                RenderTexture.active = Target;
                var result = new Texture2D(data.cameraW, data.cameraH, TextureFormat.RGBA32, false)
                    { filterMode = FilterMode.Point };
                result.ReadPixels(new Rect(0, 0, data.cameraW, data.cameraH), 0, 0);
                result.Apply(false);
                return result;
            }
            finally { RenderTexture.active = old; }
        }

        void Update()
        {
            double delta = Time.unscaledDeltaTime;
            MeasureFps(delta);
            if (ManualStep) return;
            MeasureButtons held = None, pressed = None;
            if (!ProbeActive) ReadInput(out held, out pressed);
            Advance(delta, held, pressed);
            Apply();
        }

        void ReadInput(out MeasureButtons held, out MeasureButtons pressed)
        {
            if (!Game)
            {
                if (Input.GetKeyDown(KeyCode.R)) { Sim.Reset(); ClearInput(); }
                if (Input.GetKeyDown(KeyCode.Tab)) Select(Actor == "Ranger" ? "Knight" : "Ranger");
                if (Input.GetKeyDown(KeyCode.N)) SetNight(!Night);
                if (Input.GetKeyDown(KeyCode.K) && Actor == "Ranger") Sim.Links = !Sim.Links;
                if (Input.GetKeyDown(KeyCode.G)) Sim.AuthoredJump = !Sim.AuthoredJump;
                if (Input.GetKeyDown(KeyCode.L)) Sim.Anticipation = !Sim.Anticipation;
                if (Terrain != null && Input.GetKeyDown(KeyCode.B)) Sim.StepUp = !Sim.StepUp;
            }
            if (Terrain == null && Input.GetKeyDown(KeyCode.F2)) StartDemo();
            if (Input.GetKeyDown(KeyCode.F3)) SetFrameCap((cap + 1) % Caps.Length);
            if (Input.GetKeyDown(KeyCode.H)) DebugHud = !DebugHud;
            // In a browser Esc leaves full screen, and quitting would only freeze the page.
            if (Input.GetKeyDown(KeyCode.Escape) && Application.platform != RuntimePlatform.WebGLPlayer) Application.Quit();

            held = pressed = None;
            if (InputLocked) return;
            foreach (var binding in Keys)
            {
                if (Game && binding.button >= Hurt) continue;
                if (Input.GetKey(binding.key)) held |= binding.button;
                if (Input.GetKeyDown(binding.key)) pressed |= binding.button;
            }
        }

        public void Step(MeasureButtons held)
        {
            held |= forced;
            forced = None;
            Sim.Step(held);
            Stepped?.Invoke();
        }

        public void Advance(double seconds, MeasureButtons held, MeasureButtons pressed)
        {
            pending |= pressed;
            accumulatedMs += seconds * 1000;
            if (accumulatedMs > 250)
            {
                droppedMs += accumulatedMs - 250;
                accumulatedMs = 250;
            }
            while (accumulatedMs + 1e-8 >= MeasureSim.StepMs)
            {
                accumulatedMs = Math.Max(0, accumulatedMs - MeasureSim.StepMs);
                if (frozen > 0) { frozen--; thawed = true; continue; }
                // A key let go and pressed again during the freeze is still down for the simulation: one step without it makes it a new press.
                var again = thawed ? pending & lastHeld : None;
                thawed = false;
                if (demo == null) Step(lastHeld = (held | pending) & ~again);
                else
                {
                    Step(demo[demoIndex].buttons);
                    demoSnapshots?.Add(Sim.Snapshot());
                    if (--demoLeft == 0)
                    {
                        if (++demoIndex == demo.Count)
                        {
                            demo = null;
                            demoSnapshots = null;
                        }
                        else demoLeft = demo[demoIndex].steps;
                    }
                }
                pending = again;
            }
        }

        internal void StartDemo(List<string> snapshots = null)
        {
            Sim.Reset();
            ClearInput();
            Sim.Anticipation = true;
            Sim.AuthoredJump = false;
            demo = DemoInput();
            demoLeft = demo[0].steps;
            demoSnapshots = snapshots;
        }

        public static List<(MeasureButtons buttons, int steps)> DemoInput() =>
            new List<(MeasureButtons buttons, int steps)>
            {
                (None, 20), (Attack, 1), (None, 150),
                (Right, 15), (Hurt, 1), (None, 150),
                (Right, 15), (HurtAuto, 1), (None, 150),
                (Right, 66), (Interact, 1), (None, 25),
                (Down, 80), (None, 80), (Jump, 1), (None, 145), (Dash, 1), (None, 140),
                (Jump | Right, 1), (Right, 100), (None, 100),
                (Right, 210), (Down, 60), (Down | Slide, 1), (None, 120),
                (Right, 70), (Interact, 1), (Right, 70), (None, 30), (Death, 1), (None, 200)
            };

        void ClearInput()
        {
            pending = lastHeld = forced = None;
            thawed = false;
            frozen = 0;
            accumulatedMs = 0;
            demo = null;
            demoSnapshots = null;
            demoIndex = demoLeft = 0;
        }

        internal void SetFrameCap(int index)
        {
            cap = index;
            ApplyCap();
        }

        internal static string FrameCapName(int index) => index == 0 ? "VSync" : Caps[index].ToString();

        void ApplyCap()
        {
            QualitySettings.vSyncCount = cap == 0 ? 1 : 0;
            Application.targetFrameRate = Caps[cap];
        }

        void MeasureFps(double seconds)
        {
            if (seconds <= 0) return;
            fpsSeconds += seconds;
            frameTimes.Enqueue(seconds);
            while (fpsSeconds - frameTimes.Peek() >= 1) fpsSeconds -= frameTimes.Dequeue();
        }

        void OnGUI()
        {
            if (Event.current.type != EventType.Repaint || Target == null) return;
            int scale = Mathf.Max(1, Mathf.Min(Screen.width / Target.width, Screen.height / Target.height));
            int width = Target.width * scale, height = Target.height * scale;
            int x = Mathf.FloorToInt((Screen.width - width) / 2f), y = Mathf.FloorToInt((Screen.height - height) / 2f);
            var color = GUI.color;
            GUI.color = Color.black;
            GUI.DrawTexture(new Rect(0, 0, Screen.width, Screen.height), Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.DrawTexture(new Rect(x, y, width, height), Target, ScaleMode.StretchToFill, false);
            if (DebugHud)
            {
                float hudWidth = Mathf.Min(Screen.width, 600);
                int hudY = y >= 106 ? 0 : Mathf.Max(0, y);
                var area = new Rect(Mathf.Max(0, x), hudY, hudWidth, 106);
                GUI.color = new Color(0, 0, 0, 0.85f);
                GUI.DrawTexture(area, Texture2D.whiteTexture);
                GUI.color = Color.white;
                double fps = fpsSeconds > 0 ? frameTimes.Count / fpsSeconds : 0;
                GUI.Label(new Rect(area.x + 8, area.y + 3, area.width - 16, area.height),
                    $"{fps:F1} FPS ({FrameCapName(cap)})  |  {Actor}  |  {Sim.State}  |  {HudClip()} / khung {Sim.Frame}\n" +
                    $"Đêm {OnOff(Night)}  ·  Nối {OnOff(Actor == "Ranger" && Sim.Links)}  ·  Nhảy gốc {OnOff(Sim.AuthoredJump)}  ·  Lấy đà {OnOff(Sim.Anticipation)}  ·  Bỏ {droppedMs:F1} ms\n" +
                    "A/D hoặc ←/→ Chạy  ·  Space Nhảy  ·  S/↓ Cúi  ·  Shift Lướt  ·  C Trượt  ·  J Đánh\n" +
                    (Game ? "E Tương tác  ·  I Túi đồ  ·  R Chơi lại  ·  N Ngày/đêm  ·  M Mưa  ·  V Âm lượng  ·  F3 FPS  ·  H HUD  ·  Esc Thoát" : (Terrain == null || House ? "E Tương tác" : "S+Space Xuống bến") + $"  ·  1 Hurt A  ·  2 Hurt B{(Sim.HasHurtAuto ? "" : " (thiếu clip)")}  ·  3 Chết  ·  R Đặt lại  ·  Tab Nhân vật  ·  N Ngày/đêm{(OwnBackdrop ? "  ·  M Mưa" : "")}\n" +
                    "K Nối  ·  G Nhảy gốc  ·  L Lấy đà  ·  " + (Terrain == null ? "F2 Demo" : $"B Tự bước bậc 8 px: {OnOff(Sim.StepUp)}") + "  ·  F3 FPS  ·  H HUD  ·  Esc Thoát\n" +
                    (House ? InteractionHint : Terrain == null ? "Hình có nhãn TẠM không phải asset" : "Nền lâu đài và trăng là hình TẠM")));
            }
            GUI.color = color;
        }

        string HudClip() => Sim.ClipName == "Hurt" ? "Hurt A" : Sim.ClipName == "HurtAuto" ? "Hurt B" : Sim.ClipName;
        static string OnOff(bool on) => on ? "bật" : "tắt";

        Sprite ActorSprite(string name, int frame)
        {
            var clip = data.Clip(Actor, name);
            string image = Night && OwnBackdrop && NightActor(clip.image) ? clip.image + "_night" : clip.image;
            // pivotX is the left edge of its column facing right, and the mirrored column's right edge when flipped.
            return Slice(image, frame, new Rect(clip.w * frame, 0, clip.w, clip.h),
                new Vector2((float)clip.pivotX / clip.w, (float)(clip.h - clip.soleEdge) / clip.h));
        }

        /// <summary>Only the T16E play build exports night sheets of the player characters.</summary>
        bool NightActor(string image)
        {
            if (!nightActors.TryGetValue(image, out bool has)) nightActors.Add(image, has = Resources.Load<Texture2D>("T15/" + image + "_night") != null);
            return has;
        }

        Sprite Image(string name, Vector2 pivot)
        {
            var texture = Texture(name);
            return Slice(name, 0, new Rect(0, 0, texture.width, texture.height), pivot);
        }

        Sprite Tile(string name, int height = 16)
        {
            string key = name + "/" + height;
            if (sprites.TryGetValue(key, out var sprite)) return sprite;
            var tile = Array.Find(data.tiles, t => t.name == name);
            var atlas = Texture("tiles");
            sprite = Sprite.Create(atlas, new Rect(tile.x, atlas.height - tile.y - height, tile.w, height),
                Vector2.zero, data.ppu, 0, SpriteMeshType.FullRect);
            sprites.Add(key, sprite);
            return sprite;
        }

        Sprite Slice(string image, int frame, Rect rect, Vector2 pivot)
        {
            string key = image + "/" + frame;
            if (!sprites.TryGetValue(key, out var sprite))
            {
                sprite = Sprite.Create(Texture(image), rect, pivot, data.ppu, 0, SpriteMeshType.FullRect);
                sprites.Add(key, sprite);
            }
            return sprite;
        }

        Texture2D Texture(string name)
        {
            if (!textures.TryGetValue(name, out var texture))
            {
                texture = Resources.Load<Texture2D>("T15/" + name);
                if (texture == null) throw new InvalidOperationException("Missing Resources/T15/" + name);
                textures.Add(name, texture);
            }
            return texture;
        }

        void DrawGround((int x, int y, int w, int h) r)
        {
            DrawFill((r.x, r.y, r.w, r.h - 16));
            for (int i = 0; i < r.w / 16; i++)
            {
                string name = i == 0 ? "ground_top_l" : i == r.w / 16 - 1 ? "ground_top_r" : "ground_top_m" + i % 3;
                Place(name, Tile(name), r.x + i * 16, r.y + r.h - 16, -10);
            }
        }

        void DrawFill((int x, int y, int w, int h) r)
        {
            for (int y = 0; y < r.h; y += 16)
                for (int x = 0; x < r.w; x += 16)
                {
                    int height = Math.Min(16, r.h - y);
                    string name = "stone_fill_" + ((x / 16 + y / 16) % 3);
                    Place(name, Tile(name, height), r.x + x, r.y + y, -10);
                }
        }

        SpriteRenderer Place(string name, Sprite sprite, int x, int y, int order)
        {
            var renderer = new GameObject(name).AddComponent<SpriteRenderer>();
            renderer.transform.SetParent(transform, false);
            renderer.sprite = sprite;
            renderer.sortingOrder = order;
            Move(renderer.transform, x, y, 0);
            return renderer;
        }

        void Move(Transform item, double x, double y, float z) =>
            item.localPosition = new Vector3((float)Pixel(x) / data.ppu, (float)Pixel(y) / data.ppu, z);

        static int Pixel(double value) => (int)Math.Floor(value + 0.5);

        void OnDestroy()
        {
            foreach (var sprite in sprites.Values) Destroy(sprite);
            if (ownedTarget != null)
            {
                ownedTarget.Release();
                Destroy(ownedTarget);
            }
        }
    }
}
