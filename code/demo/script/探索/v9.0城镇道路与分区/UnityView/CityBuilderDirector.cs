using UnityEngine;
using UnityEngine.SceneManagement;
using CityBuilder.Core;
using CityBuilder.UI;

namespace CityBuilder.UnityView
{
    /// <summary>
    /// 城镇 Demo 总装：地形 / 道路 / 分区 / 建筑 / 树木 / 100 居民 / HUD / 交互。
    /// 逻辑全部在 CityBuilder.Core，本类只负责输入、机位与表现层同步。
    /// </summary>
    public sealed class CityBuilderDirector : MonoBehaviour
    {
        public Material treeMaterial;

        public CitySimulation Sim { get; private set; }
        public Camera Cam { get; private set; }
        public ShowcaseOrbitCamera Orbit { get; private set; }
        public CityHudView Hud { get; private set; }
        public CityBuilderPage Page { get; private set; }
        public CityTool Tool { get; private set; } = CityTool.RoadDirt;
        /// <summary>新建分区默认使用的道路风格（分区已选中时改的是该分区自己的风格）。</summary>
        public TownRoadStyle Style { get; private set; } = TownRoadStyle.Manhattan;
        public bool ManualMode { get; set; }

        CityRoadView _roadView;
        CityZoneView _zoneView;
        CityBuildingView _buildingView;
        CityTreeView _treeView;
        CityVillagerView _villagerView;

        bool _booted;

        // 鼠标拖拽状态
        bool _lmbDown;
        bool _lmbMoved;
        Vector2 _lmbStart;
        Vector2 _lmbStartGround;
        bool _roadPreview;
        ZonePolygon _dragZone;
        int _dragVertex = -1;
        bool _insertPending;
        int _insertEdge = -1;
        Vector2 _insertPoint;
        bool _suppressClick;

        public ZonePolygon ActiveZone
        {
            get
            {
                if (Sim == null) return null;
                if (Sim.Zones.Draft != null) return Sim.Zones.Draft;
                if (Sim.Zones.SelectedId > 0) return Sim.Zones.Zone(Sim.Zones.SelectedId);
                return null;
            }
        }

        void Start()
        {
            Boot();
        }

        public void Boot()
        {
            if (_booted) return;
            _booted = true;

            Sim = new CitySimulation();
            Sim.Init(20261127, new Vector2(-14f, 8f));

            BuildCameraAndLight();
            CityTerrainView.Create(transform);
            _roadView = CityRoadView.Create(transform, Sim.Roads);
            _zoneView = CityZoneView.Create(transform, Sim.Zones);
            _buildingView = CityBuildingView.Create(transform, Sim);
            _treeView = CityTreeView.Create(transform, Sim, treeMaterial);
            _villagerView = CityVillagerView.Create(transform, Sim);

            Hud = CityHudView.Create();
            Hud.transform.SetParent(transform, false);

            Page = gameObject.AddComponent<CityBuilderPage>();
            Page.Bind(this);

            FrameTown();
            Notify("左键拖动铺一级土路；吸附路面中段可自动拆分路口", false);
        }

        void BuildCameraAndLight()
        {
            var camGo = new GameObject("MainCamera");
            camGo.transform.SetParent(transform, false);
            camGo.tag = "MainCamera";
            Cam = camGo.AddComponent<Camera>();
            Cam.clearFlags = CameraClearFlags.SolidColor;
            Cam.backgroundColor = new Color(0.56f, 0.71f, 0.86f);
            Cam.fieldOfView = 45f;
            Cam.nearClipPlane = 0.5f;
            Cam.farClipPlane = 3000f;
            Cam.cullingMask = ~(1 << CityHudView.HudLayer);
            camGo.AddComponent<AudioListener>();

            Orbit = camGo.AddComponent<ShowcaseOrbitCamera>();
            Orbit.minDistance = 30f;
            Orbit.maxDistance = 900f;
            Orbit.minPitch = 8f;
            Orbit.maxPitch = 86f;

            var lightGo = new GameObject("Sun");
            lightGo.transform.SetParent(transform, false);
            var light = lightGo.AddComponent<Light>();
            light.type = LightType.Directional;
            light.intensity = 1.18f;
            light.color = new Color(1f, 0.96f, 0.88f);
            light.shadows = LightShadows.Soft;
            light.shadowStrength = 0.55f;
            lightGo.transform.rotation = Quaternion.Euler(46f, -38f, 0f);

            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.47f, 0.51f, 0.56f);
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Exponential;
            RenderSettings.fogDensity = 0.0009f;
            RenderSettings.fogColor = new Color(0.68f, 0.78f, 0.88f);
        }

