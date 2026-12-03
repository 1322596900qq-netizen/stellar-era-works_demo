using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;
using SteamTrain.Core;

namespace SteamTrain.UnityView
{
    /// <summary>
    /// 「城镇 · 蒸汽火车与多车道单向光轨」Demo 总装（1:1 复现 js_demo/蒸汽火车v1.4）。
    /// 光照严格对齐 Unity Linear 真值色彩（关闭指数雾 + Trilight 柔光 + ACES 色调映射）。
    /// </summary>
    public sealed class SteamTrainDirector : MonoBehaviour
    {
        public SteamWorldTerrain Terrain { get; private set; }
        public SteamRailNetwork RailNet { get; private set; }
        public SteamStationManager StationMgr { get; private set; }
        public SteamTrainManager TrainMgr { get; private set; }
        public SteamTrainBuilder Builder { get; private set; }
        public SteamTrainCameraController CamCtrl { get; private set; }
        public Camera MainCam { get; private set; }

        readonly float[] _speeds = { 1f, 3f, 5f, 10f, 20f, 0f };
        int _speedIdx;
        float _simElapsed;

        bool _drawerOpen = true;
        Vector2 _drawerScroll;
        int _selFromIdx = 0;
        int _selToIdx = 3;
        readonly string[] _stationIds = { "S1", "S2", "S3", "S4", "S5", "S6" };
        readonly string[] _stationShort = { "① 苍松北站", "② 镜湖西站", "③ 炭谷东站", "④ 星纪总站(6道)", "⑤ 货运港口", "⑥ 空港货运" };

        string _toastMsg = "";
        float _toastUntil;
        bool _stylesReady;
        GUIStyle _boxDark, _titleLbl, _subLbl, _btn, _btnActive, _btnPrimary, _btnDanger, _teleValid, _teleInvalid, _teleNeutral, _cardStyle;
        Texture2D _texDark, _texAccent, _texGreen, _texRed, _texCard;

        void Start()
        {
            Boot();
        }

        public void Boot()
        {
            BuildCameraAndLight();

            Terrain    = SteamWorldTerrain.Create(transform);
            RailNet    = SteamRailNetwork.Create(transform, Terrain);
            StationMgr = SteamStationManager.Create(transform, Terrain, RailNet);
            SteamPortAirportBuilder.CreatePort(transform);
            SteamPortAirportBuilder.CreateAirport(transform);
            TrainMgr   = SteamTrainManager.Create(transform, RailNet, StationMgr);
            Builder    = SteamTrainBuilder.Create(transform, MainCam, Terrain, RailNet, Toast);

            CamCtrl = MainCam.gameObject.AddComponent<SteamTrainCameraController>();
            CamCtrl.Bind(TrainMgr);

            Toast("蒸汽火车 Demo 已就绪：右键平移 · 中键旋转 · 滚轮缩放 · 左键铺轨 · ESC 返回主菜单");
        }

        void BuildCameraAndLight()
        {
            var camGo = new GameObject("MainCamera");
            camGo.transform.SetParent(transform, false);
            camGo.tag = "MainCamera";
            MainCam = camGo.AddComponent<Camera>();
            MainCam.clearFlags = CameraClearFlags.SolidColor;
            MainCam.backgroundColor = SteamTrainConfig.SkyBg;
            MainCam.fieldOfView = 46f;
            MainCam.nearClipPlane = 1.0f;
            MainCam.farClipPlane = 1400f;
            camGo.AddComponent<AudioListener>();

            // 挂载项目统一 ACES 色调映射（如存在）
            var tm = camGo.AddComponent<BuildV7.BuildV7ToneMapper>();
            tm.exposure = 1.0f;
            tm.saturation = 1.0f;

            // Unity Linear 真值日光 + 三向环境光 + 彻底关闭灰蒙蒙雾效
            var sunGo = new GameObject("SunLight");
            sunGo.transform.SetParent(transform, false);
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = SteamTrainConfig.Hex("#fff6e5");
            sun.intensity = 0.78f;
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.45f;
            sunGo.transform.rotation = Quaternion.Euler(50f, -38f, 0f);

            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor     = SteamTrainConfig.Hex("#faf8f2") * 0.56f;
            RenderSettings.ambientEquatorColor = SteamTrainConfig.Hex("#d8e2d0") * 0.50f;
            RenderSettings.ambientGroundColor  = SteamTrainConfig.Hex("#8fa878") * 0.45f;
            RenderSettings.fog = false;
        }

        public void Toast(string msg)
        {
            _toastMsg = msg;
            _toastUntil = Time.unscaledTime + 3.0f;
        }

