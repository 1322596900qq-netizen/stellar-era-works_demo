using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// P2 多城市 / 现代城市主题调色板（1:1 像素采样校准版）：
/// 根据官方网页对比图（Stuttgart / Tel Aviv-Yafo / Bratislava）实测 RGB 校准，
/// 修正了特拉维夫缺少蓝玻璃高层塔楼与整体发灰、布拉迪斯拉发过亮过艳偏橙红的问题。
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

    /// <summary>高于该高度（米）的现代摩天楼自动切换为玻璃幕墙配色（0 表示不启用，特拉维夫设为 28m）。</summary>
    public float GlassTowerMinHeight;
    public Color[] GlassWalls;
    public Color[] GlassRoofs;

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
    /// 布拉迪斯拉发（1:1 对齐官方网页实测 RGB：低明度暖灰石材 + 暗橄榄绿 + 深多瑙河蓝）：
    /// 官方原图均值 RGB(102,95,95) / Val=0.43，彻底收敛此前过亮的人行道与过艳的橘红屋顶。
    /// </summary>
    public static IsometricCityTheme CreateBratislava()
    {
        return new IsometricCityTheme
        {
            Name = "bratislava",
            BaseGround = Hex("#796e71"),
            Asphalt = Hex("#4e474b"),
            Sidewalk = Hex("#877b7f"),
            Ink = Hex("#383236"),
            PathCream = Hex("#928688"),
            RailOuter = Hex("#4a4448"),
            RailInner = Hex("#7c7275"),
            RailBase = Hex("#2d282c"),
            RailTop = Hex("#a89fa2"),
            Ambient = 0.64f,
            AreaColors = new Dictionary<string, Color>
            {
                { "residential", Hex("#766b6f") }, { "commercial", Hex("#83767a") }, { "industrial", Hex("#70666a") },
                { "campus", Hex("#636b4b") }, { "park", Hex("#526630") }, { "wood", Hex("#3f5222") },
                { "meadow", Hex("#5d7038") }, { "scrub", Hex("#5a663c") }, { "sand", Hex("#9b8876") },
                { "pitch", Hex("#4d6630") }, { "playground", Hex("#8d7b6b") }, { "parking", Hex("#686064") },
                { "paving", Hex("#8c8083") }, { "water", Hex("#2a608c") }, { "cemetery", Hex("#5d6b47") },
                { "allotments", Hex("#5c6d3e") }, { "orchard", Hex("#5d6e3e") }, { "vineyard", Hex("#686d42") },
                { "farm", Hex("#75764c") }, { "construction", Hex("#8c7766") }, { "dirt", Hex("#857060") },
            },
            Walls = new[]
            {
                Hex("#9b8e91"), Hex("#938689"), Hex("#a29496"), Hex("#a79b9e"), Hex("#8b8084"), Hex("#998c8d"),
            },
            Roofs = new[]
            {
                Hex("#8e645e"), Hex("#7f5852"), Hex("#776e75"), Hex("#928588"),
                Hex("#6d7b78"), Hex("#847a7f"), Hex("#667355"), Hex("#7b7177"),
            },
        };
    }

    /// <summary>
    /// 特拉维夫（1:1 对齐官方网页实测 RGB：白城暖米白屋顶 + 浅暖灰路网 + 暖杏沙地广场 + 标志性钢蓝玻璃摩天楼）：
    /// 解决此前 Demo 饱和度偏低发灰、缺少蓝色玻璃高楼、道路墨线过黑的问题。
    /// </summary>
    public static IsometricCityTheme CreateTelAviv()
    {
        return new IsometricCityTheme
        {
            Name = "tel-aviv-yafo",
            BaseGround = Hex("#cfc9be"),
            Asphalt = Hex("#797c80"),
            Sidewalk = Hex("#e9e4da"),
            Ink = Hex("#5c5f63"),
            PathCream = Hex("#ebe5d8"),
            RailOuter = Hex("#6d7075"),
            RailInner = Hex("#cfcac0"),
            RailBase = Hex("#45484d"),
            RailTop = Hex("#f0f2f4"),
            Ambient = 0.74f,
            AreaColors = new Dictionary<string, Color>
            {
                { "residential", Hex("#ccc6bc") }, { "commercial", Hex("#ddd7cc") }, { "industrial", Hex("#c5c1b8") },
                { "campus", Hex("#a8b97c") }, { "park", Hex("#7d9b47") }, { "wood", Hex("#638033") },
                { "meadow", Hex("#9bb35e") }, { "scrub", Hex("#b4ba7e") }, { "sand", Hex("#f0d3aa") },
                { "pitch", Hex("#6c9942") }, { "playground", Hex("#ebd0aa") }, { "parking", Hex("#a8a6a0") },
                { "paving", Hex("#ead6b8") }, { "water", Hex("#4f8bb5") }, { "cemetery", Hex("#a7b589") },
                { "allotments", Hex("#9db368") }, { "orchard", Hex("#9fb56a") }, { "vineyard", Hex("#adb370") },
                { "farm", Hex("#c2c086") }, { "construction", Hex("#edd1a8") }, { "dirt", Hex("#e3c59c") },
            },
            Walls = new[]
            {
                Hex("#eae4da"), Hex("#e4dccd"), Hex("#e8ded2"), Hex("#f2eee6"), Hex("#dad6ce"), Hex("#ece3cf"),
            },
            Roofs = new[]
            {
                Hex("#d2b49d"), Hex("#bf9f8b"), Hex("#aba8a2"), Hex("#ded8ce"),
                Hex("#88a898"), Hex("#cfcbc4"), Hex("#97ad70"), Hex("#bab7b1"),
            },
            GlassTowerMinHeight = 26f,
            GlassWalls = new[]
            {
                Hex("#5482a8"), Hex("#4a779e"), Hex("#6290b5"), Hex("#4e7ca3"),
            },
            GlassRoofs = new[]
            {
                Hex("#6292b8"), Hex("#5381a8"), Hex("#719fc2"),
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
            GlassTowerMinHeight = 36f,
            GlassWalls = new[] { Hex("#5b84a4"), Hex("#4e7696"), Hex("#6b93b0") },
            GlassRoofs = new[] { Hex("#6890ad"), Hex("#5c829e") },
        };
    }
}
