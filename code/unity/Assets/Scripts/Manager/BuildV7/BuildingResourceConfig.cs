// BuildV7 · 资源与 6 阶段分层配置
using System;
using System.Collections.Generic;
using UnityEngine;

namespace BuildV7
{
    public enum ResourceKind { Wood = 0, Plank = 1, Shingle = 2 }

    [Serializable]
    public class BuildStageConfig
    {
        public string title;
        public string description;
        public float startPct;
        public float endPct;
        public ResourceKind resource;
        public int amount;

        public string ResourceName
        {
            get
            {
                switch (resource)
                {
                    case ResourceKind.Wood: return "木材";
                    case ResourceKind.Plank: return "木板";
                    default: return "木瓦";
                }
            }
        }
    }

    public class BuildingResourceConfig : MonoBehaviour
    {
        public List<BuildStageConfig> stages = new List<BuildStageConfig>();

        public int TotalRequired
        {
            get
            {
                int total = 0;
                foreach (var s in stages) total += s.amount;
                return total;
            }
        }

        public void ResetToDefault()
        {
            stages = new List<BuildStageConfig>
            {
                new BuildStageConfig
                {
                    title = "阶段 0 · 蓝图规划",
                    description = "1㎡ 占地网格 + 全息蓝图虚影",
                    startPct = 0f, endPct = 0f, resource = ResourceKind.Wood, amount = 0
                },
                new BuildStageConfig
                {
                    title = "阶段 1 · 地基木料与立柱打桩",
                    description = "工地木料堆、室内木地板、6 根承重圆木立柱与后山墙中柱",
                    startPct = 0f, endPct = 18f, resource = ResourceKind.Wood, amount = 8
                },
                new BuildStageConfig
                {
                    title = "阶段 2 · 横梁与人字屋架",
                    description = "左右纵梁、屋脊主梁、4 组人字椽子屋架与麻绳结",
                    startPct = 18f, endPct = 38f, resource = ResourceKind.Wood, amount = 10
                },
                new BuildStageConfig
                {
                    title = "阶段 3 · 四面封闭木板墙",
                    description = "竖排粗木板墙、门框 1.4×2.15m、暖光十字小窗与铰链木门",
                    startPct = 38f, endPct = 60f, resource = ResourceKind.Plank, amount = 16
                },
                new BuildStageConfig
                {
                    title = "阶段 4 · 叠压木瓦屋顶",
                    description = "5 排木瓦从檐口向上逐排落位",
                    startPct = 60f, endPct = 78f, resource = ResourceKind.Shingle, amount = 14
                },
                new BuildStageConfig
                {
                    title = "阶段 5 · 屋脊加固",
                    description = "屋脊木盖板、防风压木杆与屋脊麻绳结",
                    startPct = 78f, endPct = 90f, resource = ResourceKind.Wood, amount = 4
                },
                new BuildStageConfig
                {
                    title = "阶段 6 · 雨棚与农具杂物",
                    description = "左侧小雨棚、3 只品字形木桶、入口木箱与室内暖光灯笼",
                    startPct = 90f, endPct = 100f, resource = ResourceKind.Wood, amount = 4
                }
            };
        }

        public BuildStageConfig StageAt(float pct)
        {
            for (int i = 1; i < stages.Count; i++)
            {
                if (pct >= stages[i].startPct && pct < stages[i].endPct) return stages[i];
            }
            return stages[stages.Count - 1];
        }

        public int StageIndexAt(float pct)
        {
            if (pct <= 0f) return 0;
            for (int i = 1; i < stages.Count; i++)
            {
                if (pct >= stages[i].startPct && pct < stages[i].endPct) return i;
            }
            return stages.Count - 1;
        }

        /// <summary>把某个阶段内部的交付比例换算为该资源实际已交付数量。</summary>
        public int DeliveredInStage(int stageIndex, float stageLocal01)
        {
            if (stageIndex < 0 || stageIndex >= stages.Count) return 0;
            var s = stages[stageIndex];
            return Mathf.Clamp(Mathf.RoundToInt(s.amount * Mathf.Clamp01(stageLocal01)), 0, s.amount);
        }

        /// <summary>全局已交付资源（用于 HUD 显示）。</summary>
        public int DeliveredTotal(float pct)
        {
            int sum = 0;
            for (int i = 1; i < stages.Count; i++)
            {
                var s = stages[i];
                if (pct >= s.endPct) sum += s.amount;
                else if (pct > s.startPct)
                    sum += Mathf.RoundToInt(s.amount * ((pct - s.startPct) / Mathf.Max(0.01f, s.endPct - s.startPct)));
            }
            return sum;
        }
    }
}
