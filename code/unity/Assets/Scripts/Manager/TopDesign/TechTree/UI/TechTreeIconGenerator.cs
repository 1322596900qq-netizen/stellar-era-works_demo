using System.Collections.Generic;
using UnityEngine;
using TopDesign.TechTree.Core;

namespace TopDesign.TechTree.UI
{
    /// <summary>
    /// 科技树专属矢量栅格徽标生成器：
    /// 1. 为全部 143 个科技节点生成 100% 独一无二的抗锯齿专属 Logo（零外部图片依赖）；
    /// 2. 生成八边形、大型双边八边形、圆形奖章底框纹理，还原自下而上攀升的图章式视觉体系。
    /// </summary>
    public static class TechTreeIconGenerator
    {
        private static readonly Dictionary<string, Texture2D> _nodeIcons = new Dictionary<string, Texture2D>();
        private static Texture2D _octagonFrame;
        private static Texture2D _octagonLargeFrame;
        private static Texture2D _circleFrame;
        private static Texture2D _octagonFill;
        private static Texture2D _circleFill;
        private static Texture2D _octagonHalo;
        private static Texture2D _circleHalo;

        public static Texture2D GetNodeIcon(string nodeId)
        {
            if (string.IsNullOrEmpty(nodeId)) nodeId = "e1_build1";
            if (_nodeIcons.TryGetValue(nodeId, out var tex) && tex != null)
                return tex;

            tex = RenderNodeIcon(nodeId, 80);
            _nodeIcons[nodeId] = tex;
            return tex;
        }

        public static Texture2D GetMedallionHalo(TechNodeShape shape)
        {
            if (shape == TechNodeShape.Circle)
            {
                if (_circleHalo == null) _circleHalo = RenderShapeMask(128, true, false, false, 0.97f, 0.76f);
                return _circleHalo;
            }
            if (_octagonHalo == null) _octagonHalo = RenderShapeMask(128, false, false, false, 0.97f, 0.76f);
            return _octagonHalo;
        }

        public static Texture2D GetMedallionFill(TechNodeShape shape)
        {
            if (shape == TechNodeShape.Circle)
            {
                if (_circleFill == null) _circleFill = RenderShapeMask(128, true, false, false, 0.90f, 0.76f);
                return _circleFill;
            }
            if (_octagonFill == null) _octagonFill = RenderShapeMask(128, false, false, false, 0.90f, 0.76f);
            return _octagonFill;
        }

        public static Texture2D GetMedallionBorder(TechNodeShape shape)
        {
            if (shape == TechNodeShape.Circle)
            {
                if (_circleFrame == null) _circleFrame = RenderShapeMask(128, true, true, false, 0.93f, 0.76f);
                return _circleFrame;
            }
            if (shape == TechNodeShape.OctagonLarge)
            {
                if (_octagonLargeFrame == null) _octagonLargeFrame = RenderShapeMask(144, false, true, true, 0.94f, 0.74f);
                return _octagonLargeFrame;
            }
            if (_octagonFrame == null) _octagonFrame = RenderShapeMask(128, false, true, false, 0.93f, 0.76f);
            return _octagonFrame;
        }

        private static float SmoothStep01(float edge0, float edge1, float x)
        {
            float t = Mathf.Clamp01((x - edge0) / Mathf.Max(1e-5f, edge1 - edge0));
            return t * t * (3f - 2f * t);
        }

        /// <summary>生成八边形或圆形纯白底/边框遮罩纹理（配合 GUI.color 实时着色）。</summary>
        private static Texture2D RenderShapeMask(int size, bool isCircle, bool borderOnly, bool doubleRim, float outerEdge, float innerEdge)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            tex.filterMode = FilterMode.Bilinear;
            tex.wrapMode = TextureWrapMode.Clamp;

            var pixels = new Color32[size * size];
            float inv = 1f / size;
            float aa = 2.2f * inv;

            for (int y = 0; y < size; y++)
            {
                float ny = (y + 0.5f) * inv * 2f - 1f;
                for (int x = 0; x < size; x++)
                {
                    float nx = (x + 0.5f) * inv * 2f - 1f;
                    float dist = isCircle
                        ? Mathf.Sqrt(nx * nx + ny * ny)
                        : OctagonSignedDist(nx, ny);

                    float outerAlpha = 1f - SmoothStep01(outerEdge - aa, outerEdge + aa, dist);
                    float alpha;
                    if (!borderOnly)
                    {
                        alpha = outerAlpha;
                    }
                    else if (!doubleRim)
                    {
                        float innerCut = SmoothStep01(innerEdge - aa, innerEdge + aa, dist);
                        alpha = outerAlpha * innerCut;
                    }
                    else
                    {
                        float outerRing = outerAlpha * SmoothStep01(0.83f - aa, 0.83f + aa, dist);
                        float innerRing = (1f - SmoothStep01(0.79f - aa, 0.79f + aa, dist)) *
                                          SmoothStep01(innerEdge - aa, innerEdge + aa, dist);
                        alpha = Mathf.Max(outerRing, innerRing * 0.90f);
                    }

                    byte a = (byte)Mathf.Clamp(Mathf.RoundToInt(alpha * 255f), 0, 255);
                    pixels[y * size + x] = new Color32(255, 255, 255, a);
                }
            }

            tex.SetPixels32(pixels);
            tex.Apply(false, true);
            return tex;
        }

        private static float OctagonSignedDist(float x, float y)
        {
            float ax = Mathf.Abs(x);
            float ay = Mathf.Abs(y);
            float box = Mathf.Max(ax, ay);
            float diag = (ax + ay) * 0.70710678f;
            return Mathf.Max(box, diag * 1.085f);
        }

