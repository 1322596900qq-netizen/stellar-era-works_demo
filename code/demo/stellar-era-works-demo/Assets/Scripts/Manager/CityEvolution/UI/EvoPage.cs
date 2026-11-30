using UnityEngine;
using CityEvolution.Core;
using CityEvolution.UnityView;

namespace CityEvolution.UI
{
    /// <summary>
    /// 右侧 IMGUI 控制台（同款 CityBuilderPage 风格）：
    /// 承载 5 种视图模式、一级路/二级巷发育模式、手动铺路与多边形规划、倍速 0×~100×、50% 失业压力测试、机位与 AI 决策日志。
    /// </summary>
    public sealed class EvoPage : MonoBehaviour
    {
        CityEvolutionDirector _d;
        public bool Visible = true;
        public Rect PanelRect { get; private set; }

        GUIStyle _title, _sub, _body, _btn, _btnOn, _btnWarn, _logStyle;
        bool _ready;
        Vector2 _scroll;

        public void Bind(CityEvolutionDirector d) { _d = d; }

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
            _title = new GUIStyle(GUI.skin.label) { fontSize = 17, fontStyle = FontStyle.Bold };
            _sub = new GUIStyle(GUI.skin.label) { fontSize = 11, wordWrap = true };
            _body = new GUIStyle(GUI.skin.label) { fontSize = 12, wordWrap = true };
            _btn = new GUIStyle(GUI.skin.button) { fontSize = 11 };
            _btnOn = new GUIStyle(GUI.skin.button) { fontSize = 11, fontStyle = FontStyle.Bold };
            _btnWarn = new GUIStyle(GUI.skin.button) { fontSize = 12, fontStyle = FontStyle.Bold };
            _logStyle = new GUIStyle(GUI.skin.label) { fontSize = 11, wordWrap = true };

            _title.normal.textColor = Color.white;
            _sub.normal.textColor = new Color(0.80f, 0.88f, 0.95f);
            _body.normal.textColor = new Color(0.90f, 0.94f, 0.98f);
            _btnWarn.normal.textColor = new Color(1f, 0.72f, 0.72f);
            _logStyle.normal.textColor = new Color(0.82f, 0.90f, 0.96f);
        }

