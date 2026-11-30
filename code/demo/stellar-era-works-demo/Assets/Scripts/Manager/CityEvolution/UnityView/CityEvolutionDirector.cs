using UnityEngine;
using UnityEngine.SceneManagement;
using CityEvolution.Core;
using CityEvolution.UI;

namespace CityEvolution.UnityView
{
    /// <summary>
    /// 中世纪城市演化 IDemo（竞争文明 AI）总装：
    /// 逻辑 100% 来自 Web 原型（EvoSimulation），3D 表现/UI/交互完全沿用 3D 城镇道路与分区规划底子。
    /// </summary>
    public sealed class CityEvolutionDirector : MonoBehaviour
    {
        public Material treeMaterial;

        public EvoSimulation Sim { get; private set; }
        public Camera Cam { get; private set; }
        public ShowcaseOrbitCamera Orbit { get; private set; }
        public EvoHudView Hud { get; private set; }
        public EvoPage Page { get; private set; }
        public EvoViewMode ViewMode { get; private set; } = EvoViewMode.Normal;
        public EvoTool Tool { get; private set; } = EvoTool.Observe;

        Light _sun;
        EvoRoadView _roadView;
        EvoZoneAndFarmView _zoneFarmView;
        EvoBuildingView _buildingView;
        EvoActorView _actorView;

        bool _booted;
        bool _lmbDown;
        bool _lmbMoved;
        Vector2 _lmbStart;
        Vector2 _lmbStartGround;
        float _hudAcc;

        void Start() { Boot(); }

        public void Boot()
        {
            if (_booted) return;
            _booted = true;

            Sim = new EvoSimulation();
            Sim.Init(EvoL1Style.Radial, EvoAlleyStyle.Organic);
            Sim.OnNotice += (msg, err) => Notify(msg, err);

            BuildCameraAndLight();
            EvoTerrainView.Create(transform);
            _roadView = EvoRoadView.Create(transform, Sim);
            _zoneFarmView = EvoZoneAndFarmView.Create(transform, Sim);
            _buildingView = EvoBuildingView.Create(transform, Sim);
            _actorView = EvoActorView.Create(transform, Sim, treeMaterial);

            Hud = EvoHudView.Create();
            Hud.transform.SetParent(transform, false);

            Page = gameObject.AddComponent<EvoPage>();
            Page.Bind(this);

            SyncViews();
            Hud.Refresh(Sim, Tool, ViewMode);
            FrameHub();
            Notify("竞争文明 AI 已启动：先发散填满再切向成环，可随时手动修路或划分区", false);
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
            Cam.nearClipPlane = 0.8f;
            Cam.farClipPlane = 6000f;
            Cam.cullingMask = ~(1 << EvoHudView.HudLayer);
            camGo.AddComponent<AudioListener>();

            Orbit = camGo.AddComponent<ShowcaseOrbitCamera>();
            Orbit.minDistance = 35f;
            Orbit.maxDistance = 2400f;
            Orbit.minPitch = 10f;
            Orbit.maxPitch = 86f;

            var lightGo = new GameObject("Sun");
            lightGo.transform.SetParent(transform, false);
            _sun = lightGo.AddComponent<Light>();
            _sun.type = LightType.Directional;
            _sun.intensity = 1.18f;
            _sun.color = new Color(1f, 0.96f, 0.88f);
            _sun.shadows = LightShadows.Soft;
            _sun.shadowStrength = 0.50f;
            lightGo.transform.rotation = Quaternion.Euler(46f, -38f, 0f);

            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.47f, 0.51f, 0.56f);
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Exponential;
            RenderSettings.fogDensity = 0.00035f;
            RenderSettings.fogColor = new Color(0.68f, 0.78f, 0.88f);
        }

        // ==================== 机位 ====================
        public void FrameHub() => Orbit.Frame(new Vector3(0f, 0f, 0f), 260f, 18f, 44f);
        public void FrameCity() => Orbit.Frame(new Vector3(0f, 0f, 0f), 620f, 12f, 54f);
        public void FrameAll() => Orbit.Frame(new Vector3(0f, 0f, 0f), 1450f, 0f, 66f);