        void Update()
        {
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                if (Builder != null && Builder.HasStartAnchor)
                {
                    Builder.CancelStart();
                    Toast("已取消当前铺轨起点");
                }
                else
                {
                    SceneManager.LoadScene("MainMenu");
                    return;
                }
            }

            float rawDt = Mathf.Min(0.05f, Time.deltaTime);
            float simDt = rawDt * _speeds[_speedIdx];
            _simElapsed += simDt;

            Terrain.Tick(_simElapsed);
            RailNet.Tick(_simElapsed);
            StationMgr.Tick(simDt);
            TrainMgr.Tick(simDt);
            Builder.TickInput(CamCtrl.IsPointerOverUi());
        }

        // ==================== IMGUI HUD（与项目 DemoMenuPage / CityEvolution 统一风格） ====================
        void EnsureStyles()
        {
            if (_stylesReady) return;
            _stylesReady = true;

            _texDark   = MakeTex(new Color(0.09f, 0.12f, 0.15f, 0.88f));
            _texAccent = MakeTex(new Color(0.14f, 0.48f, 0.62f, 0.92f));
            _texGreen  = MakeTex(new Color(0.10f, 0.42f, 0.24f, 0.92f));
            _texRed    = MakeTex(new Color(0.45f, 0.12f, 0.16f, 0.92f));
            _texCard   = MakeTex(new Color(0.07f, 0.09f, 0.12f, 0.82f));

            _boxDark = new GUIStyle(GUI.skin.box) { normal = { background = _texDark, textColor = Color.white }, padding = new RectOffset(10, 10, 8, 8) };
            _titleLbl = new GUIStyle(GUI.skin.label) { fontSize = 15, fontStyle = FontStyle.Bold, normal = { textColor = Color.white } };
            _subLbl   = new GUIStyle(GUI.skin.label) { fontSize = 12, normal = { textColor = new Color(0.55f, 0.88f, 1f) } };
            _btn = new GUIStyle(GUI.skin.button) { fontSize = 13, fontStyle = FontStyle.Bold, normal = { background = _texCard, textColor = Color.white } };
            _btnActive = new GUIStyle(_btn) { normal = { background = _texAccent, textColor = Color.white } };
            _btnPrimary = new GUIStyle(_btn) { normal = { background = _texGreen, textColor = Color.white } };
            _btnDanger = new GUIStyle(_btn) { normal = { background = _texRed, textColor = Color.white } };
            _teleNeutral = new GUIStyle(_boxDark) { alignment = TextAnchor.MiddleCenter, fontSize = 13, fontStyle = FontStyle.Bold };
            _teleValid   = new GUIStyle(_teleNeutral) { normal = { background = _texGreen, textColor = Color.white } };
            _teleInvalid = new GUIStyle(_teleNeutral) { normal = { background = _texRed, textColor = Color.white } };
            _cardStyle = new GUIStyle(GUI.skin.box) { normal = { background = _texCard, textColor = Color.white }, alignment = TextAnchor.UpperLeft, padding = new RectOffset(8, 8, 6, 6) };
        }

        static Texture2D MakeTex(Color col)
        {
            var t = new Texture2D(2, 2);
            t.SetPixels(new[] { col, col, col, col });
            t.Apply();
            return t;
        }