        private static Texture2D RenderNodeIcon(string nodeId, int outSize)
        {
            int ss = outSize * 2; // 2x 超采样抗锯齿
            var c = new IconCanvas(ss);

            Color colWhite = new Color(0.97f, 0.98f, 1.00f, 1f);
            Color colCream = new Color(0.95f, 0.90f, 0.76f, 1f);
            Color colGold = new Color(0.98f, 0.76f, 0.22f, 1f);
            Color colAmber = new Color(0.88f, 0.56f, 0.22f, 1f);
            Color colOrange = new Color(0.96f, 0.42f, 0.14f, 1f);
            Color colCrimson = new Color(0.90f, 0.26f, 0.28f, 1f);
            Color colRose = new Color(0.96f, 0.40f, 0.48f, 1f);
            Color colTerracotta = new Color(0.78f, 0.38f, 0.26f, 1f);
            Color colWood = new Color(0.68f, 0.44f, 0.24f, 1f);
            Color colDarkWood = new Color(0.45f, 0.28f, 0.15f, 1f);
            Color colLeaf = new Color(0.28f, 0.74f, 0.34f, 1f);
            Color colEmerald = new Color(0.16f, 0.80f, 0.52f, 1f);
            Color colMint = new Color(0.45f, 0.92f, 0.72f, 1f);
            Color colSky = new Color(0.32f, 0.78f, 0.98f, 1f);
            Color colCyan = new Color(0.22f, 0.90f, 0.92f, 1f);
            Color colBlue = new Color(0.22f, 0.52f, 0.92f, 1f);
            Color colViolet = new Color(0.68f, 0.54f, 0.98f, 1f);
            Color colStone = new Color(0.56f, 0.62f, 0.70f, 1f);
            Color colLightStone = new Color(0.78f, 0.83f, 0.90f, 1f);
            Color colSlate = new Color(0.34f, 0.40f, 0.50f, 1f);
            Color colDark = new Color(0.14f, 0.18f, 0.25f, 1f);

            switch (nodeId)
            {
                case "e1_berry":
                    c.Line(0.32f, 0.72f, 0.50f, 0.84f, 0.035f, colWood);
                    c.Line(0.68f, 0.72f, 0.50f, 0.84f, 0.035f, colWood);
                    c.Line(0.50f, 0.58f, 0.50f, 0.86f, 0.04f, colWood);
                    c.Ellipse(0.62f, 0.80f, 0.14f, 0.06f, 0.4f, colLeaf);
                    c.Circle(0.34f, 0.42f, 0.14f, colCrimson);
                    c.Circle(0.66f, 0.42f, 0.14f, colCrimson);
                    c.Circle(0.50f, 0.28f, 0.15f, colRose);
                    c.Circle(0.29f, 0.47f, 0.035f, colWhite);
                    c.Circle(0.61f, 0.47f, 0.035f, colWhite);
                    c.Circle(0.45f, 0.33f, 0.04f, colWhite);
                    break;
                case "e1_build1":
                    c.Rect(0.24f, 0.20f, 0.52f, 0.34f, colWood);
                    c.Line(0.24f, 0.31f, 0.76f, 0.31f, 0.025f, colDarkWood);
                    c.Line(0.24f, 0.42f, 0.76f, 0.42f, 0.025f, colDarkWood);
                    c.Triangle(0.16f, 0.54f, 0.84f, 0.54f, 0.50f, 0.84f, colAmber);
                    c.Rect(0.43f, 0.20f, 0.14f, 0.22f, colDark);
                    c.Rect(0.62f, 0.36f, 0.09f, 0.09f, colGold);
                    break;
                case "e1_stone_tool":
                    c.Line(0.24f, 0.24f, 0.76f, 0.76f, 0.05f, colWood);
                    c.Polygon(new Vector2[]{ new(0.56f,0.78f), new(0.78f,0.82f), new(0.84f,0.62f), new(0.64f,0.56f) }, colStone);
                    c.Line(0.76f, 0.24f, 0.26f, 0.74f, 0.045f, colAmber);
                    c.Arc(0.32f, 0.68f, 0.22f, 0.3f, 2.8f, 0.06f, colLightStone);
                    break;
                case "e1_storage1":
                    c.Rect(0.22f, 0.20f, 0.56f, 0.46f, colWood);
                    c.Triangle(0.18f, 0.66f, 0.82f, 0.66f, 0.50f, 0.84f, colDarkWood);
                    c.Line(0.26f, 0.24f, 0.74f, 0.62f, 0.04f, colAmber);
                    c.Line(0.74f, 0.24f, 0.26f, 0.62f, 0.04f, colAmber);
                    c.RectOutline(0.22f, 0.20f, 0.56f, 0.46f, 0.035f, colGold);
                    break;
                case "e1_wheat":
                    c.Line(0.34f, 0.18f, 0.34f, 0.82f, 0.035f, colGold);
                    for (int i = 0; i < 4; i++) {
                    float yy = 0.38f + i * 0.11f;
                    c.Ellipse(0.25f, yy, 0.08f, 0.035f, 0.55f, colAmber);
                    c.Ellipse(0.43f, yy + 0.03f, 0.08f, 0.035f, -0.55f, colGold);
                    }
                    c.Ellipse(0.68f, 0.34f, 0.17f, 0.11f, 0.0f, colAmber);
                    c.Line(0.60f, 0.39f, 0.64f, 0.33f, 0.025f, colCream);
                    c.Line(0.68f, 0.40f, 0.72f, 0.33f, 0.025f, colCream);
                    break;
                case "e1_wood":
                    c.Rect(0.32f, 0.18f, 0.08f, 0.20f, colDarkWood);
                    c.Triangle(0.16f, 0.36f, 0.56f, 0.36f, 0.36f, 0.62f, colLeaf);
                    c.Triangle(0.20f, 0.52f, 0.52f, 0.52f, 0.36f, 0.76f, colEmerald);
                    c.Triangle(0.24f, 0.66f, 0.48f, 0.66f, 0.36f, 0.86f, colMint);
                    c.Rect(0.56f, 0.22f, 0.28f, 0.09f, colAmber);
                    c.Rect(0.58f, 0.34f, 0.26f, 0.09f, colWood);
                    c.Circle(0.82f, 0.265f, 0.045f, colCream);
                    break;
                case "e1_ferment":
                    c.Rect(0.28f, 0.20f, 0.36f, 0.48f, colAmber);
                    c.Line(0.28f, 0.32f, 0.64f, 0.32f, 0.03f, colStone);
                    c.Line(0.28f, 0.56f, 0.64f, 0.56f, 0.03f, colStone);
                    c.Ring(0.66f, 0.44f, 0.13f, 0.04f, colAmber);
                    c.Circle(0.34f, 0.72f, 0.09f, colCream);
                    c.Circle(0.46f, 0.75f, 0.10f, colWhite);
                    c.Circle(0.58f, 0.71f, 0.08f, colCream);
                    break;
                case "e1_charcoal":
                    c.Capsule(0.24f, 0.24f, 0.76f, 0.24f, 0.05f, colDark);
                    c.Capsule(0.28f, 0.33f, 0.72f, 0.33f, 0.05f, colSlate);
                    c.Triangle(0.32f, 0.38f, 0.68f, 0.38f, 0.50f, 0.84f, colOrange);
                    c.Triangle(0.40f, 0.38f, 0.60f, 0.38f, 0.50f, 0.68f, colGold);
                    break;
                case "e1_fish":
                    c.Ellipse(0.46f, 0.50f, 0.28f, 0.15f, 0.0f, colSky);
                    c.Triangle(0.68f, 0.50f, 0.86f, 0.66f, 0.86f, 0.34f, colCyan);
                    c.Triangle(0.42f, 0.63f, 0.54f, 0.63f, 0.46f, 0.76f, colBlue);
                    c.Circle(0.30f, 0.53f, 0.03f, colDark);
                    c.Arc(0.38f, 0.50f, 0.09f, -1.1f, 1.1f, 0.025f, colWhite);
                    break;
                case "e1_hunt":
                    c.Arc(0.32f, 0.50f, 0.32f, -1.15f, 1.15f, 0.045f, colAmber);
                    c.Line(0.45f, 0.20f, 0.45f, 0.80f, 0.02f, colCream);
                    c.Line(0.22f, 0.50f, 0.80f, 0.50f, 0.035f, colWood);
                    c.Triangle(0.74f, 0.56f, 0.74f, 0.44f, 0.88f, 0.50f, colStone);
                    break;
                case "e1_mine1":
                    c.Line(0.26f, 0.24f, 0.74f, 0.72f, 0.045f, colWood);
                    c.Arc(0.56f, 0.54f, 0.28f, 0.15f, 1.45f, 0.055f, colLightStone);
                    c.Polygon(new Vector2[]{ new(0.62f,0.22f), new(0.76f,0.34f), new(0.84f,0.22f) }, colCyan);
                    c.Polygon(new Vector2[]{ new(0.48f,0.20f), new(0.58f,0.30f), new(0.66f,0.20f) }, colGold);
                    break;
                case "e1_smelt":
                    c.Circle(0.50f, 0.42f, 0.28f, colTerracotta);
                    c.Rect(0.22f, 0.20f, 0.56f, 0.24f, colTerracotta);
                    c.Rect(0.44f, 0.66f, 0.12f, 0.18f, colStone);
                    c.Circle(0.50f, 0.34f, 0.11f, colOrange);
                    c.Circle(0.50f, 0.32f, 0.06f, colGold);
                    break;
                case "e1_livestock":
                    c.Line(0.20f, 0.26f, 0.80f, 0.26f, 0.03f, colWood);
                    c.Line(0.28f, 0.18f, 0.28f, 0.38f, 0.03f, colWood);
                    c.Line(0.72f, 0.18f, 0.72f, 0.38f, 0.03f, colWood);
                    c.Ellipse(0.48f, 0.54f, 0.20f, 0.14f, 0.0f, colCream);
                    c.Circle(0.68f, 0.60f, 0.08f, colStone);
                    c.Arc(0.68f, 0.64f, 0.09f, 0.2f, 2.5f, 0.03f, colAmber);
                    break;
                case "e1_build2":
                    c.Rect(0.30f, 0.20f, 0.40f, 0.56f, colStone);
                    c.Rect(0.28f, 0.74f, 0.10f, 0.10f, colLightStone);
                    c.Rect(0.45f, 0.74f, 0.10f, 0.10f, colLightStone);
                    c.Rect(0.62f, 0.74f, 0.10f, 0.10f, colLightStone);
                    c.Rect(0.44f, 0.20f, 0.12f, 0.20f, colDark);
                    c.Circle(0.50f, 0.54f, 0.06f, colGold);
                    break;
                case "e1_cloth":
                    c.Ring(0.62f, 0.44f, 0.20f, 0.04f, colAmber);
                    c.Line(0.44f, 0.44f, 0.80f, 0.44f, 0.025f, colWood);
                    c.Line(0.62f, 0.26f, 0.62f, 0.62f, 0.025f, colWood);
                    c.Rect(0.20f, 0.32f, 0.18f, 0.36f, colSky);
                    c.Rect(0.16f, 0.66f, 0.26f, 0.06f, colAmber);
                    c.Rect(0.16f, 0.28f, 0.26f, 0.06f, colAmber);
                    break;
                case "e1_smelt2":
                    c.Polygon(new Vector2[]{ new(0.24f,0.22f), new(0.54f,0.22f), new(0.48f,0.78f), new(0.30f,0.78f) }, colStone);
                    c.Line(0.48f, 0.44f, 0.66f, 0.32f, 0.04f, colOrange);
                    c.Polygon(new Vector2[]{ new(0.56f,0.22f), new(0.84f,0.22f), new(0.80f,0.34f), new(0.60f,0.34f) }, colLightStone);
                    c.Circle(0.39f, 0.36f, 0.07f, colGold);
                    break;
                case "e1_plow":
                    c.Line(0.22f, 0.26f, 0.78f, 0.26f, 0.03f, colWood);
                    c.Line(0.26f, 0.64f, 0.62f, 0.46f, 0.045f, colAmber);
                    c.Polygon(new Vector2[]{ new(0.48f,0.28f), new(0.78f,0.28f), new(0.62f,0.48f) }, colLightStone);
                    break;
                case "e1_sail":
                    c.Polygon(new Vector2[]{ new(0.22f,0.32f), new(0.78f,0.32f), new(0.68f,0.20f), new(0.32f,0.20f) }, colWood);
                    c.Line(0.48f, 0.32f, 0.48f, 0.82f, 0.035f, colAmber);
                    c.Triangle(0.50f, 0.38f, 0.78f, 0.38f, 0.50f, 0.80f, colCream);
                    c.Triangle(0.26f, 0.38f, 0.46f, 0.38f, 0.46f, 0.70f, colWhite);
                    break;
                case "e1_glass":
                    c.Rect(0.24f, 0.22f, 0.52f, 0.56f, colSky);
                    c.RectOutline(0.24f, 0.22f, 0.52f, 0.56f, 0.045f, colWood);
                    c.Line(0.50f, 0.22f, 0.50f, 0.78f, 0.035f, colWood);
                    c.Line(0.24f, 0.50f, 0.76f, 0.50f, 0.035f, colWood);
                    c.Line(0.32f, 0.68f, 0.42f, 0.58f, 0.03f, colWhite);
                    break;
                case "e1_gold":
                    c.Polygon(new Vector2[]{ new(0.20f,0.24f), new(0.48f,0.24f), new(0.43f,0.40f), new(0.25f,0.40f) }, colGold);
                    c.Polygon(new Vector2[]{ new(0.52f,0.24f), new(0.80f,0.24f), new(0.75f,0.40f), new(0.57f,0.40f) }, colAmber);
                    c.Polygon(new Vector2[]{ new(0.36f,0.42f), new(0.64f,0.42f), new(0.59f,0.58f), new(0.41f,0.58f) }, colGold);
                    c.Star(0.68f, 0.70f, 0.11f, 0.035f, 4, colWhite);
                    break;
                case "e1_port":
                    c.Ring(0.50f, 0.74f, 0.08f, 0.035f, colSky);
                    c.Line(0.50f, 0.22f, 0.50f, 0.68f, 0.045f, colLightStone);
                    c.Line(0.34f, 0.58f, 0.66f, 0.58f, 0.04f, colLightStone);
                    c.Arc(0.50f, 0.44f, 0.24f, 3.35f, 6.07f, 0.045f, colSky);
                    break;
                case "e1_regime":
                    c.Rect(0.20f, 0.20f, 0.60f, 0.08f, colCream);
                    c.Rect(0.26f, 0.28f, 0.07f, 0.30f, colLightStone);
                    c.Rect(0.465f, 0.28f, 0.07f, 0.30f, colLightStone);
                    c.Rect(0.67f, 0.28f, 0.07f, 0.30f, colLightStone);
                    c.Triangle(0.18f, 0.58f, 0.82f, 0.58f, 0.50f, 0.80f, colGold);
                    break;
                case "e2_sulfur":
                    c.Polygon(new Vector2[]{ new(0.28f,0.24f), new(0.46f,0.24f), new(0.42f,0.66f), new(0.26f,0.58f) }, colGold);
                    c.Polygon(new Vector2[]{ new(0.44f,0.24f), new(0.64f,0.24f), new(0.58f,0.80f), new(0.46f,0.80f) }, colAmber);
                    c.Polygon(new Vector2[]{ new(0.60f,0.24f), new(0.76f,0.24f), new(0.74f,0.56f), new(0.62f,0.62f) }, colCream);
                    break;
                case "t_math":
                    c.Triangle(0.22f, 0.24f, 0.74f, 0.24f, 0.22f, 0.72f, new Color(0.55f,0.45f,0.92f,0.35f));
                    c.Line(0.22f, 0.24f, 0.74f, 0.24f, 0.04f, colViolet);
                    c.Line(0.22f, 0.24f, 0.22f, 0.72f, 0.04f, colViolet);
                    c.Line(0.22f, 0.72f, 0.74f, 0.24f, 0.04f, colViolet);
                    c.Line(0.58f, 0.80f, 0.46f, 0.44f, 0.035f, colGold);
                    c.Line(0.58f, 0.80f, 0.72f, 0.44f, 0.035f, colGold);
                    break;
                case "e2_steel":
                    c.Rect(0.26f, 0.70f, 0.48f, 0.10f, colLightStone);
                    c.Rect(0.26f, 0.20f, 0.48f, 0.10f, colLightStone);
                    c.Rect(0.44f, 0.28f, 0.12f, 0.44f, colSky);
                    break;
                case "e2_gunpowder":
                    c.Circle(0.46f, 0.42f, 0.24f, colSlate);
                    c.Rect(0.56f, 0.60f, 0.10f, 0.08f, colLightStone);
                    c.Arc(0.66f, 0.70f, 0.10f, 0.2f, 2.5f, 0.03f, colAmber);
                    c.Star(0.76f, 0.78f, 0.09f, 0.03f, 5, colGold);
                    break;
                case "t_agronomy":
                    c.Line(0.50f, 0.20f, 0.50f, 0.68f, 0.045f, colEmerald);
                    c.Ellipse(0.35f, 0.52f, 0.15f, 0.07f, 0.55f, colMint);
                    c.Ellipse(0.65f, 0.58f, 0.15f, 0.07f, -0.55f, colLeaf);
                    c.Arc(0.50f, 0.22f, 0.24f, 0.2f, 2.94f, 0.04f, colAmber);
                    break;
                case "t_calc":
                    c.Arc(0.58f, 0.72f, 0.12f, 0.3f, 3.1f, 0.055f, colViolet);
                    c.Line(0.46f, 0.28f, 0.54f, 0.72f, 0.055f, colViolet);
                    c.Arc(0.38f, 0.28f, 0.12f, 3.4f, 6.1f, 0.055f, colViolet);
                    c.Wave(0.22f, 0.46f, 0.78f, 0.12f, 1.0f, 0.03f, colCyan);
                    break;
                case "t_chem":
                    c.Polygon(new Vector2[]{ new(0.24f,0.22f), new(0.76f,0.22f), new(0.58f,0.58f), new(0.42f,0.58f) }, colSky);
                    c.Rect(0.42f, 0.58f, 0.16f, 0.22f, colLightStone);
                    c.Rect(0.38f, 0.78f, 0.24f, 0.05f, colCream);
                    c.Polygon(new Vector2[]{ new(0.28f,0.25f), new(0.72f,0.25f), new(0.64f,0.40f), new(0.36f,0.40f) }, colEmerald);
                    c.Circle(0.46f, 0.48f, 0.035f, colWhite);
                    c.Circle(0.55f, 0.66f, 0.03f, colMint);
                    break;
                case "e2_greenhouse":
                    c.Rect(0.22f, 0.22f, 0.56f, 0.30f, colSky);
                    c.Arc(0.50f, 0.52f, 0.28f, 0.0f, 3.14f, 0.04f, colLightStone);
                    c.Line(0.50f, 0.22f, 0.50f, 0.80f, 0.03f, colLightStone);
                    c.Circle(0.36f, 0.34f, 0.08f, colEmerald);
                    c.Circle(0.64f, 0.34f, 0.08f, colMint);
                    break;
                case "t_physics":
                    c.Circle(0.50f, 0.44f, 0.17f, colCrimson);
                    c.Line(0.50f, 0.61f, 0.54f, 0.70f, 0.035f, colWood);
                    c.Ellipse(0.62f, 0.68f, 0.09f, 0.045f, -0.4f, colLeaf);
                    c.Ring(0.50f, 0.50f, 0.34f, 0.025f, colViolet);
                    c.Circle(0.82f, 0.60f, 0.05f, colGold);
                    break;
                case "e2_build3":
                    c.Rect(0.26f, 0.20f, 0.48f, 0.60f, colStone);
                    for (int r = 0; r < 3; r++)
                    for (int k = 0; k < 2; k++)
                    c.Rect(0.33f + k * 0.20f, 0.28f + r * 0.17f, 0.13f, 0.10f, colSky);
                    break;
                case "t_astro":
                    c.Line(0.26f, 0.34f, 0.74f, 0.74f, 0.07f, colGold);
                    c.Line(0.50f, 0.54f, 0.34f, 0.20f, 0.035f, colWood);
                    c.Line(0.50f, 0.54f, 0.66f, 0.20f, 0.035f, colWood);
                    c.Star(0.78f, 0.80f, 0.08f, 0.025f, 4, colWhite);
                    c.Star(0.28f, 0.74f, 0.06f, 0.02f, 4, colSky);
                    break;
                case "t_fluid":
                    c.Wave(0.18f, 0.68f, 0.82f, 0.08f, 1.5f, 0.045f, colSky);
                    c.Wave(0.18f, 0.50f, 0.82f, 0.09f, 1.5f, 0.045f, colCyan);
                    c.Wave(0.18f, 0.32f, 0.82f, 0.08f, 1.5f, 0.045f, colBlue);
                    break;
                case "t_thermo":
                    c.Capsule(0.42f, 0.36f, 0.42f, 0.80f, 0.065f, colLightStone);
                    c.Circle(0.42f, 0.30f, 0.13f, colCrimson);
                    c.Line(0.42f, 0.30f, 0.42f, 0.68f, 0.05f, colCrimson);
                    c.Wave(0.60f, 0.34f, 0.60f, 0.04f, 2.0f, 0.03f, colOrange);
                    c.Line(0.64f, 0.34f, 0.64f, 0.72f, 0.035f, colOrange);
                    break;
                case "e2_storage2":
                    c.Rect(0.28f, 0.22f, 0.44f, 0.48f, colLightStone);
                    c.Ellipse(0.50f, 0.70f, 0.22f, 0.08f, 0.0f, colSky);
                    c.Line(0.28f, 0.46f, 0.72f, 0.46f, 0.03f, colSlate);
                    break;
                case "t_aero":
                    c.Polygon(new Vector2[]{ new(0.20f,0.44f), new(0.82f,0.42f), new(0.56f,0.58f), new(0.26f,0.56f) }, colSky);
                    c.Wave(0.18f, 0.70f, 0.82f, 0.05f, 1.0f, 0.03f, colCyan);
                    c.Wave(0.18f, 0.28f, 0.82f, 0.04f, 1.0f, 0.03f, colViolet);
                    break;
                case "e2_steam":
                    c.Ring(0.46f, 0.46f, 0.24f, 0.05f, colAmber);
                    c.Line(0.24f, 0.46f, 0.68f, 0.46f, 0.03f, colAmber);
                    c.Line(0.46f, 0.24f, 0.46f, 0.68f, 0.03f, colAmber);
                    c.Line(0.46f, 0.46f, 0.80f, 0.64f, 0.045f, colLightStone);
                    c.Circle(0.74f, 0.78f, 0.07f, colCream);
                    break;
                case "t_prob":
                    c.Line(0.18f, 0.26f, 0.82f, 0.26f, 0.03f, colLightStone);
                    c.Line(0.50f, 0.26f, 0.50f, 0.76f, 0.025f, colGold);
                    c.BellCurve(0.50f, 0.26f, 0.26f, 0.50f, 0.045f, colViolet);
                    break;
                case "e2_boiler":
                    c.Capsule(0.30f, 0.42f, 0.70f, 0.42f, 0.16f, colAmber);
                    c.Rect(0.58f, 0.56f, 0.08f, 0.22f, colSlate);
                    c.Circle(0.36f, 0.46f, 0.07f, colWhite);
                    c.Line(0.36f, 0.46f, 0.40f, 0.50f, 0.025f, colCrimson);
                    break;
                case "t_volt":
                    for (int i = 0; i < 4; i++) {
                    float yy = 0.26f + i * 0.12f;
                    c.Rect(0.32f, yy, 0.36f, 0.05f, i % 2 == 0 ? colAmber : colSky);
                    }
                    c.Line(0.50f, 0.74f, 0.50f, 0.84f, 0.04f, colGold);
                    c.Line(0.42f, 0.80f, 0.58f, 0.80f, 0.035f, colGold);
                    break;
                case "e2_steelship":
                    c.Polygon(new Vector2[]{ new(0.16f,0.34f), new(0.84f,0.34f), new(0.74f,0.22f), new(0.24f,0.22f) }, colSlate);
                    c.Rect(0.32f, 0.34f, 0.36f, 0.14f, colLightStone);
                    c.Rect(0.40f, 0.48f, 0.07f, 0.18f, colAmber);
                    c.Rect(0.54f, 0.48f, 0.07f, 0.18f, colAmber);
                    break;
                case "e2_train":
                    c.Rect(0.22f, 0.34f, 0.54f, 0.24f, colSlate);
                    c.Rect(0.22f, 0.58f, 0.20f, 0.14f, colAmber);
                    c.Rect(0.62f, 0.58f, 0.08f, 0.16f, colLightStone);
                    c.Circle(0.32f, 0.28f, 0.07f, colGold);
                    c.Circle(0.50f, 0.28f, 0.07f, colGold);
                    c.Circle(0.68f, 0.28f, 0.07f, colGold);
                    break;
                case "t_em":
                    c.Arc(0.50f, 0.46f, 0.24f, 3.14f, 6.28f, 0.08f, colCrimson);
                    c.Rect(0.22f, 0.46f, 0.16f, 0.24f, colCrimson);
                    c.Rect(0.62f, 0.46f, 0.16f, 0.24f, colBlue);
                    c.Rect(0.22f, 0.64f, 0.16f, 0.08f, colWhite);
                    c.Rect(0.62f, 0.64f, 0.16f, 0.08f, colWhite);
                    c.Arc(0.50f, 0.72f, 0.16f, 0.2f, 2.94f, 0.025f, colGold);
                    break;
                case "e2_power1":
                    c.Ring(0.50f, 0.50f, 0.32f, 0.04f, colAmber);
                    c.Polygon(new Vector2[]{ new(0.54f,0.76f), new(0.34f,0.48f), new(0.50f,0.48f), new(0.44f,0.24f), new(0.66f,0.52f), new(0.50f,0.52f) }, colGold);
                    break;
                case "t_bool":
                    c.Line(0.18f, 0.62f, 0.38f, 0.62f, 0.035f, colViolet);
                    c.Line(0.18f, 0.38f, 0.38f, 0.38f, 0.035f, colViolet);
                    c.Rect(0.36f, 0.30f, 0.20f, 0.40f, colSky);
                    c.Circle(0.56f, 0.50f, 0.20f, colSky);
                    c.Line(0.76f, 0.50f, 0.86f, 0.50f, 0.035f, colGold);
                    break;
                case "t_linalg":
                    c.Line(0.26f, 0.22f, 0.26f, 0.78f, 0.04f, colViolet);
                    c.Line(0.26f, 0.22f, 0.34f, 0.22f, 0.04f, colViolet);
                    c.Line(0.26f, 0.78f, 0.34f, 0.78f, 0.04f, colViolet);
                    c.Line(0.74f, 0.22f, 0.74f, 0.78f, 0.04f, colViolet);
                    c.Line(0.66f, 0.22f, 0.74f, 0.22f, 0.04f, colViolet);
                    c.Line(0.66f, 0.78f, 0.74f, 0.78f, 0.04f, colViolet);
                    for (int r = 0; r < 3; r++)
                    for (int k = 0; k < 3; k++)
                    c.Circle(0.38f + k * 0.12f, 0.34f + r * 0.16f, 0.035f, r == k ? colGold : colCyan);
                    break;
                case "t_radio":
                    c.Triangle(0.34f, 0.20f, 0.66f, 0.20f, 0.50f, 0.68f, colLightStone);
                    c.Circle(0.50f, 0.72f, 0.05f, colGold);
                    c.Arc(0.50f, 0.72f, 0.16f, 0.4f, 2.74f, 0.03f, colSky);
                    c.Arc(0.50f, 0.72f, 0.26f, 0.5f, 2.64f, 0.03f, colViolet);
                    break;
                case "e2_bulb":
                    c.Circle(0.50f, 0.58f, 0.22f, colGold);
                    c.Rect(0.41f, 0.24f, 0.18f, 0.14f, colLightStone);
                    c.Line(0.50f, 0.84f, 0.50f, 0.90f, 0.03f, colCream);
                    c.Line(0.24f, 0.72f, 0.18f, 0.78f, 0.03f, colCream);
                    c.Line(0.76f, 0.72f, 0.82f, 0.78f, 0.03f, colCream);
                    break;
                case "t_cs":
                    c.Rect(0.20f, 0.30f, 0.60f, 0.46f, colDark);
                    c.RectOutline(0.20f, 0.30f, 0.60f, 0.46f, 0.04f, colViolet);
                    c.Rect(0.36f, 0.20f, 0.28f, 0.06f, colLightStone);
                    c.Line(0.30f, 0.60f, 0.40f, 0.52f, 0.035f, colEmerald);
                    c.Line(0.40f, 0.52f, 0.30f, 0.44f, 0.035f, colEmerald);
                    c.Line(0.46f, 0.44f, 0.62f, 0.44f, 0.035f, colGold);
                    break;
                case "t_nucphys":
                    c.EllipseRing(0.50f, 0.50f, 0.36f, 0.13f, 0.52f, 0.025f, colSky);
                    c.EllipseRing(0.50f, 0.50f, 0.36f, 0.13f, -0.52f, 0.025f, colViolet);
                    c.EllipseRing(0.50f, 0.50f, 0.36f, 0.13f, 1.57f, 0.025f, colCyan);
                    c.Circle(0.47f, 0.52f, 0.06f, colCrimson);
                    c.Circle(0.53f, 0.48f, 0.06f, colGold);
                    break;
                case "e3_oil":
                    c.Triangle(0.28f, 0.20f, 0.56f, 0.20f, 0.42f, 0.76f, colSlate);
                    c.Line(0.26f, 0.66f, 0.76f, 0.78f, 0.05f, colAmber);
                    c.Circle(0.74f, 0.34f, 0.10f, colDark);
                    c.Triangle(0.64f, 0.36f, 0.84f, 0.36f, 0.74f, 0.54f, colDark);
                    break;
                case "e3_airsep":
                    c.Capsule(0.34f, 0.26f, 0.34f, 0.74f, 0.10f, colSky);
                    c.Capsule(0.66f, 0.26f, 0.66f, 0.74f, 0.10f, colCyan);
                    c.Line(0.34f, 0.54f, 0.66f, 0.54f, 0.035f, colWhite);
                    break;
                case "t_orgchem":
                    c.HexagonOutline(0.50f, 0.50f, 0.28f, 0.04f, colViolet);
                    c.HexagonOutline(0.50f, 0.50f, 0.18f, 0.025f, colCyan);
                    c.Line(0.50f, 0.78f, 0.50f, 0.88f, 0.035f, colGold);
                    c.Line(0.74f, 0.36f, 0.84f, 0.30f, 0.035f, colGold);
                    break;
                case "e3_desal":
                    c.Wave(0.18f, 0.26f, 0.82f, 0.05f, 2.0f, 0.04f, colBlue);
                    c.Circle(0.50f, 0.58f, 0.12f, colCyan);
                    c.Triangle(0.38f, 0.60f, 0.62f, 0.60f, 0.50f, 0.82f, colCyan);
                    break;
                case "e3_food_proc":
                    c.Rect(0.24f, 0.22f, 0.24f, 0.48f, colLightStone);
                    c.Circle(0.36f, 0.70f, 0.12f, colAmber);
                    c.Ellipse(0.66f, 0.44f, 0.13f, 0.17f, 0.0f, colCream);
                    break;
                case "e3_coking":
                    c.Rect(0.22f, 0.22f, 0.56f, 0.34f, colSlate);
                    c.Rect(0.30f, 0.56f, 0.08f, 0.22f, colDark);
                    c.Rect(0.46f, 0.56f, 0.08f, 0.22f, colDark);
                    c.Rect(0.62f, 0.56f, 0.08f, 0.22f, colDark);
                    c.Circle(0.50f, 0.36f, 0.08f, colOrange);
                    break;
                case "e3_dist0":
                    c.Capsule(0.50f, 0.28f, 0.50f, 0.76f, 0.13f, colLightStone);
                    c.Rect(0.37f, 0.30f, 0.26f, 0.14f, colAmber);
                    c.Line(0.63f, 0.66f, 0.78f, 0.54f, 0.035f, colSky);
                    break;
                case "t_bio":
                    for (int i = 0; i <= 16; i++) {
                    float t = i / 16f;
                    float yy = 0.20f + t * 0.60f;
                    float dx = Mathf.Sin(t * 6.28f) * 0.18f;
                    if (i % 3 == 0) c.Line(0.50f - dx, yy, 0.50f + dx, yy, 0.022f, colGold);
                    c.Circle(0.50f + dx, yy, 0.035f, colEmerald);
                    c.Circle(0.50f - dx, yy, 0.035f, colViolet);
                    }
                    break;
                case "e3_electrolysis":
                    c.RectOutline(0.22f, 0.22f, 0.56f, 0.46f, 0.04f, colSky);
                    c.Rect(0.34f, 0.34f, 0.07f, 0.42f, colCrimson);
                    c.Rect(0.59f, 0.34f, 0.07f, 0.42f, colBlue);
                    c.Circle(0.37f, 0.80f, 0.035f, colEmerald);
                    c.Circle(0.62f, 0.80f, 0.035f, colWhite);
                    break;
                case "e3_acid":
                    c.Rect(0.32f, 0.22f, 0.36f, 0.44f, colEmerald);
                    c.Rect(0.42f, 0.66f, 0.16f, 0.14f, colLightStone);
                    c.Triangle(0.40f, 0.34f, 0.60f, 0.34f, 0.50f, 0.54f, colGold);
                    break;
                case "e3_dist1":
                    c.Capsule(0.48f, 0.24f, 0.48f, 0.80f, 0.12f, colStone);
                    c.Rect(0.36f, 0.26f, 0.24f, 0.14f, colOrange);
                    c.Line(0.60f, 0.32f, 0.80f, 0.32f, 0.045f, colOrange);
                    break;
                case "t_ecology":
                    c.Circle(0.50f, 0.50f, 0.26f, colBlue);
                    c.Ellipse(0.44f, 0.54f, 0.12f, 0.08f, 0.3f, colEmerald);
                    c.Ellipse(0.58f, 0.44f, 0.10f, 0.07f, -0.4f, colMint);
                    c.Ring(0.50f, 0.50f, 0.34f, 0.025f, colMint);
                    break;
                case "e3_ammonia":
                    c.Circle(0.50f, 0.56f, 0.13f, colBlue);
                    c.Line(0.50f, 0.56f, 0.28f, 0.32f, 0.035f, colLightStone);
                    c.Line(0.50f, 0.56f, 0.72f, 0.32f, 0.035f, colLightStone);
                    c.Line(0.50f, 0.56f, 0.50f, 0.28f, 0.035f, colLightStone);
                    c.Circle(0.28f, 0.32f, 0.07f, colWhite);
                    c.Circle(0.72f, 0.32f, 0.07f, colWhite);
                    c.Circle(0.50f, 0.28f, 0.07f, colWhite);
                    break;
                case "t_medicine":
                    c.Rect(0.42f, 0.22f, 0.16f, 0.56f, colCrimson);
                    c.Rect(0.22f, 0.42f, 0.56f, 0.16f, colCrimson);
                    c.Rect(0.46f, 0.28f, 0.08f, 0.44f, colWhite);
                    c.Rect(0.28f, 0.46f, 0.44f, 0.08f, colWhite);
                    break;
                case "e3_ice":
                    c.Rect(0.24f, 0.26f, 0.52f, 0.38f, colSlate);
                    c.Rect(0.32f, 0.64f, 0.12f, 0.14f, colLightStone);
                    c.Rect(0.56f, 0.64f, 0.12f, 0.14f, colLightStone);
                    c.Star(0.50f, 0.45f, 0.11f, 0.04f, 4, colOrange);
                    break;
                case "e2_libattery":
                    c.Rect(0.30f, 0.20f, 0.40f, 0.56f, colEmerald);
                    c.Rect(0.42f, 0.76f, 0.16f, 0.07f, colLightStone);
                    c.Polygon(new Vector2[]{ new(0.53f,0.66f), new(0.38f,0.48f), new(0.50f,0.48f), new(0.46f,0.30f), new(0.62f,0.48f), new(0.50f,0.48f) }, colGold);
                    break;
                case "e3_poly_si":
                    c.Circle(0.50f, 0.50f, 0.30f, colBlue);
                    c.Line(0.22f, 0.42f, 0.78f, 0.42f, 0.025f, colCyan);
                    c.Line(0.22f, 0.58f, 0.78f, 0.58f, 0.025f, colCyan);
                    c.Line(0.42f, 0.22f, 0.42f, 0.78f, 0.025f, colCyan);
                    c.Line(0.58f, 0.22f, 0.58f, 0.78f, 0.025f, colCyan);
                    break;
                case "e3_asphalt":
                    c.Polygon(new Vector2[]{ new(0.18f,0.20f), new(0.82f,0.20f), new(0.64f,0.80f), new(0.36f,0.80f) }, colSlate);
                    c.Line(0.50f, 0.24f, 0.50f, 0.36f, 0.03f, colGold);
                    c.Line(0.50f, 0.46f, 0.50f, 0.58f, 0.03f, colGold);
                    c.Line(0.50f, 0.68f, 0.50f, 0.76f, 0.03f, colGold);
                    break;
                case "e3_dist2":
                    c.Capsule(0.48f, 0.24f, 0.48f, 0.80f, 0.12f, colStone);
                    c.Rect(0.36f, 0.46f, 0.24f, 0.14f, colGold);
                    c.Line(0.60f, 0.53f, 0.80f, 0.53f, 0.045f, colGold);
                    break;
                case "e3_plane":
                    c.Line(0.18f, 0.72f, 0.82f, 0.72f, 0.04f, colLightStone);
                    c.Line(0.50f, 0.58f, 0.50f, 0.72f, 0.04f, colLightStone);
                    c.Ellipse(0.48f, 0.48f, 0.22f, 0.12f, 0.0f, colSky);
                    c.Line(0.68f, 0.50f, 0.86f, 0.54f, 0.04f, colSky);
                    c.Line(0.34f, 0.32f, 0.62f, 0.32f, 0.03f, colAmber);
                    break;
                case "e3_dtrain":
                    c.Capsule(0.28f, 0.44f, 0.72f, 0.44f, 0.14f, colSky);
                    c.Rect(0.62f, 0.46f, 0.16f, 0.10f, colCream);
                    c.Line(0.24f, 0.42f, 0.76f, 0.42f, 0.03f, colGold);
                    c.Circle(0.34f, 0.27f, 0.06f, colLightStone);
                    c.Circle(0.66f, 0.27f, 0.06f, colLightStone);
                    break;
                case "e3_mcu":
                    c.Rect(0.32f, 0.24f, 0.36f, 0.52f, colDark);
                    c.RectOutline(0.32f, 0.24f, 0.36f, 0.52f, 0.035f, colSky);
                    for (int i = 0; i < 4; i++) {
                    float yy = 0.30f + i * 0.13f;
                    c.Line(0.20f, yy, 0.32f, yy, 0.03f, colGold);
                    c.Line(0.68f, yy, 0.80f, yy, 0.03f, colGold);
                    }
                    break;
                case "e3_sour":
                    c.Capsule(0.46f, 0.24f, 0.46f, 0.72f, 0.13f, colEmerald);
                    c.Circle(0.42f, 0.80f, 0.06f, colWhite);
                    c.Circle(0.54f, 0.82f, 0.07f, colCream);
                    break;
                case "e3_tnt":
                    c.Rect(0.28f, 0.22f, 0.12f, 0.48f, colCrimson);
                    c.Rect(0.44f, 0.22f, 0.12f, 0.48f, colCrimson);
                    c.Rect(0.60f, 0.22f, 0.12f, 0.48f, colCrimson);
                    c.Line(0.26f, 0.36f, 0.74f, 0.36f, 0.035f, colDark);
                    c.Line(0.26f, 0.56f, 0.74f, 0.56f, 0.035f, colDark);
                    c.Star(0.50f, 0.80f, 0.09f, 0.03f, 5, colGold);
                    break;
                case "e3_solar":
                    c.Polygon(new Vector2[]{ new(0.20f,0.28f), new(0.72f,0.28f), new(0.82f,0.68f), new(0.30f,0.68f) }, colBlue);
                    c.Line(0.51f, 0.28f, 0.51f, 0.68f, 0.025f, colCyan);
                    c.Line(0.25f, 0.48f, 0.77f, 0.48f, 0.025f, colCyan);
                    c.Circle(0.26f, 0.78f, 0.08f, colGold);
                    break;
                case "e3_dist3":
                    c.Capsule(0.48f, 0.24f, 0.48f, 0.80f, 0.12f, colStone);
                    c.Rect(0.36f, 0.64f, 0.24f, 0.14f, colCyan);
                    c.Line(0.60f, 0.71f, 0.80f, 0.71f, 0.045f, colCyan);
                    break;
                case "e3_city_recycle":
                    c.Rect(0.36f, 0.38f, 0.11f, 0.24f, colLightStone);
                    c.Rect(0.51f, 0.38f, 0.13f, 0.30f, colSky);
                    c.Ring(0.50f, 0.50f, 0.32f, 0.04f, colEmerald);
                    break;
                case "e3_crack":
                    c.Capsule(0.44f, 0.24f, 0.44f, 0.76f, 0.13f, colAmber);
                    c.Line(0.56f, 0.50f, 0.78f, 0.68f, 0.04f, colCyan);
                    c.Line(0.56f, 0.50f, 0.78f, 0.32f, 0.04f, colGold);
                    break;
                case "e3_plastic":
                    c.EllipseRing(0.40f, 0.56f, 0.16f, 0.10f, 0.6f, 0.045f, colSky);
                    c.EllipseRing(0.60f, 0.44f, 0.16f, 0.10f, 0.6f, 0.045f, colCyan);
                    break;
                case "e3_rubber":
                    c.Ring(0.50f, 0.50f, 0.28f, 0.11f, colDark);
                    c.Ring(0.50f, 0.50f, 0.28f, 0.03f, colSlate);
                    c.Circle(0.50f, 0.50f, 0.12f, colLightStone);
                    break;
                case "e3_med":
                    c.Rect(0.24f, 0.22f, 0.52f, 0.54f, colCream);
                    c.Rect(0.45f, 0.38f, 0.10f, 0.28f, colCrimson);
                    c.Rect(0.36f, 0.47f, 0.28f, 0.10f, colCrimson);
                    break;
                case "e3_conveyor":
                    c.Capsule(0.22f, 0.32f, 0.78f, 0.32f, 0.07f, colSlate);
                    c.Circle(0.26f, 0.32f, 0.04f, colGold);
                    c.Circle(0.50f, 0.32f, 0.04f, colGold);
                    c.Circle(0.74f, 0.32f, 0.04f, colGold);
                    c.Rect(0.38f, 0.40f, 0.24f, 0.22f, colAmber);
                    break;
                case "e3_mine2":
                    c.Capsule(0.24f, 0.26f, 0.58f, 0.26f, 0.05f, colDark);
                    c.Rect(0.28f, 0.32f, 0.26f, 0.18f, colGold);
                    c.Line(0.50f, 0.44f, 0.68f, 0.68f, 0.045f, colAmber);
                    c.Line(0.68f, 0.68f, 0.80f, 0.44f, 0.04f, colAmber);
                    c.Polygon(new Vector2[]{ new(0.74f,0.44f), new(0.86f,0.44f), new(0.82f,0.32f) }, colLightStone);
                    break;
                case "e3_chip":
                    c.Rect(0.30f, 0.30f, 0.40f, 0.40f, colBlue);
                    c.Rect(0.38f, 0.38f, 0.24f, 0.24f, colGold);
                    for (int i = 0; i < 4; i++) {
                    float p = 0.35f + i * 0.10f;
                    c.Line(p, 0.20f, p, 0.30f, 0.025f, colCyan);
                    c.Line(p, 0.70f, p, 0.80f, 0.025f, colCyan);
                    c.Line(0.20f, p, 0.30f, p, 0.025f, colCyan);
                    c.Line(0.70f, p, 0.80f, p, 0.025f, colCyan);
                    }
                    break;
                case "t_mobile":
                    c.Rect(0.34f, 0.22f, 0.26f, 0.48f, colSlate);
                    c.Rect(0.38f, 0.30f, 0.18f, 0.34f, colSky);
                    c.Arc(0.62f, 0.68f, 0.12f, 0.0f, 1.57f, 0.03f, colCyan);
                    c.Arc(0.62f, 0.68f, 0.20f, 0.0f, 1.57f, 0.03f, colGold);
                    break;
                case "t_quantum":
                    c.Ring(0.50f, 0.50f, 0.30f, 0.03f, colViolet);
                    c.EllipseRing(0.50f, 0.50f, 0.30f, 0.11f, 0.0f, 0.025f, colCyan);
                    c.Line(0.50f, 0.16f, 0.50f, 0.84f, 0.03f, colGold);
                    c.Circle(0.64f, 0.66f, 0.05f, colWhite);
                    break;
                case "e3_tpu":
                    for (int r = 0; r < 3; r++)
                    for (int k = 0; k < 3; k++)
                    c.Rect(0.26f + k * 0.17f, 0.26f + r * 0.17f, 0.13f, 0.13f, (r + k) % 2 == 0 ? colSky : colViolet);
                    break;
                case "e3_hard_mine":
                    c.Rect(0.38f, 0.56f, 0.24f, 0.24f, colAmber);
                    c.Triangle(0.32f, 0.56f, 0.68f, 0.56f, 0.50f, 0.20f, colLightStone);
                    c.Line(0.38f, 0.44f, 0.62f, 0.40f, 0.03f, colDark);
                    c.Line(0.42f, 0.34f, 0.58f, 0.30f, 0.03f, colDark);
                    break;
                case "t_iot":
                    c.Line(0.50f, 0.50f, 0.26f, 0.72f, 0.025f, colSky);
                    c.Line(0.50f, 0.50f, 0.74f, 0.72f, 0.025f, colSky);
                    c.Line(0.50f, 0.50f, 0.26f, 0.28f, 0.025f, colSky);
                    c.Line(0.50f, 0.50f, 0.74f, 0.28f, 0.025f, colSky);
                    c.Circle(0.50f, 0.50f, 0.10f, colGold);
                    c.Circle(0.26f, 0.72f, 0.06f, colCyan);
                    c.Circle(0.74f, 0.72f, 0.06f, colCyan);
                    c.Circle(0.26f, 0.28f, 0.06f, colCyan);
                    c.Circle(0.74f, 0.28f, 0.06f, colCyan);
                    break;
                case "e3_ai_llm":
                    c.Circle(0.42f, 0.52f, 0.20f, colViolet);
                    c.Circle(0.58f, 0.52f, 0.20f, colSky);
                    c.Circle(0.42f, 0.52f, 0.06f, colWhite);
                    c.Circle(0.58f, 0.52f, 0.06f, colGold);
                    c.Line(0.42f, 0.52f, 0.58f, 0.52f, 0.03f, colWhite);
                    break;
                case "e3_uranium":
                    c.Circle(0.50f, 0.50f, 0.07f, colGold);
                    c.Arc(0.50f, 0.50f, 0.20f, 0.3f, 1.3f, 0.11f, colGold);
                    c.Arc(0.50f, 0.50f, 0.20f, 2.4f, 3.4f, 0.11f, colGold);
                    c.Arc(0.50f, 0.50f, 0.20f, 4.5f, 5.5f, 0.11f, colGold);
                    break;
                case "e3_titanium":
                    c.Hexagon(0.50f, 0.50f, 0.28f, colLightStone);
                    c.Triangle(0.36f, 0.36f, 0.64f, 0.36f, 0.50f, 0.68f, colViolet);
                    break;
                case "e3_aviation":
                    c.Line(0.22f, 0.26f, 0.78f, 0.74f, 0.06f, colWhite);
                    c.Polygon(new Vector2[]{ new(0.44f,0.48f), new(0.24f,0.68f), new(0.36f,0.68f), new(0.56f,0.54f) }, colSky);
                    c.Polygon(new Vector2[]{ new(0.52f,0.44f), new(0.72f,0.28f), new(0.72f,0.40f), new(0.58f,0.50f) }, colSky);
                    break;
                case "e3_nuc1":
                    c.Polygon(new Vector2[]{ new(0.28f,0.20f), new(0.72f,0.20f), new(0.62f,0.72f), new(0.38f,0.72f) }, colLightStone);
                    c.Circle(0.50f, 0.44f, 0.08f, colEmerald);
                    c.Circle(0.46f, 0.80f, 0.06f, colWhite);
                    c.Circle(0.56f, 0.82f, 0.06f, colCream);
                    break;
                case "e3_world_model":
                    c.Circle(0.50f, 0.52f, 0.22f, colBlue);
                    c.Ring(0.50f, 0.52f, 0.22f, 0.025f, colCyan);
                    c.Arc(0.50f, 0.52f, 0.32f, 3.3f, 6.1f, 0.045f, colGold);
                    break;
                case "e3_server_station":
                    c.Rect(0.26f, 0.22f, 0.20f, 0.54f, colSlate);
                    c.Rect(0.54f, 0.22f, 0.20f, 0.54f, colSlate);
                    c.Line(0.30f, 0.64f, 0.42f, 0.64f, 0.03f, colEmerald);
                    c.Line(0.30f, 0.48f, 0.42f, 0.48f, 0.03f, colSky);
                    c.Line(0.58f, 0.64f, 0.70f, 0.64f, 0.03f, colEmerald);
                    c.Line(0.58f, 0.48f, 0.70f, 0.48f, 0.03f, colSky);
                    break;
                case "e3_drone_net":
                    c.Line(0.28f, 0.34f, 0.72f, 0.68f, 0.04f, colLightStone);
                    c.Line(0.72f, 0.34f, 0.28f, 0.68f, 0.04f, colLightStone);
                    c.Circle(0.28f, 0.34f, 0.08f, colSky);
                    c.Circle(0.72f, 0.34f, 0.08f, colSky);
                    c.Circle(0.28f, 0.68f, 0.08f, colSky);
                    c.Circle(0.72f, 0.68f, 0.08f, colSky);
                    c.Rect(0.43f, 0.43f, 0.14f, 0.14f, colGold);
                    break;
                case "e3_tbm":
                    c.Circle(0.50f, 0.50f, 0.30f, colLightStone);
                    c.Ring(0.50f, 0.50f, 0.30f, 0.045f, colAmber);
                    c.Line(0.22f, 0.50f, 0.78f, 0.50f, 0.035f, colDark);
                    c.Line(0.50f, 0.22f, 0.50f, 0.78f, 0.035f, colDark);
                    break;
                case "e3_manhattan":
                    c.Rect(0.42f, 0.22f, 0.16f, 0.32f, colLightStone);
                    c.Ellipse(0.50f, 0.66f, 0.28f, 0.14f, 0.0f, colOrange);
                    c.Ellipse(0.50f, 0.70f, 0.18f, 0.09f, 0.0f, colGold);
                    break;
                case "e3_fast_breeder":
                    c.Hexagon(0.50f, 0.50f, 0.22f, colEmerald);
                    c.Ring(0.50f, 0.50f, 0.32f, 0.035f, colGold);
                    break;
                case "t_hep":
                    c.Ring(0.50f, 0.50f, 0.32f, 0.035f, colViolet);
                    c.Star(0.50f, 0.50f, 0.22f, 0.05f, 8, colGold);
                    c.Circle(0.50f, 0.50f, 0.07f, colWhite);
                    break;
                case "e3_rocket":
                    c.Capsule(0.50f, 0.38f, 0.50f, 0.72f, 0.10f, colWhite);
                    c.Triangle(0.40f, 0.72f, 0.60f, 0.72f, 0.50f, 0.88f, colCrimson);
                    c.Triangle(0.30f, 0.34f, 0.40f, 0.34f, 0.40f, 0.48f, colSky);
                    c.Triangle(0.70f, 0.34f, 0.60f, 0.34f, 0.60f, 0.48f, colSky);
                    c.Triangle(0.44f, 0.30f, 0.56f, 0.30f, 0.50f, 0.16f, colOrange);
                    break;
                case "e4_swarm":
                    c.Rect(0.32f, 0.24f, 0.36f, 0.14f, colAmber);
                    c.Circle(0.36f, 0.22f, 0.05f, colLightStone);
                    c.Circle(0.64f, 0.22f, 0.05f, colLightStone);
                    c.Circle(0.28f, 0.66f, 0.06f, colSky);
                    c.Circle(0.50f, 0.74f, 0.06f, colCyan);
                    c.Circle(0.72f, 0.66f, 0.06f, colSky);
                    break;
                case "t_terraforming":
                    c.Circle(0.50f, 0.50f, 0.28f, colTerracotta);
                    c.HalfCircleRight(0.50f, 0.50f, 0.28f, colSky);
                    c.Ellipse(0.60f, 0.56f, 0.10f, 0.07f, 0.2f, colEmerald);
                    c.Ring(0.50f, 0.50f, 0.34f, 0.02f, colCyan);
                    break;
                case "t_uft":
                    c.Ring(0.50f, 0.50f, 0.16f, 0.04f, colGold);
                    c.Line(0.50f, 0.84f, 0.50f, 0.66f, 0.04f, colViolet);
                    c.Line(0.50f, 0.16f, 0.50f, 0.34f, 0.04f, colCyan);
                    c.Line(0.16f, 0.50f, 0.34f, 0.50f, 0.04f, colEmerald);
                    c.Line(0.84f, 0.50f, 0.66f, 0.50f, 0.04f, colCrimson);
                    break;
                case "t_alcubierre":
                    for (int i = -2; i <= 2; i++) {
                    float yy = 0.50f + i * 0.12f;
                    c.Wave(0.16f, yy, 0.84f, 0.05f * (1f - Mathf.Abs(i) * 0.25f), 1.0f, 0.022f, colViolet);
                    }
                    c.Ellipse(0.50f, 0.50f, 0.22f, 0.14f, 0.0f, colDark);
                    c.EllipseRing(0.50f, 0.50f, 0.22f, 0.14f, 0.0f, 0.035f, colCyan);
                    break;
                case "e3_x_crack":
                    c.Line(0.24f, 0.76f, 0.76f, 0.24f, 0.045f, colCyan);
                    c.Line(0.76f, 0.76f, 0.24f, 0.24f, 0.045f, colCyan);
                    c.Circle(0.50f, 0.50f, 0.12f, colWhite);
                    break;
                case "e4_poly_ht":
                    c.HexagonOutline(0.38f, 0.56f, 0.16f, 0.035f, colEmerald);
                    c.HexagonOutline(0.62f, 0.56f, 0.16f, 0.035f, colCyan);
                    c.HexagonOutline(0.50f, 0.36f, 0.16f, 0.035f, colMint);
                    break;
                case "e4_cnt":
                    c.Capsule(0.50f, 0.26f, 0.50f, 0.74f, 0.15f, colSlate);
                    c.Line(0.35f, 0.38f, 0.65f, 0.62f, 0.025f, colCyan);
                    c.Line(0.65f, 0.38f, 0.35f, 0.62f, 0.025f, colCyan);
                    c.Line(0.35f, 0.50f, 0.65f, 0.50f, 0.025f, colEmerald);
                    break;
                case "e4_build4":
                    c.RectOutline(0.24f, 0.22f, 0.52f, 0.56f, 0.045f, colMint);
                    c.Line(0.24f, 0.22f, 0.76f, 0.78f, 0.03f, colSky);
                    c.Line(0.76f, 0.22f, 0.24f, 0.78f, 0.03f, colSky);
                    c.Circle(0.50f, 0.50f, 0.10f, colGold);
                    break;
                case "e4_superheavy":
                    c.Circle(0.50f, 0.50f, 0.14f, colViolet);
                    c.EllipseRing(0.50f, 0.50f, 0.34f, 0.12f, 0.0f, 0.04f, colCyan);
                    c.Circle(0.50f, 0.50f, 0.06f, colWhite);
                    break;
                case "e4_nanobot":
                    c.Hexagon(0.50f, 0.54f, 0.14f, colMint);
                    c.Line(0.36f, 0.54f, 0.22f, 0.36f, 0.03f, colSky);
                    c.Line(0.64f, 0.54f, 0.78f, 0.36f, 0.03f, colSky);
                    c.Line(0.42f, 0.42f, 0.34f, 0.24f, 0.03f, colSky);
                    c.Line(0.58f, 0.42f, 0.66f, 0.24f, 0.03f, colSky);
                    break;
                case "e4_elevator":
                    c.Arc(0.50f, 0.06f, 0.26f, 0.3f, 2.84f, 0.06f, colBlue);
                    c.Line(0.50f, 0.28f, 0.50f, 0.78f, 0.04f, colCyan);
                    c.Rect(0.36f, 0.74f, 0.28f, 0.08f, colGold);
                    c.Rect(0.44f, 0.48f, 0.12f, 0.10f, colWhite);
                    break;
                case "e4_gene":
                    c.Wave(0.24f, 0.56f, 0.76f, 0.10f, 1.5f, 0.035f, colEmerald);
                    c.Wave(0.24f, 0.44f, 0.76f, -0.10f, 1.5f, 0.035f, colCyan);
                    c.Line(0.42f, 0.68f, 0.58f, 0.32f, 0.03f, colGold);
                    c.Line(0.58f, 0.68f, 0.42f, 0.32f, 0.03f, colGold);
                    break;
                case "e4_qcomp":
                    c.Rect(0.30f, 0.74f, 0.40f, 0.07f, colGold);
                    c.Rect(0.36f, 0.58f, 0.28f, 0.06f, colAmber);
                    c.Rect(0.42f, 0.42f, 0.16f, 0.06f, colGold);
                    c.Line(0.40f, 0.42f, 0.40f, 0.74f, 0.025f, colCyan);
                    c.Line(0.60f, 0.42f, 0.60f, 0.74f, 0.025f, colCyan);
                    c.Circle(0.50f, 0.28f, 0.08f, colViolet);
                    break;
                case "e4_dome":
                    c.Arc(0.50f, 0.32f, 0.32f, 0.0f, 3.14f, 0.04f, colCyan);
                    c.Line(0.18f, 0.32f, 0.82f, 0.32f, 0.045f, colLightStone);
                    c.Triangle(0.38f, 0.34f, 0.62f, 0.34f, 0.50f, 0.56f, colEmerald);
                    break;
                case "e4_solar_sail":
                    c.Polygon(new Vector2[]{ new(0.50f,0.84f), new(0.82f,0.50f), new(0.50f,0.18f), new(0.22f,0.50f) }, colGold);
                    c.Line(0.50f, 0.18f, 0.50f, 0.84f, 0.025f, colWhite);
                    c.Line(0.22f, 0.50f, 0.82f, 0.50f, 0.025f, colWhite);
                    break;
                case "e4_lunar":
                    c.Circle(0.46f, 0.52f, 0.26f, colCream);
                    c.Circle(0.58f, 0.58f, 0.22f, new Color(0.11f,0.13f,0.19f,1f));
                    c.Circle(0.68f, 0.34f, 0.09f, colCyan);
                    break;
                case "e4_ghg":
                    c.Rect(0.38f, 0.20f, 0.24f, 0.32f, colLightStone);
                    c.Circle(0.40f, 0.64f, 0.11f, colAmber);
                    c.Circle(0.58f, 0.68f, 0.12f, colGold);
                    c.Circle(0.50f, 0.76f, 0.10f, colOrange);
                    break;
                case "e4_digital_twin":
                    c.Circle(0.34f, 0.50f, 0.16f, colBlue);
                    c.Ring(0.66f, 0.50f, 0.16f, 0.03f, colCyan);
                    c.Line(0.48f, 0.56f, 0.52f, 0.56f, 0.03f, colGold);
                    c.Line(0.48f, 0.44f, 0.52f, 0.44f, 0.03f, colGold);
                    break;
                case "e4_fusion":
                    c.EllipseRing(0.50f, 0.50f, 0.32f, 0.18f, 0.0f, 0.08f, colCyan);
                    c.EllipseRing(0.50f, 0.50f, 0.32f, 0.18f, 0.0f, 0.03f, colWhite);
                    break;
                case "e4_accelerator":
                    c.Ring(0.50f, 0.50f, 0.32f, 0.06f, colLightStone);
                    c.Ring(0.50f, 0.50f, 0.32f, 0.025f, colCyan);
                    c.Circle(0.82f, 0.50f, 0.05f, colGold);
                    break;
                case "e4_antimatter":
                    c.Ring(0.50f, 0.50f, 0.30f, 0.035f, colViolet);
                    c.Star(0.50f, 0.50f, 0.20f, 0.05f, 6, colWhite);
                    c.Circle(0.50f, 0.50f, 0.08f, colCrimson);
                    break;
                case "e4_orbital_col":
                    c.Circle(0.50f, 0.28f, 0.24f, colAmber);
                    c.Rect(0.38f, 0.64f, 0.24f, 0.12f, colCyan);
                    c.Line(0.50f, 0.50f, 0.50f, 0.64f, 0.035f, colSky);
                    break;
                case "e4_high_atom":
                    c.Triangle(0.30f, 0.34f, 0.70f, 0.34f, 0.50f, 0.72f, new Color(0.55f,0.45f,0.95f,0.45f));
                    c.Circle(0.30f, 0.34f, 0.09f, colCrimson);
                    c.Circle(0.70f, 0.34f, 0.09f, colEmerald);
                    c.Circle(0.50f, 0.72f, 0.09f, colSky);
                    break;
                case "e4_star_core_pillar":
                    c.Circle(0.50f, 0.50f, 0.16f, colGold);
                    c.EllipseRing(0.50f, 0.50f, 0.34f, 0.14f, 0.52f, 0.035f, colCyan);
                    c.EllipseRing(0.50f, 0.50f, 0.34f, 0.14f, -0.52f, 0.035f, colMint);
                    c.Ring(0.50f, 0.50f, 0.32f, 0.025f, colGold);
                    break;
                case "e4_am_bomb":
                    c.Circle(0.44f, 0.50f, 0.24f, colCrimson);
                    c.HalfCircleRight(0.44f, 0.50f, 0.24f, colDark);
                    c.Star(0.64f, 0.50f, 0.18f, 0.04f, 6, colWhite);
                    break;
                case "e4_droplet":
                    c.Ellipse(0.46f, 0.50f, 0.26f, 0.13f, 0.0f, colLightStone);
                    c.Triangle(0.64f, 0.58f, 0.64f, 0.42f, 0.84f, 0.50f, colWhite);
                    c.Ellipse(0.40f, 0.54f, 0.12f, 0.04f, 0.0f, colCyan);
                    break;
                case "e4_laplace":
                    c.EllipseRing(0.50f, 0.50f, 0.34f, 0.18f, 0.0f, 0.04f, colGold);
                    c.Circle(0.50f, 0.50f, 0.13f, colViolet);
                    c.Circle(0.50f, 0.50f, 0.06f, colWhite);
                    break;
                case "e4_warp":
                    c.EllipseRing(0.50f, 0.50f, 0.34f, 0.20f, 0.0f, 0.04f, colViolet);
                    c.Triangle(0.32f, 0.40f, 0.32f, 0.60f, 0.68f, 0.50f, colWhite);
                    c.Line(0.20f, 0.50f, 0.32f, 0.50f, 0.04f, colCyan);
                    break;
                case "e4_info_wormhole":
                    c.Arc(0.50f, 0.82f, 0.24f, 3.4f, 6.0f, 0.04f, colViolet);
                    c.Arc(0.50f, 0.18f, 0.24f, 0.26f, 2.88f, 0.04f, colViolet);
                    c.Line(0.50f, 0.24f, 0.50f, 0.76f, 0.035f, colCyan);
                    c.Circle(0.50f, 0.50f, 0.06f, colWhite);
                    break;
                case "e4_gene2":
                    c.Line(0.50f, 0.22f, 0.50f, 0.48f, 0.045f, colGold);
                    c.Line(0.50f, 0.48f, 0.28f, 0.76f, 0.04f, colEmerald);
                    c.Line(0.50f, 0.48f, 0.72f, 0.76f, 0.04f, colCyan);
                    c.Circle(0.28f, 0.76f, 0.07f, colMint);
                    c.Rect(0.66f, 0.70f, 0.12f, 0.12f, colSky);
                    break;
                case "e4_entangle":
                    c.Arc(0.34f, 0.42f, 0.22f, 0.0f, 3.14f, 0.045f, colCyan);
                    c.Arc(0.66f, 0.42f, 0.22f, 0.0f, 3.14f, 0.045f, colViolet);
                    c.Line(0.34f, 0.52f, 0.66f, 0.52f, 0.03f, colGold);
                    break;
                case "e4_water_cycle":
                    c.Circle(0.40f, 0.70f, 0.10f, colCream);
                    c.Circle(0.56f, 0.72f, 0.11f, colWhite);
                    c.Line(0.42f, 0.56f, 0.38f, 0.44f, 0.03f, colSky);
                    c.Line(0.56f, 0.56f, 0.52f, 0.44f, 0.03f, colSky);
                    c.Wave(0.20f, 0.28f, 0.80f, 0.05f, 2.0f, 0.045f, colBlue);
                    break;
                case "e4_forest":
                    c.Rect(0.45f, 0.20f, 0.10f, 0.56f, colLightStone);
                    c.Ellipse(0.50f, 0.74f, 0.28f, 0.10f, 0.0f, colEmerald);
                    c.Ellipse(0.50f, 0.56f, 0.22f, 0.08f, 0.0f, colMint);
                    c.Ellipse(0.50f, 0.40f, 0.16f, 0.06f, 0.0f, colLeaf);
                    break;
                case "e4_eden":
                    c.Circle(0.50f, 0.50f, 0.22f, colBlue);
                    c.Ellipse(0.46f, 0.54f, 0.11f, 0.08f, 0.2f, colEmerald);
                    c.EllipseRing(0.50f, 0.50f, 0.38f, 0.13f, -0.35f, 0.055f, colGold);
                    c.EllipseRing(0.50f, 0.50f, 0.38f, 0.13f, -0.35f, 0.02f, colMint);
                    break;
                case "t_sociology":
                    c.Ring(0.50f, 0.50f, 0.32f, 0.025f, colViolet);
                    c.Line(0.50f, 0.70f, 0.30f, 0.36f, 0.035f, colGold);
                    c.Line(0.50f, 0.70f, 0.70f, 0.36f, 0.035f, colGold);
                    c.Line(0.30f, 0.36f, 0.70f, 0.36f, 0.035f, colGold);
                    c.Circle(0.50f, 0.70f, 0.09f, colCream);
                    c.Circle(0.30f, 0.36f, 0.08f, colSky);
                    c.Circle(0.70f, 0.36f, 0.08f, colMint);
                    break;
                case "t_soc_conservative":
                    c.Polygon(new Vector2[]{ new(0.50f,0.82f), new(0.78f,0.68f), new(0.72f,0.34f), new(0.50f,0.18f), new(0.28f,0.34f), new(0.22f,0.68f) }, colAmber);
                    c.Polygon(new Vector2[]{ new(0.50f,0.74f), new(0.70f,0.64f), new(0.65f,0.38f), new(0.50f,0.26f), new(0.35f,0.38f), new(0.30f,0.64f) }, colDarkWood);
                    c.Rect(0.46f, 0.36f, 0.08f, 0.30f, colGold);
                    c.Rect(0.36f, 0.50f, 0.28f, 0.07f, colGold);
                    break;
                case "t_soc_liberal":
                    c.Line(0.50f, 0.22f, 0.50f, 0.78f, 0.04f, colGold);
                    c.Line(0.24f, 0.68f, 0.76f, 0.68f, 0.035f, colSky);
                    c.Triangle(0.16f, 0.44f, 0.36f, 0.44f, 0.26f, 0.66f, colCyan);
                    c.Triangle(0.64f, 0.44f, 0.84f, 0.44f, 0.74f, 0.66f, colCyan);
                    c.Rect(0.34f, 0.18f, 0.32f, 0.07f, colGold);
                    c.Star(0.50f, 0.82f, 0.08f, 0.03f, 4, colWhite);
                    break;
                case "t_soc_authoritarian":
                    c.Star(0.50f, 0.52f, 0.32f, 0.13f, 5, colCrimson);
                    c.Star(0.50f, 0.52f, 0.16f, 0.07f, 5, colGold);
                    c.Line(0.50f, 0.18f, 0.50f, 0.84f, 0.03f, colWhite);
                    break;
                case "t_soc_collectivist":
                    c.Ring(0.50f, 0.50f, 0.30f, 0.06f, colEmerald);
                    c.Line(0.50f, 0.20f, 0.50f, 0.80f, 0.035f, colMint);
                    c.Line(0.20f, 0.50f, 0.80f, 0.50f, 0.035f, colMint);
                    c.Circle(0.50f, 0.50f, 0.12f, colGold);
                    c.Circle(0.50f, 0.50f, 0.05f, colWhite);
                    break;
                case "t_soc_interstellar":
                    c.Circle(0.50f, 0.50f, 0.18f, colSky);
                    c.EllipseRing(0.50f, 0.50f, 0.36f, 0.14f, -0.42f, 0.045f, colViolet);
                    c.EllipseRing(0.50f, 0.50f, 0.36f, 0.14f, 0.42f, 0.03f, colCyan);
                    c.Star(0.76f, 0.72f, 0.09f, 0.03f, 4, colGold);
                    break;
                default:
                    c.Ring(0.50f, 0.50f, 0.26f, 0.05f, colGold);
                    c.Circle(0.50f, 0.50f, 0.10f, colSky);
                    break;
            }

            return c.DownsampleToTexture(outSize);
        }

