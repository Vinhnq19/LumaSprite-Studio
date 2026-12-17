using System;

namespace LumaMeasure
{
    /// <summary>Solid blocks, slopes, half steps, one-way platforms and water on a 16 px grid. Heights count up from the bottom of the map.</summary>
    public sealed class MeasureTerrain
    {
        public const int Size = 16;
        public readonly int Cols, Rows, StartX;
        readonly int[] solidLeft, solidRight, deckLeft, deckRight;
        readonly bool[] deep;

        readonly System.Collections.Generic.List<(double left,double right,double y)> platforms = new System.Collections.Generic.List<(double,double,double)>();
        public void Platform(double left, double right, double y) => platforms.Add((left,right,y));

        public int Width => Cols * Size;
        public int Height => Rows * Size;

        public MeasureTerrain(int cols, int rows, int startX)
        {
            Cols = cols; Rows = rows; StartX = startX;
            int n = cols * rows;
            solidLeft = new int[n]; solidRight = new int[n]; deckLeft = new int[n]; deckRight = new int[n];
            deep = new bool[n];
        }

        /// <summary><paramref name="cy"/> is 0 on the bottom row.</summary>
        public void Add(int cx, int cy, string collision, int left, int right, bool deepWater)
        {
            int i = cy * Cols + cx;
            if (deepWater) deep[i] = true;
            if (collision == "solid") { solidLeft[i] = Math.Max(solidLeft[i], left); solidRight[i] = Math.Max(solidRight[i], right); }
            else if (collision == "one-way") { deckLeft[i] = left; deckRight[i] = right; }
        }

        bool Inside(int cx, int cy) => cx >= 0 && cy >= 0 && cx < Cols && cy < Rows;
        int Cell(double v) => (int)Math.Floor(v / Size);
        public bool Deep(double x, double y) => Inside(Cell(x), Cell(y)) && deep[Cell(y) * Cols + Cell(x)];

        static double Top(int left, int right, int cx, int cy, double x) =>
            left == 0 && right == 0 ? double.NaN : cy * Size + left + (right - left) * (x - cx * Size) / Size;

        /// <summary>Top of the solid part of a cell at x, or NaN when the cell is open.</summary>
        double Solid(int cx, int cy, double x)
        {
            if (!Inside(cx, cy)) return double.NaN;
            int i = cy * Cols + cx;
            return Top(solidLeft[i], solidRight[i], cx, cy, x);
        }

        double Deck(int cx, int cy, double x)
        {
            if (!Inside(cx, cy)) return double.NaN;
            int i = cy * Cols + cx;
            return Top(deckLeft[i], deckRight[i], cx, cy, x);
        }

        bool Slope(int cx, int cy) => Inside(cx, cy) && solidLeft[cy * Cols + cx] != solidRight[cy * Cols + cx];

        /// <summary>The body may overlap a slope by this much, half its width times the steepness.</summary>
        public const double Lean = 4.01;
        /// <summary>The same limit while moving: the height still belongs to the place one pixel back.</summary>
        const double Climb = Lean + 0.5;
        const double Eps = 1e-6;

        /// <summary>
        /// Highest surface at or below <paramref name="y"/>. The body centre decides on slopes.
        /// On flat ground any part of the body keeps it up, so it can stand on a ledge.
        /// </summary>
        public double Ground(double x, double y, double half, double skipDeck, out bool deckOnly)
        {
            double centre = double.NegativeInfinity, side = centre, deck = centre, solid = centre;
            int from = Math.Min(Rows - 1, Cell(y + Eps)), mid = Cell(x);
            for (int cy = from; cy >= 0; cy--)
            {
                for (int cx = Cell(x - half + Eps); cx <= Cell(x + half - Eps); cx++)
                {
                    if (!Inside(cx, cy)) continue;
                    double at = Math.Max(cx * Size, Math.Min((cx + 1) * Size, x));
                    double s = Solid(cx, cy, at), d = Deck(cx, cy, at);
                    if (d > skipDeck - Eps) d = double.NaN;
                    if (cx == mid)
                    {
                        if (s <= y + Eps) centre = Math.Max(centre, s);
                        if (d <= y + Eps) centre = Math.Max(centre, d);
                    }
                    else
                    {
                        if (s <= y + Eps && !Slope(cx, cy)) side = Math.Max(side, s);
                        if (d <= y + Eps) side = Math.Max(side, d);
                    }
                    if (s <= y + Eps) solid = Math.Max(solid, s);
                    if (d <= y + Eps) deck = Math.Max(deck, d);
                }
                if (centre > double.NegativeInfinity || side > double.NegativeInfinity && cy < from) break;
            }
            double top = side - centre > Lean || double.IsNegativeInfinity(centre) ? side : centre;
            foreach (var p in platforms)
                if (x+half > p.left && x-half < p.right && p.y <= y+Eps && p.y < skipDeck-Eps && p.y > top)
                    top = deck = p.y;
            deckOnly = deck >= top - Eps && !(solid >= top - Eps);
            return top;
        }

