using System.Collections.Generic;
using UnityEngine;
using CityBuilder.Core;

namespace CityBuilder.UnityView
{
    /// <summary>
    /// 世界空间 HUD（正交相机叠加）：人口/木材/四项需求柱状条/当前工具/倍速/提示。
    /// 使用世界空间网格而非 IMGUI，保证离屏录制视频时 HUD 一并进入画面。
    /// </summary>
    public sealed class CityHudView : MonoBehaviour
    {
        public const int HudLayer = 30;
        const int HudFontSize = 48;

        Camera _cam;
        Transform _root;

        TextMesh _title, _stats, _wood, _tool, _speed, _notice, _hint, _zoneInfo;
        readonly TextMesh[] _barLabels = new TextMesh[4];
        readonly TextMesh[] _barValues = new TextMesh[4];
        readonly Transform[] _barFills = new Transform[4];
        readonly Transform[] _barBgs = new Transform[4];
        Transform _panelBg;
        bool _compact;
        Material _panelMat, _barBgMat, _barResMat, _barComMat, _barWorkMat, _barSpiritMat, _barLockMat;

        public Camera Camera => _cam;

        public static CityHudView Create()
        {
            var go = new GameObject("CityHud");
            var v = go.AddComponent<CityHudView>();
            v.Build();
            return v;
        }

        void Build()
        {
            var camGo = new GameObject("HudCamera");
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

            _root = new GameObject("HudRoot").transform;
            _root.SetParent(transform, false);

            _panelMat = MakeMat("HudPanel", new Color(0.05f, 0.08f, 0.1f, 0.62f));
            _barBgMat = MakeMat("HudBarBg", new Color(0.16f, 0.18f, 0.2f, 0.9f));
            _barResMat = MakeMat("HudBarRes", new Color(0.28f, 0.86f, 0.42f, 1f));
            _barComMat = MakeMat("HudBarCom", new Color(0.25f, 0.55f, 0.95f, 1f));
            _barWorkMat = MakeMat("HudBarWork", new Color(0.95f, 0.6f, 0.2f, 1f));
            _barSpiritMat = MakeMat("HudBarSpirit", new Color(0.72f, 0.42f, 0.95f, 1f));
            _barLockMat = MakeMat("HudBarLock", new Color(0.35f, 0.35f, 0.38f, 1f));

            _panelBg = Quad("HudPanelBg", _panelMat, new Vector3(-8.85f, 1.02f, 0.5f), new Vector2(5.5f, 3.95f));

            _title = MakeText("3D 城镇道路与分区规划", new Vector3(-8.65f, 4.42f, 0f), 0.34f, new Color(0.95f, 0.98f, 1f), TextAnchor.LowerLeft);
            _stats = MakeText("", new Vector3(-8.6f, 3.94f, 0f), 0.24f, new Color(0.9f, 0.95f, 1f), TextAnchor.LowerLeft);
            _wood = MakeText("", new Vector3(-8.6f, 3.62f, 0f), 0.24f, new Color(0.86f, 0.78f, 0.55f), TextAnchor.LowerLeft);
            _zoneInfo = MakeText("", new Vector3(-8.6f, 3.28f, 0f), 0.22f, new Color(0.7f, 0.9f, 0.8f), TextAnchor.LowerLeft);

            string[] barNames = { "住宅", "商业", "工作", "精神" };
            for (int i = 0; i < 4; i++)
            {
                float y = 2.72f - i * 0.44f;
                _barLabels[i] = MakeText(barNames[i], new Vector3(-8.6f, y - 0.11f, 0f), 0.22f, Color.white, TextAnchor.LowerLeft);
                _barBgs[i] = Quad("HudBarBg" + i, _barBgMat, new Vector3(-6.05f, y - 0.12f, 0f), new Vector2(2.1f, 0.24f));
                Transform fill = Quad("HudBarFill" + i, _barResMat, new Vector3(-6.05f, y - 0.12f, -0.01f), new Vector2(2.1f, 0.24f));
                fill.GetComponent<MeshRenderer>().sharedMaterial = _barResMat;
                _barFills[i] = fill;
                _barValues[i] = MakeText("", new Vector3(-3.86f, y - 0.11f, 0f), 0.21f, new Color(0.9f, 0.9f, 0.9f), TextAnchor.LowerLeft);
            }

            _tool = MakeText("", new Vector3(8.72f, 4.72f, 0f), 0.30f, new Color(1f, 0.94f, 0.62f), TextAnchor.LowerRight);
            _speed = MakeText("", new Vector3(8.72f, 4.34f, 0f), 0.26f, new Color(0.75f, 0.92f, 1f), TextAnchor.LowerRight);
            _notice = MakeText("", new Vector3(0f, -4.35f, 0f), 0.34f, new Color(1f, 0.95f, 0.55f), TextAnchor.LowerCenter);
            _hint = MakeText("左键：铺路/拉分区　右键：平移　中键：旋转视角　滚轮：缩放　ESC：返回主菜单",
                new Vector3(-8.7f, -4.82f, 0f), 0.21f, new Color(0.82f, 0.9f, 1f), TextAnchor.LowerLeft);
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
            var go = new GameObject("HudText");
            go.transform.SetParent(_root, false);
            go.transform.localPosition = pos;
            var tm = go.AddComponent<TextMesh>();
            Font font = GetFont();
            if (font == null)
            {
                Debug.LogError("[CityHudView] 取不到字体，HUD 文本无法显示");
                return tm;
            }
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

        static Material _fontMat;
        static bool _fontAtlasDirty;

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
                _fontMat.name = "HudFontMat";
                Font.textureRebuilt += OnFontTextureRebuilt;
            }
            if (font.material != null) _fontMat.mainTexture = font.material.mainTexture;
            return _fontMat;
        }