        /// <summary>轻量级 2D 矢量栅格画布（坐标系 [0,1]x[0,1]，左下为原点）。</summary>
        private sealed class IconCanvas
        {
            private readonly int _s;
            private readonly Color[] _buf;

            public IconCanvas(int size)
            {
                _s = size;
                _buf = new Color[size * size];
            }

            private void Blend(int x, int y, Color col)
            {
                if (x < 0 || x >= _s || y < 0 || y >= _s || col.a <= 0.001f) return;
                int idx = y * _s + x;
                Color dst = _buf[idx];
                float a = col.a;
                float outA = a + dst.a * (1f - a);
                if (outA <= 0.0001f) return;
                _buf[idx] = new Color(
                    (col.r * a + dst.r * dst.a * (1f - a)) / outA,
                    (col.g * a + dst.g * dst.a * (1f - a)) / outA,
                    (col.b * a + dst.b * dst.a * (1f - a)) / outA,
                    outA
                );
            }

            public void Circle(float cx, float cy, float r, Color col)
            {
                int x0 = Mathf.Max(0, Mathf.FloorToInt((cx - r) * _s) - 1);
                int x1 = Mathf.Min(_s - 1, Mathf.CeilToInt((cx + r) * _s) + 1);
                int y0 = Mathf.Max(0, Mathf.FloorToInt((cy - r) * _s) - 1);
                int y1 = Mathf.Min(_s - 1, Mathf.CeilToInt((cy + r) * _s) + 1);
                float r2 = r * r;
                for (int y = y0; y <= y1; y++)
                {
                    float ny = (y + 0.5f) / _s - cy;
                    for (int x = x0; x <= x1; x++)
                    {
                        float nx = (x + 0.5f) / _s - cx;
                        if (nx * nx + ny * ny <= r2) Blend(x, y, col);
                    }
                }
            }

