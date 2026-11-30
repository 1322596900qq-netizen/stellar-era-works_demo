using System.Collections.Generic;
using UnityEngine;
using CityEvolution.Core;

namespace CityEvolution.UnityView
{
    /// <summary>
    /// 左侧世界空间 HUD（同款 CityHudView 视觉规范，且严格隔离字体图集杜绝中文乱码）：
    /// 显示年月日/昼夜班次、总人口与增长阶段、资源存量、50/30/20 密度比例条、工具/视图/倍速与底部提示。
    /// </summary>
    public sealed class EvoHudView : MonoBehaviour
    {
        public const int HudLayer = 30;
        const int HudFontSize = 48;

        Camera _cam;
        Transform _root;

        TextMesh _title, _clockLine, _popLine, _resLine, _roadLine, _tool, _speed, _notice, _hint;
        readonly TextMesh[] _barLabels = new TextMesh[3];
        readonly TextMesh[] _barValues = new TextMesh[3];
        readonly Transform[] _barFills = new Transform[3];
        Material _panelMat, _barBgMat, _barLowMat, _barMidMat, _barHighMat;

        public Camera Camera => _cam;

        public static EvoHudView Create()
        {
            var go = new GameObject("EvoHud");
            var v = go.AddComponent<EvoHudView>();
            v.Build();
            return v;
        }

        void Build()
        {
            var camGo = new GameObject("EvoHudCamera");
            camGo.transform.SetParent(transform, false);
            camGo.transform.localPosition = new Vector3(0f, 0f, -20f);
            _cam = camGo.AddComponent<Camera>();
            _cam.orthographic = true;
            _cam.orthographicSize = 5f;
            _cam.nearClipPlane = 0.1f;
            _cam.farClipPlane = 60f;
            _cam.clearFlags = CameraClearFlags.Depth;
            _cam.depth = 20;
            _cam.cullingMask = 1 << HudLayer;
            _cam.allowHDR = false;
            _cam.allowMSAA = false;

            _root = new GameObject("EvoHudRoot").transform;
            _root.SetParent(transform, false);

            _panelMat = MakeMat("EvoHudPanel", new Color(0.05f, 0.08f, 0.11f, 0.68f));
            _barBgMat = MakeMat("EvoHudBarBg", new Color(0.16f, 0.18f, 0.22f, 0.9f));
            _barLowMat = MakeMat("EvoHudBarLow", new Color(0.32f, 0.88f, 0.48f, 1f));
            _barMidMat = MakeMat("EvoHudBarMid", new Color(0.14f, 0.62f, 0.34f, 1f));
            _barHighMat = MakeMat("EvoHudBarHigh", new Color(0.10f, 0.78f, 0.72f, 1f));

            Quad("EvoHudPanelBg", _panelMat, new Vector3(-8.85f, 1.05f, 0.5f), new Vector2(6.0f, 3.92f));

            _title = MakeText("中世纪城市演化 IDemo（竞争文明 AI）", new Vector3(-8.65f, 4.44f, 0f), 0.30f, new Color(0.95f, 0.99f, 1f), TextAnchor.LowerLeft);
            _clockLine = MakeText("", new Vector3(-8.60f, 3.98f, 0f), 0.23f, new Color(1f, 0.92f, 0.65f), TextAnchor.LowerLeft);
            _popLine = MakeText("", new Vector3(-8.60f, 3.64f, 0f), 0.22f, new Color(0.84f, 0.95f, 1f), TextAnchor.LowerLeft);
            _resLine = MakeText("", new Vector3(-8.60f, 3.30f, 0f), 0.21f, new Color(0.94f, 0.86f, 0.62f), TextAnchor.LowerLeft);
            _roadLine = MakeText("", new Vector3(-8.60f, 2.96f, 0f), 0.20f, new Color(0.74f, 0.92f, 0.82f), TextAnchor.LowerLeft);

            string[] barNames = { "低密住宅", "中密住宅", "高密住宅" };
            Material[] barMats = { _barLowMat, _barMidMat, _barHighMat };
            for (int i = 0; i < 3; i++)
            {
                float y = 2.46f - i * 0.42f;
                _barLabels[i] = MakeText(barNames[i], new Vector3(-8.60f, y - 0.11f, 0f), 0.20f, Color.white, TextAnchor.LowerLeft);
                Quad("EvoBarBg" + i, _barBgMat, new Vector3(-6.45f, y - 0.11f, 0f), new Vector2(2.15f, 0.22f));
                _barFills[i] = Quad("EvoBarFill" + i, barMats[i], new Vector3(-6.45f, y - 0.11f, -0.01f), new Vector2(2.15f, 0.22f));
                _barValues[i] = MakeText("", new Vector3(-4.20f, y - 0.11f, 0f), 0.20f, new Color(0.9f, 0.95f, 0.95f), TextAnchor.LowerLeft);
            }

            _tool = MakeText("", new Vector3(8.72f, 4.72f, 0f), 0.28f, new Color(1f, 0.94f, 0.62f), TextAnchor.LowerRight);
            _speed = MakeText("", new Vector3(8.72f, 4.34f, 0f), 0.25f, new Color(0.75f, 0.92f, 1f), TextAnchor.LowerRight);
            _notice = MakeText("", new Vector3(0f, -4.32f, 0f), 0.32f, new Color(1f, 0.95f, 0.55f), TextAnchor.LowerCenter);
            _hint = MakeText("左键：工具交互　右键：平移　中键：旋转视角　滚轮：缩放　空格：暂停　1-5：切视图　ESC：返回主菜单",
                new Vector3(-8.7f, -4.82f, 0f), 0.20f, new Color(0.82f, 0.9f, 1f), TextAnchor.LowerLeft);
        }

