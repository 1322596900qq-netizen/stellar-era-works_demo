// BuildV7 · 材质与程序化纹理库
// 严格沿用已审核通过的折中自然中世纪色板（见 01_Unity_CS_Migration_Guide.md §1.2）
using System.Collections.Generic;
using UnityEngine;

namespace BuildV7
{
    public static class BuildV7Palette
    {
        static readonly Dictionary<string, Material> Mats = new Dictionary<string, Material>();
        static readonly Dictionary<string, Texture2D> Texs = new Dictionary<string, Texture2D>();

        // ---- 色值 ----
        static Color Hex(string hex)
        {
            ColorUtility.TryParseHtmlString(hex, out var c);
            return c;
        }

        public static Material Get(string key)
        {
            if (Mats.TryGetValue(key, out var m) && m != null) return m;
            m = Create(key);
            Mats[key] = m;
            return m;
        }

        public static void ClearCache()
        {
            Mats.Clear();
            Texs.Clear();
        }

        static Material Create(string key)
        {
            switch (key)
            {
                case "timberPost": return Lit("BuildV7/TimberPost", Hex("#785437"), 0.12f, 0f, WoodTex());
                case "plankA": return Lit("BuildV7/PlankA", Hex("#b3895d"), 0.15f, 0f, WoodTex());
                case "plankB": return Lit("BuildV7/PlankB", Hex("#a47b51"), 0.13f, 0f, WoodTex());
                case "plankLight": return Lit("BuildV7/PlankLight", Hex("#bf9668"), 0.16f, 0f, WoodTex());
                case "shingleA": return Lit("BuildV7/ShingleA", Hex("#a85e3b"), 0.16f, 0f, ShingleTex());
                case "shingleB": return Lit("BuildV7/ShingleB", Hex("#965132"), 0.14f, 0f, ShingleTex());
                case "shingleCap": return Lit("BuildV7/ShingleCap", Hex("#763e26"), 0.14f, 0f, WoodTex());
                case "turf": return Lit("BuildV7/Turf", Hex("#7cc94e"), 0.08f, 0f, TurfTex());
                case "flower": return Lit("BuildV7/Flower", Hex("#f5dc69"), 0.22f, 0f, null);
                case "barkA": return Lit("BuildV7/BarkA", Hex("#856f56"), 0.06f, 0f, BarkTex());
                case "barkB": return Lit("BuildV7/BarkB", Hex("#735f48"), 0.05f, 0f, BarkTex());
                case "stone": return Lit("BuildV7/Stone", Hex("#9e988c"), 0.11f, 0f, null);
                case "rope": return Lit("BuildV7/Rope", Hex("#d4c7aa"), 0.08f, 0f, RopeTex());
                case "iron": return Lit("BuildV7/Iron", Hex("#393d42"), 0.5f, 0.7f, null);
                case "dirt": return Lit("BuildV7/Dirt", Hex("#9b835f"), 0.04f, 0f, DirtTex());
                case "lantern": return Emissive("BuildV7/Lantern", Hex("#ffbd52"), 1.35f);
                case "blueprintGhost": return Ghost();
                case "bpFill": return Transparent("BuildV7/BlueprintFill", new Color(0.055f, 0.647f, 0.914f, 0.22f), false);
                case "bpGridLine": return UnlitLine("BuildV7/GridLine", new Color(0.486f, 0.933f, 1f, 0.88f));
                case "bpBorderLine": return UnlitLine("BuildV7/BorderLine", new Color(1f, 1f, 1f, 0.95f));
                case "bpRulerLine": return UnlitLine("BuildV7/RulerLine", new Color(0.22f, 0.741f, 0.973f, 0.95f));
                case "grass": return Lit("BuildV7/Grass", Hex("#7ac151"), 0.06f, 0f, GrassTex(), 6f);
                case "pineLeaf": return Lit("BuildV7/PineLeaf", Hex("#244720"), 0.08f, 0f, null);
                case "pineTrunk": return Lit("BuildV7/PineTrunk", Hex("#473322"), 0.05f, 0f, null);
                case "chip": return Lit("BuildV7/Chip", Hex("#e2c79f"), 0.04f, 0f, null);
                case "dust": return Lit("BuildV7/Dust", Hex("#cdb99b"), 0.02f, 0f, null);
                default: return Lit("BuildV7/Default", Color.magenta, 0.2f, 0f, null);
            }
        }

