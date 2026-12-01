using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// P2 多城市 / 现代城市主题调色板：按 Data.style 或 cityId 自动切换配色，
/// 彻底解决布拉迪斯拉发、特拉维夫被强行套用斯图加特高饱和亮草绿的问题，
/// 并为后续现代城市预留独立的 `modern-city` 主题预设。
/// 色彩空间：工程为 Gamma，Hex() 直接输出 sRGB Color。
/// </summary>
public sealed class IsometricCityTheme
{
    public string Name;
    public Color BaseGround;
    public Color Asphalt;
    public Color Sidewalk;
    public Color Ink;
    public Color PathCream;
    public Color RailOuter;
    public Color RailInner;
    public Color RailBase;
    public Color RailTop;
    public float Ambient;
    public Dictionary<string, Color> AreaColors;
    public Color[] Walls;
    public Color[] Roofs;

    /// <summary>根据 JSON 的 style 与 cityId 解析对应主题（不区分大小写）。</summary>
    public static IsometricCityTheme Resolve(string style, string cityId)
    {
        string key = !string.IsNullOrEmpty(style) ? style.Trim().ToLowerInvariant()
                   : (!string.IsNullOrEmpty(cityId) ? cityId.Trim().ToLowerInvariant() : "stuttgart");

        if (key.Contains("bratislava") || key.Contains("poland") || key.Contains("central"))
            return CreateBratislava();
        if (key.Contains("tel-aviv") || key.Contains("telaviv") || key.Contains("mediterranean"))
            return CreateTelAviv();
        if (key.Contains("modern"))
            return CreateModernCity();
        return CreateStuttgart();
    }

    public Color GetAreaColor(string areaKey)
    {
        if (!string.IsNullOrEmpty(areaKey) && AreaColors != null && AreaColors.TryGetValue(areaKey, out var col))
            return col;
        return BaseGround;
    }

    public static Color Hex(string s)
    {
        return ColorUtility.TryParseHtmlString(s, out var c) ? c : Color.magenta;
    }

    /// <summary>斯图加特（已验收基线）：德式山谷绿地 + 暖米石铺装 + 陶瓦红顶。</summary>
    public static IsometricCityTheme CreateStuttgart()
    {
        return new IsometricCityTheme
        {
            Name = "stuttgart",
            BaseGround = Hex("#a8c06c"),
            Asphalt = Hex("#5f636a"),
            Sidewalk = Hex("#ede7d9"),
            Ink = Hex("#3f4045"),
            PathCream = Hex("#ebe5d6"),
            RailOuter = Hex("#55565c"),
            RailInner = Hex("#cfcac0"),
            RailBase = Hex("#26272b"),
            RailTop = Color.white,
            Ambient = 0.70f,
            AreaColors = new Dictionary<string, Color>
            {
                { "residential", Hex("#a2bf62") }, { "commercial", Hex("#dfdbd2") }, { "industrial", Hex("#cfcbc2") },
                { "campus", Hex("#acc574") }, { "park", Hex("#8fc350") }, { "wood", Hex("#73a851") },
                { "meadow", Hex("#b6cf7e") }, { "scrub", Hex("#adbb7b") }, { "sand", Hex("#eedbab") },
                { "pitch", Hex("#6db35a") }, { "playground", Hex("#dccba1") }, { "parking", Hex("#a3a29f") },
                { "paving", Hex("#e6e0d4") }, { "water", Hex("#3f95c2") }, { "cemetery", Hex("#b2c798") },
                { "allotments", Hex("#a9c676") }, { "orchard", Hex("#b4cc7e") }, { "vineyard", Hex("#bfc27a") },
                { "farm", Hex("#c9cd8c") }, { "construction", Hex("#cdb894") }, { "dirt", Hex("#d2b98f") },
            },
            Walls = new[]
            {
                Hex("#f2e8cf"), Hex("#f0d9ab"), Hex("#f0d6c7"), Hex("#f5f2eb"), Hex("#dededd"), Hex("#f5e8b8"),
            },
            Roofs = new[]
            {
                Hex("#c25c40"), Hex("#9e5c42"), Hex("#80828c"), Hex("#dbd6c9"),
                Hex("#73b399"), Hex("#bdbdbd"), Hex("#8fad66"), Hex("#9ea1a6"),
            },
        };
    }

    /// <summary>
    /// 布拉迪斯拉发（低饱和写实中欧建筑昼景）：
    /// 压低绿地与屋顶饱和度，城区基准底改用温润暖石灰（避免无 landuse 的老城天井露亮草绿），
    /// 河面使用沉稳多瑙河深蓝灰，贴近原版建筑插画质感且可直接作为现代城市街道参考。
    /// </summary>
    public static IsometricCityTheme CreateBratislava()
    {
        return new IsometricCityTheme
        {
            Name = "bratislava",
            BaseGround = Hex("#c7c2b6"),
            Asphalt = Hex("#52555c"),
            Sidewalk = Hex("#e1dcd1"),
            Ink = Hex("#393b40"),
            PathCream = Hex("#ddd7ca"),
            RailOuter = Hex("#505258"),
            RailInner = Hex("#c4bfb5"),
            RailBase = Hex("#26272b"),
            RailTop = Hex("#e8e8e8"),
            Ambient = 0.68f,
            AreaColors = new Dictionary<string, Color>
            {
                { "residential", Hex("#bcb7ab") }, { "commercial", Hex("#cdc8bd") }, { "industrial", Hex("#bab6ae") },
                { "campus", Hex("#a7b38b") }, { "park", Hex("#839e5f") }, { "wood", Hex("#69834e") },
                { "meadow", Hex("#9aae74") }, { "scrub", Hex("#95a375") }, { "sand", Hex("#d9ccb0") },
                { "pitch", Hex("#6d9658") }, { "playground", Hex("#ccc0a2") }, { "parking", Hex("#9c9b98") },
                { "paving", Hex("#d8d3c9") }, { "water", Hex("#346d96") }, { "cemetery", Hex("#98a885") },
                { "allotments", Hex("#98ab76") }, { "orchard", Hex("#9cad78") }, { "vineyard", Hex("#a7ab78") },
                { "farm", Hex("#b5b788") }, { "construction", Hex("#bfa98b") }, { "dirt", Hex("#bfaa88") },
            },
            Walls = new[]
            {
                Hex("#e6dfd1"), Hex("#dfd3bc"), Hex("#dfd0c5"), Hex("#eae6de"), Hex("#d2d1cd"), Hex("#e2d8be"),
            },
            Roofs = new[]
            {
                Hex("#a95a45"), Hex("#8c5845"), Hex("#747882"), Hex("#cbc6bc"),
                Hex("#6b9484"), Hex("#aeafaa"), Hex("#7c9163"), Hex("#8e9197"),
            },
        };
    }

