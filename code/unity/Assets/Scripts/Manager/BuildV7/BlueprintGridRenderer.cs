// BuildV7 · 精确每平米（1.0m × 1.0m）蓝图地面网格、占地高亮框与三维尺寸标尺
using UnityEngine;

namespace BuildV7
{
    public class BlueprintGridRenderer : MonoBehaviour
    {
        public GameObject Root { get; private set; }
        public TextMesh WidthLabel { get; private set; }
        public TextMesh DepthLabel { get; private set; }
        public TextMesh HeightLabel { get; private set; }

        public void Build(float width, float depth, float wallHeight, float roofHeight)
        {
            if (Root != null) DestroyImmediate(Root);
            Root = new GameObject("BlueprintGrid");
            Root.transform.SetParent(transform, false);

            float hw = width * 0.5f;
            float hd = depth * 0.5f;
            float totalH = wallHeight + roofHeight;
            const float yFill = 0.055f;
            const float yGrid = 0.068f;

            // 1. 半透明占地底板
            var fill = GameObject.CreatePrimitive(PrimitiveType.Quad);
            fill.name = "FootprintFill";
            DestroyImmediate(fill.GetComponent<Collider>());
            fill.transform.SetParent(Root.transform, false);
            fill.transform.localPosition = new Vector3(0f, yFill, 0f);
            fill.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
            fill.transform.localScale = new Vector3(width, depth, 1f);
            fill.GetComponent<MeshRenderer>().sharedMaterial = BuildV7Palette.Get("bpFill");
            fill.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            fill.GetComponent<MeshRenderer>().receiveShadows = false;

            // 2. 精确 1m × 1m 网格（外扩 1m 方便数格子）
            int halfCols = Mathf.CeilToInt(hw) + 1;
            int halfRows = Mathf.CeilToInt(hd) + 1;
            var gridLines = new System.Collections.Generic.List<Vector3>();
            for (int x = -halfCols; x <= halfCols; x++)
            {
                gridLines.Add(new Vector3(x, yGrid, -halfRows));
                gridLines.Add(new Vector3(x, yGrid, halfRows));
            }
            for (int z = -halfRows; z <= halfRows; z++)
            {
                gridLines.Add(new Vector3(-halfCols, yGrid, z));
                gridLines.Add(new Vector3(halfCols, yGrid, z));
            }
            AddLineObject("GridLines1m", gridLines, BuildV7Palette.Get("bpGridLine"));

            // 3. 建筑净占地白色高亮框
            float yBorder = yGrid + 0.015f;
            var border = new System.Collections.Generic.List<Vector3>
            {
                new Vector3(-hw, yBorder, -hd), new Vector3(hw, yBorder, -hd),
                new Vector3(hw, yBorder, -hd), new Vector3(hw, yBorder, hd),
                new Vector3(hw, yBorder, hd), new Vector3(-hw, yBorder, hd),
                new Vector3(-hw, yBorder, hd), new Vector3(-hw, yBorder, -hd)
            };
            AddLineObject("FootprintBorder", border, BuildV7Palette.Get("bpBorderLine"));

            // 4. 三维尺寸标尺（宽 X / 深 Z / 总高 Y）
            var ruler = new System.Collections.Generic.List<Vector3>
            {
                new Vector3(-hw, 0.08f, hd + 0.65f), new Vector3(hw, 0.08f, hd + 0.65f),
                new Vector3(-hw, 0.08f, hd + 0.45f), new Vector3(-hw, 0.08f, hd + 0.85f),
                new Vector3(hw, 0.08f, hd + 0.45f), new Vector3(hw, 0.08f, hd + 0.85f),

                new Vector3(hw + 0.65f, 0.08f, -hd), new Vector3(hw + 0.65f, 0.08f, hd),
                new Vector3(hw + 0.45f, 0.08f, -hd), new Vector3(hw + 0.85f, 0.08f, -hd),
                new Vector3(hw + 0.45f, 0.08f, hd), new Vector3(hw + 0.85f, 0.08f, hd),

                new Vector3(-hw - 0.8f, 0.08f, -hd), new Vector3(-hw - 0.8f, totalH, -hd),
                new Vector3(-hw - 1.0f, totalH, -hd), new Vector3(-hw - 0.6f, totalH, -hd)
            };
            AddLineObject("DimensionRulers", ruler, BuildV7Palette.Get("bpRulerLine"));

            // 5. 尺寸标签（世界空间文字，录屏可见）
            WidthLabel = AddLabel("宽 " + width.ToString("F1") + "m", new Vector3(1.05f, 0.38f, hd + 1.35f), 0.040f);
            DepthLabel = AddLabel("深 " + depth.ToString("F1") + "m", new Vector3(hw + 1.05f, 0.38f, hd + 0.75f), 0.040f);
            HeightLabel = AddLabel("总高 " + totalH.ToString("F1") + "m", new Vector3(-hw - 0.95f, totalH + 0.15f, hd - 0.3f), 0.040f);
        }