        // ---- 基础材质工厂 ----
        public static Material Lit(string name, Color color, float smoothness, float metallic, Texture2D tex, float tiling = 1f)
        {
            var m = new Material(Shader.Find("Standard")) { name = name };
            m.SetColor("_Color", color);
            m.SetFloat("_Glossiness", smoothness);
            m.SetFloat("_Metallic", metallic);
            if (tex != null)
            {
                m.SetTexture("_MainTex", tex);
                m.SetTextureScale("_MainTex", new Vector2(tiling, tiling));
            }
            return m;
        }

        public static Material Emissive(string name, Color color, float intensity)
        {
            var m = new Material(Shader.Find("Standard")) { name = name };
            m.SetColor("_Color", color);
            m.EnableKeyword("_EMISSION");
            m.SetColor("_EmissionColor", color * intensity);
            m.globalIlluminationFlags = MaterialGlobalIlluminationFlags.RealtimeEmissive;
            return m;
        }

        public static Material Transparent(string name, Color color, bool emissive, Color? emission = null, float intensity = 1f)
        {
            var m = new Material(Shader.Find("Standard")) { name = name };
            m.SetFloat("_Mode", 3f);
            m.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.SrcAlpha);
            m.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
            m.SetInt("_ZWrite", 0);
            m.DisableKeyword("_ALPHATEST_ON");
            m.EnableKeyword("_ALPHABLEND_ON");
            m.DisableKeyword("_ALPHAPREMULTIPLY_ON");
            m.renderQueue = 3000;
            m.SetColor("_Color", color);
            m.SetFloat("_Glossiness", 0.25f);
            if (emissive)
            {
                m.EnableKeyword("_EMISSION");
                m.SetColor("_EmissionColor", (emission ?? color) * intensity);
                m.globalIlluminationFlags = MaterialGlobalIlluminationFlags.RealtimeEmissive;
            }
            return m;
        }

        static Material Ghost()
        {
            var m = Transparent("BuildV7/BlueprintGhost",
                new Color(0.133f, 0.784f, 1f, 0.20f), true,
                new Color(0.008f, 0.518f, 0.78f), 0.45f);
            m.SetFloat("_Glossiness", 0.25f);
            return m;
        }

        public static Material UnlitLine(string name, Color color)
        {
            var sh = Shader.Find("Sprites/Default");
            if (sh == null) sh = Shader.Find("Unlit/Color");
            var m = new Material(sh) { name = name };
            m.SetColor("_Color", color);
            return m;
        }

        // ---- 半透明深色圆角底板（HUD / 悬浮标签） ----
        static Texture2D _roundTex;

        public static Texture2D RoundRectTex()
        {
            if (_roundTex != null) return _roundTex;
            const int S = 64;
            const float r = 12f;   // 圆角半径（像素）
            var px = new Color[S * S];
            for (int y = 0; y < S; y++)
            {
                for (int x = 0; x < S; x++)
                {
                    // 到最近圆角圆心的距离 → 圆角内为实心，外为透明
                    float cx = x < r ? r : (x > S - 1 - r ? S - 1 - r : x);
                    float cy = y < r ? r : (y > S - 1 - r ? S - 1 - r : y);
                    float d = Mathf.Sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
                    float a = d <= r ? 1f : Mathf.Clamp01(r + 1f - d);
                    px[y * S + x] = new Color(1f, 1f, 1f, a);
                }
            }
            _roundTex = new Texture2D(S, S, TextureFormat.RGBA32, false)
            {
                name = "BuildV7RoundRect",
                filterMode = FilterMode.Bilinear,
                wrapMode = TextureWrapMode.Clamp
            };
            _roundTex.SetPixels(px);
            _roundTex.Apply();
            return _roundTex;
        }

