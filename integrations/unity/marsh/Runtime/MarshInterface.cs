using System;
using System.Collections.Generic;
using System.Linq;
using LumaMeasure;
using UnityEngine;

/// <summary>Talk, bag, HUD and items of the Mistfen house (T16F3), drawn with the pieces of the Studio package in the places the
/// owner approved. The keys: E for the nearest thing, I for the bag, arrows inside it, R starts over.</summary>
public sealed class MarshInterface : MonoBehaviour
{
    public const int Width = 320, Height = 208, LetterMs = 30, MouthMs = 120, FlightMs = 600, FullLife = 5, PickupReach = 16;
    /// <summary>The lamps of the houses hang this much above the floor, one pixel more than the player can jump (T17).</summary>
    public const int HandReach = 16;
    public const int ChestCoins = 12;
    /// <summary>Approved by the owner with the pictures of T16F1.</summary>
    public static readonly string[] Lines =
    {
        "Sương xuống rồi. Muốn qua đầm thì cậu lấy chìa khóa bến trong rương kia đã.",
        "Đừng đứng sát mép nước. Cóc đầm đói bụng từ chiều rồi đấy.",
        "Lọ thuốc đỏ trên sàn, cậu cứ cầm lấy mà phòng thân.",
        "Có chìa khóa rồi thì đợi tôi thắp đèn, ta đi.",
    };
    /// <summary>The same talk in the stage of two areas (T17), and all he says once the key has been found. Approved with the plan.</summary>
    public static readonly string[] StageLines = { Lines[0], Lines[1], Lines[2], "Có chìa rồi thì mở nhà bến cuối bờ mà qua. Sang bên kia thắp giùm tôi ngọn đèn." };
    public static readonly string[] KeyLines = { "Chìa đó mở nhà bến cuối bờ đấy. Nhớ thắp đèn bên kia giùm tôi." };
    static readonly Dictionary<string, string> About = new Dictionary<string, string>
    {
        ["mistfen-key"] = "Mở bến đò. Dùng một lần.",
        ["mistfen-potion"] = "Hồi máu. Vị hơi tanh.",
        ["mistfen-coin"] = "Tiền của người vùng đầm.",
    };
    static readonly Color32 Ink = new Color32(0x12, 0x17, 0x1d, 255), Pale = new Color32(0xd4, 0xd8, 0xd8, 255), Gold = new Color32(0xf4, 0xd2, 0x7a, 255);

    sealed class Flight { public LumaItem item; public int count; public float x, y, ms; }

    public readonly LumaBag Bag = new LumaBag();
    public LumaItem Key { get; private set; }
    public LumaItem Potion { get; private set; }
    public LumaItem Coin { get; private set; }
    public int Life { get; private set; } = FullLife;
    public bool BagOpen { get; private set; }
    public int Picked { get; private set; }
    public LumaActor Speaker { get; private set; }
    public int Line { get; private set; }
    public int Letters { get; private set; }
    public LumaPickup[] Pickups { get; private set; }
    public LumaCanvas Canvas { get; private set; }
    public LumaFont Font { get; private set; }

    readonly List<Flight> flights = new List<Flight>();
    readonly Dictionary<string, LumaStateProp> pieces = new Dictionary<string, LumaStateProp>();
    MarshBoot boot;
    string folder, drawn;
    SpriteRenderer image;
    LumaFont.Layout speech;
    string[] talk = Lines;
    float letterMs, noticeMs;
    string notice = "";
    MeasureSim watched;
    MeasureState lastState;
    int lastSteps;

    public static MarshInterface Create(MarshBoot boot, string folder)
    {
        var go = new GameObject("Interface");
        go.transform.SetParent(boot.transform, false);
        var ui = go.AddComponent<MarshInterface>();
        ui.boot = boot;
        ui.folder = folder;
        ui.Font = ui.Load<LumaFont>("Fonts/mistfen-font");
        ui.Key = ui.Load<LumaItem>("Items/mistfen-key");
        ui.Potion = ui.Load<LumaItem>("Items/mistfen-potion");
        ui.Coin = ui.Load<LumaItem>("Items/mistfen-coin");
        ui.Rebind();
        ui.Canvas = new LumaCanvas(Width, Height, 32);
        ui.image = go.AddComponent<SpriteRenderer>();
        ui.image.sprite = ui.Canvas.Sprite;
        ui.image.sortingOrder = 1000;
        boot.View.DebugHud = false;
        boot.View.Stepped += ui.WatchPlayer;
        ui.Draw();
        return ui;
    }