        void AddLineObject(string name, System.Collections.Generic.List<Vector3> pts, Material mat)
        {
            var go = new GameObject(name);
            go.transform.SetParent(Root.transform, false);
            var mf = go.AddComponent<MeshFilter>();
            var mr = go.AddComponent<MeshRenderer>();
            var mesh = new Mesh { name = name };
            mesh.SetVertices(pts);
            var idx = new int[pts.Count];
            for (int i = 0; i < idx.Length; i++) idx[i] = i;
            mesh.SetIndices(idx, MeshTopology.Lines, 0);
            mf.sharedMesh = mesh;
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
        }

        TextMesh AddLabel(string text, Vector3 pos, float size)
        {
            var go = new GameObject("Label_" + text);
            go.transform.SetParent(Root.transform, false);
            go.transform.localPosition = pos;
            var tm = go.AddComponent<TextMesh>();
            tm.text = text;
            tm.characterSize = size;
            tm.fontSize = 64;
            tm.anchor = TextAnchor.MiddleCenter;
            tm.alignment = TextAlignment.Center;
            go.transform.localRotation = Quaternion.identity;
            tm.color = new Color(0.93f, 0.98f, 1f, 1f);   // 浅色字
            var font = BuildV7Fonts.Legacy();
            if (font != null) tm.font = font;
            var mr = go.GetComponent<MeshRenderer>();
            mr.sharedMaterial = font != null ? font.material : BuildV7Palette.UnlitLine("BuildV7/LabelMat", Color.white);
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            // 半透明深色圆角底板 rgba(20,18,14,0.78)
            BuildV7Fonts.AddBackdrop(tm, "Dim" + text, new Color(20f/255f, 18f/255f, 14f/255f, 0.78f),
                0.16f, 0.05f);
            return tm;
        }

        public void SetVisible(bool visible)
        {
            if (Root != null) Root.SetActive(visible);
        }

        /// <summary>让尺寸标签始终面向相机（录制为确定性 Step，故由导演显式调用）。</summary>
        public void FaceCamera(Transform cam)
        {
            if (cam == null) return;
            foreach (var tm in new[] { WidthLabel, DepthLabel, HeightLabel })
            {
                if (tm == null) continue;
                var d = tm.transform.position - cam.position;
                if (d.sqrMagnitude > 0.001f) tm.transform.rotation = Quaternion.LookRotation(d);
            }
        }
    }

    public static class BuildV7Fonts
    {
        static Font _font;

        public static Font Legacy()
        {
            if (_font != null) return _font;
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            if (_font == null) _font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            return _font;
        }

        public static TextMesh Label(Transform parent, string text, Vector3 localPos,
            float size, Color color, TextAnchor anchor = TextAnchor.MiddleLeft)
        {
            var go = new GameObject("Label");
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            var tm = go.AddComponent<TextMesh>();
            tm.text = text;
            tm.characterSize = size;
            tm.fontSize = 72;
            tm.anchor = anchor;
            tm.alignment = anchor == TextAnchor.MiddleCenter ? TextAlignment.Center : TextAlignment.Left;
            tm.color = color;
            var font = Legacy();
            var mr = go.GetComponent<MeshRenderer>();
            if (font != null)
            {
                tm.font = font;
                mr.sharedMaterial = font.material;
            }
            else
            {
                mr.sharedMaterial = BuildV7Palette.UnlitLine("BuildV7/LabelMat2", Color.white);
            }
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            return tm;
        }