        Material MakeMat(string name, Color c)
        {
            var m = new Material(Shader.Find("Sprites/Default")) { name = name };
            m.color = c;
            return m;
        }

        Transform Quad(string name, Material mat, Vector3 pos, Vector2 size)
        {
            var go = new GameObject(name);
            go.transform.SetParent(_root, false);
            go.transform.localPosition = pos;
            go.transform.localScale = new Vector3(size.x, size.y, 1f);
            var mesh = new Mesh { name = name + "Mesh" };
            mesh.SetVertices(new List<Vector3>
            {
                new Vector3(0f, 0f, 0f), new Vector3(1f, 0f, 0f),
                new Vector3(0f, 1f, 0f), new Vector3(1f, 1f, 0f)
            });
            mesh.SetTriangles(new[] { 0, 2, 1, 1, 2, 3 }, 0);
            mesh.RecalculateNormals();
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            SetLayer(go);
            return go.transform;
        }

        TextMesh MakeText(string text, Vector3 pos, float targetHeight, Color color, TextAnchor anchor)
        {
            var go = new GameObject("EvoHudText");
            go.transform.SetParent(_root, false);
            go.transform.localPosition = pos;
            var tm = go.AddComponent<TextMesh>();
            Font font = GetFont();
            if (font == null) return tm;
            tm.font = font;
            tm.fontSize = HudFontSize;
            tm.characterSize = 0.1f;
            tm.anchor = anchor;
            tm.alignment = TextAlignment.Left;
            tm.color = color;
            tm.text = text;
            var mr = go.GetComponent<MeshRenderer>();
            if (mr == null) mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = FontMat(font, text);
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            SetLayer(go);
            _textItems.Add(new TextItem { Tm = tm, TargetHeight = targetHeight });
            return tm;
        }

        static Font _font;
        static Material _fontMat;
        static bool _fontAtlasDirty;

        static Font GetFont()
        {
            if (_font != null) return _font;
            _font = Font.CreateDynamicFontFromOSFont(new[] { "Microsoft YaHei", "SimHei", "PingFang SC", "Noto Sans CJK SC", "Arial" }, HudFontSize);
            if (_font == null) _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            if (_font != null)
            {
                _font.RequestCharactersInTexture(
                    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz:./%+-×·（）" +
                    "中世纪城市演化竞争文明低密中密高密住宅商业工作夜休发散期已成环人口劳力在岗失业粮食木材煅烧石精加工品" +
                    "石路一级二级段拆迁栋视图紧凑街景涩谷式地价与嫌恶度区域规划图物流资源通道观察自主铺路升农田工具倍速已暂停" +
                    "左键交互右键平移中键旋转视角滚轮缩放空格切返回主菜单最高地价拓荒成长成熟年",
                    HudFontSize, FontStyle.Normal);
            }
            return _font;
        }

        static Material FontMat(Font font, string text)
        {
            if (!string.IsNullOrEmpty(text))
                font.RequestCharactersInTexture(text, HudFontSize, FontStyle.Normal);
            if (_fontMat == null)
            {
                Material baseMat = font.material;
                if (baseMat != null)
                {
                    _fontMat = new Material(baseMat);
                }
                else
                {
                    Shader sh = Shader.Find("GUI/Text Shader");
                    if (sh == null) sh = Shader.Find("Sprites/Default");
                    _fontMat = new Material(sh);
                }
                _fontMat.name = "EvoHudFontMat";
                Font.textureRebuilt += OnFontTextureRebuilt;
            }
            if (font.material != null) _fontMat.mainTexture = font.material.mainTexture;
            return _fontMat;
        }

        static void OnFontTextureRebuilt(Font f)
        {
            if (_fontMat == null || _font == null || f != _font) return;
            if (f.material != null) _fontMat.mainTexture = f.material.mainTexture;
            _fontAtlasDirty = true;
        }

        void FlushFontAtlasIfDirty()
        {
            if (!_fontAtlasDirty || _font == null || _fontMat == null) return;
            _fontAtlasDirty = false;
            if (_font.material != null) _fontMat.mainTexture = _font.material.mainTexture;
            for (int i = 0; i < _textItems.Count; i++)
            {
                var it = _textItems[i];
                if (it.Tm == null) continue;
                if (!string.IsNullOrEmpty(it.Tm.text))
                    _font.RequestCharactersInTexture(it.Tm.text, HudFontSize, FontStyle.Normal);
                var mr = it.Tm.GetComponent<MeshRenderer>();
                if (mr != null) mr.sharedMaterial = _fontMat;
                it.FittedText = null;
                _textItems[i] = it;
            }
        }