        // ------------------------------------------------------------------
        // 机位
        // ------------------------------------------------------------------
        public void FrameTown()
        {
            Orbit.Frame(new Vector3(-72f, 4f, 42f), 300f, 16f, 38f);
        }

        public void FrameOverview()
        {
            Orbit.Frame(new Vector3(0f, 0f, 0f), 720f, 0f, 60f);
        }

        public void FrameAt(Vector3 target, float dist, float yaw, float pitch)
        {
            Orbit.Frame(target, dist, yaw, pitch);
        }

        // ------------------------------------------------------------------
        // 帧循环
        // ------------------------------------------------------------------
        void Update()
        {
            if (!_booted) return;
            if (ManualMode) return;

            HandleKeyboard();
            if (Page != null)
            {
                Orbit.uiBlockRect = Page.PanelRect;
                Page.Visible = true;
            }
            HandleMouse();
            Sim.Tick(Time.deltaTime);
            SyncViews();
            UpdateHud();
        }

        /// <summary>录制脚本使用：手动推进一帧（不读输入）。</summary>
        public void ManualStep(float dt)
        {
            if (!_booted) return;
            if (Page != null) Page.Visible = false;
            Sim.Tick(dt);
            SyncViews();
            UpdateHud();
            if (Hud != null)
            {
                Hud.TickNotice(dt);
                Hud.FitText();
            }
        }

        void SyncViews()
        {
            _roadView.RebuildIfDirty();
            _zoneView.RebuildIfDirty();
            _buildingView.Sync();
            _treeView.Sync();
            _villagerView.Sync();
        }

        void UpdateHud()
        {
            if (Hud == null) return;
            string zoneInfo = "";
            var z = ActiveZone;
            if (z != null)
            {
                zoneInfo = string.Format("{0} · {1} 顶点 · {2}{3}",
                    z.Kind == ZoneKind.Residential ? "住宅区" : "树木采集区",
                    z.Pts.Count,
                    CityConfig.StyleName(z.Style),
                    z.IsDraft ? " · 草稿未确认" : (z.HasPendingEdit ? " · 待确认修改" : " · 已生效"));
            }
            string toolName = ToolName(Tool);
            string speed = Sim.Paused ? "0×" : Sim.Speed.ToString("0") + "×";
            Hud.Refresh(Sim, toolName, speed, zoneInfo, Sim.Paused);
        }

        public static string ToolName(CityTool tool)
        {
            switch (tool)
            {
                case CityTool.RoadDirt: return "一级土路 3.5m";
                case CityTool.RoadUpgrade: return "升石路 7.0m";
                case CityTool.ZoneResidential: return "住宅区";
                case CityTool.ZoneTree: return "树木采集区";
                default: return "无";
            }
        }

        // ------------------------------------------------------------------
        // 键盘
        // ------------------------------------------------------------------
        void HandleKeyboard()
        {
            if (Input.GetKeyDown(KeyCode.Escape)) { SceneManager.LoadScene("MainMenu"); return; }
            if (Input.GetKeyDown(KeyCode.Space)) TogglePause();
            if (Input.GetKeyDown(KeyCode.Return) || Input.GetKeyDown(KeyCode.KeypadEnter)) ConfirmZone();
            if (Input.GetKeyDown(KeyCode.Alpha1)) SetStyle(TownRoadStyle.Manhattan);
            if (Input.GetKeyDown(KeyCode.Alpha2)) SetStyle(TownRoadStyle.European);
            if (Input.GetKeyDown(KeyCode.Alpha3)) SetStyle(TownRoadStyle.Suburban);
            if (Input.GetKeyDown(KeyCode.Alpha4)) SetStyle(TownRoadStyle.Parisian);
            if (Input.GetKeyDown(KeyCode.Alpha5)) SetStyle(TownRoadStyle.Courtyard);
        }