        /// <summary>
        /// 给文字加半透明深色圆角底板。底板作为文字子物体、位于其 +Z 背面；
        /// 文字用不透明材质先画，衬板后画，深度测试只露出文字四周 → 衬底效果。
        /// </summary>
        public static Transform AddBackdrop(TextMesh tm, string name, Color panelColor,
            float padX, float padY)
        {
            if (tm == null) return null;
            // 按字数估算文字宽度（批处理录制下 TextMesh 的 bounds 在赋值当帧不可靠）。
            // LegacyRuntime 字体 fontSize=72 下，实际字宽约 characterSize×(fontSize/11)。
            float units = 0f;
            foreach (char c in tm.text ?? "")
                units += c > 0x2E80 ? 1.08f : 0.60f;
            float w = units * tm.characterSize * 6.5f;   // ×fontSize(72)/11 的实际字宽放大
            float h = tm.characterSize * 6.5f * 1.05f;
            var go = GameObject.CreatePrimitive(PrimitiveType.Quad);
            Object.DestroyImmediate(go.GetComponent<Collider>());
            go.name = "Backdrop_" + name;
            go.transform.SetParent(tm.transform, false);
            go.transform.localPosition = new Vector3(0f, 0f, 0.012f);   // 文字背面
            go.transform.localScale = new Vector3(w + padX, h + padY, 1f);
            var bmr = go.GetComponent<MeshRenderer>();
            bmr.sharedMaterial = BuildV7Palette.Panel("BuildV7/Panel_" + name, panelColor);
            bmr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            bmr.receiveShadows = false;
            return go.transform;
        }

        /// <summary>创建一块统一卡片（圆角由网格生成，圆角半径不随卡片宽高比拉伸）。</summary>
        public static Transform AddCard(Transform parent, string name, Color color, float cornerRadius)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>();
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = BuildV7Palette.PanelSolid("BuildV7/" + name, color);
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            var card = go.AddComponent<RoundedCard>();
            card.radius = cornerRadius;
            card.SetSize(0.2f, 0.1f);
            return go.transform;
        }
    }

    /// <summary>程序化圆角矩形卡片：按需重建网格，圆角半径固定（不随宽高比变形）。</summary>
    public class RoundedCard : MonoBehaviour
    {
        public float radius = 0.009f;
        Mesh _mesh;
        float _w = -1f, _h = -1f, _r = -1f;

        public void SetSize(float w, float h)
        {
            w = Mathf.Max(0.02f, w);
            h = Mathf.Max(0.02f, h);
            float r = Mathf.Min(radius, Mathf.Min(w, h) * 0.5f);
            if (_mesh != null &&
                Mathf.Abs(w - _w) < 0.0015f && Mathf.Abs(h - _h) < 0.0015f && Mathf.Abs(r - _r) < 1e-5f)
                return;
            _w = w; _h = h; _r = r;
            if (_mesh == null)
            {
                _mesh = new Mesh { name = "RoundedCardMesh" };
                var mf = GetComponent<MeshFilter>();
                if (mf == null) mf = gameObject.AddComponent<MeshFilter>();
                mf.sharedMesh = _mesh;
            }
            Build(_mesh, w, h, r, 6);
        }

        void OnDestroy()
        {
            if (_mesh == null) return;
            if (Application.isPlaying) Destroy(_mesh);
            else DestroyImmediate(_mesh);
        }

        static void Build(Mesh m, float w, float h, float r, int seg)
        {
            float hw = w * 0.5f, hh = h * 0.5f;
            var verts = new System.Collections.Generic.List<Vector3>(4 * (seg + 1) + 1);
            var tris = new System.Collections.Generic.List<int>(4 * seg * 3);

            verts.Add(Vector3.zero);
            // 四个圆角圆心：左下、右下、右上、左上
            var cs = new[]
            {
                new Vector2(-hw + r, -hh + r), new Vector2(hw - r, -hh + r),
                new Vector2(hw - r, hh - r), new Vector2(-hw + r, hh - r)
            };
            float[] a0 = { 180f, 270f, 0f, 90f };
            for (int c = 0; c < 4; c++)
            {
                for (int i = 0; i <= seg; i++)
                {
                    float a = (a0[c] + 90f * i / seg) * Mathf.Deg2Rad;
                    verts.Add(new Vector3(cs[c].x + Mathf.Cos(a) * r, cs[c].y + Mathf.Sin(a) * r, 0f));
                }
            }
            int n = verts.Count - 1;
            for (int i = 1; i <= n; i++)
            {
                tris.Add(0);
                tris.Add(i);
                tris.Add(i % n + 1);
            }
            m.Clear();
            m.SetVertices(verts);
            m.SetTriangles(tris, 0);
            m.RecalculateBounds();
        }
    }
}