        void OnGUI()
        {
            if (Terrain == null) return;
            EnsureStyles();

            float w = Screen.width, h = Screen.height;

            // 1. 顶部栏（状态 + 倍速 + 视角 + 车站跳转 + 返回主菜单）
            Rect topRect = new Rect(10f, 10f, w - 20f, 48f);
            CamCtrl.UiBlockRectTop = topRect;
            GUILayout.BeginArea(topRect, _boxDark);
            GUILayout.BeginHorizontal();
            GUILayout.Label($"蒸汽火车 · 多车道单向光轨   |   列车 {TrainMgr.Trains.Count} · 货运 {TrainMgr.TotalDeliveredTons}t · 光轨 {RailNet.Edges.Count}段", _titleLbl);
            GUILayout.FlexibleSpace();

            if (GUILayout.Button("全图", _btn, GUILayout.Height(30), GUILayout.Width(52))) CamCtrl.FocusOn(0f, 8f, 225f);
            for (int i = 0; i < SteamTrainConfig.Stations.Length; i++)
            {
                var def = SteamTrainConfig.Stations[i];
                if (GUILayout.Button(def.Name, _btn, GUILayout.Height(30)))
                {
                    float r = def.TrackCount >= 6 ? 115f : 95f;
                    if (def.Id == "S5") r = 135f;
                    if (def.Id == "S6") r = 120f;
                    CamCtrl.FocusOn(def.X, def.Z, r);
                }
            }

            string spTxt = _speeds[_speedIdx] <= 0f ? "暂停" : $"{_speeds[_speedIdx]:0}×";
            if (GUILayout.Button(spTxt, _btnActive, GUILayout.Height(30), GUILayout.Width(54)))
                _speedIdx = (_speedIdx + 1) % _speeds.Length;

            if (GUILayout.Button(CamCtrl.IsTopDown ? "俯视" : "3D", _btn, GUILayout.Height(30), GUILayout.Width(48)))
                CamCtrl.ToggleTopDown();

            if (GUILayout.Button("返回菜单", _btnDanger, GUILayout.Height(30), GUILayout.Width(76)))
                SceneManager.LoadScene("MainMenu");

            GUILayout.EndHorizontal();
            GUILayout.EndArea();

            // 2. 铺轨实时校验遥测条
            if (!string.IsNullOrEmpty(Builder.TelemetryText))
            {
                GUIStyle ts = Builder.TelemetryKind > 0 ? _teleValid : (Builder.TelemetryKind < 0 ? _teleInvalid : _teleNeutral);
                GUI.Box(new Rect(w * 0.5f - 260f, 66f, 520f, 34f), Builder.TelemetryText, ts);
            }

            // 3. 右侧可折叠「车站仓库与列车调度」抽屉
            float drawerW = 348f;
            float drawerH = _drawerOpen ? Mathf.Min(h - 140f, 580f) : 40f;
            Rect rightRect = new Rect(w - drawerW - 10f, 66f, drawerW, drawerH);
            CamCtrl.UiBlockRectRight = rightRect;

            GUILayout.BeginArea(rightRect, _boxDark);
            GUILayout.BeginHorizontal();
            GUILayout.Label("车站仓库与列车调度", _titleLbl);
            GUILayout.FlexibleSpace();
            if (GUILayout.Button(_drawerOpen ? "收起" : "展开", _btn, GUILayout.Width(52), GUILayout.Height(24)))
                _drawerOpen = !_drawerOpen;
            GUILayout.EndHorizontal();

            if (_drawerOpen)
            {
                _drawerScroll = GUILayout.BeginScrollView(_drawerScroll);

                GUILayout.BeginHorizontal();
                if (GUILayout.Button(StationMgr.Link34Built ? "✓ 3↔4 已接通(满6道)" : "一键接通 3↔4 (满6道)", _btnPrimary, GUILayout.Height(30)))
                {
                    if (StationMgr.AutoConnect34())
                    {
                        TrainMgr.SpawnTrain("S3", "S4", null, "炭谷-总站 5号");
                        TrainMgr.SpawnTrain("S4", "S3", null, "总站-炭谷 6号");
                        Toast("已接通 3↔4 双光轨并增发列车，4号总站 6 车道全面运行！");
                    }
                }
                GUILayout.EndHorizontal();

                GUILayout.BeginHorizontal();
                if (GUILayout.Button("光轨流向: " + (RailNet.ShowLightFlow ? "开" : "关"), _btn, GUILayout.Height(28)))
                    RailNet.SetShowLightFlow(!RailNet.ShowLightFlow);
                if (GUILayout.Button("清空自建轨道", _btnDanger, GUILayout.Height(28)))
                {
                    int n = RailNet.ClearCustomEdges();
                    StationMgr.ResetCustomLinkState();
                    Toast($"已清空 {n} 段自建铁轨");
                }
                GUILayout.EndHorizontal();

                // 自定义发车
                GUILayout.Space(6);
                GUILayout.Label("自定义发车路线：", _subLbl);
                GUILayout.BeginHorizontal();
                if (GUILayout.Button(_stationShort[_selFromIdx], _btn, GUILayout.Height(26)))
                    _selFromIdx = (_selFromIdx + 1) % _stationIds.Length;
                GUILayout.Label("⇄", GUILayout.Width(18));
                if (GUILayout.Button(_stationShort[_selToIdx], _btn, GUILayout.Height(26)))
                    _selToIdx = (_selToIdx + 1) % _stationIds.Length;
                if (GUILayout.Button("发车", _btnPrimary, GUILayout.Height(26), GUILayout.Width(48)))
                {
                    string f = _stationIds[_selFromIdx], t = _stationIds[_selToIdx];
                    var tr = TrainMgr.SpawnTrain(f, t);
                    Toast(tr != null ? $"已发车：{tr.Name} ({f}⇄{t})" : $"无 {f}→{t} 完整单向通路");
                }
                GUILayout.EndHorizontal();

                // 4座车站仓库状态
                GUILayout.Space(8);
                GUILayout.Label("4 座车站仓库状态：", _subLbl);
                foreach (var kv in StationMgr.Stations)
                {
                    var st = kv.Value;
                    var occSet = new HashSet<string>();
                    foreach (var pe in st.PlatformEdges)
                        if (!string.IsNullOrEmpty(pe.ReservedBy) && !string.IsNullOrEmpty(pe.PlatformKey)) occSet.Add(pe.PlatformKey);

                    string inv = "";
                    foreach (var ck in st.Def.Produces)
                    {
                        st.Inventory.TryGetValue(ck, out float val);
                        inv += $"{SteamTrainConfig.CargoName(ck)} {Mathf.FloorToInt(val)}t  ";
                    }
                    if (GUILayout.Button($"{st.Def.Name}  [{st.Def.TrackCount}车道 占用{occSet.Count}/{st.Def.TrackCount}]\n仓库：{inv}· 累计装货 {st.TotalLoaded}t", _cardStyle))
                        CamCtrl.FocusOn(st.Def.X, st.Def.Z, 100f);
                }

                // 运行中蒸汽列车
                GUILayout.Space(8);
                GUILayout.Label("运行中蒸汽列车（点击镜头跟随）：", _subLbl);
                foreach (var tr in TrainMgr.Trains)
                {
                    string follow = TrainMgr.FollowTrainId == tr.Id ? " [跟随中]" : "";
                    string cargo = tr.CargoType.HasValue ? $"{SteamTrainConfig.CargoName(tr.CargoType.Value)} {tr.CargoAmount}t" : "空车";
                    if (GUILayout.Button($"{tr.Name}{follow} · {tr.StatusText}\n线路 {tr.RouteA}⇄{tr.RouteB} · 载货：{cargo}", _cardStyle))
                        TrainMgr.FollowTrainId = TrainMgr.FollowTrainId == tr.Id ? null : tr.Id;
                }

                GUILayout.EndScrollView();
            }
            GUILayout.EndArea();

            // 4. 底部工具栏（浏览 / 直轨 / 弯轨 / 拆除 + 子选项）
            float botW = 680f;
            Rect botRect = new Rect((w - drawerW) * 0.5f - botW * 0.5f + 10f, h - 62f, botW, 50f);
            if (botRect.x < 10f) botRect.x = 10f;
            CamCtrl.UiBlockRectBottom = botRect;

            GUILayout.BeginArea(botRect, _boxDark);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("浏览", Builder.Tool == RailBuildTool.View ? _btnActive : _btn, GUILayout.Height(32))) Builder.SetTool(RailBuildTool.View);
            if (GUILayout.Button("铺设直轨", Builder.Tool == RailBuildTool.Straight ? _btnActive : _btn, GUILayout.Height(32))) Builder.SetTool(RailBuildTool.Straight);
            if (GUILayout.Button("铺设弯轨", Builder.Tool == RailBuildTool.Curve ? _btnActive : _btn, GUILayout.Height(32))) Builder.SetTool(RailBuildTool.Curve);
            if (GUILayout.Button("拆除自建轨", Builder.Tool == RailBuildTool.Demolish ? _btnDanger : _btn, GUILayout.Height(32))) Builder.SetTool(RailBuildTool.Demolish);