        struct TextItem { public TextMesh Tm; public float TargetHeight; public string FittedText; }
        readonly List<TextItem> _textItems = new List<TextItem>();

        void SetLayer(GameObject go)
        {
            go.layer = HudLayer;
            for (int i = 0; i < go.transform.childCount; i++) SetLayer(go.transform.GetChild(i).gameObject);
        }

        void LateUpdate()
        {
            FlushFontAtlasIfDirty();
            FitText();
        }

        public void FitText()
        {
            for (int i = 0; i < _textItems.Count; i++)
            {
                TextItem it = _textItems[i];
                if (it.Tm == null) continue;
                string text = it.Tm.text;
                if (string.IsNullOrEmpty(text)) { it.FittedText = ""; _textItems[i] = it; continue; }
                if (it.FittedText == text) continue;
                if (_font != null) _font.RequestCharactersInTexture(text, HudFontSize, FontStyle.Normal);
                var r = it.Tm.GetComponent<Renderer>();
                if (r == null || r.bounds.size.y < 0.02f) continue;
                float cur = it.Tm.transform.localScale.y;
                float want = Mathf.Clamp(cur * (it.TargetHeight / r.bounds.size.y), 0.01f, 5f);
                it.Tm.transform.localScale = new Vector3(want, want, want);
                it.FittedText = text;
                _textItems[i] = it;
            }
        }

        public void Refresh(EvoSimulation sim, EvoTool tool, EvoViewMode mode)
        {
            if (_clockLine == null || sim == null) return;
            sim.GetDateClock(out int yr, out int dy, out string hhmm);
            string shift = sim.IsNight ? "23~07夜休" : "07~23工作";
            string ring = sim.RingsCompleted == 0 ? "发散期(0环)" : string.Format("已成{0}环", sim.RingsCompleted);
            _clockLine.text = string.Format("第{0}年·第{1}天 {2} · {3} · {4}", yr, dy, hhmm, shift, ring);

            _popLine.text = string.Format("总人口 {0}（劳力 {1} · 在岗 {2} / 失业 {3}） · {4}",
                sim.Pop.Total, Mathf.RoundToInt(sim.Pop.Adults), sim.Employment.Employed, sim.Employment.Unemployed, sim.Pop.StageLabel);

            _resLine.text = string.Format("粮 {0}  木 {1}  煅烧石 {2}  品 {3}  最高地价 {4}",
                Mathf.RoundToInt(sim.Resources.Food), Mathf.RoundToInt(sim.Resources.Wood),
                Mathf.RoundToInt(sim.Resources.CutStone), Mathf.RoundToInt(sim.Resources.Goods), sim.MaxLandValue);

            sim.GetRoadCounts(out int l1b, out int l1p, out int l2b, out int l2p, out int stoneR);
            _roadLine.text = string.Format("一级路 {0}/{1} · 二级巷 {2}/{3} · 7m石路 {4}段 · 拆迁 {5}栋",
                l1b, l1p, l2b, l2p, stoneR, sim.DemolishedCount);

            sim.GetDensityCounts(out int rLow, out int rMid, out int rHigh, out _, out _, out _);
            float tot = Mathf.Max(1, rLow + rMid + rHigh);
            SetBar(0, rLow / tot, string.Format("{0}栋 ({1:0}%)", rLow, rLow * 100f / tot));
            SetBar(1, rMid / tot, string.Format("{0}栋 ({1:0}%)", rMid, rMid * 100f / tot));
            SetBar(2, rHigh / tot, string.Format("{0}栋 ({1:0}%)", rHigh, rHigh * 100f / tot));

            _tool.text = string.Format("视图：{0}  |  工具：{1}", EvoConfig.ViewModeName(mode), EvoConfig.ToolName(tool));
            _speed.text = sim.Paused ? "已暂停" : string.Format("倍速：{0:0}×", sim.Speed);
        }

        void SetBar(int i, float ratio, string text)
        {
            if (_barFills[i] != null)
                _barFills[i].localScale = new Vector3(2.15f * Mathf.Clamp01(ratio), 0.22f, 1f);
            if (_barValues[i] != null)
                _barValues[i].text = text;
        }

        float _noticeTimer;

        public void SetNotice(string text, bool error, float seconds = 3.5f)
        {
            if (_notice == null) return;
            _notice.text = text;
            _notice.color = error ? new Color(1f, 0.38f, 0.32f) : new Color(1f, 0.95f, 0.55f);
            _noticeTimer = seconds;
        }

        void Update()
        {
            if (_noticeTimer <= 0f) return;
            _noticeTimer -= Time.unscaledDeltaTime;
            if (_noticeTimer <= 0f && _notice != null) _notice.text = "";
        }
    }
}