            public void HalfCircleRight(float cx, float cy, float r, Color col)
            {
                int x0 = Mathf.Max(0, Mathf.FloorToInt(cx * _s));
                int x1 = Mathf.Min(_s - 1, Mathf.CeilToInt((cx + r) * _s) + 1);
                int y0 = Mathf.Max(0, Mathf.FloorToInt((cy - r) * _s) - 1);
                int y1 = Mathf.Min(_s - 1, Mathf.CeilToInt((cy + r) * _s) + 1);
                float r2 = r * r;
                for (int y = y0; y <= y1; y++)
                {
                    float ny = (y + 0.5f) / _s - cy;
                    for (int x = x0; x <= x1; x++)
                    {
                        float nx = (x + 0.5f) / _s - cx;
                        if (nx >= 0f && nx * nx + ny * ny <= r2) Blend(x, y, col);
                    }
                }
            }

            public void Ring(float cx, float cy, float r, float thick, Color col)
            {
                float ro = r + thick * 0.5f;
                float ri = Mathf.Max(0f, r - thick * 0.5f);
                int x0 = Mathf.Max(0, Mathf.FloorToInt((cx - ro) * _s) - 1);
                int x1 = Mathf.Min(_s - 1, Mathf.CeilToInt((cx + ro) * _s) + 1);
                int y0 = Mathf.Max(0, Mathf.FloorToInt((cy - ro) * _s) - 1);
                int y1 = Mathf.Min(_s - 1, Mathf.CeilToInt((cy + ro) * _s) + 1);
                float ro2 = ro * ro, ri2 = ri * ri;
                for (int y = y0; y <= y1; y++)
                {
                    float ny = (y + 0.5f) / _s - cy;
                    for (int x = x0; x <= x1; x++)
                    {
                        float nx = (x + 0.5f) / _s - cx;
                        float d2 = nx * nx + ny * ny;
                        if (d2 <= ro2 && d2 >= ri2) Blend(x, y, col);
                    }
                }
            }

