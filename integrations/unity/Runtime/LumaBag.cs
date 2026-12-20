using System;

/// <summary>Twelve places for items. The same item piles up to 99 in one place before it takes another.</summary>
public sealed class LumaBag
{
    public const int Places = 12, MaxPile = 99;
    public struct Place { public LumaItem item; public int count; }
    readonly Place[] places = new Place[Places];

    public Place this[int index] => places[index];

    public int Count(LumaItem item)
    {
        int sum = 0;
        foreach (var p in places) if (p.item == item) sum += p.count;
        return sum;
    }

    /// <summary>All or nothing: false and no change when there is no room for every piece.</summary>
    public bool Add(LumaItem item, int count)
    {
        if (!item || count < 1) throw new ArgumentException("An item and a positive count are needed");
        int room = 0;
        foreach (var p in places) room += p.item == item ? MaxPile - p.count : p.item ? 0 : MaxPile;
        if (room < count) return false;
        for (int pass = 0; pass < 2; pass++)
            for (int i = 0; i < Places && count > 0; i++)
            {
                // Piles that have begun fill up first.
                if (pass == 0 ? places[i].item != item : places[i].item) continue;
                int put = Math.Min(count, MaxPile - places[i].count);
                places[i] = new Place { item = item, count = places[i].count + put };
                count -= put;
            }
        return true;
    }

    /// <summary>Several things at once, for example from a chest: everything or nothing.</summary>
    public bool Add(params (LumaItem item, int count)[] goods)
    {
        if (Array.Exists(goods, g => !g.item || g.count < 1)) throw new ArgumentException("An item and a positive count are needed");
        var before = (Place[])places.Clone();
        foreach (var (item, count) in goods)
            if (!Add(item, count)) { before.CopyTo(places, 0); return false; }
        return true;
    }

    /// <summary>Takes one piece. An empty place stays empty, nothing moves.</summary>
    public bool TakeOne(int index)
    {
        if (!places[index].item) return false;
        if (--places[index].count == 0) places[index] = default;
        return true;
    }

    /// <summary>Takes one piece of an item, wherever it lies.</summary>
    public bool Take(LumaItem item)
    {
        int at = Array.FindIndex(places, p => item && p.item == item);
        return at >= 0 && TakeOne(at);
    }

    public void Clear() => Array.Clear(places, 0, Places);
}