    /// <summary>特拉维夫（地中海海滨浅石灰 + 暖沙底色 + 清透海蓝）。</summary>
    public static IsometricCityTheme CreateTelAviv()
    {
        return new IsometricCityTheme
        {
            Name = "tel-aviv-yafo",
            BaseGround = Hex("#d5cfc0"),
            Asphalt = Hex("#5d6066"),
            Sidewalk = Hex("#f0ebe0"),
            Ink = Hex("#45464b"),
            PathCream = Hex("#ede6d6"),
            RailOuter = Hex("#58595f"),
            RailInner = Hex("#d4cfc4"),
            RailBase = Hex("#2c2d31"),
            RailTop = Color.white,
            Ambient = 0.72f,
            AreaColors = new Dictionary<string, Color>
            {
                { "residential", Hex("#cfc9ba") }, { "commercial", Hex("#ded9cc") }, { "industrial", Hex("#c9c5bb") },
                { "campus", Hex("#b8c494") }, { "park", Hex("#8db562") }, { "wood", Hex("#759c52") },
                { "meadow", Hex("#b2c484") }, { "scrub", Hex("#c2c294") }, { "sand", Hex("#eddcb6") },
                { "pitch", Hex("#73ad60") }, { "playground", Hex("#dfd0ae") }, { "parking", Hex("#a8a7a2") },
                { "paving", Hex("#e7e1d4") }, { "water", Hex("#4497c2") }, { "cemetery", Hex("#b4bf9c") },
                { "allotments", Hex("#aebf84") }, { "orchard", Hex("#b3c486") }, { "vineyard", Hex("#bdbd86") },
                { "farm", Hex("#c9c794") }, { "construction", Hex("#d4c09e") }, { "dirt", Hex("#d1bc96") },
            },
            Walls = new[]
            {
                Hex("#f3eee3"), Hex("#ece3d0"), Hex("#ede2d6"), Hex("#f6f4ee"), Hex("#e2e1dc"), Hex("#eee5cb"),
            },
            Roofs = new[]
            {
                Hex("#bf6e54"), Hex("#a36b54"), Hex("#878a92"), Hex("#dad5ca"),
                Hex("#7da896"), Hex("#c6c6c2"), Hex("#8fa670"), Hex("#a5a8ad"),
            },
        };
    }

    /// <summary>现代城市基底预设（预留给后续星纪现代城市直接调参复用）。</summary>
    public static IsometricCityTheme CreateModernCity()
    {
        return new IsometricCityTheme
        {
            Name = "modern-city",
            BaseGround = Hex("#d0cdc5"),
            Asphalt = Hex("#4c5057"),
            Sidewalk = Hex("#e7e4dc"),
            Ink = Hex("#35383e"),
            PathCream = Hex("#e3dfd5"),
            RailOuter = Hex("#4e5158"),
            RailInner = Hex("#c5c2ba"),
            RailBase = Hex("#25272b"),
            RailTop = Hex("#eceef0"),
            Ambient = 0.70f,
            AreaColors = new Dictionary<string, Color>
            {
                { "residential", Hex("#c7c4bc") }, { "commercial", Hex("#d6d3cb") }, { "industrial", Hex("#bab8b2") },
                { "campus", Hex("#a8bc8e") }, { "park", Hex("#7fa85c") }, { "wood", Hex("#638b4b") },
                { "meadow", Hex("#9cb878") }, { "scrub", Hex("#99a87a") }, { "sand", Hex("#e0d2b2") },
                { "pitch", Hex("#6aa05a") }, { "playground", Hex("#d4c7a8") }, { "parking", Hex("#98999c") },
                { "paving", Hex("#dfdcd4") }, { "water", Hex("#3b7ca6") }, { "cemetery", Hex("#9cb08c") },
                { "allotments", Hex("#9db37a") }, { "orchard", Hex("#a2b87e") }, { "vineyard", Hex("#adb37e") },
                { "farm", Hex("#babd8c") }, { "construction", Hex("#c7b495") }, { "dirt", Hex("#c4b08e") },
            },
            Walls = new[]
            {
                Hex("#eae7e0"), Hex("#e0dcd3"), Hex("#d8dce0"), Hex("#f0efe9"), Hex("#cfd4d9"), Hex("#e5dfd2"),
            },
            Roofs = new[]
            {
                Hex("#9a5a4a"), Hex("#7c5d50"), Hex("#6c737d"), Hex("#c9c7c0"),
                Hex("#698c88"), Hex("#b2b5ba"), Hex("#7a9465"), Hex("#888e96"),
            },
        };
    }
}