        // ------------------------------------------------------------------
        // 鼠标
        // ------------------------------------------------------------------
        void HandleMouse()
        {
            Vector2 mouse = new Vector2(Input.mousePosition.x, Input.mousePosition.y);
            bool overUi = Page != null && Page.IsOverUI(mouse);

            if (Input.GetMouseButtonDown(0) && !overUi)
            {
                OnLeftDown(mouse);
            }
            if (_lmbDown && Input.GetMouseButton(0))
            {
                OnLeftDrag(mouse);
            }
            if (Input.GetMouseButtonUp(0) && _lmbDown)
            {
                OnLeftUp(mouse);
            }
            if (Input.GetMouseButtonDown(1) && !overUi && !_lmbDown)
            {
                OnRightClick(mouse);
            }

            if (!_lmbDown && !overUi)
            {
                _roadView.ShowPreview(false, Vector2.zero, Vector2.zero, false, false, Vector2.zero);
            }
        }

        void OnLeftDown(Vector2 mouse)
        {
            if (!CityTerrainView.ScreenToGround(Cam, mouse, out Vector2 ground)) return;
            _lmbDown = true;
            _lmbMoved = false;
            _lmbStart = mouse;
            _lmbStartGround = ground;
            _suppressClick = false;
            _dragZone = null;
            _dragVertex = -1;
            _insertPending = false;
            _roadPreview = false;

            if (Tool == CityTool.RoadDirt)
            {
                _roadPreview = true;
            }
            else if (Tool == CityTool.RoadUpgrade)
            {
                DoUpgrade(ground);
                _suppressClick = true;
            }
            else if (Tool == CityTool.ZoneResidential || Tool == CityTool.ZoneTree)
            {
                ZoneKind kind = Tool == CityTool.ZoneResidential ? ZoneKind.Residential : ZoneKind.Tree;
                var active = ActiveZone;
                if (active == null)
                {
                    int hit = Sim.Zones.ZoneAt(ground, kind);
                    if (hit >= 0)
                    {
                        Sim.Zones.BeginEdit(hit);
                        Notify("已选中区域，可拖动节点二次编辑（确认/撤回后生效）", false);
                        _suppressClick = true;
                        return;
                    }
                    var draft = Sim.Zones.BeginDraft(kind);
                    Sim.Zones.SetStyle(draft, Style);
                    Sim.Zones.SelectedId = -2;
                    _dragZone = draft;
                    Notify("三点起草：继续点击加点，拖拽边可插点塑形", false);
                    return;
                }

                if (active.Kind != kind)
                {
                    Notify("当前草稿是另一类区域，请先取消草稿", true);
                    _suppressClick = true;
                    return;
                }

                _dragZone = active;
                int v = Sim.Zones.VertexNear(active, ground, 6f);
                if (v >= 0)
                {
                    _dragVertex = v;
                    Sim.Zones.BeginDrag(active);
                    return;
                }
                int e = Sim.Zones.EdgeNear(active, ground, 3.5f, out Vector2 proj);
                if (e >= 0 && active.Pts.Count >= 3)
                {
                    _insertPending = true;
                    _insertEdge = e;
                    _insertPoint = proj;
                    Sim.Zones.BeginDrag(active);
                }
            }
        }

        void OnLeftDrag(Vector2 mouse)
        {
            if (!_lmbMoved && Vector2.Distance(mouse, _lmbStart) > 4f) _lmbMoved = true;

            if (_roadPreview && _lmbMoved)
            {
                if (!CityTerrainView.ScreenToGround(Cam, mouse, out Vector2 ground)) return;
                Sim.Roads.TryAddRoad(_lmbStartGround, ground, RoadKind.DirtL1, -1, true,
                    out RoadOpResult res, false);
                _roadView.ShowPreview(true, _lmbStartGround, ground, res.Ok, res.Cross, res.CrossPoint);
            }
            else if (_dragZone != null && _lmbMoved)
            {
                if (!CityTerrainView.ScreenToGround(Cam, mouse, out Vector2 ground)) return;
                if (_insertPending)
                {
                    _insertPending = false;
                    if (Sim.Zones.TryInsertVertex(_dragZone, _insertEdge, _insertPoint, out int idx))
                    {
                        _dragVertex = idx;
                    }
                    else
                    {
                        _dragZone = null;
                        Notify("插点非法（自相交或同类重叠）", true);
                        return;
                    }
                }
                if (_dragVertex >= 0)
                {
                    bool ok = Sim.Zones.SetVertexLive(_dragZone, _dragVertex, ground);
                    if (!ok) Notify("非法：" + _dragZone.InvalidReason, true);
                }
            }
        }