        /// <summary>True when the centre stands on, or is just above, a slope.</summary>
        bool OnSlope(double x, double y)
        {
            int cx = Cell(x), cy = Cell(y + Eps);
            return Slope(cx, cy) || Slope(cx, cy - 1) && Solid(cx, cy, x) is double.NaN;
        }

        /// <summary>Side x of the wall in front of the body, its flat top, or NaN when the way is free.</summary>
        public double Wall(double x, double next, double y, double half, double height, out double top)
        {
            int direction = Math.Sign(next - x);
            double lead = next + direction * (half - Eps), wall = double.NaN;
            int cx = Cell(lead);
            top = double.NaN;
            double lean = OnSlope(x, y) || OnSlope(next, y) ? Climb : Eps;
            for (int cy = Cell(y + Eps); cy <= Cell(y + height - Eps); cy++)
            {
                double s = Solid(cx, cy, lead);
                if (double.IsNaN(s) || s <= y + (Slope(cx, cy) ? Climb : lean)) continue;
                wall = direction > 0 ? cx * Size : (cx + 1) * Size;
                top = double.IsNaN(top) ? s : Math.Max(top, s);
            }
            return wall;
        }

        /// <summary>Top of a platform whose end the body is walking into, or NaN. Already being under the platform does not count.</summary>
        public double DeckEnd(double x, double next, double y, double half)
        {
            int direction = Math.Sign(next - x), cx = Cell(next + direction * (half - Eps));
            for (int cy = Cell(y + Eps); cy <= Cell(y + 8); cy++)
            {
                double d = Deck(cx, cy, cx * Size);
                double previous = Deck(cx - direction, cy, cx * Size);
                if (d > y + Eps && d <= y + 8 + Eps && (double.IsNaN(previous) || previous <= y + Eps) && Cell(x - direction * half) != cx) return d;
            }
            foreach (var p in platforms)
            {
                double edge = direction > 0 ? p.left : p.right;
                if (p.y > y + Eps && p.y <= y + 8 + Eps &&
                    (x + direction * half - edge) * direction <= Eps &&
                    (next + direction * half - edge) * direction > Eps) return p.y;
            }
            return double.NaN;
        }

        /// <summary>Underside that stops a head moving from one height to another, or NaN.</summary>
        public double Ceiling(double x, double from, double to, double half)
        {
            for (int cy = Cell(from - Eps); cy <= Cell(to); cy++)
                for (int cx = Cell(x - half + Eps); cx <= Cell(x + half - Eps); cx++)
                    if (cy * Size >= from - Eps && cy * Size < to && Inside(cx, cy) && (solidLeft[cy * Cols + cx] | solidRight[cy * Cols + cx]) != 0)
                        return cy * Size;
            return double.NaN;
        }

        public bool Fits(double x, double y, double half, double height)
        {
            for (int cy = Cell(y + Eps); cy <= Cell(y + height - Eps); cy++)
                for (int cx = Cell(x - half + Eps); cx <= Cell(x + half - Eps); cx++)
                {
                    double a = Solid(cx, cy, Math.Max(cx * Size, x - half)), b = Solid(cx, cy, Math.Min((cx + 1) * Size, x + half));
                    if (Math.Max(a, b) > y + Lean) return false;
                }
            return true;
        }
    }

    public sealed partial class MeasureSim
    {
        readonly MeasureTerrain terrain;
        double skipDeck = double.PositiveInfinity, safeX, safeY;

        /// <summary>Walk up 8 px steps and onto platform ends without jumping. The owner chose this for the marsh on 2026-12-16.</summary>
        public bool StepUp;
        /// <summary>How far the drawn body still lags below the real one after an automatic step.</summary>
        public double Lift { get; private set; }
        public bool OnDeck { get; private set; }

