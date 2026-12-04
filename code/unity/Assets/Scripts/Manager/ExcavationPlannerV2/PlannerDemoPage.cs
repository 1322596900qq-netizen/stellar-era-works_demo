using UnityEngine;
using UnityEngine.SceneManagement;

namespace ExcavationPlannerV2
{
    /// <summary>
    /// 「土地挖掘规划」交互 Demo 页：
    /// 运行时装配 PlannerSim / PlannerDirector / PlannerInput，左侧给出规划面板（工具、预设、统计、进度），Esc 回主菜单。
    /// 场景只放一个挂本页的空物体，地形/载具/相机全部由 PlannerDirector 程序化生成。
    /// </summary>
    public sealed class PlannerDemoPage : MonoBehaviour
    {
        public PlannerSim Sim { get; private set; }
        public PlannerDirector Director { get; private set; }

        GUIStyle _title, _text, _hint, _btn;
        bool _stylesReady;

        void Start()
        {
            Sim = new PlannerSim();
            Director = gameObject.AddComponent<PlannerDirector>();
            Director.Build(Sim);

            var input = gameObject.AddComponent<PlannerInput>();
            input.Director = Director;

            if (Director.Cam.GetComponent<AudioListener>() == null)
                Director.Cam.gameObject.AddComponent<AudioListener>();
        }

        void Update()
        {
            if (Input.GetKeyDown(KeyCode.Escape)) SceneManager.LoadScene("MainMenu");
        }

        void EnsureStyles()
        {
            if (_stylesReady) return;
            _title = new GUIStyle(GUI.skin.label)
            {
                fontSize = 18, fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(0.95f, 0.97f, 1f) }
            };
            _text = new GUIStyle(GUI.skin.label)
            {
                fontSize = 12,
                normal = { textColor = new Color(0.80f, 0.86f, 0.92f) }
            };
            _hint = new GUIStyle(GUI.skin.label)
            {
                fontSize = 11, wordWrap = true,
                normal = { textColor = new Color(0.62f, 0.70f, 0.80f) }
            };
            _btn = new GUIStyle(GUI.skin.button) { fontSize = 12 };
            _stylesReady = true;
        }

        static void Bar(Rect r, float p01, Color fill)
        {
            Color old = GUI.color;
            GUI.color = new Color(0f, 0f, 0f, 0.55f);
            GUI.DrawTexture(r, Texture2D.whiteTexture);
            GUI.color = fill;
            GUI.DrawTexture(new Rect(r.x + 1f, r.y + 1f, Mathf.Max(0f, (r.width - 2f) * Mathf.Clamp01(p01)), r.height - 2f),
                Texture2D.whiteTexture);
            GUI.color = old;
        }

        /// <summary>把内部枚举翻成「挖掘区域 / 填埋区域」的口径，避免界面上分不清当前在选择哪一类区域。</summary>
        string ToolLabel()
        {
            if (Sim.Tool == PlanTool.Mine)
                return Sim.MineMode == MineSub.Flat ? "挖掘区域 · 平地矿"
                    : Sim.MineMode == MineSub.Down30 ? "挖掘区域 · 下 30° 坡道" : "挖掘区域 · 上 30° 坡道";
            if (Sim.Tool == PlanTool.Dump)
                return Sim.DumpMode == DumpSub.Level ? "填埋区域 · 平堆"
                    : Sim.DumpMode == DumpSub.Ramp30 ? "填埋区域 · 30° 坡" : "填埋区域 · 45° 坡";
            if (Sim.Tool == PlanTool.Erase) return "擦除已选区域";
            return "仅浏览（左键不规划）";
        }

