using System;
using System.Globalization;

namespace LumaMeasure
{
    [Flags]
    public enum MeasureButtons
    {
        None = 0, Left = 1, Right = 2, Down = 4, Jump = 8, Dash = 16, Slide = 32,
        Attack = 64, Interact = 128, Hurt = 256, HurtAuto = 512, Death = 1024
    }

    public enum MeasureState
    {
        Idle, Run, Launch, Rise, Apex, Fall, Land, Crouch, Dash, Slide, Attack, Hurt, Death
    }

    public sealed partial class MeasureSim
    {
        public const int StepMs = 10, WorldWidth = 960, WorldHeight = 208, GroundTop = 48;
        public const int ChestX = 176, StartX = 80, RespawnX = 720, RightWall = 944, DoorX = 640;
        public static readonly (int x, int y, int w, int h) GroundLeft = (0, 0, 752, GroundTop);
        public static readonly (int x, int y, int w, int h) GroundRight = (800, 0, 160, GroundTop);
        public static readonly (int x, int y, int w, int h) StepA = (240, GroundTop, 32, 16);
        public static readonly (int x, int y, int w, int h) StepB = (272, GroundTop, 32, 32);
        public static readonly (int x, int y, int w, int h) Platform = (336, 80, 64, 8);
        public static readonly (int x, int y, int w, int h) LowCeiling = (464, 88, 48, 48);
        public static readonly (int x, int y, int w, int h) CeilingFill = (464, 136, 48, 72);
        public static readonly (int x, int y, int w, int h) DoorLintel = (DoorX, 112, 32, 96);
        public static readonly (int x, int y, int w, int h) DoorLeaf = (DoorX, GroundTop, 32, 64);

        const double Dt = StepMs / 1000.0, Epsilon = 1e-8;
        static readonly (int x, int y, int w, int h)[] Solids =
            { GroundLeft, GroundRight, StepA, StepB, LowCeiling, CeilingFill, DoorLintel, DoorLeaf };

        readonly MeasureManifest data;
        readonly string actor;
        readonly MeasureClip jump;
        readonly int standing, crouching, sliding;
        readonly double authoredHeight;
        MeasureClip clip, link;
        MeasureButtons previous;
        int first, last, duration, clipMs, linkFirst, linkLast, linkMs, travelMs;
        int jumpPressed, leftGround;
        bool loop, releasing;
        double takeoff, gravity;

        public bool AuthoredJump, Links, Anticipation;
        public double X { get; private set; }
        public double Y { get; private set; }
        public double VelX { get; private set; }
        public double VelY { get; private set; }
        public int Facing { get; private set; }
        public MeasureState State { get; private set; }
        public bool Grounded { get; private set; }
        public bool ChestOpen { get; private set; }
        public bool DoorOpen { get; private set; }
        public int Steps { get; private set; }
        public int Falls { get; private set; }
        public string ClipName => link == null ? clip.name : link.name;
        public int Frame => link == null ? BodyFrame : LinkFrame;
        public int ClipMs => clipMs;
        public int LinkFrame => link == null ? -1 : FrameAt(link, linkFirst, linkLast, linkMs);
        public int LiftoffStep { get; private set; }
        public int StateSteps { get; private set; }
        /// <summary>Counts attacks, so one swing can hit a target only once.</summary>
        public int Swing { get; private set; }
        public int ColliderHeight { get; private set; }
        public int ColliderHalfWidth => 8;
        internal bool HasHurtAuto { get; }

        int TimedFrame => FrameAt(clip, first, last, clipMs);
        int BodyFrame => State == MeasureState.Slide && ColliderHeight == sliding ? Math.Min(3, TimedFrame) : TimedFrame;
        bool Traveling => State == MeasureState.Dash || State == MeasureState.Slide;
        bool Locked => Traveling || State == MeasureState.Attack || State == MeasureState.Hurt || State == MeasureState.Death;
        bool Finished => clipMs >= duration;

        public MeasureSim(MeasureManifest data, string actor) : this(data, actor, null, true) { }

