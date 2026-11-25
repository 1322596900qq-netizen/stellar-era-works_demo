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
                case "timberPost": return Lit("BuildV7/TimberPost", Hex("#7f5c3d"), 0.10f, 0f, WoodTex(), 1f, Bump("wood"), 0.85f);
                case "plankA": return Lit("BuildV7/PlankA", Hex("#bd9367"), 0.09f, 0f, WoodTex(), 1f, Bump("wood"), 0.90f);
                case "plankB": return Lit("BuildV7/PlankB", Hex("#ad8459"), 0.08f, 0f, WoodTex(), 1f, Bump("wood"), 0.90f);
                case "plankLight": return Lit("BuildV7/PlankLight", Hex("#c9a173"), 0.10f, 0f, WoodTex(), 1f, Bump("wood"), 0.85f);
                case "shingleA": return Lit("BuildV7/ShingleA", Hex("#704a35"), 0.05f, 0f, ShingleTex(), 1f, Bump("shingle"), 0.85f);
                case "shingleB": return Lit("BuildV7/ShingleB", Hex("#6a4531"), 0.05f, 0f, ShingleTex(), 1f, Bump("shingle"), 0.85f);
                case "shingleCap": return Lit("BuildV7/ShingleCap", Hex("#63463a"), 0.06f, 0f, WoodTex(), 1f, Bump("wood"), 0.70f);
                case "turf": return Lit("BuildV7/Turf", Hex("#74b046"), 0.06f, 0f, TurfTex());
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
                case "grass": return Lit("BuildV7/Grass", Hex("#6da84e"), 0.05f, 0f, GrassTex(), 6f, Bump("grass"), 0.30f);
                case "pineLeaf": return Lit("BuildV7/PineLeaf", Hex("#2a4d25"), 0.06f, 0f, null);
                case "pineTrunk": return Lit("BuildV7/PineTrunk", Hex("#473322"), 0.05f, 0f, null);
                case "chip": return Lit("BuildV7/Chip", Hex("#e2c79f"), 0.04f, 0f, null);
                case "dust": return Lit("BuildV7/Dust", Hex("#cdb99b"), 0.02f, 0f, null);
                default: return Lit("BuildV7/Default", Color.magenta, 0.2f, 0f, null);
            }
        }

        // ---- 基础材质工厂 ----
        public static Material Lit(string name, Color color, float smoothness, float metallic, Texture2D tex,
            float tiling = 1f, Texture2D bump = null, float bumpScale = 0.7f)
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
            if (bump != null)
            {
                m.SetTexture("_BumpMap", bump);
                m.SetTextureScale("_BumpMap", new Vector2(tiling, tiling));
                m.SetFloat("_BumpScale", bumpScale);
                m.EnableKeyword("_NORMALMAP");
            }
            return m;
        }

        /// <summary>取已生成的同名法线贴图（键名 + "_n"）。</summary>
        static Texture2D Bump(string key)
        {
            return Texs.TryGetValue(key + "_n", out var t) ? t : null;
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
                new Color(0.133f, 0.784f, 1f, 0.17f), true,
                new Color(0.008f, 0.518f, 0.78f), 0.36f);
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

        // ---- 程序化纹理（高对比木纹 + 程序化法线，对应 JS 的 canvas 纹理） ----
        static Texture2D WoodTex()
        {
            if (Texs.TryGetValue("wood", out var t) && t != null) return t;
            const int S = 512;
            var px = new Color[S * S];
            var hgt = new float[S * S];
            Color baseCol = Hex("#d9c5a7");
            for (int i = 0; i < px.Length; i++) { px[i] = baseCol; hgt[i] = 0.58f; }

            // 1) 大尺度板材明暗带：避免整块板死板
            for (int x = 0; x < S; x++)
            {
                float n = Mathf.PerlinNoise(x * 0.013f, 0.37f);
                float v = Mathf.Lerp(0.90f, 1.07f, n);
                for (int y = 0; y < S; y++)
                {
                    int i = y * S + x;
                    px[i] = new Color(px[i].r * v, px[i].g * v, px[i].b * v, 1f);
                }
            }

            var rnd = new System.Random(1201);
            // 2) 纵向木纤维（长条，明暗交替）
            for (int i = 0; i < 1200; i++)
            {
                int x = rnd.Next(0, S);
                int y0 = rnd.Next(0, S);
                int len = 80 + rnd.Next(0, 280);
                int wid = 1 + rnd.Next(0, 3);
                bool light = i % 2 == 0;
                float a = (light ? 0.10f : 0.09f) + (float)rnd.NextDouble() * 0.10f;
                var c = light ? new Color(1f, 0.968f, 0.905f, a) : new Color(0.44f, 0.30f, 0.16f, a);
                for (int k = 0; k < len; k++)
                {
                    int y = (y0 + k) % S;
                    for (int dx = 0; dx < wid; dx++) Blend(px, S, S, x + dx, y, c);
                    if (!light) hgt[y * S + x] = Mathf.Max(0.22f, hgt[y * S + x] - 0.006f);
                }
            }

            // 3) 木节（年轮状）
            var knots = new[] { new Vector2Int(96, 176), new Vector2Int(338, 398), new Vector2Int(452, 92) };
            foreach (var kn in knots)
            {
                for (int y = -30; y <= 30; y++)
                {
                    for (int x = -17; x <= 17; x++)
                    {
                        float d = Mathf.Sqrt((x / 17f) * (x / 17f) + (y / 30f) * (y / 30f));
                        if (d > 1f) continue;
                        float ring = 0.5f + 0.5f * Mathf.Cos(d * 9f);
                        float a = (1f - d) * 0.42f * (0.55f + 0.45f * ring);
                        Blend(px, S, S, kn.x + x, kn.y + y, new Color(0.36f, 0.24f, 0.13f, a));
                        int hi = (kn.y + y) * S + (kn.x + x);
                        if (hi >= 0 && hi < hgt.Length) hgt[hi] -= (1f - d) * 0.09f;
                    }
                }
            }

            // 4) 板缘接缝：左右各 6px 暗缝 + 内侧 1px 高光，让每块板边界清晰
            for (int y = 0; y < S; y++)
            {
                for (int d = 0; d < 6; d++)
                {
                    float a = 0.34f * (1f - d / 6f);
                    var seam = new Color(0.33f, 0.22f, 0.12f, a);
                    Blend(px, S, S, d, y, seam);
                    Blend(px, S, S, S - 1 - d, y, seam);
                }
                Blend(px, S, S, 7, y, new Color(1f, 0.97f, 0.90f, 0.16f));
                Blend(px, S, S, S - 8, y, new Color(1f, 0.97f, 0.90f, 0.16f));
                hgt[y * S] = 0.18f; hgt[y * S + 1] = 0.30f;
                hgt[y * S + S - 1] = 0.18f; hgt[y * S + S - 2] = 0.30f;
            }

            t = MakeTex(S, S, px, "BuildV7Wood");
            Texs["wood"] = t;
            Texs["wood_n"] = NormalFromHeight(hgt, S, S, 3.0f, "BuildV7WoodN");
            return t;
        }

        static Texture2D ShingleTex()
        {
            if (Texs.TryGetValue("shingle", out var t) && t != null) return t;
            const int S = 512;
            var px = new Color[S * S];
            var hgt = new float[S * S];
            Color baseCol = Hex("#dfd0b8");
            for (int i = 0; i < px.Length; i++) { px[i] = baseCol; hgt[i] = 0.58f; }

            // 1) 沿板长方向的明暗带（瓦片长边 = 顺坡方向）
            for (int y = 0; y < S; y++)
            {
                float n = Mathf.PerlinNoise(y * 0.017f, 0.81f);
                float v = Mathf.Lerp(0.90f, 1.06f, n);
                for (int x = 0; x < S; x++)
                {
                    int i = y * S + x;
                    px[i] = new Color(px[i].r * v, px[i].g * v, px[i].b * v, 1f);
                }
            }

            var rnd = new System.Random(77);
            // 2) 横向木纤维（锯切纹）
            for (int i = 0; i < 1000; i++)
            {
                int x0 = rnd.Next(0, S);
                int y = rnd.Next(0, S);
                int len = 60 + rnd.Next(0, 220);
                int wid = 1 + rnd.Next(0, 2);
                bool light = i % 3 == 0;
                float a = (light ? 0.12f : 0.08f) + (float)rnd.NextDouble() * 0.09f;
                var c = light ? new Color(1f, 0.962f, 0.895f, a) : new Color(0.48f, 0.29f, 0.15f, a);
                for (int k = 0; k < len; k++)
                {
                    int x = (x0 + k) % S;
                    for (int dy = 0; dy < wid; dy++) Blend(px, S, S, x, y + dy, c);
                    if (!light) hgt[y * S + x] = Mathf.Max(0.24f, hgt[y * S + x] - 0.005f);
                }
            }

            // 3) 上下端部 AO 暗缝：同排相邻瓦片之间的分界
            for (int x = 0; x < S; x++)
            {
                for (int d = 0; d < 4; d++)
                {
                    float a = 0.16f * (1f - d / 4f);
                    var seam = new Color(0.35f, 0.21f, 0.11f, a);
                    Blend(px, S, S, x, d, seam);
                    Blend(px, S, S, x, S - 1 - d, seam);
                }
                hgt[x] = 0.20f; hgt[1 * S + x] = 0.32f;
                hgt[(S - 1) * S + x] = 0.20f; hgt[(S - 2) * S + x] = 0.32f;
            }

            // 4) 少量风化斑点与木节
            for (int i = 0; i < 26; i++)
            {
                int cx = rnd.Next(0, S), cy = rnd.Next(0, S), rr = 4 + rnd.Next(0, 10);
                var c = new Color(0.42f, 0.26f, 0.14f, 0.10f + (float)rnd.NextDouble() * 0.08f);
                for (int y = -rr; y <= rr; y++)
                    for (int x = -rr; x <= rr; x++)
                        if (x * x + y * y <= rr * rr) Blend(px, S, S, cx + x, cy + y, c);
            }

            t = MakeTex(S, S, px, "BuildV7Shingle");
            Texs["shingle"] = t;
            Texs["shingle_n"] = NormalFromHeight(hgt, S, S, 3.4f, "BuildV7ShingleN");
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
            const int S = 256;
            var px = new Color[S * S];
            var hgt = new float[S * S];
            Color baseCol = Hex("#6da84e");
            for (int i = 0; i < px.Length; i++) { px[i] = baseCol; hgt[i] = 0.5f; }

            // 大尺度草地色块（去掉荧光感）
            for (int y = 0; y < S; y++)
                for (int x = 0; x < S; x++)
                {
                    float n = Mathf.PerlinNoise(x * 0.026f, y * 0.026f);
                    float v = Mathf.Lerp(0.90f, 1.08f, n);
                    int i = y * S + x;
                    px[i] = new Color(px[i].r * v, px[i].g * v, px[i].b * v, 1f);
                }

            var rnd = new System.Random(17);
            for (int i = 0; i < 1400; i++)
            {
                int x = rnd.Next(0, S), y = rnd.Next(0, S);
                var c = i % 3 == 0 ? new Color(0.71f, 0.86f, 0.47f, 0.22f)
                    : (i % 3 == 1 ? new Color(0.24f, 0.40f, 0.15f, 0.20f) : new Color(0.86f, 0.82f, 0.42f, 0.12f));
                for (int k = 0; k < 7; k++) Blend(px, S, S, x, (y + k) % S, c);
                hgt[y * S + x] += (i % 2 == 0) ? 0.04f : -0.035f;
            }

            t = MakeTex(S, S, px, "BuildV7Grass");
            Texs["grass"] = t;
            Texs["grass_n"] = NormalFromHeight(hgt, S, S, 2.0f, "BuildV7GrassN");
            return t;
        }

        /// <summary>由高度场生成切线空间法线贴图（DXT5nm 打包：G=Y、A=X，R/B 置 1）。</summary>
        static Texture2D NormalFromHeight(float[] hgt, int w, int h, float strength, string name)
        {
            var px = new Color[w * h];
            for (int y = 0; y < h; y++)
            {
                int ym = ((y - 1) + h) % h;
                int yp = (y + 1) % h;
                for (int x = 0; x < w; x++)
                {
                    int xm = ((x - 1) + w) % w;
                    int xp = (x + 1) % w;
                    float dx = (hgt[y * w + xp] - hgt[y * w + xm]) * strength;
                    float dy = (hgt[yp * w + x] - hgt[ym * w + x]) * strength;
                    var n = new Vector3(-dx, -dy, 1f).normalized;
                    px[y * w + x] = new Color(1f, n.y * 0.5f + 0.5f, 1f, n.x * 0.5f + 0.5f);
                }
            }
            var t = new Texture2D(w, h, TextureFormat.RGBA32, true, true)   // linear
            {
                name = name,
                wrapMode = TextureWrapMode.Repeat,
                filterMode = FilterMode.Bilinear
            };
            t.SetPixels(px);
            t.Apply();
            return t;
        }

        static Texture2D MakeTex(int w, int h, Color[] px, string name)
        {
            var t = new Texture2D(w, h, TextureFormat.RGBA32, true)
            {
                name = name,
                wrapMode = TextureWrapMode.Repeat
            };
            t.SetPixels(px);
            t.Apply();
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
