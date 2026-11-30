using UnityEngine;
using CityBuilder.Core;
using CityBuilder.UnityView;

namespace CityBuilder.UI
{
    /// <summary>
    /// 右侧 IMGUI 控制台：工具、五种道路风格、确认/撤回、倍速、机位与实时状态。
    /// 左侧信息与需求柱状条由世界空间 HUD 呈现（录制视频可见）。
    /// </summary>
    public sealed class CityBuilderPage : MonoBehaviour
    {
        CityBuilderDirector _d;
        public bool Visible = true;
        public Rect PanelRect { get; private set; }

        GUIStyle _title, _sub, _body, _btn, _btnOn, _warn;
        bool _ready;

        public void Bind(CityBuilderDirector d)
        {
            _d = d;
        }

        public bool IsOverUI(Vector2 mouse)
        {
            if (!Visible) return false;
            Vector2 gui = new Vector2(mouse.x, Screen.height - mouse.y);
            return PanelRect.Contains(gui);
        }

        void EnsureStyles()
        {
            if (_ready) return;
            _ready = true;
            _title = new GUIStyle(GUI.skin.label) { fontSize = 18, fontStyle = FontStyle.Bold };
            _sub = new GUIStyle(GUI.skin.label) { fontSize = 12, wordWrap = true };
            _body = new GUIStyle(GUI.skin.label) { fontSize = 12 };
            _btn = new GUIStyle(GUI.skin.button) { fontSize = 12 };
            _btnOn = new GUIStyle(GUI.skin.button) { fontSize = 12, fontStyle = FontStyle.Bold };
            _warn = new GUIStyle(GUI.skin.label) { fontSize = 12, wordWrap = true };
            _title.normal.textColor = Color.white;
            _sub.normal.textColor = new Color(0.82f, 0.88f, 0.95f);
            _body.normal.textColor = new Color(0.88f, 0.92f, 0.98f);
            _title.alignment = TextAnchor.MiddleLeft;
        }

        void OnGUI()
        {
            if (!Visible || _d == null || _d.Sim == null) return;
            EnsureStyles();

            float w = 344f;
            float x = Screen.width - w - 16f;
            float y = 16f;
            float h = Mathf.Min(Screen.height - 32f, 700f);
            PanelRect = new Rect(x, y, w, h);

            GUI.Box(PanelRect, GUIContent.none);
            GUILayout.BeginArea(new Rect(x + 12f, y + 10f, w - 24f, h - 20f));

            GUILayout.Label("城镇规划控制台", _title);
            GUILayout.Label("3D 道路拓扑 · 多边形分区 · 按需生长 · 木材经济", _sub);

            GUILayout.Space(6f);
            GUILayout.Label("工具", _body);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("一级土路", _d.Tool == CityTool.RoadDirt ? _btnOn : _btn)) _d.SetTool(CityTool.RoadDirt);
            if (GUILayout.Button("升石路", _d.Tool == CityTool.RoadUpgrade ? _btnOn : _btn)) _d.SetTool(CityTool.RoadUpgrade);
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("住宅区", _d.Tool == CityTool.ZoneResidential ? _btnOn : _btn)) _d.SetTool(CityTool.ZoneResidential);
            if (GUILayout.Button("伐木区", _d.Tool == CityTool.ZoneTree ? _btnOn : _btn)) _d.SetTool(CityTool.ZoneTree);
            GUILayout.EndHorizontal();

            GUILayout.Space(6f);
            GUILayout.Label("道路风格（分区独立）", _body);
            TownRoadStyle[] styles =
            {
                TownRoadStyle.Manhattan, TownRoadStyle.European, TownRoadStyle.Suburban,
                TownRoadStyle.Parisian, TownRoadStyle.Courtyard,
            };
            var active = _d.ActiveZone;
            TownRoadStyle current = active != null ? active.Style : _d.Style;
            GUILayout.BeginHorizontal();
            for (int i = 0; i < 3; i++)
            {
                if (GUILayout.Button(CityConfig.StyleName(styles[i]), current == styles[i] ? _btnOn : _btn)) _d.SetStyle(styles[i]);
            }
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            for (int i = 3; i < 5; i++)
            {
                if (GUILayout.Button(CityConfig.StyleName(styles[i]), current == styles[i] ? _btnOn : _btn)) _d.SetStyle(styles[i]);
            }
            if (GUILayout.Button("轮选区域", _btn)) _d.CycleZone();
            GUILayout.EndHorizontal();

            GUILayout.Space(6f);
            GUILayout.Label("分区确认", _body);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("✓ 确认生效", _btn)) _d.ConfirmZone();
            if (GUILayout.Button("↩ 撤回修改", _btn)) _d.RevertZone();
            if (GUILayout.Button("✕ 取消草稿", _btn)) _d.RevertZone();
            GUILayout.EndHorizontal();

            GUILayout.Space(6f);
            GUILayout.Label("模拟倍速", _body);
            GUILayout.BeginHorizontal();
            float[] speeds = { 0f, 1f, 3f, 5f, 10f, 20f };
            for (int i = 0; i < speeds.Length; i++)
            {
                string label = speeds[i] <= 0f ? "0×" : speeds[i].ToString("0") + "×";
                bool on = Mathf.Abs((_d.Sim.Paused ? 0f : _d.Sim.Speed) - speeds[i]) < 0.01f;
                if (GUILayout.Button(label, on ? _btnOn : _btn)) _d.SetSpeed(speeds[i]);
            }
            GUILayout.EndHorizontal();

            GUILayout.Space(6f);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("城镇机位", _btn)) _d.FrameTown();
            if (GUILayout.Button("全景机位", _btn)) _d.FrameOverview();
            if (GUILayout.Button("一键演示", _btn))
            {
                CityScenario.BuildBase(_d);
                _d.SetSpeed(5f);
            }
            GUILayout.EndHorizontal();

            GUILayout.Space(4f);
            bool noLimit = _d.Sim.NoPopLimit;
            if (GUILayout.Button(noLimit ? "测试无人口限制：开（点击关闭）" : "测试无人口限制", noLimit ? _btnOn : _btn))
                _d.ToggleNoPopulationLimit();

            GUILayout.Space(8f);
            GUILayout.Label("状态", _body);
            var sim = _d.Sim;
            GUILayout.Label(string.Format("人口 {0}/{1} · 房屋 {2} · 规划中 {3}",
                sim.Economy.Housed, CityConfig.TotalPopulation, sim.Economy.HousesBuilt, sim.Growth.QueuedHouses), _body);
            GUILayout.Label(string.Format("木材 {0} · 已伐 {1} 棵 · 建造工 {2} · 伐木工 {3}",
                sim.Economy.Wood, sim.Economy.TreesCut, sim.ActiveBuilders, sim.ActiveChoppers), _body);
            GUILayout.Label(string.Format("需求：住宅 {0:0}% / 商业 {1:0}% / 工作 {2:0}% / 精神 {3}",
                sim.Economy.DemRes, sim.Economy.DemCom, sim.Economy.DemWork,
                sim.Economy.SpiritUnlocked ? sim.Economy.DemSpirit.ToString("0") + "%" : "锁定"), _body);
            if (sim.Economy.WoodShortage)
                GUILayout.Label("缺木材：等待伐木工运回仓库", _warn);

            GUILayout.Space(6f);
            GUILayout.Label("操作：左键拖动铺路/拉分区，右键拖拽平移，中键旋转视角，滚轮缩放；1-5 切风格，空格暂停，回车确认。", _sub);

            GUILayout.EndArea();
        }
    }
}