            public void Arc(float cx, float cy, float r, float a0, float a1, float thick, Color col)
            {
                int steps = Mathf.Max(16, Mathf.CeilToInt(Mathf.Abs(a1 - a0) * r * _s));
                float hr = thick * 0.5f;
                for (int i = 0; i <= steps; i++)
                {
                    float a = Mathf.Lerp(a0, a1, i / (float)steps);
                    Circle(cx + Mathf.Cos(a) * r, cy + Mathf.Sin(a) * r, hr, col);
                }
            }

            public void Ellipse(float cx, float cy, float rx, float ry, float angleRad, Color col)
            {
                float bound = Mathf.Max(rx, ry);
                int x0 = Mathf.Max(0, Mathf.FloorToInt((cx - bound) * _s) - 1);
                int x1 = Mathf.Min(_s - 1, Mathf.CeilToInt((cx + bound) * _s) + 1);
                int y0 = Mathf.Max(0, Mathf.FloorToInt((cy - bound) * _s) - 1);
                int y1 = Mathf.Min(_s - 1, Mathf.CeilToInt((cy + bound) * _s) + 1);
                float cs = Mathf.Cos(-angleRad), sn = Mathf.Sin(-angleRad);
                for (int y = y0; y <= y1; y++)
                {
                    float dy = (y + 0.5f) / _s - cy;
                    for (int x = x0; x <= x1; x++)
                    {
                        float dx = (x + 0.5f) / _s - cx;
                        float lx = (dx * cs - dy * sn) / rx;
                        float ly = (dx * sn + dy * cs) / ry;
                        if (lx * lx + ly * ly <= 1f) Blend(x, y, col);
                    }
                }
            }