        public MeasureSim(MeasureManifest data, string actor, MeasureTerrain terrain) : this(data, actor, terrain, true) { }

        void PlaceOnTerrain()
        {
            X = safeX = terrain.StartX;
            Y = safeY = terrain.Ground(X, terrain.Height, ColliderHalfWidth, skipDeck = double.PositiveInfinity, out _);
            Lift = 0;
        }

        bool TerrainSupported()
        {
            double top = terrain.Ground(X, Y + 0.6, ColliderHalfWidth, skipDeck, out bool deckOnly);
            if (Math.Abs(top - Y) > 0.6) return false;
            Y = top;
            OnDeck = deckOnly;
            return true;
        }

        void TerrainMoveX(double delta, bool stopAtLedge)
        {
            int count = Math.Max(1, (int)Math.Ceiling(Math.Abs(delta)));
            double step = delta / count;
            if (step == 0) return;
            for (int i = 0; i < count; i++)
            {
                double next = Math.Max(ColliderHalfWidth, Math.Min(terrain.Width - ColliderHalfWidth, X + step));
                if (next == X) return;
                double wall = terrain.Wall(X, next, Y, ColliderHalfWidth, ColliderHeight, out double top);
                if (!double.IsNaN(wall))
                {
                    if (StepUp && Grounded && top - Y <= 8 + Epsilon && terrain.Fits(next, top, ColliderHalfWidth, ColliderHeight))
                    {
                        Lift += top - Y;
                        Y = top;
                    }
                    else
                    {
                        double flush = wall - Math.Sign(step) * ColliderHalfWidth;
                        X = step > 0 ? Math.Max(X, Math.Min(next, flush)) : Math.Min(X, Math.Max(next, flush));
                        if (Grounded) TerrainSupported();
                        return;
                    }
                }
                else if (StepUp && Grounded)
                {
                    double deck = terrain.DeckEnd(X, next, Y, ColliderHalfWidth);
                    if (!double.IsNaN(deck) && terrain.Fits(next, deck, ColliderHalfWidth, ColliderHeight))
                    {
                        Lift += deck - Y;
                        Y = deck;
                    }
                }
                X = next;
                if (!Grounded)
                {
                    // Flying into a hillside: the slope lifts the body instead of swallowing it.
                    double hill = terrain.Ground(X, Y + 0.6, ColliderHalfWidth, double.NegativeInfinity, out _);
                    if (hill > Y) Y = hill;
                }
                else if (!TerrainSupported() && stopAtLedge) return;
            }
        }

        bool TerrainMoveAir(double delta)
        {
            int count = Math.Max(1, (int)Math.Ceiling(Math.Abs(delta)));
            double step = delta / count;
            for (int i = 0; i < count; i++)
            {
                double next = Y + step;
                if (step > 0)
                {
                    double roof = terrain.Ceiling(X, Y + ColliderHeight, next + ColliderHeight, ColliderHalfWidth);
                    if (!double.IsNaN(roof)) { Y = roof - ColliderHeight; VelY = 0; return false; }
                }
                else
                {
                    double top = terrain.Ground(X, Y, ColliderHalfWidth, skipDeck, out bool deckOnly);
                    if (next <= top)
                    {
                        Y = top;
                        VelY = 0;
                        Grounded = true;
                        OnDeck = deckOnly;
                        leftGround = -1;
                        skipDeck = double.PositiveInfinity;
                        return true;
                    }
                }
                Y = next;
            }
            return false;
        }

        /// <summary>Down and Jump together let the body fall through the platform it stands on.</summary>
        bool DropThrough()
        {
            if (terrain == null || !Grounded || !OnDeck) return false;
            skipDeck = Y;
            jumpPressed = -1;
            LeaveGround();
            leftGround = -1;
            return true;
        }

        void AfterTerrainStep()
        {
            Lift = Math.Max(0, Lift - 1);
            if (Grounded)
            {
                double a = terrain.Ground(X - ColliderHalfWidth, Y, 0.5, skipDeck, out _), b = terrain.Ground(X + ColliderHalfWidth, Y, 0.5, skipDeck, out _);
                if (Math.Abs(a - Y) < 0.01 && Math.Abs(b - Y) < 0.01) { safeX = X; safeY = Y; }
            }
        }

        bool Drowned => terrain != null && terrain.Deep(X, Y);
    }
}