    /// <summary>The map has changed: what lies on the ground is another lot, and nothing is half done any more.</summary>
    public void Rebind()
    {
        Pickups = boot.Map.GetComponentsInChildren<LumaPickup>(true);
        flights.Clear();
        Speaker = null;
    }

    void OnDestroy()
    {
        if (boot && boot.View) boot.View.Stepped -= WatchPlayer;
        Canvas?.Dispose();
    }

    T Load<T>(string path) where T : UnityEngine.Object
    {
        var asset = Resources.Load<T>(folder + "/" + path);
        if (!asset) throw new InvalidOperationException("Missing in the package: " + folder + "/" + path);
        return asset;
    }

    Sprite Piece(string id, string state = null)
    {
        if (!pieces.TryGetValue(id, out var prop)) pieces[id] = prop = Load<GameObject>("PropPrefabs/" + id).GetComponent<LumaStateProp>();
        return (state == null ? prop.states[0] : Array.Find(prop.states, s => s.name == state)).frames[0];
    }

    public string Said => notice;
    /// <summary>The whole line of the talk that is going on.</summary>
    public string Words => Speaker ? talk[Line] : "";
    /// <summary>A short line at the top, for a setting that a key just changed.</summary>
    public void Notice(string text, float ms = 1400) { notice = text; noticeMs = ms; }
    void Sound(string name) { if (boot.Cues) boot.Cues.Here(name); }

    // ---- the player's side

    /// <summary>In this order: after R nothing else of the same frame counts.</summary>
    public static readonly KeyCode[] Keys = { KeyCode.R, KeyCode.N, KeyCode.I, KeyCode.LeftArrow, KeyCode.RightArrow, KeyCode.UpArrow, KeyCode.DownArrow, KeyCode.E };

    public void ReadKeys()
    {
        foreach (var key in Keys)
        {
            if (!Input.GetKeyDown(key)) continue;
            Press(key);
            if (key == KeyCode.R) return;
        }
    }

    public void Press(KeyCode key)
    {
        switch (key)
        {
            case KeyCode.R: StartOver(); break;
            case KeyCode.I: ToggleBag(); break;
            case KeyCode.E: Use(); break;
            case KeyCode.LeftArrow when BagOpen: Pick(-1, 0); break;
            case KeyCode.RightArrow when BagOpen: Pick(1, 0); break;
            case KeyCode.UpArrow when BagOpen: Pick(0, -1); break;
            case KeyCode.DownArrow when BagOpen: Pick(0, 1); break;
        }
    }

    /// <summary>The scene, the bag and the life as they were at the start.</summary>
    public void StartOver()
    {
        foreach (var actor in boot.Actors) actor.ResetActor();
        foreach (var prop in boot.Props) prop.SetState(prop.initial);
        foreach (var p in Pickups) p.gameObject.SetActive(true);
        Empty();
        if (boot.Cues) boot.Cues.StartOver();
    }

    /// <summary>The player's own side of a new start: nothing in the bag, full life, no talk.</summary>
    public void Empty()
    {
        Bag.Clear();
        flights.Clear();
        Picked = 0;
        Heal();
    }

    /// <summary>Up again after a death. The bag stays.</summary>
    public void Heal()
    {
        Life = FullLife;
        Quiet();
    }

    /// <summary>Closes the bag and the talk.</summary>
    public void Quiet()
    {
        if (Speaker) Speaker.StopTalking();
        Speaker = null;
        SetBag(false);
    }

    /// <summary>One notch, for a fall into the water; a blow shows in the simulation and is counted by <see cref="WatchPlayer"/>.</summary>
    public void Lose() => Life = Math.Max(0, Life - 1);

