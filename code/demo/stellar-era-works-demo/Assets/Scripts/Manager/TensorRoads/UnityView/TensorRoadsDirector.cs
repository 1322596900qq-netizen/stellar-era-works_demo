using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.SceneManagement;
using TensorRoads.Core;

namespace TensorRoads.UnityView
{
    /// <summary>
    /// 1:1 移植 ui/app.js + index.html：
    /// 张量场纯道路实验室 v9.8 主导演（相机控制、全交互工具、模拟循环、参数抽屉、T01–T10 时序面板、三行底栏与高速路沙盒）。
    /// </summary>
    public sealed class TensorRoadsDirector : MonoBehaviour
    {
        public Camera MainCam { get; private set; }
        public TensorField Field { get; private set; }
        public PlayerZoneManager PlayerPlan { get; private set; }
        public StreamlineRoadGenerator Generator { get; private set; }
        public PureRoadGrowthSim Sim { get; private set; }
        public HighwayLabController HwLab { get; private set; }
        public TensorRoadsRenderer MapRenderer { get; private set; }

        public bool HudVisible { get; set; } = true;

        string _currentPreset = "era_evolution";
        RoadParams _roadParams = new RoadParams(96f, 54f, 28f);
        bool _paused = true;
        int _speed = 5;
        bool _planDirty;

        // 浮窗与面板状态（互斥浮窗：eraTerrainBar / pickStartBar / playerBuildBar / disasterBar / pathBar / hwLabBar）
        string _activeOverlayBar;
        bool _pickStartActive;
        bool _paramPanelOpen;
        bool _timelineOpen;
        bool _perfPanelOpen;
        string _pathHint = "1. 点击地图选择【起点】";

        // 实时性能监控平滑统计（0.25s 刷新一次，无字符串每帧 GC）
        int _perfFrameCount;
        float _perfAccumSec;
        double _perfLogicAccumMs;
        double _perfRenderAccumMs;
        float _perfFps;
        float _perfAvgLogicMs;
        float _perfAvgRenderMs;
        float _perfMaxFrameMs;
        float _perfWindowMaxMs;

        // 延迟重建（与 web 90ms 防抖一致）
        bool _pendingRebuild;
        bool _pendingReSetup;
        float _rebuildDueTime;

        // 交互拖拽状态
        bool _panDragging;
        Vector2 _lastPanGui;
        BasisField _dragHandle;
        HighwayLabController.DragHandleRef _hwLabDragNode;

        // Toast
        string _toastMsg;
        float _toastUntil;

        // IMGUI 滚动与遮挡检测
        Vector2 _paramScroll;
        Vector2 _timelineScroll;
        Vector2 _dockRow1Scroll;
        readonly List<Rect> _uiRects = new List<Rect>(16);

        // IMGUI 样式与纯色贴图
        bool _stylesReady;
        Texture2D _texBgDark, _texBgPanel, _texBgBtn, _texBgBtnHover, _texBgBtnActive, _texBgConfirm, _texBgDanger, _texBorder;
        GUIStyle _titleStyle, _subStyle, _statsStyle, _groupStyle, _labelStyle, _valStyle;
        GUIStyle _btnStyle, _btnActiveStyle, _btnConfirmStyle, _btnDangerStyle, _toastStyle;
        GUIStyle _tlTitleStyle, _tlDescStyle, _tlProgStyle, _tlBadgeStyle, _legendStyle;

        void Awake()
        {
            InitCameraAndSystems();
            ApplyPreset("era_evolution");
        }

        void OnDestroy()
        {
            Field?.terrain?.Dispose();
            DestroyTex(ref _texBgDark);
            DestroyTex(ref _texBgPanel);
            DestroyTex(ref _texBgBtn);
            DestroyTex(ref _texBgBtnHover);
            DestroyTex(ref _texBgBtnActive);
            DestroyTex(ref _texBgConfirm);
            DestroyTex(ref _texBgDanger);
            DestroyTex(ref _texBorder);
        }

        static void DestroyTex(ref Texture2D tex)
        {
            if (tex != null) { Destroy(tex); tex = null; }
        }

        void InitCameraAndSystems()
        {
            MainCam = Camera.main;
            if (MainCam == null)
            {
                var camGo = new GameObject("MainCamera");
                camGo.tag = "MainCamera";
                camGo.transform.SetParent(transform, false);
                MainCam = camGo.AddComponent<Camera>();
                camGo.AddComponent<AudioListener>();
            }
            MainCam.clearFlags = CameraClearFlags.SolidColor;
            MainCam.orthographic = true;
            MainCam.allowHDR = false;
            MainCam.allowMSAA = true;

            Field = new TensorField(2026);
            PlayerPlan = new PlayerZoneManager();
            Field.playerPlan = PlayerPlan;
            Generator = new StreamlineRoadGenerator(Field, new WorldBounds(2150f, 1800f));
            Sim = new PureRoadGrowthSim(Field, Generator);
            HwLab = new HighwayLabController(Field);

            var renGo = new GameObject("TensorRoadsRenderer");
            renGo.transform.SetParent(transform, false);
            MapRenderer = renGo.AddComponent<TensorRoadsRenderer>();
            MapRenderer.Init(MainCam, Field, Sim, HwLab);
        }

        public void ShowToast(string msg, float duration = 2.4f)
        {
            _toastMsg = msg;
            _toastUntil = Time.unscaledTime + duration;
        }

        void SetActiveOverlayBar(string barId)
        {
            _activeOverlayBar = barId;
            if (barId != "playerBuildBar")
            {
                MapRenderer.playerBuild.active = false;
                MapRenderer.playerBuild.hasLineStart = false;
            }
            if (barId != "disasterBar")
            {
                MapRenderer.disasterMode.active = false;
                MapRenderer.disasterMode.hasP1 = false;
                MapRenderer.disasterMode.hasP2 = false;
            }
            if (barId != "pathBar")
            {
                MapRenderer.pathTest.active = false;
            }
            if (barId != "pickStartBar")
            {
                _pickStartActive = false;
            }
            if (!string.IsNullOrEmpty(barId))
            {
                MapRenderer.zoneEditMode = false;
            }
            MapRenderer.MarkDirty();
        }

        public void ApplyPreset(string key)
        {
            _currentPreset = key;
            if (key == "highway_lab")
            {
                HwLab.active = true;
                _paused = true;
                MapRenderer.zoneEditMode = false;
                MapRenderer.pathTest.active = false;
                SetActiveOverlayBar("hwLabBar");
                HwLab.InitScenario(Field.seed);
                HwLab.RunFullHighwayNetwork();
                MapRenderer.camX = 0f;
                MapRenderer.camY = 0f;
                MapRenderer.camZoom = Screen.width < 900 ? 0.082f : 0.115f;
                MapRenderer.MarkDirty();
                ShowToast("已进入【高速路实验室】：可拖拽节点、单步规划蓝图或开启代价热力图");
                return;
            }

            HwLab.active = false;
            if (_activeOverlayBar == "hwLabBar") SetActiveOverlayBar(null);
            if (key != "era_evolution" && _activeOverlayBar == "eraTerrainBar") SetActiveOverlayBar(null);

            var p = RoadLabPresets.Get(key);
            Field.noiseAmount = p.noise;
            Generator.bounds = p.bounds.Clone();
            _roadParams = p.roadParams.Clone();
            PlayerPlan.Clear();
            _planDirty = false;
            p.setup(Field);
            Sim.RebuildFromTensorField(_roadParams);
            _paused = true;

            bool isHarbor = key == "harbor_city";
            bool hasTerrainField = Field.terrain?.bayField != null && Field.terrain.bayField.active;
            Vec2 hbStart = new Vec2(0f, 0f);
            if (Field.hubs.Count > 0)
                hbStart = new Vec2(Field.hubs[0].x, Field.hubs[0].y);
            else if (isHarbor && hasTerrainField)
                hbStart = Field.terrain.bayField.mainCitySpot;

            MapRenderer.camX = hbStart.x;
            MapRenderer.camY = hbStart.y;
            MapRenderer.camZoom = Screen.width < 900 ? p.defaultZoom * 0.78f : p.defaultZoom;
            MapRenderer.showCrossField = hasTerrainField;
            if (hasTerrainField)
            {
                bool isInland = Field.terrain.bayField.archetype == "inland_hills";
                ShowToast(isInland
                    ? "已进入【内陆山水演进】：蓝=滨湖切向 / 橙=山麓等高线，可点「张量十字」开关"
                    : "已开启【地形张量场】（蓝=顺海岸 / 橙=顺山麓 / 灰蓝=平缓内陆），可点「张量十字」开关");
            }
            ResetPathSelection();
            MapRenderer.MarkDirty();
        }

        public void SetEraTerrainMode(string mode)
        {
            Field.eraTerrainMode = string.IsNullOrEmpty(mode) ? "flat" : mode;
            if (_currentPreset == "era_evolution") ApplyPreset("era_evolution");
        }

        public void RunOneShot()
        {
            if (HwLab.active)
            {
                HwLab.RunFullHighwayNetwork();
                MapRenderer.MarkDirty();
                ShowToast("已一键推演完整高速连通网");
                return;
            }
            Sim.RunOneShotFullMap();
            _paused = true;
            MapRenderer.MarkDirty();
            ShowToast("已快速推演完成完整路网骨架");
        }

        void ResetPathSelection()
        {
            MapRenderer.pathTest.hasStart = false;
            MapRenderer.pathTest.hasEnd = false;
            MapRenderer.pathTest.result = null;
            _pathHint = "1. 点击地图选择【起点】";
        }

        void ScheduleRebuild(bool reSetupPreset = false)
        {
            _pendingRebuild = true;
            _pendingReSetup = _pendingReSetup || reSetupPreset;
            _rebuildDueTime = Time.unscaledTime + 0.09f;
        }

        void ReturnToMainMenu()
        {
            if (Application.CanStreamedLevelBeLoaded("MainMenu"))
                SceneManager.LoadScene("MainMenu");
            else
                ShowToast("MainMenu 场景未加载");
        }