            public void EllipseRing(float cx, float cy, float rx, float ry, float angleRad, float thick, Color col)
            {
                int steps = 48;
                float hr = thick * 0.5f;
                float cs = Mathf.Cos(angleRad), sn = Mathf.Sin(angleRad);
                for (int i = 0; i <= steps; i++)
                {
                    float a = (i / (float)steps) * Mathf.PI * 2f;
                    float lx = Mathf.Cos(a) * rx;
                    float ly = Mathf.Sin(a) * ry;
                    float wx = cx + lx * cs - ly * sn;
                    float wy = cy + lx * sn + ly * cs;
                    Circle(wx, wy, hr, col);
                }
            }

            public void Rect(float x, float y, float w, float h, Color col)
            {
                int x0 = Mathf.Max(0, Mathf.FloorToInt(x * _s));
                int x1 = Mathf.Min(_s - 1, Mathf.CeilToInt((x + w) * _s));
                int y0 = Mathf.Max(0, Mathf.FloorToInt(y * _s));
                int y1 = Mathf.Min(_s - 1, Mathf.CeilToInt((y + h) * _s));
                for (int py = y0; py <= y1; py++)
                    for (int px = x0; px <= x1; px++)
                        Blend(px, py, col);
            }

            public void RectOutline(float x, float y, float w, float h, float thick, Color col)
            {
                Rect(x, y, w, thick, col);
                Rect(x, y + h - thick, w, thick, col);
                Rect(x, y, thick, h, col);
                Rect(x + w - thick, y, thick, h, col);
            }