    public void ToggleBag() { if (Speaker) return; SetBag(!BagOpen); if (BagOpen) Sound("bag-open"); }
    void SetBag(bool open) { BagOpen = open; boot.View.InputLocked = open; }

    public void Pick(int dx, int dy)
    {
        int column = Mathf.Clamp(Picked % 4 + dx, 0, 3), row = Mathf.Clamp(Picked / 4 + dy, 0, LumaBag.Places / 4 - 1);
        if (Picked != row * 4 + column) Sound("slot");
        Picked = row * 4 + column;
    }

    /// <summary>The E key. One thing at a time: the bag, then the talk that is going on, then whatever is nearest.</summary>
    public void Use()
    {
        if (BagOpen)
        {
            // The life bar takes the potion only when something is missing.
            if (Bag[Picked].item == Potion && Life < FullLife && Life > 0) { Bag.TakeOne(Picked); Life = Math.Min(FullLife, Life + 2); Sound("potion"); }
            return;
        }
        if (Speaker) { NextLine(); return; }
        var (npc, pickup, prop) = Nearest();
        if (npc) Speak(npc);
        else if (pickup)
        {
            if (Collect(pickup.transform.localPosition * 32, (pickup.item, 1))) pickup.gameObject.SetActive(false);
        }
        else if (prop)
        {
            // Only a full chest gives, and it is empty right after, so it pays once however often E comes. With no room it stays full.
            var now = Array.Find(prop.states, s => s.name == prop.Current);
            if (boot.Stage && prop.TryGetComponent<LumaDoor>(out var door)) { boot.Stage.Open(prop, door); return; }
            bool pays = prop.assetId == "chest" && now.name == "full" && now.trigger == "press" && now.next == "empty";
            if (pays && !Collect(prop.transform.localPosition * 32, (Key, 1), (Coin, ChestCoins))) return;
            prop.Press();
        }
    }

    bool Collect(Vector3 from, params (LumaItem item, int count)[] goods)
    {
        if (!Bag.Add(goods)) return false;
        foreach (var (item, count) in goods) flights.Add(new Flight { item = item, count = count, x = from.x, y = from.y });
        // One sound for the lot, and coins ring.
        if (boot.Cues) boot.Cues.On(goods.Any(g => g.item == Coin) ? "pickup-coin" : "pickup", new Vector2(from.x, from.y + 8));
        return true;
    }

    /// <summary>At most one of the three is set: the closest one the player can use from here.</summary>
    (LumaActor npc, LumaPickup pickup, LumaStateProp prop) Nearest()
    {
        var npc = boot.NearestNpc();
        double best = npc ? boot.Far(npc.X, npc.PixelY) : double.PositiveInfinity;
        LumaPickup pickup = null;
        foreach (var p in Pickups)
        {
            if (!p.gameObject.activeSelf) continue;
            Vector2 at = p.transform.localPosition * 32;
            if (Math.Abs(at.x - boot.View.Sim.X) > PickupReach || Math.Abs(at.y - boot.View.Sim.Y) > 24 || boot.Far(at.x, at.y) >= best) continue;
            (npc, pickup, best) = (null, p, boot.Far(at.x, at.y));
        }
        // A lid on its way up still takes the key, or pressing on would start a talk with whoever stands next to the chest.
        Vector2 feet = boot.Map.transform.TransformPoint(new Vector3((float)boot.View.Sim.X, (float)boot.View.Sim.Y + 1) / 32), hand = feet + new Vector2(0, HandReach / 32f);
        var usable = Array.FindAll(boot.Props, p => Verb(p) != null || Moving(p));
        var prop = LumaStateProp.Nearest(usable, feet);
        if (!prop) prop = LumaStateProp.Nearest(usable, hand);
        if (!prop) return (npc, pickup, null);
        Vector2 place = prop.transform.localPosition * 32;
        return boot.Far(place.x, place.y) < best ? (null, null, prop) : (npc, pickup, null);
    }

    static bool Moving(LumaStateProp prop) => Array.Find(prop.states, s => s.name == prop.Current).trigger == "end";