        // ==================== 帧循环 ====================
        void Update()
        {
            if (!_booted) return;

            HandleKeyboard();
            if (Page != null) Orbit.uiBlockRect = Page.PanelRect;
            HandleMouse();

            Sim.Tick(Time.deltaTime);
            UpdateDayNightLighting();
            SyncViews();

            _hudAcc += Time.unscaledDeltaTime;
            if (_hudAcc >= 0.12f)
            {
                _hudAcc = 0f;
                Hud.Refresh(Sim, Tool, ViewMode);
            }
        }

        void SyncViews()
        {
            _roadView.RebuildIfDirty(ViewMode);
            _zoneFarmView.RebuildIfDirty(ViewMode);
            _buildingView.Sync(ViewMode);
            _actorView.Sync();
        }

        void UpdateDayNightLighting()
        {
            if (_sun == null) return;
            bool nightVisual = Sim.IsNight && Sim.Speed <= 20f;
            float targetInt = nightVisual ? 0.35f : 1.18f;
            Color targetAmb = nightVisual ? new Color(0.18f, 0.22f, 0.32f) : new Color(0.47f, 0.51f, 0.56f);
            Color targetSky = nightVisual ? new Color(0.10f, 0.14f, 0.24f) : new Color(0.56f, 0.71f, 0.86f);
            float t = Mathf.Min(1f, Time.unscaledDeltaTime * 4f);
            _sun.intensity = Mathf.Lerp(_sun.intensity, targetInt, t);
            RenderSettings.ambientLight = Color.Lerp(RenderSettings.ambientLight, targetAmb, t);
            Cam.backgroundColor = Color.Lerp(Cam.backgroundColor, targetSky, t);
        }

        // ==================== 键盘与鼠标交互 ====================
        void HandleKeyboard()
        {
            if (Input.GetKeyDown(KeyCode.Escape)) { SceneManager.LoadScene("MainMenu"); return; }
            if (Input.GetKeyDown(KeyCode.Space)) { Sim.Paused = !Sim.Paused; Hud.Refresh(Sim, Tool, ViewMode); }
            if (Input.GetKeyDown(KeyCode.Return) || Input.GetKeyDown(KeyCode.KeypadEnter)) ConfirmZone();
            if (Input.GetKeyDown(KeyCode.Alpha1)) SetViewMode(EvoViewMode.Normal);
            if (Input.GetKeyDown(KeyCode.Alpha2)) SetViewMode(EvoViewMode.Category);
            if (Input.GetKeyDown(KeyCode.Alpha3)) SetViewMode(EvoViewMode.LandValue);
            if (Input.GetKeyDown(KeyCode.Alpha4)) SetViewMode(EvoViewMode.Plan);
            if (Input.GetKeyDown(KeyCode.Alpha5)) SetViewMode(EvoViewMode.Logistics);
        }

        void HandleMouse()
        {
            Vector2 mouse = new Vector2(Input.mousePosition.x, Input.mousePosition.y);
            bool overUi = Page != null && Page.IsOverUI(mouse);

            if (Input.GetMouseButtonDown(0) && !overUi) OnLeftDown(mouse);
            if (_lmbDown && Input.GetMouseButton(0)) OnLeftDrag(mouse);
            if (Input.GetMouseButtonUp(0) && _lmbDown) OnLeftUp(mouse);

            if (!_lmbDown) _roadView.ShowPreview(false, Vector2.zero, Vector2.zero);
        }