        void OnLeftUp(Vector2 mouse)
        {
            _lmbDown = false;

            if (_roadPreview)
            {
                _roadPreview = false;
                _roadView.ShowPreview(false, Vector2.zero, Vector2.zero, false, false, Vector2.zero);
                if (!_lmbMoved)
                {
                    _suppressClick = true;
                    return;
                }
                if (CityTerrainView.ScreenToGround(Cam, mouse, out Vector2 ground))
                {
                    bool ok = Sim.Roads.TryAddRoad(_lmbStartGround, ground, RoadKind.DirtL1, -1, true,
                        out RoadOpResult res, true);
                    if (ok)
                    {
                        Sim.NavDirty = true;
                        Notify("道路已铺设（3.5m 土路）", false);
                    }
                    else
                    {
                        Notify(res.Cross ? "禁止横穿已有道路：请吸附到路面中段打点建路口" : "建路失败：" + res.Reason, true);
                    }
                }
            }
            else if (_dragZone != null)
            {
                if (_dragVertex >= 0 || _lmbMoved)
                {
                    bool wasInvalid = _dragZone.Invalid;
                    Sim.Zones.EndDrag(_dragZone);
                    if (wasInvalid) Notify("拖拽非法（自相交/同类重叠），已自动回弹", true);
                }
                else if (_dragZone.IsDraft && !_suppressClick)
                {
                    if (Sim.Zones.AddDraftPoint(_lmbStartGround, out string reason))
                    {
                        if (_dragZone.Pts.Count == 3)
                            Notify("草稿已成型：可拖拽边插点，选好风格后点「确认生效」", false);
                    }
                    else
                    {
                        Notify("加点失败：" + reason, true);
                    }
                }
            }
            _dragZone = null;
            _dragVertex = -1;
            _insertPending = false;
            _suppressClick = false;
        }

        void OnRightClick(Vector2 mouse)
        {
            if (!CityTerrainView.ScreenToGround(Cam, mouse, out Vector2 ground)) return;
            var z = ActiveZone;
            if (z == null) return;
            int v = Sim.Zones.VertexNear(z, ground, 6f);
            if (v >= 0)
            {
                if (Sim.Zones.RemoveVertex(z, v, out string reason)) Notify("已删除顶点", false);
                else Notify("删除失败：" + reason, true);
            }
            else if (z.IsDraft)
            {
                if (Sim.Zones.PopDraftPoint()) Notify("已删除草稿最后一个点", false);
            }
        }

        // ------------------------------------------------------------------
        // 工具 / 分区操作
        // ------------------------------------------------------------------
        public void SetTool(CityTool tool)
        {
            Tool = tool;
            if (tool != CityTool.ZoneResidential && tool != CityTool.ZoneTree)
            {
                if (Sim.Zones.Draft != null) Sim.Zones.CancelDraft();
                Sim.Zones.SelectedId = -1;
            }
            Notify("切换到：" + ToolName(tool), false);
        }

        public void SetStyle(TownRoadStyle style)
        {
            Style = style;
            var z = ActiveZone;
            if (z != null)
            {
                Sim.Zones.SetStyle(z, style);
                Notify("道路风格：" + CityConfig.StyleName(style), false);
            }
            else
            {
                Notify("已选风格：" + CityConfig.StyleName(style) + "（新建分区时生效）", false);
            }
        }

        public void SetSpeed(float speed)
        {
            Sim.Speed = Mathf.Max(0f, speed);
            Sim.Paused = Sim.Speed <= 0f;
        }