    static string Verb(LumaStateProp prop) => prop.assetId switch
    {
        "door" => prop.Current == "open" ? "Đóng cửa" : prop.Current == "closed" ? "Mở cửa" : null,
        "chest" => prop.Current == "closed" ? "Mở rương" : prop.Current == "full" ? "Lấy đồ" : null,
        "lamp" => prop.Current == "on" ? "Tắt đèn" : "Bật đèn",
        _ => null
    };

    // ---- talk

    void Speak(LumaActor npc)
    {
        npc.Talk(boot.View.Sim.X);
        if (!npc.Talking) return;
        Speaker = npc;
        talk = !boot.Stage ? Lines : boot.Stage.KeyFound ? KeyLines : StageLines;
        Say(0);
    }

    void Say(int line)
    {
        Line = line;
        Letters = 0;
        letterMs = 0;
        speech = Font.Set(talk[line], SpeechWidth);
    }

    /// <summary>The first press shows the whole line, the next one goes on.</summary>
    void NextLine()
    {
        if (Letters < speech.glyphs.Count) Letters = speech.glyphs.Count;
        else if (Line + 1 < talk.Length) Say(Line + 1);
        else { Speaker.StopTalking(); Speaker = null; }
    }

    // ---- time

    /// <summary>After every simulation step: a blow or a death of the player costs life once.</summary>
    void WatchPlayer()
    {
        var sim = boot.View.Sim;
        // Another actor (Tab) starts idle.
        if (watched != sim) (watched, lastState, lastSteps) = (sim, MeasureState.Idle, 0);
        bool entered = sim.State != lastState || sim.StateSteps < lastSteps;
        if (entered && sim.State == MeasureState.Hurt) Lose();
        if (entered && sim.State == MeasureState.Death) Life = 0;
        (lastState, lastSteps) = (sim.State, sim.StateSteps);
    }

    public void Advance(float ms)
    {
        // The talk also ends when the player walks away, see MarshBoot.
        if (Speaker && !Speaker.Talking) Speaker = null;
        if (Speaker && Letters < speech.glyphs.Count)
        {
            letterMs += ms;
            while (letterMs >= LetterMs && Letters < speech.glyphs.Count) { letterMs -= LetterMs; if (Letters++ % 3 == 0) Sound("talk-letter"); }
        }
        if (noticeMs > 0 && (noticeMs -= ms) <= 0) notice = "";
        foreach (var f in flights) f.ms += ms;
        flights.RemoveAll(f => f.ms >= FlightMs);
    }

    /// <summary>What the HUD counts: pieces still on their way are in the bag but not in the number.</summary>
    public int Counted(LumaItem item) => Bag.Count(item) - flights.Where(f => f.item == item).Sum(f => f.count);

    // ---- picture. All places are screen pixels, y down, as in the approved pictures.

    const int TalkX = 5, TalkW = 310, TalkH = 53, TalkY = Height - 4 - TalkH, SpeechWidth = TalkW - 8 - 58 - 24 + 1;

    public void Draw()
    {
        transform.localPosition = new Vector3(boot.View.CameraLeft / 32f, Height / 32f, 0);
        var near = Speaker || BagOpen || (boot.Stage && !boot.Stage.Playing) ? default : Nearest();
        var target = near.npc ? (near.npc.PixelX, near.npc.PixelY + 66, "Nói chuyện") : near.pickup ? Above(near.pickup.transform, 18, "Nhặt")
            : near.prop ? Above(near.prop.transform, (int)near.prop.GetComponent<SpriteRenderer>().sprite.rect.height + 4, Verb(near.prop)) : (0, 0, null);
        int head = Mathf.FloorToInt((float)boot.View.Sim.Y) + 60;
        bool open = Speaker && Letters < speech.glyphs.Count && (int)(Letters * LetterMs / MouthMs) % 2 == 0;
        // Nothing changed, nothing to draw.
        string now = string.Join("|", notice, LumaNight.On, boot.View.CameraLeft, target, head, Life, Counted(Coin), Counted(Key), Speaker ? $"{Line}.{Letters}.{open}" : "", BagOpen ? Picked : -1, boot.Stage ? boot.Stage.Score : "",
            string.Join(",", flights.Select(f => (int)f.ms)), BagOpen ? string.Join(",", Enumerable.Range(0, LumaBag.Places).Select(i => Bag[i].count)) : "");
        if (now == drawn) return;
        drawn = now;
        Canvas.Clear();
        DrawHud();
        // Over the thing, and never over the head of the player who stands in front of it.
        if (target.Item3 != null) DrawPrompt(target.Item1 - boot.View.CameraLeft, Height - Math.Max(target.Item2, head), target.Item3);
        foreach (var f in flights) DrawFlight(f);
        if (Speaker) DrawTalk(Speaker.displayName, speech, Letters, open ? "Talk" : "Normal");
        if (BagOpen) DrawBag();
        if (boot.Stage && boot.Stage.Score != "") DrawEnd(boot.Stage.Score, LumaNight.On);
        if (notice != "") Plate(notice, Width - 5 - Wide(notice) - 14, 5);
        Canvas.Show();
    }