        MeasureSim(MeasureManifest data, string actor, MeasureTerrain terrain, bool _)
        {
            this.terrain = terrain;
            this.data = data;
            this.actor = actor;
            jump = data.Clip(actor, "Jump");
            HasHurtAuto = Array.Exists(data.clips, c => c.actor == actor && c.name == "HurtAuto");
            foreach (var frame in jump.frames) authoredHeight = Math.Max(authoredHeight, Math.Abs((double)frame.dy));
            standing = actor == "Ranger" ? 52 : 45;
            crouching = actor == "Ranger" ? 38 : 32;
            sliding = actor == "Ranger" ? 36 : 30;
            Reset();
        }

        public void Reset()
        {
            X = StartX;
            Y = GroundTop;
            VelX = VelY = 0;
            Facing = 1;
            Grounded = true;
            ChestOpen = DoorOpen = false;
            Steps = Falls = 0;
            LiftoffStep = jumpPressed = leftGround = -1;
            previous = MeasureButtons.None;
            ColliderHeight = standing;
            if (terrain != null) PlaceOnTerrain();
            SetJumpPhysics();
            Enter(MeasureState.Idle);
            link = null;
        }

        /// <summary>The map pixels the weapon covers in the frame on screen: left, bottom, width, height. Width 0 when it does not strike.</summary>
        public (int x, int y, int w, int h) HitBox
        {
            get
            {
                if (State != MeasureState.Attack || link != null) return default;
                var f = clip.frames[BodyFrame];
                if (f.hitW <= 0) return default;
                int x = (int)Math.Floor(X + 0.5), left = f.hitX - clip.pivotX;
                return (Facing > 0 ? x + left : x - left - f.hitW, (int)Math.Floor(Y + 0.5) + clip.soleEdge - f.hitY - f.hitH, f.hitW, f.hitH);
            }
        }

        public string Snapshot() => string.Format(CultureInfo.InvariantCulture,
            "X={0:R};Y={1:R};VelX={2:R};VelY={3:R};Facing={4};State={5};Grounded={6};ChestOpen={7};DoorOpen={8};" +
            "Steps={9};Falls={10};ClipName={11};Frame={12};ClipMs={13};LinkFrame={14};LiftoffStep={15};StateSteps={16};" +
            "ColliderHeight={17};ColliderHalfWidth={18};AuthoredJump={19};Links={20};Anticipation={21}",
            X, Y, VelX, VelY, Facing, State, Grounded, ChestOpen, DoorOpen, Steps, Falls,
            ClipName, Frame, ClipMs, LinkFrame, LiftoffStep, StateSteps, ColliderHeight,
            ColliderHalfWidth, AuthoredJump, Links, Anticipation);

        public void Step(MeasureButtons held)
        {
            Steps++;
            var pressed = held & ~previous;
            previous = held;
            int direction = (Has(held, MeasureButtons.Right) ? 1 : 0) - (Has(held, MeasureButtons.Left) ? 1 : 0);
            bool down = Has(held, MeasureButtons.Down);
            double startX = X;
            if (StateSteps > 0) AdvanceClock();
            if (!Locked && direction != 0) Facing = direction;

            if (State != MeasureState.Death)
            {
                if (Has(pressed, MeasureButtons.Death)) Enter(MeasureState.Death);
                else if (Has(pressed, MeasureButtons.Hurt)) Enter(MeasureState.Hurt, "Hurt");
                else if (HasHurtAuto && Has(pressed, MeasureButtons.HurtAuto)) Enter(MeasureState.Hurt, "HurtAuto");
                else
                {
                    if (!Grounded && Has(pressed, MeasureButtons.Jump)) jumpPressed = Steps;
                    ChooseAction(pressed, direction, down);
                }
            }

            if (State != MeasureState.Death)
            {
                if (Traveling) MoveTravel();
                else if (!Locked && State != MeasureState.Crouch) MoveX(direction * 100 * Dt, false);
                if (Grounded && !Supported()) LeaveGround();
                if (!Grounded)
                {
                    bool landed = MoveAir();
                    if (landed && State != MeasureState.Hurt)
                    {
                        Enter(MeasureState.Land);
                        ChooseAction(pressed & ~MeasureButtons.Interact, direction, down);
                    }
                    else if (landed)
                    {
                        jumpPressed = -1;
                    }
                    else if (State == MeasureState.Rise || State == MeasureState.Apex)
                    {
                        var phase = VelY > takeoff * 0.25 ? MeasureState.Rise :
                            VelY < -takeoff * 0.25 ? MeasureState.Fall : MeasureState.Apex;
                        if (State != phase) Enter(phase);
                    }
                }
                if (Y < -32 || Drowned)
                {
                    Falls++;
                    X = terrain == null ? RespawnX : safeX;
                    Y = terrain == null ? GroundTop : safeY;
                    startX = X;
                    VelY = 0;
                    Grounded = true;
                    ColliderHeight = standing;
                    jumpPressed = leftGround = -1;
                    Enter(MeasureState.Idle);
                }
            }
            if (terrain != null) AfterTerrainStep();
            VelX = (X - startX) / Dt;
            StateSteps++;
        }