        void Update()
        {
            HandleKeyboard();
            HandleMouse();

            if (_pendingRebuild && Time.unscaledTime >= _rebuildDueTime)
            {
                bool reSetup = _pendingReSetup;
                _pendingRebuild = false;
                _pendingReSetup = false;
                if (HwLab.active)
                {
                    HwLab.RunFullHighwayNetwork();
                    MapRenderer.MarkDirty();
                }
                else if (reSetup)
                {
                    ApplyPreset(_currentPreset);
                }
                else
                {
                    Sim.RebuildFromTensorField(_roadParams);
                    MapRenderer.MarkDirty();
                }
            }

            double lMs = 0, rMs = 0;
            if (!_paused && !HwLab.active)
            {
                float dt = Mathf.Min(0.08f, Time.deltaTime);
                long tL = System.Diagnostics.Stopwatch.GetTimestamp();
                // v9.12 6ms 逻辑帧预算熔断：高倍速下也保证流畅 60+ FPS 不卡顿
                Sim.StepDays(dt * _speed * 18f, 6f);
                lMs = (System.Diagnostics.Stopwatch.GetTimestamp() - tL) * 1000.0 / System.Diagnostics.Stopwatch.Frequency;
                MapRenderer.MarkDirty();
            }

            long tR = System.Diagnostics.Stopwatch.GetTimestamp();
            MapRenderer.RenderIfNeeded();
            rMs = (System.Diagnostics.Stopwatch.GetTimestamp() - tR) * 1000.0 / System.Diagnostics.Stopwatch.Frequency;

            float frameDt = Time.unscaledDeltaTime;
            _perfFrameCount++;
            _perfAccumSec += frameDt;
            _perfLogicAccumMs += lMs;
            _perfRenderAccumMs += rMs;
            float fMs = frameDt * 1000f;
            if (fMs > _perfWindowMaxMs) _perfWindowMaxMs = fMs;
            if (_perfAccumSec >= 0.35f)
            {
                _perfFps = _perfFrameCount / Mathf.Max(0.001f, _perfAccumSec);
                _perfAvgLogicMs = (float)(_perfLogicAccumMs / Mathf.Max(1, _perfFrameCount));
                _perfAvgRenderMs = (float)(_perfRenderAccumMs / Mathf.Max(1, _perfFrameCount));
                _perfMaxFrameMs = _perfWindowMaxMs;
                _perfFrameCount = 0;
                _perfAccumSec = 0f;
                _perfLogicAccumMs = 0;
                _perfRenderAccumMs = 0;
                _perfWindowMaxMs = 0f;
            }
        }

        void HandleKeyboard()
        {
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                if (_paramPanelOpen) { _paramPanelOpen = false; return; }
                if (!string.IsNullOrEmpty(_activeOverlayBar) && _activeOverlayBar != "hwLabBar")
                {
                    SetActiveOverlayBar(null);
                    return;
                }
                if (MapRenderer.zoneEditMode) { MapRenderer.zoneEditMode = false; return; }
                ReturnToMainMenu();
                return;
            }

            if (Input.GetKeyDown(KeyCode.Space) && !HwLab.active)
            {
                TogglePause();
            }