            if (Builder.Tool == RailBuildTool.Straight || Builder.Tool == RailBuildTool.Curve)
            {
                if (GUILayout.Button(Builder.DoubleLane ? "单向双光轨" : "单向单轨", Builder.DoubleLane ? _btnActive : _btn, GUILayout.Height(32)))
                    Builder.DoubleLane = !Builder.DoubleLane;
                if (GUILayout.Button(Builder.FlipDir ? "方向:反向" : "方向:正向", _btn, GUILayout.Height(32)))
                    Builder.FlipDir = !Builder.FlipDir;
                if (Builder.Tool == RailBuildTool.Curve)
                {
                    string bTxt = Builder.BendBias == 0f ? "弯向:自动" : (Builder.BendBias > 0f ? "弯向:左弯" : "弯向:右弯");
                    if (GUILayout.Button(bTxt, _btn, GUILayout.Height(32)))
                        Builder.BendBias = Builder.BendBias == 0f ? 1f : (Builder.BendBias > 0f ? -1f : 0f);
                }
            }
            GUILayout.EndHorizontal();
            GUILayout.EndArea();

            // 5. Toast 提示
            if (!string.IsNullOrEmpty(_toastMsg) && Time.unscaledTime < _toastUntil)
            {
                GUI.Box(new Rect(w * 0.5f - 280f, 108f, 560f, 32f), _toastMsg, _teleNeutral);
            }
        }
    }
}