            public void Line(float x0, float y0, float x1, float y1, float thick, Color col)
            {
                Capsule(x0, y0, x1, y1, thick * 0.5f, col);
            }

            public void Capsule(float x0, float y0, float x1, float y1, float r, Color col)
            {
                int steps = Mathf.Max(8, Mathf.CeilToInt(Vector2.Distance(new Vector2(x0, y0), new Vector2(x1, y1)) * _s * 1.4f));
                for (int i = 0; i <= steps; i++)
                {
                    float t = i / (float)steps;
                    Circle(Mathf.Lerp(x0, x1, t), Mathf.Lerp(y0, y1, t), r, col);
                }
            }

            public void Triangle(float x0, float y0, float x1, float y1, float x2, float y2, Color col)
            {
                Polygon(new Vector2[] { new(x0, y0), new(x1, y1), new(x2, y2) }, col);
            }

            public void Polygon(Vector2[] pts, Color col)
            {
                if (pts == null || pts.Length < 3) return;
                float minX = 1f, maxX = 0f, minY = 1f, maxY = 0f;
                for (int i = 0; i < pts.Length; i++)
                {
                    if (pts[i].x < minX) minX = pts[i].x;
                    if (pts[i].x > maxX) maxX = pts[i].x;
                    if (pts[i].y < minY) minY = pts[i].y;
                    if (pts[i].y > maxY) maxY = pts[i].y;
                }
                int x0 = Mathf.Max(0, Mathf.FloorToInt(minX * _s) - 1);
                int x1 = Mathf.Min(_s - 1, Mathf.CeilToInt(maxX * _s) + 1);
                int y0 = Mathf.Max(0, Mathf.FloorToInt(minY * _s) - 1);
                int y1 = Mathf.Min(_s - 1, Mathf.CeilToInt(maxY * _s) + 1);

                for (int y = y0; y <= y1; y++)
                {
                    float py = (y + 0.5f) / _s;
                    for (int x = x0; x <= x1; x++)
                    {
                        float px = (x + 0.5f) / _s;
                        bool inside = false;
                        for (int i = 0, j = pts.Length - 1; i < pts.Length; j = i++)
                        {
                            if (((pts[i].y > py) != (pts[j].y > py)) &&
                                (px < (pts[j].x - pts[i].x) * (py - pts[i].y) / (pts[j].y - pts[i].y + 1e-6f) + pts[i].x))
                            {
                                inside = !inside;
                            }
                        }
                        if (inside) Blend(x, y, col);
                    }
                }
            }