        void OnGUI()
        {
            if (Director == null || Sim == null) return;
            EnsureStyles();

            const float W = 268f;
            GUI.Box(new Rect(10f, 10f, W, Screen.height - 20f), GUIContent.none);
            float x = 22f;
            float y = 20f;
            float bw = W - 24f;

            GUI.Label(new Rect(x, y, bw, 24f), "土地挖掘规划", _title);
            y += 26f;

            Sim.GetTotals(out int mineCount, out int dumpCount, out float mineVol, out float dumpVol);
            float pct = mineVol > 0.01f ? Mathf.Clamp01(Sim.DugVol / mineVol) : 0f;

            // —— 进度 ——
            GUI.Label(new Rect(x, y, bw, 18f), string.Format("施工进度 {0:F1}%", pct * 100f), _text);
            y += 19f;
            Bar(new Rect(x, y, bw, 14f), pct, new Color(0.30f, 0.78f, 0.46f, 0.95f));
            y += 20f;

            GUI.Label(new Rect(x, y, bw, 18f), string.Format(
                "已挖 {0:F0} m³ / 矿量 {1:F0} m³", Sim.DugVol, mineVol), _text);
            y += 17f;
            GUI.Label(new Rect(x, y, bw, 18f), string.Format(
                "已堆 {0:F0} m³ / 堆量 {1:F0} m³", Sim.DumpedVol, dumpVol), _text);
            y += 17f;
            GUI.Label(new Rect(x, y, bw, 18f), string.Format(
                "矿区 {0} 格 · 堆区 {1} 格 · 重规划 {2} 次", mineCount, dumpCount, Sim.ReplanCount), _text);
            y += 17f;

            int loading = 0, hauling = 0, dumping = 0;
            for (int i = 0; i < Sim.Trucks.Count; i++)
            {
                string st = Sim.Trucks[i].State;
                if (st == "loading") loading++;
                else if (st == "dumping") dumping++;
                else hauling++;
            }
            GUI.Label(new Rect(x, y, bw, 18f), string.Format(
                "车队 装载{0} · 在途{1} · 卸土{2} · 斗容 {3:F1} m³", loading, hauling, dumping, Sim.BucketVol), _text);
            y += 17f;
            GUI.Label(new Rect(x, y, bw, 18f),
                Sim.Running ? "状态：施工中" : "状态：规划中（需框选挖掘区/填埋区）", _text);
            y += 22f;

            // —— 规划区域：先选「挖掘区域 / 填埋区域」，再选具体形状 ——
            GUI.Label(new Rect(x, y, bw, 18f), "规划区域（数字键 1-7）", _text);
            y += 19f;
            bool digSel = Sim.Tool == PlanTool.Mine;
            bool fillSel = Sim.Tool == PlanTool.Dump;
            if (GUI.Button(new Rect(x, y, bw * 0.5f - 3f, 26f), digSel ? "● 挖掘区域" : "○ 挖掘区域", _btn)) Sim.Tool = PlanTool.Mine;
            if (GUI.Button(new Rect(x + bw * 0.5f + 3f, y, bw * 0.5f - 3f, 26f), fillSel ? "● 填埋区域" : "○ 填埋区域", _btn)) Sim.Tool = PlanTool.Dump;
            y += 28f;

            float sx = x + 32f;
            float sw = (bw - 32f) / 3f;
            GUI.Label(new Rect(x, y + 4f, 30f, 18f), "挖掘", _text);
            if (GUI.Button(new Rect(sx, y, sw - 3f, 24f), "平地矿", _btn)) { Sim.Tool = PlanTool.Mine; Sim.MineMode = MineSub.Flat; }
            if (GUI.Button(new Rect(sx + sw, y, sw - 3f, 24f), "下 30°", _btn)) { Sim.Tool = PlanTool.Mine; Sim.MineMode = MineSub.Down30; }
            if (GUI.Button(new Rect(sx + sw * 2f, y, sw - 3f, 24f), "上 30°", _btn)) { Sim.Tool = PlanTool.Mine; Sim.MineMode = MineSub.Up30; }
            y += 26f;
            GUI.Label(new Rect(x, y + 4f, 30f, 18f), "填埋", _text);
            if (GUI.Button(new Rect(sx, y, sw - 3f, 24f), "平堆", _btn)) { Sim.Tool = PlanTool.Dump; Sim.DumpMode = DumpSub.Level; }
            if (GUI.Button(new Rect(sx + sw, y, sw - 3f, 24f), "30° 坡", _btn)) { Sim.Tool = PlanTool.Dump; Sim.DumpMode = DumpSub.Ramp30; }
            if (GUI.Button(new Rect(sx + sw * 2f, y, sw - 3f, 24f), "45° 坡", _btn)) { Sim.Tool = PlanTool.Dump; Sim.DumpMode = DumpSub.Steep45; }
            y += 26f;
            if (GUI.Button(new Rect(x, y, bw, 24f), "擦除已选区域", _btn)) Sim.Tool = PlanTool.Erase;
            y += 26f;
            GUI.Label(new Rect(x, y, bw, 18f), "当前：" + ToolLabel(), _text);
            y += 17f;
            GUI.Label(new Rect(x, y, bw, 16f), "橙=待挖 · 蓝=挖空 · 青/绿/紫=填埋", _hint);
            y += 20f;

            // —— 预设 ——
            GUI.Label(new Rect(x, y, bw, 18f), "预设地形（F5 / F6 / F7）", _text);
            y += 19f;
            if (GUI.Button(new Rect(x, y, bw / 3f - 3f, 24f), "海湾", _btn)) Sim.ApplyPresetSea();
            if (GUI.Button(new Rect(x + bw / 3f, y, bw / 3f - 3f, 24f), "矿坑", _btn)) Sim.ApplyPresetPit();
            if (GUI.Button(new Rect(x + bw * 2f / 3f + 3f, y, bw / 3f - 3f, 24f), "抬高", _btn)) Sim.ApplyPresetUp();
            y += 28f;

            // —— 开工 / 暂停 ——
            if (!Sim.Running)
            {
                if (GUI.Button(new Rect(x, y, bw, 30f), "开工（空格）", _btn)) Sim.TryStart();
            }
            else
            {
                if (GUI.Button(new Rect(x, y, bw, 30f), "暂停施工", _btn)) Sim.Running = false;
            }
            y += 32f;
            if (Sim.Running)
            {
                if (GUI.Button(new Rect(x, y, bw, 22f), "继续施工", _btn)) Sim.Running = true;
                y += 24f;
            }
            if (!string.IsNullOrEmpty(Sim.GateMessage))
            {
                GUI.Label(new Rect(x, y, bw, 18f), Sim.GateMessage, _hint);
                y += 17f;
            }

            // —— 速度 ——
            GUI.Label(new Rect(x, y, bw, 18f), string.Format("施工速度 {0:F0}x", Sim.Speed), _text);
            y += 19f;
            if (GUI.Button(new Rect(x, y, bw / 3f - 3f, 22f), "8x", _btn)) Sim.Speed = 8f;
            if (GUI.Button(new Rect(x + bw / 3f, y, bw / 3f - 3f, 22f), "20x", _btn)) Sim.Speed = 20f;
            if (GUI.Button(new Rect(x + bw * 2f / 3f + 3f, y, bw / 3f - 3f, 22f), "60x", _btn)) Sim.Speed = 60f;
            y += 26f;

            // —— 显示开关 ——
            if (GUI.Button(new Rect(x, y, bw, 22f), "坡度图层 G：" + (Sim.ShowSlope ? "开" : "关"), _btn)) Sim.ShowSlope = !Sim.ShowSlope;
            y += 24f;
            if (GUI.Button(new Rect(x, y, bw, 22f), "透视挖空 X：" + (Sim.XRay ? "开" : "关"), _btn)) Sim.XRay = !Sim.XRay;
            y += 24f;

            GUI.Label(new Rect(x, Screen.height - 84f, bw, 74f),
                "左键在挖掘区域/填埋区域拉框规划（先规划再开工）\n右键拖拽旋转 · 中键平移 · 滚轮缩放\n坡度 >30° 的坡道会被判定不可通行\nEsc 退出", _hint);
        }
    }
}