        public static Material Panel(string name, Color color)
        {
            var sh = Shader.Find("Sprites/Default");
            if (sh == null) sh = Shader.Find("Unlit/AlphaSelfIllum");
            var m = new Material(sh) { name = name };
            if (m.HasProperty("_Color")) m.SetColor("_Color", color);
            m.mainTexture = RoundRectTex();
            // 排在文字（font 材质多为 renderQueue 3000）之前渲染，避免衬板盖住相邻行文字
            m.renderQueue = 2500;
            return m;
        }

        /// <summary>无贴图的纯色半透明面板（配合程序化圆角网格使用，圆角不会被拉伸）。</summary>
        public static Material PanelSolid(string name, Color color)
        {
            var sh = Shader.Find("Sprites/Default");
            if (sh == null) sh = Shader.Find("Unlit/Color");
            var m = new Material(sh) { name = name };
            if (m.HasProperty("_Color")) m.SetColor("_Color", color);
            m.mainTexture = Texture2D.whiteTexture;
            m.renderQueue = 2500;   // 先于文字绘制
            return m;
        }

        // ---- 程序化纹理（对应 JS 的 canvas 纹理，避免纯色塑料感） ----
        static Texture2D WoodTex()
        {
            if (Texs.TryGetValue("wood", out var t) && t != null) return t;
            t = MakeTex(256, 256, (px, w, h) =>
            {
                Fill(px, w, h, Hex("#d9c5a7"));
                var rnd = new System.Random(1201);
                for (int i = 0; i < 300; i++)
                {
                    int x = rnd.Next(0, w), y = rnd.Next(0, h);
                    bool light = i % 2 == 0;
                    var c = light ? new Color(1f, 0.973f, 0.925f, 0.26f) : new Color(0.608f, 0.439f, 0.267f, 0.20f);
                    for (int k = 0; k < 48; k++)
                        Blend(px, w, h, x, (y + k) % h, c);
                }
            });
            Texs["wood"] = t;
            return t;
        }

        static Texture2D ShingleTex()
        {
            if (Texs.TryGetValue("shingle", out var t) && t != null) return t;
            t = MakeTex(256, 256, (px, w, h) =>
            {
                Fill(px, w, h, Hex("#dfd0b8"));
                var rnd = new System.Random(77);
                for (int i = 0; i < 380; i++)
                {
                    int x = rnd.Next(0, w), y = rnd.Next(0, h);
                    var c = i % 3 == 0 ? new Color(1f, 0.961f, 0.894f, 0.28f) : new Color(0.58f, 0.345f, 0.196f, 0.20f);
                    for (int k = 0; k < 34; k++)
                        Blend(px, w, h, x + k / 12, (y + k) % h, c);
                }
            });
            Texs["shingle"] = t;
            return t;
        }

        static Texture2D TurfTex()
        {
            if (Texs.TryGetValue("turf", out var t) && t != null) return t;
            t = MakeTex(128, 128, (px, w, h) =>
            {
                Fill(px, w, h, Hex("#64ad3a"));
                var rnd = new System.Random(9);
                for (int i = 0; i < 420; i++)
                {
                    int x = rnd.Next(0, w), y = rnd.Next(0, h);
                    var c = i % 3 == 0 ? new Color(0.714f, 0.933f, 0.463f, 0.34f)
                        : (i % 3 == 1 ? new Color(0.212f, 0.376f, 0.118f, 0.22f) : new Color(0.973f, 0.91f, 0.502f, 0.24f));
                    for (int k = 0; k < 9; k++)
                        Blend(px, w, h, x, (y + k) % h, c);
                }
            });
            Texs["turf"] = t;
            return t;
        }