        /// <summary>
        /// 「测试无人口限制」按钮（UI 与录制脚本共用同一入口）：
        /// 取消 50 栋总上限、分区配额与人口门槛，每块住宅区按自身风格把二级路网和沿街房屋建满；
        /// 同时把左上角 HUD 收成紧凑条，避免遮挡街区。
        /// </summary>
        public void SetNoPopulationLimit(bool on)
        {
            Sim.SetNoPopulationLimit(on);
            if (Hud != null) Hud.SetCompact(on);
            if (on && Sim.Paused) SetSpeed(1f);
            Notify(on ? "测试无人口限制：已开启 —— 取消人口/配额上限，各区按风格建满"
                      : "测试无人口限制：已关闭，恢复按人口需求生长", false);
        }

        public void ToggleNoPopulationLimit() => SetNoPopulationLimit(!Sim.NoPopLimit);

        public void TogglePause()
        {
            Sim.Paused = !Sim.Paused;
        }

        public void ConfirmZone()
        {
            var z = ActiveZone;
            if (z == null) { Notify("没有待确认的区域", true); return; }
            if (z.IsDraft)
            {
                if (Sim.Zones.ConfirmDraft())
                {
                    Notify("区域已确认生效，居民开始按需修路建房", false);
                }
                else
                {
                    Notify("确认失败：" + (z.InvalidReason ?? "多边形非法"), true);
                }
                return;
            }
            Sim.Zones.ConfirmEdit(z);
            Notify("修改已确认（不拆迁已建道路与房屋）", false);
        }

        public void RevertZone()
        {
            var z = ActiveZone;
            if (z == null) return;
            if (z.IsDraft)
            {
                Sim.Zones.CancelDraft();
                Notify("草稿已取消", false);
                return;
            }
            Sim.Zones.RevertEdit(z);
            Notify("已撤回本次修改", false);
        }

        public void CycleZone()
        {
            int id = Sim.Zones.CycleSelected();
            if (id > 0) Notify("轮选区域 #" + id, false);
        }

        void DoUpgrade(Vector2 ground)
        {
            int segId = Sim.UpgradeAt(ground, out RoadSegment seg, out int demolished);
            if (segId < 0)
            {
                Notify("该位置没有可升级的土路", true);
                return;
            }
            _roadView.Rebuild();
            _buildingView.Sync();
            Notify(demolished > 0
                ? string.Format("土路已升级为 7.0m 石路，自动拆除 {0} 栋侵占房屋", demolished)
                : "土路已升级为 7.0m 石路", false);
        }

        public void Notify(string msg, bool error)
        {
            if (Hud != null) Hud.SetNotice(msg, error, 3.5f);
        }

        public int HousesBuilt => Sim != null ? Sim.Economy.HousesBuilt : 0;

        public string DebugStatus()
        {
            return string.Format(
                "t={0:F1} pop={1}/{2} houses={3} planned={4} wood={5} roads={6} agents={7} builders={8} choppers={9} trees={10} navY={11:P1} navR={12:P1}",
                Sim.SimTime, Sim.Economy.Housed, CityConfig.TotalPopulation, Sim.Economy.HousesBuilt,
                Sim.Growth.QueuedHouses, Sim.Economy.Wood, Sim.Roads.SegmentCount, Sim.Agents.Count,
                Sim.ActiveBuilders, Sim.ActiveChoppers, Sim.Economy.TreesCut, Sim.Nav.YellowRatio, Sim.Nav.RedRatio);
        }

        // ------------------------------------------------------------------
        // 录制脚本专用接口（直接驱动逻辑，不经鼠标）
        // ------------------------------------------------------------------
        public bool ScriptRoad(Vector2 a, Vector2 b)
        {
            bool ok = Sim.Roads.TryAddRoad(a, b, RoadKind.DirtL1, -1, true, out RoadOpResult res, true);
            if (ok)
            {
                Sim.NavDirty = true;
            }
            else Notify(res.Reason, true);
            return ok;
        }

        public bool ScriptUpgrade(Vector2 p)
        {
            return ScriptUpgradeEx(p, out _) >= 0;
        }