            // WASD / 方向键平移相机
            float panX = 0f, panY = 0f;
            if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) panX -= 1f;
            if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) panX += 1f;
            if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) panY -= 1f;
            if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) panY += 1f;
            if (panX != 0f || panY != 0f)
            {
                float spd = (620f / Mathf.Max(0.05f, MapRenderer.camZoom)) * Time.unscaledDeltaTime;
                MapRenderer.camX += panX * spd;
                MapRenderer.camY += panY * spd;
                MapRenderer.MarkDirty();
            }

            if (Input.GetKey(KeyCode.Equals) || Input.GetKey(KeyCode.KeypadPlus) || Input.GetKey(KeyCode.E))
            {
                MapRenderer.camZoom = Mathf.Clamp(MapRenderer.camZoom * (1f + 1.2f * Time.unscaledDeltaTime), 0.05f, 2.8f);
                MapRenderer.MarkDirty();
            }
            if (Input.GetKey(KeyCode.Minus) || Input.GetKey(KeyCode.KeypadMinus) || Input.GetKey(KeyCode.Q))
            {
                MapRenderer.camZoom = Mathf.Clamp(MapRenderer.camZoom * (1f - 1.2f * Time.unscaledDeltaTime), 0.05f, 2.8f);
                MapRenderer.MarkDirty();
            }
        }

        bool IsPointerOverUI(Vector2 guiPos)
        {
            if (!HudVisible) return false;
            for (int i = 0; i < _uiRects.Count; i++)
                if (_uiRects[i].Contains(guiPos)) return true;
            return false;
        }

        void HandleMouse()
        {
            Vector3 mp = Input.mousePosition;
            Vector2 guiPos = new Vector2(mp.x, Screen.height - mp.y);
            bool overUI = IsPointerOverUI(guiPos) || GUIUtility.hotControl != 0;

            // 滚轮缩放（围绕光标定位）
            float scroll = Input.mouseScrollDelta.y;
            if (!overUI && Mathf.Abs(scroll) > 0.01f)
            {
                Vec2 before = MapRenderer.GuiToWorld(guiPos.x, guiPos.y);
                float factor = scroll > 0f ? 1.14f : 0.88f;
                MapRenderer.camZoom = Mathf.Clamp(MapRenderer.camZoom * factor, 0.05f, 2.8f);
                Vec2 after = MapRenderer.GuiToWorld(guiPos.x, guiPos.y);
                MapRenderer.camX += before.x - after.x;
                MapRenderer.camY += before.y - after.y;
                MapRenderer.MarkDirty();
            }

            // 右键或中键始终平移地图
            if ((Input.GetMouseButtonDown(1) || Input.GetMouseButtonDown(2)) && !overUI)
            {
                _panDragging = true;
                _lastPanGui = guiPos;
            }

            // 左键按下
            if (Input.GetMouseButtonDown(0) && !overUI)
            {
                HandleLeftClickDown(guiPos);
            }

            // 拖拽更新
            if (_hwLabDragNode != null && Input.GetMouseButton(0))
            {
                Vec2 wpt = MapRenderer.GuiToWorld(guiPos.x, guiPos.y);
                _hwLabDragNode.X = Mathf.Round(wpt.x);
                _hwLabDragNode.Y = Mathf.Round(wpt.y);
                MapRenderer.MarkDirty();
            }
            else if (_dragHandle != null && Input.GetMouseButton(0))
            {
                Vec2 wpt = MapRenderer.GuiToWorld(guiPos.x, guiPos.y);
                _dragHandle.x = wpt.x;
                _dragHandle.y = wpt.y;
                Field.InvalidateFieldCache();
                Sim.RebuildFromTensorField(_roadParams);
                MapRenderer.MarkDirty();
            }
            else if (_panDragging && (Input.GetMouseButton(0) || Input.GetMouseButton(1) || Input.GetMouseButton(2)))
            {
                Vector2 delta = guiPos - _lastPanGui;
                if (delta.sqrMagnitude > 0.01f)
                {
                    MapRenderer.camX -= delta.x / MapRenderer.camZoom;
                    MapRenderer.camY -= delta.y / MapRenderer.camZoom;
                    _lastPanGui = guiPos;
                    MapRenderer.MarkDirty();
                }
            }

            // 鼠标抬起
            if (Input.GetMouseButtonUp(0) || Input.GetMouseButtonUp(1) || Input.GetMouseButtonUp(2))
            {
                if (_hwLabDragNode != null && !Input.GetMouseButton(0))
                {
                    _hwLabDragNode = null;
                    HwLab.RunFullHighwayNetwork();
                    MapRenderer.MarkDirty();
                    ShowToast("节点已移动，高速连通网已按新拓扑实时重算");
                }
                if (!Input.GetMouseButton(0)) _dragHandle = null;
                if (!Input.GetMouseButton(0) && !Input.GetMouseButton(1) && !Input.GetMouseButton(2)) _panDragging = false;
            }
        }

        void HandleLeftClickDown(Vector2 guiPos)
        {
            Vec2 wpt = MapRenderer.GuiToWorld(guiPos.x, guiPos.y);

            if (HwLab.active)
            {
                float tol = Mathf.Max(280f, 32f / Mathf.Max(0.05f, MapRenderer.camZoom));
                var hit = HwLab.PickDraggableNode(wpt.x, wpt.y, tol);
                if (hit != null)
                {
                    _hwLabDragNode = hit;
                    MapRenderer.MarkDirty();
                    return;
                }
                _panDragging = true;
                _lastPanGui = guiPos;
                return;
            }

            if (_pickStartActive)
            {
                if (Field.terrain != null && Field.terrain.IsRoadBlocked(wpt.x, wpt.y, 90f))
                {
                    ShowToast("该处为水域、高山或沼泽湖泊，请点击干净的绿色可建平地作为开局点！");
                    return;
                }
                Field.hasCustomStartSpot = true;
                Field.customStartSpot = new Vec2(Mathf.Round(wpt.x), Mathf.Round(wpt.y));
                SetActiveOverlayBar(null);
                ApplyPreset(_currentPreset);
                MapRenderer.camX = Field.customStartSpot.x;
                MapRenderer.camY = Field.customStartSpot.y;
                MapRenderer.MarkDirty();
                ShowToast("开局点已锚定！地图、资源点与沼泽湖泊固定不动，点「开始生长」建城");
                return;
            }

            if (MapRenderer.disasterMode.active)
            {
                var dm = MapRenderer.disasterMode;
                if (dm.tool == "demolish")
                {
                    if (!dm.hasP1 || (dm.hasP1 && dm.hasP2))
                    {
                        dm.p1 = wpt; dm.hasP1 = true; dm.hasP2 = false;
                        ShowToast("已定拆除框【第一角】，请再点一次地图定【对角】");
                    }
                    else
                    {
                        dm.p2 = wpt; dm.hasP2 = true;
                        ShowToast("拆除区域已框选好，点击【确认拆除】执行（3波蓝图后自动重建）");
                    }
                    MapRenderer.MarkDirty();
                }
                else if (dm.tool == "war")
                {
                    var res = Sim.recon.ApplyWarDamage(Sim, wpt.x, wpt.y, Sim.isMedieval ? 180f : 270f);
                    MapRenderer.MarkDirty();
                    ShowToast($"战乱损毁 {res.removedSegs} 段道路（保留 {res.stubCount} 个断头）：延迟 3 波蓝图后自动重建！");
                }
                else if (dm.tool == "nuke")
                {
                    float cR = Sim.isMedieval ? 95f : 140f;
                    float bR = Sim.isMedieval ? 220f : 340f;
                    var res = Sim.recon.ApplyTacticalNuke(Sim, wpt.x, wpt.y, cR, bR);
                    MapRenderer.MarkDirty();
                    ShowToast($"战术核打击！形成永久弹坑天堑(r={cR:F0}m)，抹平 {res.removedSegs} 段路，3 波蓝图后自动绕坑重建！");
                }
                return;
            }

            if (MapRenderer.playerBuild.active)
            {
                var pb = MapRenderer.playerBuild;
                string tierName = pb.tier == "minor" ? "支路" : (pb.tier == "arterial" ? "次干道" : "主干道");
                if (pb.tool == "line")
                {
                    if (!pb.hasLineStart)
                    {
                        pb.lineStart = wpt; pb.hasLineStart = true;
                        ShowToast("已定起点，请点击地图选择【终点】完成修路");
                        MapRenderer.MarkDirty();
                    }
                    else
                    {
                        float dist = Vec2.Hypot(wpt.x - pb.lineStart.x, wpt.y - pb.lineStart.y);
                        if (dist < 25f) { ShowToast("道路太短，请点远一点作为终点"); return; }
                        var roads = BlueprintSectorScheduler.BuildLineRoad(pb.lineStart.x, pb.lineStart.y, wpt.x, wpt.y, pb.tier);
                        pb.hasLineStart = false;
                        var res = Sim.AddPlayerRoads(roads);
                        MapRenderer.MarkDirty();
                        ShowToast($"已修建【{tierName}】：清理 {res.cancelledCount} 段冲突蓝图，从 {res.portalCount} 个端点重算 {res.newBlueprintSegs} 段新蓝图！");
                    }
                }
                else
                {
                    float scale = Sim.isMedieval ? 170f : 280f;
                    var roads = BlueprintSectorScheduler.BuildStampTemplate(pb.tool, wpt.x, wpt.y, pb.angleDeg, scale, pb.tier);
                    var res = Sim.AddPlayerRoads(roads);
                    MapRenderer.MarkDirty();
                    string tLbl = pb.tool == "hash" ? "# 井字路网" : pb.tool == "grid_tian" ? "田字路网" : pb.tool == "cross" ? "十字干道" : "环岛放射";
                    ShowToast($"已一键放置【{tLbl}·{tierName}】：清理 {res.cancelledCount} 段冲突蓝图，重算 {res.newBlueprintSegs} 段新蓝图！");
                }
                return;
            }

            if (MapRenderer.pathTest.active)
            {
                var pt = MapRenderer.pathTest;
                if (!pt.hasStart || (pt.hasStart && pt.hasEnd && pt.result != null))
                {
                    pt.start = wpt; pt.hasStart = true; pt.hasEnd = false; pt.result = null;
                    _pathHint = "2. 已选起点，请点击地图选择【终点】";
                }
                else
                {
                    pt.end = wpt; pt.hasEnd = true; pt.result = null;
                    _pathHint = "起终点已选好，点击【确定寻路】开始连通测试";
                }
                MapRenderer.MarkDirty();
                return;
            }

            if (MapRenderer.zoneEditMode)
            {
                PlayerPlan.AddZoneVertex(wpt.x, wpt.y);
                _planDirty = true;
                int c = Sim.OnPlayerPlanChanged();
                MapRenderer.MarkDirty();
                if (c > 0) ShowToast($"禁建区已取消 {c} 段重叠蓝图并实时绕开");
                return;
            }

            if (MapRenderer.showHandles)
            {
                var hit = MapRenderer.HitTestHandle(guiPos.x, guiPos.y);
                if (hit != null)
                {
                    _dragHandle = hit;
                    MapRenderer.selectedFieldId = hit.id;
                    MapRenderer.MarkDirty();
                    return;
                }
            }

            _panDragging = true;
            _lastPanGui = guiPos;
        }

        void TogglePause()
        {
            if (_paused && _planDirty)
            {
                Sim.OnPlayerPlanChanged();
                _planDirty = false;
                MapRenderer.MarkDirty();
            }
            _paused = !_paused;
        }

        void DoRandomizeCity()
        {
            Field.seed = UnityEngine.Random.Range(1000, 91000);
            ApplyPreset(_currentPreset);
            if (HwLab.active)
                ShowToast($"已刷新高速路实验室随机场景 #{Field.seed}");
            else
                ShowToast($"已刷新随机城市 #{Field.seed}（{Field.resourceCount}个资源点 · {Field.archetypeName}）");
        }

        void CopyParamsToClipboard()
        {
            var mp = Field.morphParams;
            var hp = Field.highwayNet.hwParams;
            string json = $"{{\n  \"preset\": \"{_currentPreset}\", \"seed\": {Field.seed},\n" +
                          $"  \"roadParams\": {{\"majorSep\": {_roadParams.majorSep:F0}, \"arterialSep\": {_roadParams.arterialSep:F0}, \"minorSep\": {_roadParams.minorSep:F0}}},\n" +
                          $"  \"noiseAmount\": {Field.noiseAmount:F2}, \"highwayPull\": {Field.highwayPull:F2},\n" +
                          $"  \"morphParams\": {{\"mainRadiusScale\": {mp.mainRadiusScale:F2}, \"mainFalloff\": {mp.mainFalloff:F2}, \"satRadiusScale\": {mp.satRadiusScale:F2}, \"subcenterMax\": {mp.subcenterMax}}},\n" +
                          $"  \"hwParams\": {{\"coreDemolitionCost\": {hp.coreDemolitionCost:F1}, \"maxCorridors\": {hp.maxCorridors}, \"icMinSpacing\": {hp.icMinSpacing:F0}, \"turnRadiusSmooth\": {hp.turnRadiusSmooth:F0}}}\n}}";
            GUIUtility.systemCopyBuffer = json;
            ShowToast("已复制当前全部参数 JSON 到剪贴板");
        }

        void ExportRoadJsonToFile()
        {
            try
            {
                string dir = Application.persistentDataPath;
                Directory.CreateDirectory(dir);
                string fileName = $"tensor_roads_{_currentPreset}_seed{Field.seed}.json";
                string path = Path.Combine(dir, fileName);
                var sb = new StringBuilder(16384);
                sb.Append("{\n");
                sb.AppendFormat("  \"preset\": \"{0}\", \"seed\": {1}, \"year\": {2}, \"month\": {3},\n", _currentPreset, Field.seed, Sim.year, Sim.month);
                sb.AppendFormat("  \"builtSegs\": {0}, \"plannedSegs\": {1}, \"highways\": {2}, \"diameterM\": {3},\n",
                    Sim.stats.builtSegs, Sim.stats.plannedSegs, Sim.stats.highways, Sim.stats.diameterM);
                sb.Append("  \"roads\": [\n");
                for (int i = 0; i < Sim.timedRoads.Count; i++)
                {
                    var r = Sim.timedRoads[i];
                    sb.AppendFormat("    {{\"id\": {0}, \"tier\": \"{1}\", \"pts\": [", r.id, r.tier);
                    for (int k = 0; k < r.pts.Count; k++)
                    {
                        if (k > 0) sb.Append(',');
                        sb.AppendFormat("[{0:F1},{1:F1}]", r.pts[k].x, r.pts[k].y);
                    }
                    sb.Append(i + 1 < Sim.timedRoads.Count ? "]},\n" : "]}\n");
                }
                sb.Append("  ],\n  \"highways\": [\n");
                for (int i = 0; i < Sim.timedHighways.Count; i++)
                {
                    var hw = Sim.timedHighways[i];
                    sb.AppendFormat("    {{\"id\": \"{0}\", \"kind\": \"{1}\", \"pts\": [", hw.id, hw.kind);
                    for (int k = 0; k < hw.pts.Count; k++)
                    {
                        if (k > 0) sb.Append(',');
                        sb.AppendFormat("[{0:F1},{1:F1}]", hw.pts[k].x, hw.pts[k].y);
                    }
                    sb.Append(i + 1 < Sim.timedHighways.Count ? "]},\n" : "]}\n");
                }
                sb.Append("  ]\n}\n");
                File.WriteAllText(path, sb.ToString(), Encoding.UTF8);
                GUIUtility.systemCopyBuffer = path;
                ShowToast($"已导出路网 JSON 至 {fileName}（路径已复制）", 3.5f);
            }
            catch (Exception e)
            {
                ShowToast("导出失败：" + e.Message, 3.0f);
            }
        }

        // ==================== IMGUI 样式与面板绘制 ====================
        static Texture2D MakeTex(Color c)
        {
            var t = new Texture2D(1, 1, TextureFormat.RGBA32, false);
            t.SetPixel(0, 0, c);
            t.Apply();
            return t;
        }

        void EnsureStyles()
        {
            if (_stylesReady) return;
            _stylesReady = true;

            _texBgDark = MakeTex(new Color(0.055f, 0.086f, 0.149f, 0.92f));
            _texBgPanel = MakeTex(new Color(0.06f, 0.09f, 0.165f, 0.94f));
            _texBgBtn = MakeTex(new Color(0.13f, 0.18f, 0.27f, 0.95f));
            _texBgBtnHover = MakeTex(new Color(0.18f, 0.25f, 0.37f, 0.98f));
            _texBgBtnActive = MakeTex(new Color(0.08f, 0.45f, 0.68f, 0.98f));
            _texBgConfirm = MakeTex(new Color(0.06f, 0.68f, 0.47f, 0.98f));
            _texBgDanger = MakeTex(new Color(0.75f, 0.19f, 0.22f, 0.96f));
            _texBorder = MakeTex(new Color(0.58f, 0.64f, 0.72f, 0.32f));

            _titleStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 14, fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(0.96f, 0.98f, 1f) },
            };
            _subStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(0.56f, 0.84f, 0.98f) },
            };
            _statsStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 11,
                normal = { textColor = new Color(0.80f, 0.85f, 0.91f) },
            };
            _groupStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(0.22f, 0.74f, 0.97f) },
            };
            _labelStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 11,
                normal = { textColor = new Color(0.82f, 0.86f, 0.92f) },
            };
            _valStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 11, alignment = TextAnchor.MiddleRight,
                normal = { textColor = new Color(0.58f, 0.77f, 0.99f) },
            };
            _btnStyle = new GUIStyle(GUI.skin.button)
            {
                fontSize = 12, padding = new RectOffset(8, 8, 4, 4),
                normal = { background = _texBgBtn, textColor = new Color(0.92f, 0.95f, 0.98f) },
                hover = { background = _texBgBtnHover, textColor = Color.white },
                active = { background = _texBgBtnActive, textColor = Color.white },
            };
            _btnActiveStyle = new GUIStyle(_btnStyle)
            {
                fontStyle = FontStyle.Bold,
                normal = { background = _texBgBtnActive, textColor = Color.white },
                hover = { background = _texBgBtnActive, textColor = Color.white },
            };
            _btnConfirmStyle = new GUIStyle(_btnStyle)
            {
                fontStyle = FontStyle.Bold,
                normal = { background = _texBgConfirm, textColor = new Color(0.02f, 0.18f, 0.09f) },
                hover = { background = _texBgConfirm, textColor = Color.black },
            };
            _btnDangerStyle = new GUIStyle(_btnStyle)
            {
                fontStyle = FontStyle.Bold,
                normal = { background = _texBgDanger, textColor = Color.white },
                hover = { background = _texBgDanger, textColor = Color.white },
            };
            _toastStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter,
                normal = { textColor = new Color(0.97f, 0.98f, 1f) },
            };
            _tlTitleStyle = new GUIStyle(GUI.skin.label) { fontSize = 11, fontStyle = FontStyle.Bold, normal = { textColor = Color.white } };
            _tlDescStyle = new GUIStyle(GUI.skin.label) { fontSize = 10, wordWrap = true, normal = { textColor = new Color(0.65f, 0.72f, 0.80f) } };
            _tlProgStyle = new GUIStyle(GUI.skin.label) { fontSize = 10, fontStyle = FontStyle.Bold, wordWrap = true, normal = { textColor = new Color(0.22f, 0.74f, 0.97f) } };
            _tlBadgeStyle = new GUIStyle(GUI.skin.label) { fontSize = 10, fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleRight };
            _legendStyle = new GUIStyle(GUI.skin.label) { fontSize = 11, normal = { textColor = new Color(0.95f, 0.97f, 0.99f) } };
        }

        void DrawBoxFrame(Rect r, Texture2D bg, Color borderCol)
        {
            GUI.DrawTexture(r, bg);
            GUI.color = borderCol;
            GUI.DrawTexture(new Rect(r.x, r.y, r.width, 1f), Texture2D.whiteTexture);
            GUI.DrawTexture(new Rect(r.x, r.yMax - 1f, r.width, 1f), Texture2D.whiteTexture);
            GUI.DrawTexture(new Rect(r.x, r.y, 1f, r.height), Texture2D.whiteTexture);
            GUI.DrawTexture(new Rect(r.xMax - 1f, r.y, 1f, r.height), Texture2D.whiteTexture);
            GUI.color = Color.white;
        }

        void OnGUI()
        {
            EnsureStyles();
            _uiRects.Clear();

            // 1. 世界空间铭牌、JCT/IC 标签、副中心徽章、手柄（位于 UI 面板下层）
            MapRenderer.DrawWorldOverlayGUI();

            if (!HudVisible)
            {
                Rect restoreBtn = new Rect(Screen.width - 110f, 10f, 98f, 26f);
                _uiRects.Add(restoreBtn);
                if (GUI.Button(restoreBtn, "显示界面", _btnStyle)) HudVisible = true;
                return;
            }

            DrawTopHud();
            if (_paramPanelOpen) DrawParamPanel();
            if (_perfPanelOpen) DrawPerfPanel();
            if (MapRenderer.highwayFocusMode) DrawHwLegend();
            if (_timelineOpen) DrawTimelinePanel();
            DrawOverlayToolbar();
            DrawBottomDock();
            DrawToast();
        }

        void DrawTopHud()
        {
            float hudW = Mathf.Min(Screen.width - 24f, 820f);
            Rect r = new Rect(12f, 10f, hudW, 74f);
            _uiRects.Add(r);
            DrawBoxFrame(r, _texBgDark, new Color(0.58f, 0.64f, 0.72f, 0.35f));

            string stageText, statsText;
            if (HwLab.active)
            {
                var a = HwLab.audit;
                stageText = "高速路实验室 · 独立解耦沙盒（拖动副中心/小镇或调第5组参数实时重算）";
                statsText = $"#{Field.seed} · 总长{a.totalKm:F1}km · 已建{a.edges}段/蓝图{a.blueprints} · 3向{a.jct3}/4向{a.jct4} · IC{a.ics} · 最小弯角{a.minDeg:F1}° · 锐角{a.sharpCount}";
            }
            else
            {
                var s = Sim.stats;
                string km = s.diameterM >= 1000 ? $"{s.diameterM / 1000f:F2}km" : $"{s.diameterM}m";
                stageText = s.stageLabel;
                string arch = string.IsNullOrEmpty(Field.archetypeName) ? "" : $" · {Field.archetypeName}";
                string hwInfo = (!Sim.isMedieval && s.highways > 0)
                    ? $" · 高速{s.highways}段(3向{s.jct3Way}/4向{s.jct4Way} · IC{s.serviceICs} · 高架{s.elevatedPct}%{(s.tunnelPct > 0 ? "/隧道" + s.tunnelPct + "%" : "")})"
                    : "";
                string bInfo = Sim.activeBuildingStreets > 0 ? $" · 施工{Sim.activeBuildingStreets}街" : "";
                statsText = $"#{Field.seed}{arch} · {Field.resourceCount}资源点 · 第{Sim.year}年{Sim.month}月 · 直径{km}{bInfo}{hwInfo}";
            }

            float textW = r.width - 310f;
            GUI.Label(new Rect(r.x + 12f, r.y + 6f, textW, 22f), "张量场纯道路实验室 v9.12 · 全链路性能优化与实时监控", _titleStyle);
            GUI.Label(new Rect(r.x + 12f, r.y + 28f, textW, 20f), stageText, _subStyle);
            GUI.Label(new Rect(r.x + 12f, r.y + 49f, r.width - 24f, 19f), statsText, _statsStyle);

            if (GUI.Button(new Rect(r.xMax - 296f, r.y + 10f, 54f, 28f), _perfPanelOpen ? "性能开" : "性能", _perfPanelOpen ? _btnActiveStyle : _btnStyle))
                _perfPanelOpen = !_perfPanelOpen;
            if (GUI.Button(new Rect(r.xMax - 236f, r.y + 10f, 76f, 28f), _paramPanelOpen ? "收起参数" : "展开参数", _paramPanelOpen ? _btnActiveStyle : _btnStyle))
                _paramPanelOpen = !_paramPanelOpen;
            if (GUI.Button(new Rect(r.xMax - 154f, r.y + 10f, 68f, 28f), "一键全图", _btnStyle))
                RunOneShot();
            if (GUI.Button(new Rect(r.xMax - 80f, r.y + 10f, 70f, 28f), "主菜单", _btnDangerStyle))
                ReturnToMainMenu();
        }

        void DrawPerfPanel()
        {
            float pw = 295f, ph = 206f;
            float px = Screen.width - pw - 12f;
            float py = _timelineOpen ? 92f : 92f;
            if (_timelineOpen) px = Mathf.Max(12f, Screen.width - pw * 2f - 24f);
            Rect r = new Rect(px, py, pw, ph);
            _uiRects.Add(r);
            DrawBoxFrame(r, _texBgPanel, new Color(0.16f, 0.78f, 0.56f, 0.50f));

            float y = r.y + 8f;
            GUI.Label(new Rect(r.x + 10f, y, pw - 20f, 18f), "实时性能监控 (v9.12)", _groupStyle);
            y += 22f;
            float lutPct = Field.FieldLookups > 0 ? (100f * Field.LutHits / Field.FieldLookups) : 0f;
            double heapMb = GC.GetTotalMemory(false) / (1024.0 * 1024.0);
            GUI.Label(new Rect(r.x + 10f, y, pw - 20f, 18f), $"FPS: {_perfFps:F1}  |  峰值帧时: {_perfMaxFrameMs:F1}ms", _statsStyle); y += 18f;
            GUI.Label(new Rect(r.x + 10f, y, pw - 20f, 18f), $"逻辑均耗: {_perfAvgLogicMs:F2}ms  |  网格均耗: {_perfAvgRenderMs:F2}ms", _statsStyle); y += 18f;
            GUI.Label(new Rect(r.x + 10f, y, pw - 20f, 18f), $"已建段: {Sim.stats.builtSegs}  |  活跃待建: {Sim.activePlannedSegments.Count}/{Sim.plannedSegments.Count}", _statsStyle); y += 18f;
            GUI.Label(new Rect(r.x + 10f, y, pw - 20f, 18f), $"高速: {Sim.stats.highways}段  |  副中心: {Sim.subcenters.Count}  |  熔断: {Sim.budgetClamps}次", _statsStyle); y += 18f;
            GUI.Label(new Rect(r.x + 10f, y, pw - 20f, 18f), $"静态LUT: {lutPct:F1}%命中  |  烘焙: {Field.LutBakes}次", _statsStyle); y += 18f;
            GUI.Label(new Rect(r.x + 10f, y, pw - 20f, 18f), $"道路Chunk: {MapRenderer.ActiveRoadChunks}  |  命中/增量/全刷: {MapRenderer.BuiltCacheHits}/{MapRenderer.BuiltCacheIncDraws}/{MapRenderer.BuiltCacheRebakes}", _statsStyle); y += 18f;
            GUI.Label(new Rect(r.x + 10f, y, pw - 20f, 18f), $"十字/高速缓存命中: {MapRenderer.CrossCacheHits} / {MapRenderer.HwCacheHits}", _statsStyle); y += 18f;
            GUI.Label(new Rect(r.x + 10f, y, pw - 20f, 18f), $"在绘顶点: {MapRenderer.LastMeshVerts}  |  GC堆: {heapMb:F1}MB", _statsStyle);
        }

        void DrawParamPanel()
        {
            float panelW = Mathf.Min(385f, Screen.width - 24f);
            float panelH = Mathf.Min(Screen.height - 235f, 560f);
            if (panelH < 200f) panelH = 200f;
            Rect r = new Rect(12f, 92f, panelW, panelH);
            _uiRects.Add(r);
            DrawBoxFrame(r, _texBgPanel, new Color(0.22f, 0.74f, 0.97f, 0.35f));

            GUILayout.BeginArea(new Rect(r.x + 8f, r.y + 8f, r.width - 16f, r.height - 16f));
            _paramScroll = GUILayout.BeginScrollView(_paramScroll, false, true);

            // 一、基础路网间距与曲率
            GUILayout.Label("一、基础路网间距与曲率", _groupStyle);
            SliderInt("主干间距", ref _roadParams.majorSep, 65, 260, v => $"{v}m");
            SliderInt("次干间距", ref _roadParams.arterialSep, 36, 150, v => $"{v}m");
            SliderInt("支路间距", ref _roadParams.minorSep, 22, 90, v => $"{v}m");
            SliderPct("张量噪声曲率", ref Field.noiseAmount, 0, 65);
            SliderPct("高速切线吸附", ref Field.highwayPull, 0, 100);

            // 二、主城与卫星镇形态（现代）
            var mp = Field.morphParams;
            GUILayout.Space(6f);
            GUILayout.Label("二、主城与卫星镇形态（现代）", _groupStyle);
            SliderFloat100("主城饱满半径", ref mp.mainRadiusScale, 75, 155, v => $"{v:F2}x");
            SliderFloat100("空白方向衰减", ref mp.mainFalloff, 80, 180, v => $"{v:F2}");
            SliderFloat100("卫星镇半径", ref mp.satRadiusScale, 55, 130, v => $"{v:F2}x");
            SliderFloat100("卫星镇衰减", ref mp.satFalloff, 90, 200, v => $"{v:F2}");
            SliderIntDirect("资源点数量(0随机)", ref mp.resourceCountOverride, 0, 6, v => v >= 3 ? $"{v}个" : "自动", true);
            SliderIntDirect("副中心最大数量", ref mp.subcenterMax, 0, 5, v => $"{v}个");

            // 三、喇叭口稀疏笼络廊道
            GUILayout.Space(6f);
            GUILayout.Label("三、喇叭口稀疏笼络廊道", _groupStyle);
            SliderFloat100("廊道稀疏势能", ref mp.funnelStrength, 0, 40, v => $"{v:F2}");
            SliderStep("靠主城喇叭口宽", ref mp.funnelNearW, 260, 950, 20, v => $"{v:F0}m");
            SliderStep("靠小镇收口宽度", ref mp.funnelFarW, 160, 600, 20, v => $"{v:F0}m");
            SliderFloat100("廊道扩张优先度", ref mp.funnelDirBias, 0, 22, v => $"{v:F2}");
            SliderFloat100("空白方向抑制", ref mp.barrenPenalty, 0, 22, v => $"{v:F2}");

            // 四、四级稀疏门槛与波前节奏
            GUILayout.Space(6f);
            GUILayout.Label("四、四级稀疏门槛与波前节奏", _groupStyle);
            SliderFloat100("主干密度下限", ref mp.majorMinD, 14, 34, v => $"{v:F2}");
            SliderFloat100("次干密度下限", ref mp.arterialMinD, 30, 60, v => $"{v:F2}");
            SliderFloat100("支路密度下限", ref mp.minorMinD, 50, 82, v => $"{v:F2}");
            SliderFloat10("3级近郊放大", ref mp.sparse3xScale, 15, 40, v => $"{v:F1}x");
            SliderFloat10("4级廊道放大", ref mp.sparse4xScale, 22, 50, v => $"{v:F1}x");
            SliderFloat100("次干波前滞后", ref mp.tierLagArt, 0, 20, v => $"{v:F2}");
            SliderFloat100("支路波前滞后", ref mp.tierLagMinor, 5, 30, v => $"{v:F2}");

            // 五、v5 真实交通高速与立交
            var hp = Field.highwayNet.hwParams;
            GUILayout.Space(6f);
            GUILayout.Label("五、v5 真实交通高速与立交（现代）", _groupStyle);
            SliderFloat10("主城拆迁阻力", ref hp.coreDemolitionCost, 5, 100, v => $"{v:F1}");
            SliderFloat100("高速共线复用", ref hp.corridorReuseDiscount, 10, 80, v => $"{v:F2}");
            SliderIntDirect("最大高速走廊", ref hp.maxCorridors, 2, 18, v => $"{v}条");
            SliderFloat100("过境绕行权重", ref hp.bypassReliefWeight, 20, 300, v => $"{v:F2}");
            SliderStep("出入口IC间距", ref hp.icMinSpacing, 450, 1600, 50, v => $"{v:F0}m");
            SliderStep("拐弯圆角半径", ref hp.turnRadiusSmooth, 80, 600, 20, v => $"{v:F0}m");
            SliderFloat100("高架密度门槛", ref hp.viaductDensityTh, 15, 65, v => $"{v:F2}");
            SliderFloat100("隧道密度门槛", ref hp.tunnelDensityTh, 55, 98, v => $"{v:F2}");
            SliderFloat10("环线合龙绕行比", ref hp.ringDetourThreshold, 15, 40, v => $"{v:F1}x");

            // 六、v6 中世纪→现代演进配置
            var ep = Field.eraParams;
            GUILayout.Space(6f);
            GUILayout.Label("六、v6 中世纪→现代演进配置", _groupStyle);
            SliderIntDirect("现代转型触发月", ref ep.eraTransitionMonth, 18, 60, v => $"第{v}月");
            SliderPct("古城核心保留率", ref ep.historicPreserveRatio, 20, 100);
            SliderPct("古城墙保留比例", ref ep.wallRetention, 0, 100);
            SliderFloat10("主城升级速率", ref ep.coreUpgradeRate, 2, 20, v => $"{v:F1}x");
            GUILayout.BeginHorizontal();
            GUILayout.Label("城外旧郊处理", _labelStyle, GUILayout.Width(96f));
            bool isInherit = ep.outerSuburbMode != "clear_regrid";
            if (GUILayout.Button("旧郊升格主干", isInherit ? _btnActiveStyle : _btnStyle))
            {
                ep.outerSuburbMode = "inherit_arterial"; ScheduleRebuild(false);
            }
            if (GUILayout.Button("拆平贴墙重划", !isInherit ? _btnActiveStyle : _btnStyle))
            {
                ep.outerSuburbMode = "clear_regrid"; ScheduleRebuild(false);
            }
            GUILayout.EndHorizontal();

            // 七、v9.2 随机演化配置开关
            var rc = Field.randConfig;
            GUILayout.Space(6f);
            GUILayout.Label("七、v9.2 随机演化配置开关（默认全开）", _groupStyle);
            RandToggle("宏观风口/热区(破空洞)", ref rc.devBias);
            RandToggle("片区蓝图多风格(5流派)", ref rc.districtStyle);
            RandToggle("街区纵横比随机变化", ref rc.aspectRatio);
            RandToggle("步进航向/街距微扰", ref rc.stepJitter);
            RandToggle("扇区繁荣波次先后", ref rc.sectorWave);
            RandToggle("卫星镇激活顺序随机", ref rc.townOrder);
            RandToggle("多中心数量性格随机", ref rc.subcenterPersona);
            RandToggle("高速形态倾向随机", ref rc.highwayStyle);

            GUILayout.BeginHorizontal();
            if (GUILayout.Button("随机全开", _btnStyle))
            {
                rc.SetAll(true);
                ShowToast("已全开 8 项随机演化（点「重演」体验一图千城）");
            }
            if (GUILayout.Button("随机全关", _btnStyle))
            {
                rc.SetAll(false);
                ShowToast("已全关随机项（恢复 100% 确定性复现）");
            }
            GUILayout.EndHorizontal();

            // 操作按钮组
            GUILayout.Space(8f);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("恢复默认", _btnStyle))
            {
                Field.morphParams.ResetDefaults();
                Field.highwayNet.hwParams.ResetDefaults();
                ApplyPreset(_currentPreset);
                ShowToast("已恢复全部默认形态、稀疏与高速立交参数");
            }
            if (GUILayout.Button("复制参数", _btnStyle)) CopyParamsToClipboard();
            if (GUILayout.Button(MapRenderer.styleKey == "isometric" ? "深蓝工程风" : "草地俯视风", _btnStyle))
            {
                MapRenderer.styleKey = MapRenderer.styleKey == "isometric" ? "blueprint" : "isometric";
                MapRenderer.MarkDirty();
            }
            GUILayout.EndHorizontal();

            GUILayout.BeginHorizontal();
            if (GUILayout.Button("一键全图", _btnConfirmStyle)) RunOneShot();
            if (GUILayout.Button("换种子", _btnStyle)) DoRandomizeCity();
            if (GUILayout.Button("导出 JSON", _btnStyle)) ExportRoadJsonToFile();
            GUILayout.EndHorizontal();

            GUILayout.EndScrollView();
            GUILayout.EndArea();
        }

        void SliderInt(string label, ref float fieldVal, int min, int max, Func<int, string> fmt)
        {
            GUILayout.BeginHorizontal();
            GUILayout.Label(label, _labelStyle, GUILayout.Width(116f));
            int cur = Mathf.RoundToInt(fieldVal);
            int next = Mathf.RoundToInt(GUILayout.HorizontalSlider(cur, min, max));
            GUILayout.Label(fmt(next), _valStyle, GUILayout.Width(48f));
            GUILayout.EndHorizontal();
            if (next != cur) { fieldVal = next; ScheduleRebuild(false); }
        }

        void SliderIntDirect(string label, ref int fieldVal, int min, int max, Func<int, string> fmt, bool reSetup = false)
        {
            GUILayout.BeginHorizontal();
            GUILayout.Label(label, _labelStyle, GUILayout.Width(116f));
            int cur = fieldVal;
            int next = Mathf.RoundToInt(GUILayout.HorizontalSlider(cur, min, max));
            GUILayout.Label(fmt(next), _valStyle, GUILayout.Width(48f));
            GUILayout.EndHorizontal();
            if (next != cur) { fieldVal = next; ScheduleRebuild(reSetup); }
        }

        void SliderStep(string label, ref float fieldVal, int min, int max, int step, Func<float, string> fmt)
        {
            GUILayout.BeginHorizontal();
            GUILayout.Label(label, _labelStyle, GUILayout.Width(116f));
            float raw = GUILayout.HorizontalSlider(fieldVal, min, max);
            float next = Mathf.Round(raw / step) * step;
            GUILayout.Label(fmt(next), _valStyle, GUILayout.Width(48f));
            GUILayout.EndHorizontal();
            if (Mathf.Abs(next - fieldVal) > 0.5f) { fieldVal = next; ScheduleRebuild(false); }
        }

        void SliderPct(string label, ref float fieldVal, int minPct, int maxPct)
        {
            GUILayout.BeginHorizontal();
            GUILayout.Label(label, _labelStyle, GUILayout.Width(116f));
            int cur = Mathf.RoundToInt(fieldVal * 100f);
            int next = Mathf.RoundToInt(GUILayout.HorizontalSlider(cur, minPct, maxPct));
            GUILayout.Label($"{next}%", _valStyle, GUILayout.Width(48f));
            GUILayout.EndHorizontal();
            if (next != cur) { fieldVal = next / 100f; ScheduleRebuild(false); }
        }

        void SliderFloat100(string label, ref float fieldVal, int min100, int max100, Func<float, string> fmt)
        {
            GUILayout.BeginHorizontal();
            GUILayout.Label(label, _labelStyle, GUILayout.Width(116f));
            int cur = Mathf.RoundToInt(fieldVal * 100f);
            int next = Mathf.RoundToInt(GUILayout.HorizontalSlider(cur, min100, max100));
            GUILayout.Label(fmt(next / 100f), _valStyle, GUILayout.Width(48f));
            GUILayout.EndHorizontal();
            if (next != cur) { fieldVal = next / 100f; ScheduleRebuild(false); }
        }

        void SliderFloat10(string label, ref float fieldVal, int min10, int max10, Func<float, string> fmt)
        {
            GUILayout.BeginHorizontal();
            GUILayout.Label(label, _labelStyle, GUILayout.Width(116f));
            int cur = Mathf.RoundToInt(fieldVal * 10f);
            int next = Mathf.RoundToInt(GUILayout.HorizontalSlider(cur, min10, max10));
            GUILayout.Label(fmt(next / 10f), _valStyle, GUILayout.Width(48f));
            GUILayout.EndHorizontal();
            if (next != cur) { fieldVal = next / 10f; ScheduleRebuild(false); }
        }

        void RandToggle(string label, ref bool val)
        {
            GUILayout.BeginHorizontal();
            GUILayout.Label(label, _labelStyle, GUILayout.Width(185f));
            bool next = GUILayout.Toggle(val, val ? " 开" : " 关");
            GUILayout.EndHorizontal();
            if (next != val)
            {
                val = next;
                ShowToast($"已{(val ? "开启" : "关闭")}「{label}」，点击「重演」立即生效");
            }
        }

        void DrawHwLegend()
        {
            float w = 235f, h = 152f;
            float x = Screen.width - w - 12f;
            float y = 10f;
            Rect r = new Rect(x, y, w, h);
            _uiRects.Add(r);
            DrawBoxFrame(r, _texBgDark, new Color(0.98f, 0.75f, 0.14f, 0.55f));

            GUI.Label(new Rect(r.x + 10f, r.y + 6f, r.width - 20f, 18f), "高速专项透视图例", _groupStyle);
            DrawLegendRow(r.x + 10f, r.y + 28f, TensorCanvasMesh.Hex("#38bdf8"), "高速规划蓝图（可避禁建区）");
            DrawLegendRow(r.x + 10f, r.y + 48f, TensorCanvasMesh.Hex("#d97706"), "已落地高速（永久锁定防抖）");
            DrawLegendRow(r.x + 10f, r.y + 68f, TensorCanvasMesh.Hex("#fbbf24"), "城市高架（立体跨街）");
            DrawLegendRow(r.x + 10f, r.y + 88f, TensorCanvasMesh.Hex("#92400e"), "下穿隧道（极高密穿城）");
            DrawLegendRow(r.x + 10f, r.y + 108f, TensorCanvasMesh.Hex("#ea580c"), "3向 / 4向 JCT（高速互通）");
            DrawLegendRow(r.x + 10f, r.y + 128f, TensorCanvasMesh.Hex("#10b981"), "IC 菱形上下口（接主干道）");
        }

        void DrawLegendRow(float x, float y, Color dot, string text)
        {
            GUI.color = dot;
            GUI.DrawTexture(new Rect(x, y + 3f, 10f, 10f), Texture2D.whiteTexture);
            GUI.color = Color.white;
            GUI.Label(new Rect(x + 16f, y - 1f, 200f, 18f), text, _legendStyle);
        }

        void DrawTimelinePanel()
        {
            float w = 310f;
            float topY = MapRenderer.highwayFocusMode ? 170f : 10f;
            float h = Mathf.Min(Screen.height - topY - 155f, 480f);
            if (h < 180f) h = 180f;
            Rect r = new Rect(Screen.width - w - 12f, topY, w, h);
            _uiRects.Add(r);
            DrawBoxFrame(r, _texBgPanel, new Color(0.22f, 0.74f, 0.97f, 0.45f));

            GUI.Label(new Rect(r.x + 10f, r.y + 8f, r.width - 70f, 20f), "城市演进时序节点（T01–T10）", _groupStyle);
            if (GUI.Button(new Rect(r.xMax - 54f, r.y + 6f, 46f, 22f), "收起", _btnStyle))
                _timelineOpen = false;

            var snap = Sim.timeline.GetSnapshot(Sim);
            GUILayout.BeginArea(new Rect(r.x + 8f, r.y + 32f, r.width - 16f, r.height - 40f));
            _timelineScroll = GUILayout.BeginScrollView(_timelineScroll, false, true);
            for (int i = 0; i < snap.Count; i++)
            {
                var st = snap[i];
                Color accent = st.status == "done" ? new Color(0.06f, 0.72f, 0.50f)
                    : (st.isCurrent ? new Color(0.96f, 0.62f, 0.04f) : new Color(0.35f, 0.42f, 0.52f));
                string badge = st.status == "done" ? $"✓ {st.triggerLabel}"
                    : (st.isCurrent ? $"▶ 进行中 ({st.triggerLabel})" : "待触发");

                GUILayout.BeginVertical(GUI.skin.box);
                GUILayout.BeginHorizontal();
                GUILayout.Label($"{st.id} · {st.name}", _tlTitleStyle);
                _tlBadgeStyle.normal.textColor = accent;
                GUILayout.Label(badge, _tlBadgeStyle);
                GUILayout.EndHorizontal();
                GUILayout.Label(st.desc, _tlDescStyle);
                if (!string.IsNullOrEmpty(st.progress))
                    GUILayout.Label("▸ " + st.progress, _tlProgStyle);
                GUILayout.EndVertical();
            }
            GUILayout.EndScrollView();
            GUILayout.EndArea();
        }

        void DrawOverlayToolbar()
        {
            if (string.IsNullOrEmpty(_activeOverlayBar)) return;
            float barH = 38f;
            float barY = Screen.height - 156f;

            if (_activeOverlayBar == "eraTerrainBar")
            {
                float w = 440f;
                Rect r = new Rect((Screen.width - w) * 0.5f, barY, w, barH);
                _uiRects.Add(r);
                DrawBoxFrame(r, _texBgDark, new Color(0.96f, 0.62f, 0.04f, 0.65f));
                GUILayout.BeginArea(new Rect(r.x + 8f, r.y + 5f, r.width - 16f, r.height - 10f));
                GUILayout.BeginHorizontal();
                GUILayout.Label("演进地形:", _labelStyle, GUILayout.Width(58f));
                if (GUILayout.Button("纯平原(原版)", Field.eraTerrainMode == "flat" ? _btnActiveStyle : _btnStyle)) SetEraTerrainMode("flat");
                if (GUILayout.Button("海湾山脉", Field.eraTerrainMode == "bay" ? _btnActiveStyle : _btnStyle)) SetEraTerrainMode("bay");
                if (GUILayout.Button("内陆山水(山+湖)", Field.eraTerrainMode == "inland_hills" ? _btnActiveStyle : _btnStyle)) SetEraTerrainMode("inland_hills");
                GUILayout.EndHorizontal();
                GUILayout.EndArea();
            }
            else if (_activeOverlayBar == "pickStartBar")
            {
                float w = 430f;
                Rect r = new Rect((Screen.width - w) * 0.5f, barY, w, barH);
                _uiRects.Add(r);
                DrawBoxFrame(r, _texBgDark, new Color(0.98f, 0.85f, 0.25f, 0.65f));
                GUILayout.BeginArea(new Rect(r.x + 10f, r.y + 5f, r.width - 20f, r.height - 10f));
                GUILayout.BeginHorizontal();
                GUILayout.Label("点击地图可建平地作为主城开局点", _subStyle);
                if (GUILayout.Button("默认开局", _btnStyle, GUILayout.Width(76f)))
                {
                    Field.hasCustomStartSpot = false;
                    SetActiveOverlayBar(null);
                    ApplyPreset(_currentPreset);
                    ShowToast("已恢复默认推荐开局点");
                }
                if (GUILayout.Button("× 退出", _btnStyle, GUILayout.Width(64f))) SetActiveOverlayBar(null);
                GUILayout.EndHorizontal();
                GUILayout.EndArea();
            }
            else if (_activeOverlayBar == "playerBuildBar")
            {
                float w = 680f;
                Rect r = new Rect((Screen.width - w) * 0.5f, barY, w, barH);
                _uiRects.Add(r);
                DrawBoxFrame(r, _texBgDark, new Color(0.06f, 0.72f, 0.50f, 0.70f));
                var pb = MapRenderer.playerBuild;
                GUILayout.BeginArea(new Rect(r.x + 8f, r.y + 5f, r.width - 16f, r.height - 10f));
                GUILayout.BeginHorizontal();
                void ToolBtn(string id, string txt)
                {
                    if (GUILayout.Button(txt, pb.tool == id ? _btnActiveStyle : _btnStyle))
                    {
                        pb.tool = id; pb.hasLineStart = false; MapRenderer.MarkDirty();
                    }
                }
                ToolBtn("line", "拉线");
                ToolBtn("hash", "# 井字");
                ToolBtn("grid_tian", "田字");
                ToolBtn("cross", "+ 十字");
                ToolBtn("roundabout", "○ 环岛");
                string nextTierLbl = pb.tier == "major" ? "级别:主干道" : (pb.tier == "arterial" ? "级别:次干道" : "级别:支路");
                if (GUILayout.Button(nextTierLbl, _btnStyle, GUILayout.Width(90f)))
                    pb.tier = pb.tier == "major" ? "arterial" : (pb.tier == "arterial" ? "minor" : "major");
                if (GUILayout.Button($"旋转 {pb.angleDeg}°", _btnStyle, GUILayout.Width(74f)))
                    pb.angleDeg = (pb.angleDeg + 15) % 90;
                if (GUILayout.Button("清空自修", _btnDangerStyle, GUILayout.Width(74f)))
                {
                    Sim.ClearPlayerRoads(); pb.hasLineStart = false; MapRenderer.MarkDirty();
                    ShowToast("已清空玩家自修道路");
                }
                GUILayout.EndHorizontal();
                GUILayout.EndArea();
            }
            else if (_activeOverlayBar == "disasterBar")
            {
                float w = 520f;
                Rect r = new Rect((Screen.width - w) * 0.5f, barY, w, barH);
                _uiRects.Add(r);
                DrawBoxFrame(r, _texBgDark, new Color(0.94f, 0.27f, 0.27f, 0.72f));
                var dm = MapRenderer.disasterMode;
                GUILayout.BeginArea(new Rect(r.x + 8f, r.y + 5f, r.width - 16f, r.height - 10f));
                GUILayout.BeginHorizontal();
                void DTool(string id, string txt)
                {
                    if (GUILayout.Button(txt, dm.tool == id ? _btnDangerStyle : _btnStyle))
                    {
                        dm.tool = id; dm.hasP1 = false; dm.hasP2 = false; MapRenderer.MarkDirty();
                    }
                }
                DTool("demolish", "框选拆除");
                DTool("war", "战乱废墟");
                DTool("nuke", "战术核打击");
                GUI.enabled = dm.tool == "demolish" && dm.hasP1 && dm.hasP2;
                if (GUILayout.Button("✓ 确认拆除", _btnConfirmStyle))
                {
                    var res = Sim.recon.DemolishRect(Sim, dm.p1.x, dm.p1.y, dm.p2.x, dm.p2.y);
                    dm.hasP1 = false; dm.hasP2 = false;
                    MapRenderer.MarkDirty();
                    ShowToast($"已拆除 {res.removedSegs} 段路（{res.stubCount} 个接驳断头）：冷却 3 波蓝图后自动缝合重建！");
                }
                GUI.enabled = true;
                if (GUILayout.Button("重选", _btnStyle, GUILayout.Width(54f)))
                {
                    dm.hasP1 = false; dm.hasP2 = false; MapRenderer.MarkDirty();
                }
                GUILayout.EndHorizontal();
                GUILayout.EndArea();
            }
            else if (_activeOverlayBar == "pathBar")
            {
                float w = 590f;
                Rect r = new Rect((Screen.width - w) * 0.5f, barY, w, barH);
                _uiRects.Add(r);
                DrawBoxFrame(r, _texBgDark, new Color(0.06f, 0.72f, 0.50f, 0.65f));
                var pt = MapRenderer.pathTest;
                GUILayout.BeginArea(new Rect(r.x + 10f, r.y + 5f, r.width - 20f, r.height - 10f));
                GUILayout.BeginHorizontal();
                GUILayout.Label(_pathHint, _labelStyle);
                GUI.enabled = pt.hasStart && pt.hasEnd;
                if (GUILayout.Button("✓ 确定寻路", _btnConfirmStyle, GUILayout.Width(86f)))
                {
                    var res = Sim.FindPath(pt.start, pt.end);
                    pt.result = res;
                    if (res.found)
                    {
                        string km = res.totalDist >= 1000f ? $"{res.totalDist / 1000f:F2}km" : $"{Mathf.RoundToInt(res.totalDist)}m";
                        var parts = new List<string>();
                        foreach (var kv in res.tierDist)
                        {
                            if (kv.Value <= 1f) continue;
                            string tn = kv.Key == "highway" ? "高速" : kv.Key == "ramp" ? "匝道" : kv.Key == "trade" ? "商道" : kv.Key == "major" ? "主干" : kv.Key == "arterial" ? "次干" : "支路";
                            parts.Add(tn + (kv.Value >= 1000f ? $"{kv.Value / 1000f:F1}km" : $"{Mathf.RoundToInt(kv.Value)}m"));
                        }
                        _pathHint = $"寻路连通！总长 {km}（{string.Join(" + ", parts)}）";
                        ShowToast($"通路验证成功：{km} · 跨 {parts.Count} 类道路");
                    }
                    else
                    {
                        _pathHint = $"无法连通：{res.reason ?? "两点未接入同一路网"}";
                        ShowToast(res.reason ?? "未找到连通路径");
                    }
                    MapRenderer.MarkDirty();
                }
                GUI.enabled = true;
                if (GUILayout.Button("重选", _btnStyle, GUILayout.Width(54f)))
                {
                    ResetPathSelection(); MapRenderer.MarkDirty();
                }
                GUILayout.EndHorizontal();
                GUILayout.EndArea();
            }
            else if (_activeOverlayBar == "hwLabBar")
            {
                float w = 540f;
                Rect r = new Rect((Screen.width - w) * 0.5f, barY, w, barH);
                _uiRects.Add(r);
                DrawBoxFrame(r, _texBgDark, new Color(0.96f, 0.62f, 0.04f, 0.72f));
                GUILayout.BeginArea(new Rect(r.x + 8f, r.y + 5f, r.width - 16f, r.height - 10f));
                GUILayout.BeginHorizontal();
                if (GUILayout.Button("+ 规划1条蓝图", _btnStyle))
                {
                    bool ok = HwLab.StepPlanOne(); MapRenderer.MarkDirty();
                    ShowToast(ok ? "已规划 1 条新高速蓝图（青蓝虚线），点【落地施工】锁定" : "当前拓扑全部高速走廊已规划完毕");
                }
                if (GUILayout.Button("✓ 落地施工", _btnConfirmStyle))
                {
                    bool ok = HwLab.CommitBlueprints(); MapRenderer.MarkDirty();
                    ShowToast(ok ? "高速蓝图已落地施工并永久锁定" : "当前无待落地蓝图，请先点【规划1条蓝图】");
                }
                if (GUILayout.Button("一键全网", _btnStyle))
                {
                    HwLab.RunFullHighwayNetwork(); MapRenderer.MarkDirty();
                    ShowToast("已一键推演完整高速连通网");
                }
                if (GUILayout.Button("代价热力", HwLab.showCostHeatmap ? _btnActiveStyle : _btnStyle))
                {
                    HwLab.showCostHeatmap = !HwLab.showCostHeatmap; MapRenderer.MarkDirty();
                    ShowToast(HwLab.showCostHeatmap ? "已开启 2D 拆迁代价场热力透视（红=古城禁穿 / 橙=高密拆迁 / 绿=共线复用）" : "已关闭代价热力图");
                }
                if (GUILayout.Button("清空高速", _btnStyle))
                {
                    HwLab.ClearHighways(); MapRenderer.MarkDirty();
                    ShowToast("已清空高速网，可点【规划1条蓝图】单步观察");
                }
                GUILayout.EndHorizontal();
                GUILayout.EndArea();
            }
        }

        void DrawBottomDock()
        {
            float dockW = Mathf.Min(Screen.width - 20f, 1340f);
            float dockH = 104f;
            Rect r = new Rect((Screen.width - dockW) * 0.5f, Screen.height - dockH - 8f, dockW, dockH);
            _uiRects.Add(r);
            DrawBoxFrame(r, _texBgDark, new Color(0.58f, 0.64f, 0.72f, 0.35f));

            GUILayout.BeginArea(new Rect(r.x + 8f, r.y + 6f, r.width - 16f, r.height - 12f));

            // Row 1: 预设与交互工具（窄屏支持横向滚动）
            _dockRow1Scroll = GUILayout.BeginScrollView(_dockRow1Scroll, false, false, GUIStyle.none, GUIStyle.none, GUILayout.Height(30f));
            GUILayout.BeginHorizontal();
            void PresetBtn(string key, string txt)
            {
                if (GUILayout.Button(txt, _currentPreset == key ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
                    ApplyPreset(key);
            }
            PresetBtn("era_evolution", "中世纪→现代演进");
            PresetBtn("medieval", "纯中世纪古城");
            PresetBtn("modern", "现代多中心路网");
            PresetBtn("harbor_city", "海港城市");
            if (_currentPreset == "era_evolution")
            {
                bool etOpen = _activeOverlayBar == "eraTerrainBar";
                if (GUILayout.Button("演进地形", etOpen ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
                    SetActiveOverlayBar(etOpen ? null : "eraTerrainBar");
            }
            if (GUILayout.Button("选开局点", _pickStartActive ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
            {
                bool next = !_pickStartActive;
                SetActiveOverlayBar(next ? "pickStartBar" : null);
                _pickStartActive = next;
                if (next) ShowToast("请在地图上点击任意绿色可建平地作为主城开局点");
            }
            if (GUILayout.Button("刷新随机城市", _btnStyle, GUILayout.Height(26f))) DoRandomizeCity();
            if (GUILayout.Button("刷新绿化", _btnStyle, GUILayout.Height(26f)))
            {
                Field.terrain.urbanGreenEnabled = true;
                Field.terrain.urbanGreenSeedOffset++;
                ApplyPreset(_currentPreset);
                int cnt = Field.terrain.features.FindAll(f => f.urbanGreen).Count;
                ShowToast($"已随机刷新 {cnt} 处城市沼泽/小湖/小山（随城市包围自动升级为公园！）");
            }
            bool greenOn = Field.terrain.urbanGreenEnabled;
            if (GUILayout.Button(greenOn ? "绿化:开" : "绿化:关", greenOn ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
            {
                Field.terrain.urbanGreenEnabled = !Field.terrain.urbanGreenEnabled;
                ApplyPreset(_currentPreset);
                ShowToast(Field.terrain.urbanGreenEnabled ? "已开启城市绿化微地形与公园演进" : "已关闭城市绿化微地形（纯原版地形）");
            }
            if (GUILayout.Button("玩家修路", MapRenderer.playerBuild.active ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
            {
                if (HwLab.active) ShowToast("请先切回主城演进模式再使用玩家修路");
                else
                {
                    bool next = !MapRenderer.playerBuild.active;
                    SetActiveOverlayBar(next ? "playerBuildBar" : null);
                    MapRenderer.playerBuild.active = next;
                    MapRenderer.playerBuild.hasLineStart = false;
                    if (next) { _paused = true; ShowToast("已暂停并开启【玩家修路】：可拉线或一键放置井/田/十字/环岛！"); }
                }
            }
            if (GUILayout.Button("拆除/灾损", MapRenderer.disasterMode.active ? _btnDangerStyle : _btnStyle, GUILayout.Height(26f)))
            {
                if (HwLab.active) ShowToast("请先切回主城演进模式再使用拆除/灾损工具");
                else
                {
                    bool next = !MapRenderer.disasterMode.active;
                    SetActiveOverlayBar(next ? "disasterBar" : null);
                    MapRenderer.disasterMode.active = next;
                    MapRenderer.disasterMode.hasP1 = false;
                    MapRenderer.disasterMode.hasP2 = false;
                    if (next) { _paused = true; ShowToast("已暂停并开启【拆除/灾损】：框选拆除、战乱废墟与战术核打击（均3波重建）"); }
                }
            }
            if (GUILayout.Button("划禁建区", MapRenderer.zoneEditMode ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
            {
                bool next = !MapRenderer.zoneEditMode;
                if (next) SetActiveOverlayBar(null);
                MapRenderer.zoneEditMode = next;
                if (next) { _paused = true; ShowToast("点绘禁建区顶点：重叠的蓝色规划蓝图将实时取消并绕开"); }
            }
            if (GUILayout.Button("清空禁建", _btnStyle, GUILayout.Height(26f)))
            {
                PlayerPlan.Clear();
                MapRenderer.zoneEditMode = false;
                Sim.OnPlayerPlanChanged();
                MapRenderer.MarkDirty();
                ShowToast("已清空禁建区");
            }
            if (GUILayout.Button(MapRenderer.pathTest.active ? "× 关闭寻路" : "测试寻路通路", MapRenderer.pathTest.active ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
            {
                bool next = !MapRenderer.pathTest.active;
                SetActiveOverlayBar(next ? "pathBar" : null);
                MapRenderer.pathTest.active = next;
                ResetPathSelection();
                if (next) { _paused = true; ShowToast("寻路测试已开启：先点起点，再点终点，再点【确定寻路】"); }
                MapRenderer.MarkDirty();
            }
            PresetBtn("highway_lab", "高速路实验室");
            GUILayout.EndHorizontal();
            GUILayout.EndScrollView();

            // Row 2: 播放 / 重演 / 步进 / 变速 / 蓝图
            GUILayout.BeginHorizontal(GUILayout.Height(30f));
            GUILayout.FlexibleSpace();
            string pauseTxt = _paused ? (Sim.totalMonths <= 1 ? "▶ 开始生长" : "▶ 继续") : "⏸ 暂停";
            if (GUILayout.Button(pauseTxt, _paused ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
                TogglePause();
            if (GUILayout.Button("↺ 重演", _btnStyle, GUILayout.Height(26f)))
            {
                if (HwLab.active)
                {
                    HwLab.InitScenario(Field.seed);
                    HwLab.RunFullHighwayNetwork();
                    MapRenderer.MarkDirty();
                    ShowToast("已重置高速路实验室场景");
                }
                else
                {
                    RoadLabPresets.Get(_currentPreset).setup(Field);
                    Sim.ResetTime();
                    _paused = false;
                    MapRenderer.MarkDirty();
                }
            }
            if (GUILayout.Button("+1月", _btnStyle, GUILayout.Height(26f))) { Sim.StepMonth(); MapRenderer.MarkDirty(); }
            if (GUILayout.Button("+1年", _btnStyle, GUILayout.Height(26f))) { Sim.StepMonths(12); MapRenderer.MarkDirty(); }
            int[] speeds = { 1, 5, 10, 20, 30, 50 };
            for (int i = 0; i < speeds.Length; i++)
            {
                int sp = speeds[i];
                if (GUILayout.Button($"×{sp}", _speed == sp ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
                    _speed = sp;
            }
            if (GUILayout.Button("规划蓝图", MapRenderer.showBlueprint ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
            {
                MapRenderer.showBlueprint = !MapRenderer.showBlueprint;
                MapRenderer.MarkDirty();
            }
            GUILayout.FlexibleSpace();
            GUILayout.EndHorizontal();

            // Row 3: 道路层级过滤与辅助视图开关
            GUILayout.BeginHorizontal(GUILayout.Height(30f));
            GUILayout.FlexibleSpace();
            if (GUILayout.Button("高速+主干", MapRenderer.viewStage == 1 ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f))) { MapRenderer.viewStage = 1; MapRenderer.MarkDirty(); }
            if (GUILayout.Button("+次干", MapRenderer.viewStage == 2 ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f))) { MapRenderer.viewStage = 2; MapRenderer.MarkDirty(); }
            if (GUILayout.Button("全三级路网", MapRenderer.viewStage == 3 ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f))) { MapRenderer.viewStage = 3; MapRenderer.MarkDirty(); }
            if (GUILayout.Button("边缘包络", MapRenderer.showEnvelope ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f))) { MapRenderer.showEnvelope = !MapRenderer.showEnvelope; MapRenderer.MarkDirty(); }
            if (GUILayout.Button("区域视图", MapRenderer.showZoneView ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
            {
                MapRenderer.showZoneView = !MapRenderer.showZoneView;
                MapRenderer.MarkDirty();
                ShowToast(MapRenderer.showZoneView ? "已开启【区域视图】（蓝=主城区 / 金=一级中心 / 青=二级郊区及归属线）" : "已关闭【区域视图】");
            }
            if (GUILayout.Button("张量十字", MapRenderer.showCrossField ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f))) { MapRenderer.showCrossField = !MapRenderer.showCrossField; MapRenderer.MarkDirty(); }
            if (GUILayout.Button("时序节点", _timelineOpen ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f))) { _timelineOpen = !_timelineOpen; }
            if (GUILayout.Button("高速透视", MapRenderer.highwayFocusMode ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f)))
            {
                MapRenderer.highwayFocusMode = !MapRenderer.highwayFocusMode;
                MapRenderer.MarkDirty();
                ShowToast(MapRenderer.highwayFocusMode ? "已开启【高速专项透视】：聚焦高速线形、JCT立交与IC上下口" : "已恢复全路网视图");
            }
            if (GUILayout.Button("场源手柄", MapRenderer.showHandles ? _btnActiveStyle : _btnStyle, GUILayout.Height(26f))) { MapRenderer.showHandles = !MapRenderer.showHandles; MapRenderer.MarkDirty(); }
            if (GUILayout.Button("隐藏界面", _btnStyle, GUILayout.Height(26f))) { HudVisible = false; }
            GUILayout.FlexibleSpace();
            GUILayout.EndHorizontal();

            GUILayout.EndArea();
        }

        void DrawToast()
        {
            if (string.IsNullOrEmpty(_toastMsg) || Time.unscaledTime > _toastUntil) return;
            Vector2 sz = _toastStyle.CalcSize(new GUIContent(_toastMsg));
            float w = Mathf.Min(Screen.width - 40f, sz.x + 32f);
            Rect r = new Rect((Screen.width - w) * 0.5f, 92f, w, 30f);
            DrawBoxFrame(r, _texBgDark, new Color(0.22f, 0.74f, 0.97f, 0.65f));
            GUI.Label(r, _toastMsg, _toastStyle);
        }
    }
}