        static void OnFontTextureRebuilt(Font f)
        {
            // 严格过滤字体实例：防止主菜单或 IMGUI 字体图集重建时把 HUD 贴图覆盖成错位乱码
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
                string cur = it.Tm.text;
                if (!string.IsNullOrEmpty(cur))
                    _font.RequestCharactersInTexture(cur, HudFontSize, FontStyle.Normal);
                var mr = it.Tm.GetComponent<MeshRenderer>();
                if (mr != null) mr.sharedMaterial = _fontMat;
                it.FittedText = null;
                _textItems[i] = it;
            }
        }

        struct TextItem
        {
            public TextMesh Tm;
            public float TargetHeight;
            public string FittedText;
        }

        readonly List<TextItem> _textItems = new List<TextItem>();

        static Font _font;
        static Font GetFont()
        {
            if (_font != null) return _font;
            _font = Font.CreateDynamicFontFromOSFont(new[] { "Microsoft YaHei", "SimHei", "PingFang SC", "Noto Sans CJK SC", "Arial" }, HudFontSize);
            if (_font == null) _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            if (_font != null)
            {
                _font.RequestCharactersInTexture(
                    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz" +
                    "城镇道路与分区规划人口住宅栋木材伐木棵盖房修路商业工作精神锁定工具一级土路升石路树木采集区无" +
                    "已暂停倍速左键铺路拉分区右键平移中键旋转视角滚轮缩放返回主菜单测试无人口限制开各区按风格建满施工中段模式不耗" +
                    "纽约网格欧洲老城美式郊区巴黎放射环东方里坊顶点草稿未确认待确认修改已生效",
                    HudFontSize, FontStyle.Normal);
            }
            return _font;
        }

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

        public void Refresh(CitySimulation sim, string toolName, string speedText, string zoneInfo, bool paused)
        {
            if (_stats == null) return;
            var eco = sim.Economy;
            _stats.text = string.Format("人口 {0}/{1}　　住宅 {2}/{3} 栋",
                eco.Housed, CityConfig.TotalPopulation, eco.HousesBuilt, CityConfig.TotalPopulation / CityConfig.CapacityPerHouse);
            _wood.text = string.Format("木材 {0}　（伐木 +{1}/棵　盖房 -{2}　修路 -{3}）",
                eco.Wood, CityConfig.WoodPerTree, CityConfig.WoodPerHouse, CityConfig.WoodPerRoad);
            _zoneInfo.text = zoneInfo;
            if (sim.NoPopLimit)
            {
                _stats.text = string.Format("住宅 {0} 栋　施工中 {1}　（无人口上限）", eco.HousesBuilt, sim.Growth.QueuedHouses);
                _wood.text = string.Format("道路 {0} 段　·　测试模式不耗木材", sim.Roads.SegmentCount);
                _zoneInfo.text = "测试无人口限制：开 · 各区按风格建满";
            }
            _tool.text = "工具：" + toolName;
            _speed.text = paused ? "已暂停" : "倍速：" + speedText;

            SetBar(0, eco.DemRes, true, _barResMat);
            SetBar(1, eco.DemCom, eco.ComUnlocked, _barComMat);
            SetBar(2, eco.DemWork, eco.WorkUnlocked, _barWorkMat);
            SetBar(3, eco.DemSpirit, eco.SpiritUnlocked, _barSpiritMat);
        }

        void SetBar(int i, float value, bool unlocked, Material colorMat)
        {
            var fill = _barFills[i];
            var label = _barLabels[i];
            if (fill == null) return;
            if (!unlocked)
            {
                fill.localScale = new Vector3(2.1f * Mathf.Clamp01(value / 100f), 0.24f, 1f);
                fill.GetComponent<MeshRenderer>().sharedMaterial = _barLockMat;
                label.text = new[] { "住宅", "商业", "工作", "精神" }[i] + "（锁定）";
                label.color = new Color(0.55f, 0.55f, 0.6f);
                _barValues[i].text = "";
            }
            else
            {
                fill.localScale = new Vector3(2.1f * Mathf.Clamp01(value / 100f), 0.24f, 1f);
                fill.GetComponent<MeshRenderer>().sharedMaterial = colorMat;
                label.text = new[] { "住宅", "商业", "工作", "精神" }[i];
                label.color = Color.white;
                _barValues[i].text = Mathf.RoundToInt(value) + "%";
            }
        }

        public void SetCompact(bool on)
        {
            _compact = on;
            if (_panelBg != null)
            {
                _panelBg.localPosition = on ? new Vector3(-8.85f, 3.18f, 0.5f) : new Vector3(-8.85f, 1.02f, 0.5f);
                _panelBg.localScale = on ? new Vector3(5.5f, 1.79f, 1f) : new Vector3(5.5f, 3.95f, 1f);
            }
            for (int i = 0; i < 4; i++)
            {
                if (_barLabels[i] != null) _barLabels[i].gameObject.SetActive(!on);
                if (_barValues[i] != null) _barValues[i].gameObject.SetActive(!on);
                if (_barFills[i] != null) _barFills[i].gameObject.SetActive(!on);
                if (_barBgs[i] != null) _barBgs[i].gameObject.SetActive(!on);
            }
        }

        public void SetNotice(string text, bool error, float seconds)
        {
            if (_notice == null) return;
            _notice.text = text;
            _notice.color = error ? new Color(1f, 0.38f, 0.32f) : new Color(1f, 0.95f, 0.55f);
            _noticeTimer = seconds;
        }

        float _noticeTimer;

        public void TickNotice(float dt)
        {
            if (_noticeTimer <= 0f) return;
            _noticeTimer -= dt;
            if (_noticeTimer <= 0f && _notice != null) _notice.text = "";
        }

        void Update()
        {
            TickNotice(Time.unscaledDeltaTime);
        }
    }
}