    static (int, int, string) Above(Transform t, int up, string verb) =>
        (Mathf.RoundToInt(t.localPosition.x * 32), Mathf.RoundToInt(t.localPosition.y * 32) + up, verb);

    /// <summary>The frames reach past their planks by 3 and 1 px for the rope ends.</summary>
    void Panel(int x, int y, int w, int h) => Canvas.Frame(Piece("mistfen-ui-panel"), x - 3, y - 3, w + 6, h + 6);
    void Chip(int x, int y, int w, int h) => Canvas.Frame(Piece("mistfen-ui-chip"), x - 1, y - 1, w + 2, h + 2);
    int Wide(string text) => Font.Advance(text) - 1;
    void Print(string text, int x, int y, Color32 ink, int limit = int.MaxValue) => Canvas.Text(Font.Set(text, limit), x, y, ink);
    void KeyCap(int x, int y, string key) { Canvas.Draw(Piece("mistfen-ui-keycap"), x, y); Print(key, x + (11 - Wide(key)) / 2, y - 4, Ink); }
    void Plate(string text, int x, int y) { Chip(x, y, Wide(text) + 14, 19); Print(text, x + 7, y + 1, Gold); }

    public void DrawTalk(string speaker, LumaFont.Layout text, int shown, string face)
    {
        Panel(TalkX, TalkY, TalkW, TalkH);
        Canvas.Draw(Piece("mistfen-face-ferryman", face), TalkX + 12, TalkY + TalkH - 8 - 36);
        Canvas.Text(text, TalkX + 58, TalkY + 11, Pale, shown);
        Plate(speaker, TalkX + 51, TalkY - 11);
        if (shown >= text.glyphs.Count) KeyCap(TalkX + TalkW - 24, TalkY + TalkH - 23, "E");
    }

    void DrawBag()
    {
        var chosen = Bag[Picked].item;
        DrawBag(Bag, Picked, chosen ? chosen.displayName : null, chosen && About.TryGetValue(chosen.id, out string about) ? about : null,
            chosen == Potion && chosen && Life > 0 && Life < FullLife);
    }