        void OnLeftDown(Vector2 mouse)
        {
            if (Tool == EvoTool.Observe) return;
            if (!EvoTerrainView.ScreenToGround(Cam, mouse, out Vector2 ground)) return;
            _lmbDown = true;
            _lmbMoved = false;
            _lmbStart = mouse;
            _lmbStartGround = ground;

            if (Tool == EvoTool.RoadUpgrade)
            {
                if (Sim.ManualUpgradeStoneAt(ground, out int dem))
                    Notify(dem > 0 ? string.Format("已升级 7.0m 石路，自动拆迁 {0} 栋建筑", dem) : "已升级为 7.0m 石路", false);
                else
                    Notify("该位置附近没有可升级的一级土路", true);
                _lmbDown = false;
            }
            else if (Tool == EvoTool.ZoneUrban || Tool == EvoTool.ZoneFarmland)
            {
                EvoZoneKind zk = Tool == EvoTool.ZoneFarmland ? EvoZoneKind.Farmland : EvoZoneKind.ResidentialMixed;
                if (Sim.DraftZone == null || Sim.DraftZone.Kind != zk) Sim.BeginZoneDraft(zk);
                Sim.AddDraftPoint(ground);
                Notify(string.Format("已添加第 {0} 个多边形顶点（满 3 点后按回车或点按钮确认）", Sim.DraftZone.Pts.Count), false);
                _lmbDown = false;
            }
        }

        void OnLeftDrag(Vector2 mouse)
        {
            if (!_lmbMoved && Vector2.Distance(mouse, _lmbStart) > 4f) _lmbMoved = true;
            if (Tool == EvoTool.RoadDirt && _lmbMoved && EvoTerrainView.ScreenToGround(Cam, mouse, out Vector2 ground))
                _roadView.ShowPreview(true, _lmbStartGround, ground);
        }

        void OnLeftUp(Vector2 mouse)
        {
            _lmbDown = false;
            _roadView.ShowPreview(false, Vector2.zero, Vector2.zero);
            if (Tool == EvoTool.RoadDirt && _lmbMoved && EvoTerrainView.ScreenToGround(Cam, mouse, out Vector2 ground))
            {
                if (Sim.ManualPlanDirtRoad(_lmbStartGround, ground))
                    Notify("已铺设 3.5m 一级土路", false);
            }
        }

        // ==================== UI 回调 ====================
        public void SetViewMode(EvoViewMode mode)
        {
            ViewMode = mode;
            Hud.Refresh(Sim, Tool, ViewMode);
            Notify("视图切换：" + EvoConfig.ViewModeName(mode), false);
        }

        public void SetTool(EvoTool tool)
        {
            Tool = tool;
            if (tool != EvoTool.ZoneUrban && tool != EvoTool.ZoneFarmland) Sim.CancelZoneDraft();
            Hud.Refresh(Sim, Tool, ViewMode);
            Notify("工具：" + EvoConfig.ToolName(tool), false);
        }

        public void SetL1Style(EvoL1Style style)
        {
            if (Sim.L1Style == style) return;
            Sim.L1Style = style;
            ResetSimulation();
            Notify("已切换一级路发育模式并重置文明", false);
        }

        public void SetAlleyStyle(EvoAlleyStyle style)
        {
            Sim.AlleyStyle = style;
            Notify("已切换街块内 2m 二级巷道风格", false);
        }

        public void SetSpeed(float speed)
        {
            Sim.Paused = speed <= 0f;
            if (speed > 0f) Sim.Speed = speed;
            Hud.Refresh(Sim, Tool, ViewMode);
        }

        public void ConfirmZone()
        {
            if (Sim.ConfirmZoneDraft()) Notify("规划区已确认生效", false);
            else Notify("至少需要 3 个顶点（且农田不可压在主干道上）", true);
        }

        public void CancelZone()
        {
            Sim.CancelZoneDraft();
            Notify("已取消多边形草稿", false);
        }

        public void ResetSimulation()
        {
            Sim.Init(Sim.L1Style, Sim.AlleyStyle);
            _buildingView.ResetAllInstances();
            _actorView.RebuildNatureAndClearDynamic();
            SyncViews();
            Hud.Refresh(Sim, Tool, ViewMode);
            Notify("文明已重置（中心仓库 + 4 条短干道）", false);
        }

        public void Notify(string msg, bool error)
        {
            if (Hud != null) Hud.SetNotice(msg, error, 3.5f);
        }
    }
}