        void ChooseAction(MeasureButtons pressed, int direction, bool down)
        {
            if (Traveling && travelMs >= duration)
            {
                if (State == MeasureState.Slide && Blocked(X, Y, standing))
                {
                    Enter(MeasureState.Crouch);
                    clipMs = Length(clip, 0, 1);
                }
                else Enter(GroundPose(direction, down));
            }
            if ((State == MeasureState.Attack || State == MeasureState.Hurt) && Finished)
                Enter(Grounded ? GroundPose(direction, down) : MeasureState.Fall);
            if (Locked) return;
            if (direction != 0) Facing = direction;

            if (State == MeasureState.Launch)
            {
                if (StateSteps * StepMs >= duration) LiftOff();
                return;
            }
            bool buffered = jumpPressed >= 0 && Steps - jumpPressed <= 100 / StepMs;
            bool coyote = leftGround >= 0 && Steps - leftGround <= 80 / StepMs;
            bool standFits = !Blocked(X, Y, standing);
            if ((Has(pressed, MeasureButtons.Jump) || buffered) && (Grounded || coyote) && standFits)
            {
                jumpPressed = -1;
                if (down && DropThrough()) return;
                if (Anticipation && Grounded) Enter(MeasureState.Launch);
                else LiftOff();
                return;
            }
            if (Grounded)
            {
                if (Has(pressed, MeasureButtons.Slide)) { Enter(MeasureState.Slide); return; }
                if (State != MeasureState.Crouch && standFits)
                {
                    if (Has(pressed, MeasureButtons.Dash)) { Enter(MeasureState.Dash); return; }
                    if (Has(pressed, MeasureButtons.Attack)) { Enter(MeasureState.Attack); return; }
                }
            }
            if (Has(pressed, MeasureButtons.Interact)) Interact();
            if (!Grounded) return;

            if (State == MeasureState.Crouch)
            {
                if (down || !standFits)
                {
                    if (releasing)
                    {
                        Enter(MeasureState.Crouch);
                        clipMs = Length(clip, 0, 1);
                    }
                    if (!standFits) clipMs = Length(clip, 0, 1);
                }
                else if (!releasing)
                {
                    releasing = true;
                    SetRange(3, 5, false);
                }
                else if (Finished) Enter(MeasureState.Idle);
                return;
            }
            if (State == MeasureState.Land && !Finished && direction == 0 && !down && standFits) return;
            var pose = GroundPose(direction, down);
            if (State != pose) Enter(pose);
        }

        MeasureState GroundPose(int direction, bool down) =>
            down || Blocked(X, Y, standing) ? MeasureState.Crouch : direction == 0 ? MeasureState.Idle : MeasureState.Run;

        void SetJumpPhysics()
        {
            double height = AuthoredJump ? authoredHeight : 40;
            double seconds = AuthoredJump ? 0.4 : 0.3;
            takeoff = 2 * height / seconds;
            gravity = takeoff / seconds;
        }

        void LiftOff()
        {
            SetJumpPhysics();
            Grounded = false;
            leftGround = -1;
            VelY = takeoff;
            LiftoffStep = Steps;
            Enter(MeasureState.Rise);
        }

        void LeaveGround()
        {
            Grounded = false;
            leftGround = Steps;
            SetJumpPhysics();
            if (State != MeasureState.Hurt) Enter(MeasureState.Fall);
        }