        void OnGUI()
        {
            if (!Visible || _d == null || _d.Sim == null) return;
            EnsureStyles();

            var sim = _d.Sim;
            float w = 356f;
            float x = Screen.width - w - 16f;
            float y = 16f;
            float h = Mathf.Min(Screen.height - 32f, 760f);
            PanelRect = new Rect(x, y, w, h);

            GUI.Box(PanelRect, GUIContent.none);
            GUILayout.BeginArea(new Rect(x + 12f, y + 10f, w - 24f, h - 20f));
            _scroll = GUILayout.BeginScrollView(_scroll);

            GUILayout.Label("中世纪城市演化控制台", _title);
            GUILayout.Label("4KM 平原 · 先发散填满再成环拆迁 · 商沿街住入里", _sub);

            GUILayout.Space(5f);
            GUILayout.Label("可视化视图（快捷键 1-5）", _body);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("紧凑街景", _d.ViewMode == EvoViewMode.Normal ? _btnOn : _btn)) _d.SetViewMode(EvoViewMode.Normal);
            if (GUILayout.Button("涩谷RCI", _d.ViewMode == EvoViewMode.Category ? _btnOn : _btn)) _d.SetViewMode(EvoViewMode.Category);
            if (GUILayout.Button("地价嫌恶", _d.ViewMode == EvoViewMode.LandValue ? _btnOn : _btn)) _d.SetViewMode(EvoViewMode.LandValue);
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("区域规划图", _d.ViewMode == EvoViewMode.Plan ? _btnOn : _btn)) _d.SetViewMode(EvoViewMode.Plan);
            if (GUILayout.Button("物流与资源通道", _d.ViewMode == EvoViewMode.Logistics ? _btnOn : _btn)) _d.SetViewMode(EvoViewMode.Logistics);
            GUILayout.EndHorizontal();

            GUILayout.Space(5f);
            GUILayout.Label("一级路与街块巷道发育模式", _body);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("放射→成环(巴黎)", sim.L1Style == EvoL1Style.Radial ? _btnOn : _btn)) _d.SetL1Style(EvoL1Style.Radial);
            if (GUILayout.Button("正交→成格(纽约)", sim.L1Style == EvoL1Style.Grid ? _btnOn : _btn)) _d.SetL1Style(EvoL1Style.Grid);
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("拜占庭紧凑巷(2m)", sim.AlleyStyle == EvoAlleyStyle.Organic ? _btnOn : _btn)) _d.SetAlleyStyle(EvoAlleyStyle.Organic);
            if (GUILayout.Button("纽约方格巷(2m)", sim.AlleyStyle == EvoAlleyStyle.Grid ? _btnOn : _btn)) _d.SetAlleyStyle(EvoAlleyStyle.Grid);
            GUILayout.EndHorizontal();

            GUILayout.Space(5f);
            GUILayout.Label("交互工具（同 3D 城镇道路与分区规划）", _body);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("观察AI", _d.Tool == EvoTool.Observe ? _btnOn : _btn)) _d.SetTool(EvoTool.Observe);
            if (GUILayout.Button("一级土路", _d.Tool == EvoTool.RoadDirt ? _btnOn : _btn)) _d.SetTool(EvoTool.RoadDirt);
            if (GUILayout.Button("升石路", _d.Tool == EvoTool.RoadUpgrade ? _btnOn : _btn)) _d.SetTool(EvoTool.RoadUpgrade);
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("商住多边形区", _d.Tool == EvoTool.ZoneUrban ? _btnOn : _btn)) _d.SetTool(EvoTool.ZoneUrban);
            if (GUILayout.Button("农田规划区", _d.Tool == EvoTool.ZoneFarmland ? _btnOn : _btn)) _d.SetTool(EvoTool.ZoneFarmland);
            GUILayout.EndHorizontal();
            if (sim.DraftZone != null)
            {
                GUILayout.BeginHorizontal();
                if (GUILayout.Button("确认分区(Enter)", _btnOn)) _d.ConfirmZone();
                if (GUILayout.Button("取消草稿", _btn)) _d.CancelZone();
                GUILayout.EndHorizontal();
            }

            GUILayout.Space(5f);
            GUILayout.Label("模拟倍速（90天/年 · 23~07夜休）", _body);
            GUILayout.BeginHorizontal();
            float[] row1 = { 0f, 1f, 2f, 3f, 4f };
            for (int i = 0; i < row1.Length; i++)
            {
                string lbl = row1[i] <= 0f ? "暂停" : row1[i].ToString("0") + "×";
                bool on = Mathf.Abs((sim.Paused ? 0f : sim.Speed) - row1[i]) < 0.01f;
                if (GUILayout.Button(lbl, on ? _btnOn : _btn)) _d.SetSpeed(row1[i]);
            }
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            float[] row2 = { 10f, 20f, 30f, 100f };
            for (int i = 0; i < row2.Length; i++)
            {
                string lbl = row2[i].ToString("0") + "×";
                bool on = Mathf.Abs((sim.Paused ? 0f : sim.Speed) - row2[i]) < 0.01f;
                if (GUILayout.Button(lbl, on ? _btnOn : _btn)) _d.SetSpeed(row2[i]);
            }
            if (GUILayout.Button("重开", _btn)) _d.ResetSimulation();
            GUILayout.EndHorizontal();

            GUILayout.Space(5f);
            if (GUILayout.Button("一键测试：触发 50% 人口失业冲击", _btnWarn))
                sim.Trigger50PercentUnemployment();

            GUILayout.Space(5f);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("中心街景", _btn)) _d.FrameHub();
            if (GUILayout.Button("全城紧凑", _btn)) _d.FrameCity();
            if (GUILayout.Button("4KM全览", _btn)) _d.FrameAll();
            GUILayout.EndHorizontal();

            GUILayout.Space(6f);
            sim.GetDensityCounts(out int rLow, out int rMid, out int rHigh, out int sLow, out int sMid, out int sHigh);
            GUILayout.Label(string.Format("住宅(低/中/高)：{0} / {1} / {2}  |  商业：{3}/{4}/{5}",
                rLow, rMid, rHigh, sLow, sMid, sHigh), _body);
            GUILayout.Label(string.Format("农田 {0} 块 · 粮仓 {1} · 运粮/货车 {2} · 商业/自给农 {3}/{4}",
                sim.Farms.Count, sim.Granaries.Count, sim.Carts.Count, sim.Employment.CommFarmers, sim.Employment.SubFarmers), _body);

            GUILayout.Space(6f);
            GUILayout.Label("竞争文明 AI 实时决策日志", _body);
            int maxLogs = Mathf.Min(8, sim.Logs.Count);
            for (int i = 0; i < maxLogs; i++)
                GUILayout.Label(sim.Logs[i], _logStyle);

            GUILayout.EndScrollView();
            GUILayout.EndArea();
        }
    }
}