        static Texture2D BarkTex()
        {
            if (Texs.TryGetValue("bark", out var t) && t != null) return t;
            t = MakeTex(128, 128, (px, w, h) =>
            {
                Fill(px, w, h, Hex("#c8bba8"));
                var rnd = new System.Random(303);
                for (int i = 0; i < 400; i++)
                {
                    int x = rnd.Next(0, w), y = rnd.Next(0, h);
                    var c = i % 3 == 0 ? new Color(0.412f, 0.337f, 0.259f, 0.30f)
                        : (i % 3 == 1 ? new Color(0.961f, 0.922f, 0.855f, 0.24f) : new Color(0.557f, 0.463f, 0.361f, 0.24f));
                    for (int k = 0; k < 30; k++)
                        Blend(px, w, h, x + k / 10, (y + k) % h, c);
                }
            });
            Texs["bark"] = t;
            return t;
        }

        static Texture2D RopeTex()
        {
            if (Texs.TryGetValue("rope", out var t) && t != null) return t;
            t = MakeTex(128, 128, (px, w, h) =>
            {
                Fill(px, w, h, Hex("#d4c7aa"));
                var dark = Hex("#998b6c");
                for (int y = -w; y < h + w; y += 14)
                    for (int x = 0; x < w; x++)
                    {
                        int py = y + (int)(x * 0.45f);
                        if (py >= 0 && py < h)
                        {
                            Blend(px, w, h, x, py, dark);
                            Blend(px, w, h, Mathf.Min(w - 1, x + 1), py, dark);
                        }
                    }
            });
            Texs["rope"] = t;
            return t;
        }

        static Texture2D DirtTex()
        {
            if (Texs.TryGetValue("dirt", out var t) && t != null) return t;
            t = MakeTex(128, 128, (px, w, h) =>
            {
                Fill(px, w, h, Hex("#9b835f"));
                var rnd = new System.Random(51);
                for (int i = 0; i < 320; i++)
                {
                    int x = rnd.Next(0, w), y = rnd.Next(0, h);
                    var c = i % 2 == 0 ? new Color(0.478f, 0.392f, 0.267f, 0.28f) : new Color(0.714f, 0.62f, 0.463f, 0.22f);
                    Blend(px, w, h, x, y, c);
                }
            });
            Texs["dirt"] = t;
            return t;
        }

        static Texture2D GrassTex()
        {
            if (Texs.TryGetValue("grass", out var t) && t != null) return t;
            t = MakeTex(128, 128, (px, w, h) =>
            {
                Fill(px, w, h, Hex("#7ac151"));
                var rnd = new System.Random(17);
                for (int i = 0; i < 500; i++)
                {
                    int x = rnd.Next(0, w), y = rnd.Next(0, h);
                    var c = i % 2 == 0 ? new Color(0.573f, 0.839f, 0.376f, 0.24f) : new Color(0.329f, 0.58f, 0.196f, 0.22f);
                    Blend(px, w, h, x, y, c);
                }
            });
            Texs["grass"] = t;
            return t;
        }

        static Texture2D MakeTex(int w, int h, System.Action<Color[], int, int> paint)
        {
            var px = new Color[w * h];
            paint(px, w, h);
            var t = new Texture2D(w, h, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Repeat };
            t.SetPixels(px);
            t.Apply();
            return t;
        }

        static void Fill(Color[] px, int w, int h, Color c)
        {
            for (int i = 0; i < px.Length; i++) px[i] = c;
        }

        static void Blend(Color[] px, int w, int h, int x, int y, Color c)
        {
            if (x < 0 || y < 0 || x >= w || y >= h) return;
            int i = y * w + x;
            var a = c.a;
            px[i] = new Color(
                px[i].r * (1 - a) + c.r * a,
                px[i].g * (1 - a) + c.g * a,
                px[i].b * (1 - a) + c.b * a, 1f);
        }
    }
}