            public void Hexagon(float cx, float cy, float r, Color col)
            {
                var pts = new Vector2[6];
                for (int i = 0; i < 6; i++)
                {
                    float a = Mathf.PI / 6f + i * Mathf.PI / 3f;
                    pts[i] = new Vector2(cx + Mathf.Cos(a) * r, cy + Mathf.Sin(a) * r);
                }
                Polygon(pts, col);
            }

            public void HexagonOutline(float cx, float cy, float r, float thick, Color col)
            {
                var pts = new Vector2[6];
                for (int i = 0; i < 6; i++)
                {
                    float a = Mathf.PI / 6f + i * Mathf.PI / 3f;
                    pts[i] = new Vector2(cx + Mathf.Cos(a) * r, cy + Mathf.Sin(a) * r);
                }
                for (int i = 0; i < 6; i++)
                {
                    Vector2 p0 = pts[i];
                    Vector2 p1 = pts[(i + 1) % 6];
                    Line(p0.x, p0.y, p1.x, p1.y, thick, col);
                }
            }

            public void Star(float cx, float cy, float rOuter, float rInner, int points, Color col)
            {
                var pts = new Vector2[points * 2];
                for (int i = 0; i < pts.Length; i++)
                {
                    float r = i % 2 == 0 ? rOuter : rInner;
                    float a = Mathf.PI * 0.5f + i * Mathf.PI / points;
                    pts[i] = new Vector2(cx + Mathf.Cos(a) * r, cy + Mathf.Sin(a) * r);
                }
                Polygon(pts, col);
            }

            public void Wave(float x0, float y0, float x1, float amp, float cycles, float thick, Color col)
            {
                int steps = 36;
                float hr = thick * 0.5f;
                for (int i = 0; i <= steps; i++)
                {
                    float t = i / (float)steps;
                    float x = Mathf.Lerp(x0, x1, t);
                    float y = y0 + Mathf.Sin(t * cycles * Mathf.PI * 2f) * amp;
                    Circle(x, y, hr, col);
                }
            }

            public void BellCurve(float cx, float baseY, float sigma, float height, float thick, Color col)
            {
                int steps = 40;
                float hr = thick * 0.5f;
                for (int i = 0; i <= steps; i++)
                {
                    float x = Mathf.Lerp(0.18f, 0.82f, i / (float)steps);
                    float z = (x - cx) / sigma;
                    float y = baseY + Mathf.Exp(-0.5f * z * z) * height;
                    Circle(x, y, hr, col);
                }
            }

            public Texture2D DownsampleToTexture(int outSize)
            {
                var tex = new Texture2D(outSize, outSize, TextureFormat.RGBA32, false);
                tex.filterMode = FilterMode.Bilinear;
                tex.wrapMode = TextureWrapMode.Clamp;

                var outPixels = new Color32[outSize * outSize];
                for (int y = 0; y < outSize; y++)
                {
                    for (int x = 0; x < outSize; x++)
                    {
                        int sx = x * 2;
                        int sy = y * 2;
                        Color sum = (_buf[sy * _s + sx] +
                                     _buf[sy * _s + sx + 1] +
                                     _buf[(sy + 1) * _s + sx] +
                                     _buf[(sy + 1) * _s + sx + 1]) * 0.25f;
                        outPixels[y * outSize + x] = (Color32)sum;
                    }
                }
                tex.SetPixels32(outPixels);
                tex.Apply(false, true);
                return tex;
            }
        }
    }
}
