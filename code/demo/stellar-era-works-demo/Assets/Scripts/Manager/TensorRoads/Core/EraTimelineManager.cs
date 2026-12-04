using System;
using System.Collections.Generic;
using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 simulation/era_timeline.js：
    /// T01 ~ T10 声明式城市演进时序状态机。
    /// </summary>
    public sealed class EraTimelineManager
    {
        public sealed class StageDef
        {
            public string id;
            public string code;
            public string name;
            public string era; // "medieval" | "modern"
            public string desc;
            public string status = "pending"; // "pending" | "active" | "done"
            public int triggerMonth;
            public int triggerYear;
            public int triggerMonthOfYear;
            public Func<PureRoadGrowthSim, bool> canAdvance;
            public Func<PureRoadGrowthSim, string> getProgress;
            public Action<PureRoadGrowthSim> onEnter;
        }

        public struct StageSnapshot
        {
            public string id;
            public string code;
            public string name;
            public string era;
            public string desc;
            public string status;
            public bool isCurrent;
            public string triggerLabel;
            public string progress;
        }

        public List<StageDef> stages = new List<StageDef>();
        public int currentIndex;
        public string mode = "era_evolution";

        public EraTimelineManager()
        {
            Reset("era_evolution");
        }

        static bool IsBayActive(PureRoadGrowthSim sim)
        {
            return sim?.field?.terrain?.bayField != null && sim.field.terrain.bayField.active;
        }

        static int CountInnerModernBuilt(PureRoadGrowthSim sim, float rMax = 3000f)
        {
            float cx = 0f, cy = 0f;
            if (sim?.field?.hubs != null && sim.field.hubs.Count > 0)
            {
                cx = sim.field.hubs[0].x;
                cy = sim.field.hubs[0].y;
            }
            int cnt = 0;
            var segs = sim.plannedSegments;
            for (int i = 0; i < segs.Count; i++)
            {
                if (segs[i].state != "built") continue;
                if (Vec2.Hypot(segs[i].b.x - cx, segs[i].b.y - cy) <= rMax) cnt++;
            }
            return cnt;
        }

        static List<StageDef> CreateStageDefinitions()
        {
            return new List<StageDef>
            {
                new StageDef
                {
                    id = "T01", code = "01", name = "简单道路交会起步", era = "medieval",
                    desc = "中心十字道路起步，零商道、零外村、零城墙（建完本批蓝图再进 T02）",
                    canAdvance = sim => sim.stats.builtSegs >= 28 && sim.IsCurrentStageBlueprintsDone(),
                    getProgress = sim => $"城心已建 {sim.stats.builtSegs}/28 段 · 待修蓝图 {sim.scheduler.buildableRoadCount} 街",
                },
                new StageDef
                {
                    id = "T02", code = "02", name = "中世纪疏密分化探索", era = "medieval",
                    desc = "内部密集微巷与城外二级疏密发育完毕（零蓝图残留后才进 T03）",
                    canAdvance = sim => sim.stats.builtSegs >= (IsBayActive(sim) ? 105 : 180) && sim.builtR >= 0.43f && sim.IsCurrentStageBlueprintsDone(),
                    getProgress = sim => $"疏密路网 {sim.stats.builtSegs}/180 段 · 待修蓝图 {sim.scheduler.buildableRoadCount} 街",
                },
                new StageDef
                {
                    id = "T03", code = "03", name = "一级商道连通近郊资源点", era = "medieval",
                    desc = "近郊资源商道全部铺通且资源村路网建完后，才进 T04 砌城墙",
                    canAdvance = sim =>
                    {
                        int nearCount = sim.corridorOrder.Count > 0 ? sim.corridorOrder.Count : 4;
                        int resCount = 0;
                        bool allBuilt = true;
                        for (int i = 0; i < sim.tradeRoads.Count; i++)
                        {
                            if (sim.tradeRoads[i].kind == "resource") resCount++;
                            if (sim.tradeRoads[i].state != "built") allBuilt = false;
                        }
                        bool allTradeBuilt = resCount >= nearCount && allBuilt;
                        bool allVillagesAct = sim.activatedHubIndices.Count >= nearCount + 1;
                        int req = IsBayActive(sim) ? 190 : 300;
                        return allTradeBuilt && allVillagesAct && sim.stats.builtSegs >= req && sim.IsCurrentStageBlueprintsDone();
                    },
                    getProgress = sim =>
                    {
                        int nearCount = sim.corridorOrder.Count > 0 ? sim.corridorOrder.Count : 4;
                        int builtTr = 0;
                        for (int i = 0; i < sim.tradeRoads.Count; i++)
                            if (sim.tradeRoads[i].kind == "resource" && sim.tradeRoads[i].state == "built") builtTr++;
                        return $"商道完工 {builtTr}/{nearCount} · 村落路网 {sim.stats.builtSegs}/300 · 蓝图 {sim.scheduler.buildableRoadCount} 街";
                    },
                },
                new StageDef
                {
                    id = "T04", code = "04", name = "沿三级路网轮廓砌筑非圆城墙", era = "medieval",
                    desc = "城墙全部闭合且最外层三级稀疏农田笼络细路铺完后，才进入 T05 稳态",
                    canAdvance = sim =>
                    {
                        bool wallDone = sim.medievalWall != null && sim.medievalWall.builtSides >= sim.medievalWall.verts.Count;
                        bool lanesDone = sim.farmlandLanesPlanned;
                        if (lanesDone)
                        {
                            for (int i = 0; i < sim.farmlandLanes.Count; i++)
                                if (sim.farmlandLanes[i].state != "built") { lanesDone = false; break; }
                        }
                        return wallDone && lanesDone && sim.IsCurrentStageBlueprintsDone();
                    },
                    getProgress = sim =>
                    {
                        if (sim.medievalWall == null) return "测绘密集区非圆城墙边界中...";
                        int flDone = 0;
                        for (int i = 0; i < sim.farmlandLanes.Count; i++)
                            if (sim.farmlandLanes[i].state == "built") flDone++;
                        return $"城墙 {sim.medievalWall.builtSides}/{sim.medievalWall.verts.Count} · 农田细路 {flDone}/{sim.farmlandLanes.Count}";
                    },
                },
                new StageDef
                {
                    id = "T05", code = "05", name = "中世纪古城趋于稳定", era = "medieval",
                    desc = "城墙合龙、农田笼络细路完工、零未建蓝图，中世纪稳态停留后转入现代",
                    canAdvance = sim =>
                    {
                        if (!sim.isEraEvolution) return false;
                        var t05 = sim.timeline.FindStage("T05");
                        int stay = sim.totalMonths - (t05 != null && t05.triggerMonth > 0 ? t05.triggerMonth : sim.totalMonths);
                        return stay >= 4 && sim.IsCurrentStageBlueprintsDone();
                    },
                    getProgress = sim =>
                    {
                        if (!sim.isEraEvolution) return "纯中世纪古城稳态运行中";
                        var t05 = sim.timeline.FindStage("T05");
                        int stay = sim.totalMonths - (t05 != null && t05.triggerMonth > 0 ? t05.triggerMonth : sim.totalMonths);
                        return $"中世纪稳态展示 {Mathf.Min(4, stay)}/4 月";
                    },
                },
                new StageDef
                {
                    id = "T06", code = "06", name = "现代转型（城外升格/拆除）", era = "modern",
                    desc = "延续方案：城外旧路升格现代二级路并从全末端外延；拆除方案：拆城外旧路仅留城门大道外延",
                    onEnter = sim =>
                    {
                        if (sim.isEraEvolution && sim.eraPhase == "medieval")
                            sim.TransitionMedievalToModern();
                    },
                    canAdvance = sim => (sim.totalMonths - sim.eraModernStartMonth) >= 2,
                    getProgress = sim =>
                    {
                        string m = sim.field.eraParams.outerSuburbMode == "clear_regrid" ? "拆除重划" : "延续升格";
                        return $"已执行【{m}】转型，开启外延";
                    },
                },
                new StageDef
                {
                    id = "T07", code = "07", name = "现代主城由内向外疏密扩张", era = "modern",
                    desc = "严格从古城外缘由内向外铺开现代主城，建够规模后才连通远郊（零高速）",
                    canAdvance = sim =>
                    {
                        int mAge = sim.totalMonths - sim.eraModernStartMonth;
                        bool bay = IsBayActive(sim);
                        int reqSegs = bay ? 650 : 1500;
                        int reqMon = bay ? 12 : 18;
                        return mAge >= reqMon && CountInnerModernBuilt(sim, 3200f) >= reqSegs;
                    },
                    getProgress = sim =>
                    {
                        int mAge = sim.totalMonths - sim.eraModernStartMonth;
                        bool bay = IsBayActive(sim);
                        int reqSegs = bay ? 650 : 1500;
                        int reqMon = bay ? 12 : 18;
                        return $"主城外扩 {CountInnerModernBuilt(sim, 3200f)}/{reqSegs} 段 · 现代第 {mAge}/{reqMon} 月";
                    },
                },
                new StageDef
                {
                    id = "T08", code = "08", name = "疏密走廊连通最外层卫星镇", era = "modern",
                    desc = "主城成型、远郊卫星镇全通且涌现副中心后，启动高速立项",
                    canAdvance = sim =>
                    {
                        int mAge = sim.totalMonths - sim.eraModernStartMonth;
                        bool bay = IsBayActive(sim);
                        int reqSegs = bay ? 1050 : 2400;
                        int reqSubs = bay ? 1 : 2;
                        int reqMon = bay ? 24 : 36;
                        int farTotal = sim.corridorOrder.Count;
                        int farActive = Mathf.Max(0, sim.activatedHubIndices.Count - 1);
                        int innerBuilt = CountInnerModernBuilt(sim, bay ? 4200f : 3600f);
                        return farActive >= farTotal && innerBuilt >= reqSegs && sim.subcenters.Count >= reqSubs && mAge >= reqMon;
                    },
                    getProgress = sim =>
                    {
                        bool bay = IsBayActive(sim);
                        int reqSegs = bay ? 1050 : 2400;
                        int reqSubs = bay ? 1 : 2;
                        int farTotal = sim.corridorOrder.Count;
                        int farActive = Mathf.Max(0, sim.activatedHubIndices.Count - 1);
                        int innerBuilt = CountInnerModernBuilt(sim, bay ? 4200f : 3600f);
                        return $"远郊小镇 {farActive}/{farTotal} · 主城 {innerBuilt}/{reqSegs} · 副中心 {sim.subcenters.Count}/{reqSubs}";
                    },
                },
                new StageDef
                {
                    id = "T09", code = "09", name = "现代高速按需蓝图规划与修建", era = "modern",
                    desc = "城市成型后按真实拥堵痛点逐条出 C1 Hermite 蓝图 → 施工 → 永久锁定",
                    canAdvance = sim =>
                    {
                        int farTotal = sim.corridorOrder.Count;
                        int builtC = sim.field.highwayNet.corridorSeq;
                        return builtC >= farTotal + 2 && sim.field.highwayNet.plannedCorridors.Count == 0;
                    },
                    getProgress = sim =>
                    {
                        int farTotal = sim.corridorOrder.Count;
                        int builtC = sim.field.highwayNet.corridorSeq;
                        int bpN = sim.field.highwayNet.plannedCorridors.Count;
                        return $"高速走廊 {builtC}/{farTotal + 2} 条 · 施工蓝图 {bpN} 条";
                    },
                },
                new StageDef
                {
                    id = "T10", code = "10", name = "多核稳态与绕城高速走廊合龙", era = "modern",
                    desc = "主城有机绕城高速合龙 + 卫星镇稀疏走廊稳态成型",
                    canAdvance = _ => false,
                    getProgress = sim => $"高速 {sim.stats.highways} 段 · 3向{sim.stats.jct3Way}/4向{sim.stats.jct4Way} · IC {sim.stats.serviceICs}",
                },
            };
        }

        public void Reset(string mode = "era_evolution")
        {
            this.mode = mode;
            var all = CreateStageDefinitions();
            if (mode == "medieval") stages = all.GetRange(0, 5);
            else if (mode == "modern") stages = all.GetRange(6, all.Count - 6);
            else stages = all;

            for (int i = 0; i < stages.Count; i++)
            {
                stages[i].status = i == 0 ? "active" : "pending";
                stages[i].triggerMonth = i == 0 ? 1 : 0;
                stages[i].triggerYear = i == 0 ? 1 : 0;
                stages[i].triggerMonthOfYear = i == 0 ? 1 : 0;
            }
            currentIndex = 0;
        }

        public StageDef Current => stages.Count > 0 ? stages[Mathf.Clamp(currentIndex, 0, stages.Count - 1)] : null;
        public string CurrentId => Current != null ? Current.id : "T01";

        public StageDef FindStage(string id)
        {
            for (int i = 0; i < stages.Count; i++) if (stages[i].id == id) return stages[i];
            return null;
        }

        public bool HasReached(string stageId)
        {
            for (int i = 0; i < stages.Count; i++)
                if (stages[i].id == stageId) return currentIndex >= i;
            return false;
        }

        public bool IsAt(string stageId) => Current != null && Current.id == stageId;

        public bool Tick(PureRoadGrowthSim sim)
        {
            var cur = Current;
            if (cur == null) return false;
            if (currentIndex < stages.Count - 1 && cur.canAdvance != null && cur.canAdvance(sim))
            {
                cur.status = "done";
                currentIndex++;
                var next = stages[currentIndex];
                next.status = "active";
                next.triggerMonth = sim.totalMonths;
                next.triggerYear = sim.year;
                next.triggerMonthOfYear = sim.month;
                next.onEnter?.Invoke(sim);
                return true;
            }
            return false;
        }

        public List<StageSnapshot> GetSnapshot(PureRoadGrowthSim sim)
        {
            var list = new List<StageSnapshot>(stages.Count);
            for (int i = 0; i < stages.Count; i++)
            {
                var st = stages[i];
                list.Add(new StageSnapshot
                {
                    id = st.id, code = st.code, name = st.name, era = st.era, desc = st.desc, status = st.status,
                    isCurrent = i == currentIndex,
                    triggerLabel = st.triggerMonth > 0 ? $"第{st.triggerYear}年{st.triggerMonthOfYear}月" : "",
                    progress = (i == currentIndex && st.getProgress != null) ? st.getProgress(sim) : "",
                });
            }
            return list;
        }
    }
}