        bool MoveAir()
        {
            double accelerating = gravity > 0 ? Math.Min(Dt, (VelY + 400) / gravity) : Dt;
            double delta = VelY * accelerating - 0.5 * gravity * accelerating * accelerating
                - 400 * (Dt - accelerating);
            VelY = Math.Max(-400, VelY - gravity * accelerating);
            if (terrain != null) return TerrainMoveAir(delta);
            int count = Math.Max(1, (int)Math.Ceiling(Math.Abs(delta)));
            double step = delta / count;
            for (int i = 0; i < count; i++)
            {
                double next = Y + step;
                for (int j = 0; j < Solids.Length; j++)
                    if (!DoorOpen || j != Solids.Length - 1) next = ClipY(Solids[j], next, step);
                if (step < 0) next = ClipY(Platform, next, step);
                bool hit = Math.Abs(next - (Y + step)) > Epsilon;
                Y = next;
                if (step < 0 && (hit || Supported()))
                {
                    VelY = 0;
                    Grounded = true;
                    leftGround = -1;
                    return true;
                }
                if (hit)
                {
                    VelY = 0;
                    break;
                }
            }
            return false;
        }

        double ClipY((int x, int y, int w, int h) r, double next, double step)
        {
            if (!OverlapX(r, X)) return next;
            double top = r.y + r.h;
            if (step < 0 && Y >= top - Epsilon && next <= top + Epsilon) return top;
            double head = Y + ColliderHeight;
            if (step > 0 && head <= r.y + Epsilon && next + ColliderHeight >= r.y - Epsilon)
                return r.y - ColliderHeight;
            return next;
        }

        void MoveTravel()
        {
            int next = Math.Min(travelMs + StepMs, duration);
            double distance = TravelAt(next) - TravelAt(travelMs);
            travelMs = next;
            MoveX(distance * Facing, true);
        }

        double TravelAt(int ms)
        {
            var travel = clip.travel;
            int i = Math.Min(ms / 20, travel.Length - 1);
            return i == travel.Length - 1 ? travel[i] : travel[i] + (travel[i + 1] - travel[i]) * (ms % 20) / 20.0;
        }

        void MoveX(double delta, bool stopAtLedge)
        {
            if (terrain != null) { TerrainMoveX(delta, stopAtLedge); return; }
            int count = Math.Max(1, (int)Math.Ceiling(Math.Abs(delta)));
            double start = X;
            for (int i = 0; i < count; i++)
            {
                double target = start + delta * (i + 1) / count;
                double next = Math.Max(ColliderHalfWidth, Math.Min(RightWall - ColliderHalfWidth, target));
                for (int j = 0; j < Solids.Length; j++)
                {
                    var r = Solids[j];
                    if ((DoorOpen && j == Solids.Length - 1) || !OverlapY(r, Y, ColliderHeight)) continue;
                    if (delta > 0 && X + ColliderHalfWidth <= r.x + Epsilon)
                        next = Math.Min(next, r.x - ColliderHalfWidth);
                    if (delta < 0 && X - ColliderHalfWidth >= r.x + r.w - Epsilon)
                        next = Math.Max(next, r.x + r.w + ColliderHalfWidth);
                }
                X = next;
                if (stopAtLedge && !Supported()) break;
            }
        }

        bool Supported()
        {
            if (terrain != null) return TerrainSupported();
            for (int i = 0; i < Solids.Length; i++)
                if ((!DoorOpen || i != Solids.Length - 1) && OnTop(Solids[i])) return true;
            return OnTop(Platform);
        }

        bool OnTop((int x, int y, int w, int h) r) =>
            Math.Abs(Y - r.y - r.h) < Epsilon && OverlapX(r, X);

        bool OverlapX((int x, int y, int w, int h) r, double x) =>
            x + ColliderHalfWidth > r.x + Epsilon && x - ColliderHalfWidth < r.x + r.w - Epsilon;

        static bool OverlapY((int x, int y, int w, int h) r, double y, int height) =>
            y + height > r.y + Epsilon && y < r.y + r.h - Epsilon;