    public void DrawBag(LumaBag bag, int picked, string title, string about, bool usable)
    {
        const int x = 28, y = 50, w = 4 * 22 + 9 + 26, h = 3 * 22 + 6 + 30;
        (int x, int y) At(int i) => (x + 13 + i % 4 * 25, y + 17 + i / 4 * 25);
        Panel(x, y, w, h);
        for (int i = 0; i < LumaBag.Places; i++) if (i != picked) Canvas.Draw(Piece("mistfen-ui-slot", "Normal"), At(i).x - 1, At(i).y - 1);
        Canvas.Draw(Piece("mistfen-ui-slot", "Picked"), At(picked).x - 1, At(picked).y - 1);
        for (int i = 0; i < LumaBag.Places; i++)
        {
            if (!bag[i].item) continue;
            Canvas.Draw(bag[i].item.icon, At(i).x + 3, At(i).y + 3);
            if (bag[i].count < 2) continue;
            string count = bag[i].count.ToString();
            int left = At(i).x + 21 - Wide(count), top = At(i).y + 8;
            for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) Print(count, left + dx, top + dy, Ink);
            Print(count, left, top, Pale);
        }
        Canvas.Draw(Piece("mistfen-ui-cursor"), At(picked).x - 6, At(picked).y + 7);
        Plate("Túi đồ", x + (w - Wide("Túi đồ") - 14) / 2, y - 11);
        if (title == null) return;
        var body = Font.Set(about ?? "", 117);
        int tx = x + w + 12, ty = y + 12, rows = about == null ? 0 : body.lines;
        Chip(tx, ty, 132, 27 + rows * 15 + (usable ? 17 : 0));
        Print(title, tx + 8, ty + 3, Gold);
        Canvas.Text(body, tx + 8, ty + 19, Pale);
        if (!usable) return;
        KeyCap(tx + 8, ty + 23 + rows * 15, "E");
        Print("Dùng", tx + 23, ty + 20 + rows * 15, Pale);
    }

    /// <summary>The card of the end (T17), with the frames of the talk and the bag.</summary>
    void DrawEnd(string time, bool night)
    {
        const int w = 170, h = 114, x = (Width - w) / 2, y = 60;
        Panel(x, y, w, h);
        Plate("Đèn đã sáng.", x + (w - Wide("Đèn đã sáng.") - 14) / 2, y - 11);
        Canvas.Draw(Coin.icon, x + 18, y + 18);
        Print(Bag.Count(Coin).ToString(), x + 18 + 19, y + 17, Pale);
        Print("Thời gian " + time, x + 70, y + 17, Pale);
        KeyCap(x + 18, y + 51, "E");
        Print(night ? "Chơi lại ban ngày" : "Chơi lại ban đêm", x + 34, y + 47, Pale);
        KeyCap(x + 18, y + 77, "R");
        Print("Chơi lại", x + 34, y + 73, Pale);
    }

    const int CoinX = 12, KeyX = 55, CountY = 32;

    void DrawHud()
    {
        Chip(5, 5, 98, 19);
        Canvas.Draw(Piece("mistfen-ui-heart"), 13, 11);
        Canvas.Frame(Piece("mistfen-ui-bar"), 23, 11, 74, 7);
        int full = Mathf.RoundToInt(72f * Life / FullLife);
        if (full > 0) Canvas.Frame(Piece("mistfen-ui-bar-fill"), 24, 12, full, 5);
        if (BagOpen) return; // the bag lies over this place and shows the same numbers
        Chip(5, 28, 92, 25);
        Canvas.Draw(Coin.icon, CoinX, CountY);
        Print(Math.Min(99, Counted(Coin)).ToString(), CoinX + 19, CountY - 1, Pale);
        Canvas.Draw(Key.icon, KeyX, CountY);
        Print(Math.Min(99, Counted(Key)).ToString(), KeyX + 19, CountY - 1, Pale);
    }

    void DrawPrompt(int x, int y, string verb)
    {
        int w = Wide(verb) + 29;
        x = Mathf.Clamp(x - w / 2, 2, Width - 2 - w);
        y = Mathf.Clamp(y - 20, 2, Height - 22);
        Chip(x, y, w, 20);
        KeyCap(x + 7, y + 4, "E");
        Print(verb, x + 22, y + 1, Pale);
    }

    /// <summary>Up out of the chest in an arc, then into the HUD.</summary>
    void DrawFlight(Flight f)
    {
        float t = Mathf.Clamp01(f.ms / FlightMs), sx = f.x - boot.View.CameraLeft, sy = Height - f.y;
        var (tx, ty) = f.item == Key ? (KeyX + 8, CountY + 8) : f.item == Coin ? (CoinX + 8, CountY + 8) : (50, 15);
        float ease = t * t;
        int x = Mathf.RoundToInt(Mathf.Lerp(sx, tx, ease)), y = Mathf.RoundToInt(Mathf.Lerp(sy, ty, ease) - 28 * Mathf.Sin(t * Mathf.PI));
        // It still belongs to the world.
        var picture = LumaNight.On && f.item.night ? f.item.night : f.item.sprite;
        Canvas.Draw(picture, x - (int)picture.rect.width / 2, y - (int)picture.rect.height / 2);
    }
}