        /// <summary>升级为石路并返回被拆迁的房屋数（录制演示用）。</summary>
        public int ScriptUpgradeEx(Vector2 p, out int demolished)
        {
            int id = Sim.UpgradeAt(p, out RoadSegment seg, out demolished);
            if (id < 0) return -1;
            _roadView.Rebuild();
            _buildingView.Sync();
            return id;
        }

        /// <summary>拖动指定区域的顶点（录制演示：非法时自动回弹）。</summary>
        public bool ScriptDragVertex(int zoneId, int idx, Vector2 to, out string reason)
        {
            reason = null;
            var z = Sim.Zones.Zone(zoneId);
            if (z == null) { reason = "区域不存在"; return false; }
            Sim.Zones.BeginDrag(z);
            bool ok = Sim.Zones.SetVertexLive(z, idx, to);
            reason = z.InvalidReason;
            Sim.Zones.EndDrag(z);
            _zoneView.Rebuild();
            return ok;
        }

        ZonePolygon _scriptDragZone;

        /// <summary>开始脚本拖拽（保持非法红色状态可见，便于录制）。</summary>
        public void ScriptDragBegin(int zoneId)
        {
            _scriptDragZone = Sim.Zones.Zone(zoneId);
            if (_scriptDragZone != null) Sim.Zones.BeginDrag(_scriptDragZone);
        }

        public bool ScriptDragTo(int idx, Vector2 to, out string reason)
        {
            reason = null;
            if (_scriptDragZone == null) { reason = "没有拖拽中的区域"; return false; }
            bool ok = Sim.Zones.SetVertexLive(_scriptDragZone, idx, to);
            reason = _scriptDragZone.InvalidReason;
            _zoneView.Rebuild();
            return ok;
        }

        /// <summary>结束脚本拖拽：非法则回弹到快照。</summary>
        public bool ScriptDragEnd()
        {
            if (_scriptDragZone == null) return true;
            Sim.Zones.EndDrag(_scriptDragZone);
            bool valid = !_scriptDragZone.Invalid;
            _scriptDragZone = null;
            _zoneView.Rebuild();
            return valid;
        }

        /// <summary>建路预览（不提交），非法时显示红线段 + 交点红点。</summary>
        public RoadOpResult ScriptPreviewRoad(Vector2 a, Vector2 b)
        {
            Sim.Roads.TryAddRoad(a, b, RoadKind.DirtL1, -1, true, out RoadOpResult res, false);
            _roadView.ShowPreview(true, a, b, res.Ok, res.Cross, res.CrossPoint);
            return res;
        }

        public void ScriptHidePreview()
        {
            _roadView.ShowPreview(false, Vector2.zero, Vector2.zero, false, false, Vector2.zero);
        }

        public void ScriptBeginZone(ZoneKind kind)
        {
            SetTool(kind == ZoneKind.Residential ? CityTool.ZoneResidential : CityTool.ZoneTree);
            Sim.Zones.BeginDraft(kind);
            Sim.Zones.SetStyle(Sim.Zones.Draft, Style);
        }

        public bool ScriptAddZonePoint(Vector2 p)
        {
            return Sim.Zones.AddDraftPoint(p, out string reason);
        }

        public bool ScriptConfirmZone()
        {
            return Sim.Zones.ConfirmDraft();
        }

        public void ScriptSelectZoneAt(Vector2 p)
        {
            int id = Sim.Zones.ZoneAt(p);
            if (id > 0)
            {
                Sim.Zones.BeginEdit(id);
                _zoneView.Rebuild();
                Notify("已选中区域 #" + id, false);
            }
        }

        /// <summary>离屏渲染：主相机 + 世界空间 HUD 依次画进同一张 RT。</summary>
        public void RenderTo(RenderTexture rt)
        {
            Cam.targetTexture = rt;
            Cam.Render();
            Cam.targetTexture = null;
            if (Hud != null && Hud.Camera != null && Hud.Camera.enabled)
            {
                Hud.Camera.targetTexture = rt;
                Hud.Camera.Render();
                Hud.Camera.targetTexture = null;
            }
        }
    }
}