        bool Blocked(double x, double y, int height)
        {
            if (terrain != null) return !terrain.Fits(x, y, ColliderHalfWidth, height);
            for (int i = 0; i < Solids.Length; i++)
                if ((!DoorOpen || i != Solids.Length - 1) && OverlapX(Solids[i], x) && OverlapY(Solids[i], y, height))
                    return true;
            return false;
        }

        void Interact()
        {
            if (terrain != null) return;
            if (Math.Abs(X - ChestX) <= 24) ChestOpen = !ChestOpen;
            double edge = Math.Min(Math.Abs(X - DoorLeaf.x), Math.Abs(X - DoorLeaf.x - DoorLeaf.w));
            if (edge <= 24 && (!DoorOpen || !OverlapX(DoorLeaf, X) || !OverlapY(DoorLeaf, Y, ColliderHeight)))
                DoorOpen = !DoorOpen;
        }

        void Enter(MeasureState next, string name = null)
        {
            var from = State;
            State = next;
            StateSteps = travelMs = 0;
            if (next == MeasureState.Attack) Swing++;
            releasing = false;
            int range = (int)next - (int)MeasureState.Launch;
            clip = range >= 0 && range <= 4 ? jump : data.Clip(actor, name ?? next.ToString());
            if (clip == jump) SetRange(jump.ranges[range * 2], jump.ranges[range * 2 + 1],
                next == MeasureState.Rise || next == MeasureState.Fall);
            else SetRange(0, next == MeasureState.Crouch ? 2 : clip.frames.Length - 1,
                next == MeasureState.Idle || next == MeasureState.Run);
            link = null;
            ColliderHeight = next == MeasureState.Slide ? sliding : next == MeasureState.Crouch ? crouching :
                Blocked(X, Y, standing) ? ColliderHeight : standing;

            if (!Links || actor != "Ranger") return;
            if (from == MeasureState.Idle && next == MeasureState.Run) StartLink(0, 1);
            else if (from == MeasureState.Run && next == MeasureState.Idle) StartLink(2, 3);
            else if (from == MeasureState.Run && (next == MeasureState.Launch || next == MeasureState.Rise)) StartLink(4, 4);
            else if (from == MeasureState.Land && next == MeasureState.Run) StartLink(5, 5);
            else if (from == MeasureState.Run && next == MeasureState.Hurt) StartLink(6, 6);
            else if (from == MeasureState.Hurt && next == MeasureState.Idle) StartLink(7, 7);
            else if (from == MeasureState.Idle && next == MeasureState.Attack) StartLink(8, 8);
            else if (from == MeasureState.Attack && next == MeasureState.Idle) StartLink(9, 9);
        }

        void SetRange(int start, int end, bool repeats)
        {
            first = start;
            last = end;
            duration = Length(clip, first, last);
            loop = repeats;
            clipMs = 0;
        }

        void StartLink(int start, int end)
        {
            link = data.Clip(actor, "Links");
            linkFirst = start;
            linkLast = end;
            linkMs = 0;
        }

        void AdvanceClock()
        {
            if (link != null)
            {
                linkMs += StepMs;
                if (Links && linkMs < Length(link, linkFirst, linkLast)) return;
                link = null;
                return;
            }
            clipMs = loop ? (clipMs + StepMs) % duration : Math.Min(duration, clipMs + StepMs);
            if (State == MeasureState.Slide)
            {
                if (TimedFrame <= 3) ColliderHeight = sliding;
                else if (!Blocked(X, Y, standing)) ColliderHeight = standing;
                else ColliderHeight = sliding;
            }
            else if (State != MeasureState.Crouch && State != MeasureState.Death &&
                ColliderHeight != standing && !Blocked(X, Y, standing)) ColliderHeight = standing;
        }

        static int FrameAt(MeasureClip animation, int start, int end, int ms)
        {
            for (int i = start; i < end; i++)
            {
                if (ms < animation.frames[i].ms) return i;
                ms -= animation.frames[i].ms;
            }
            return end;
        }

        static int Length(MeasureClip animation, int start, int end)
        {
            int ms = 0;
            for (int i = start; i <= end; i++) ms += animation.frames[i].ms;
            return ms;
        }

        static bool Has(MeasureButtons value, MeasureButtons button) => (value & button) != 0;
    }
}
