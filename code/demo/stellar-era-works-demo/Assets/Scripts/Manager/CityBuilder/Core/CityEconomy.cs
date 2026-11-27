using UnityEngine;

namespace CityBuilder.Core
{
    /// <summary>
    /// 人口 / 木材 / 四项需求。需求公式与 JS 原型对齐：
    /// 住宅=未住满比例；商业、工作在住房率 ≥16% 后解锁；精神在前三项满足后才解锁。
    /// </summary>
    public sealed class CityEconomy
    {
        public int Wood;
        public int Housed;
        public int HousesBuilt;
        public int ActiveWorkers;

        public float HousingRatio;
        public float DemRes;
        public float DemCom;
        public float DemWork;
        public float DemSpirit;

        public bool ComUnlocked;
        public bool WorkUnlocked;
        public bool SpiritUnlocked;
        public bool WoodShortage;

        public int WoodDelivered;
        public int TreesCut;

        public void Reset()
        {
            Wood = CityConfig.WoodInit;
            Housed = 0;
            HousesBuilt = 0;
            ActiveWorkers = 0;
            HousingRatio = 0f;
            DemRes = 100f;
            DemCom = 0f;
            DemWork = 0f;
            DemSpirit = 0f;
            ComUnlocked = false;
            WorkUnlocked = false;
            SpiritUnlocked = false;
            WoodShortage = false;
            WoodDelivered = 0;
            TreesCut = 0;
        }

        public void Recompute(int builtHouses, int activeWorkers, bool shortage)
        {
            HousesBuilt = builtHouses;
            ActiveWorkers = activeWorkers;
            Housed = Mathf.Min(CityConfig.TotalPopulation, builtHouses * CityConfig.CapacityPerHouse);
            HousingRatio = Housed / (float)CityConfig.TotalPopulation;

            ComUnlocked = HousingRatio >= 0.16f;
            WorkUnlocked = HousingRatio >= 0.16f;

            DemRes = Mathf.Round((1f - HousingRatio) * 100f);
            // 说明：JS 原型的商业/工作需求随人口「上升」，与其自身的解锁规则（demCom≤20、demWork≤20）
            // 互相矛盾，精神条永远无法解锁。这里按规则本意改成「未满足需求量」：
            // 已住人口越多、在岗越忙 → 剩余需求越低，住满时三项同时达标，精神条才会解锁。
            DemCom = ComUnlocked ? Mathf.Clamp(Mathf.Round((1f - HousingRatio) * 60f + 10f), 0f, 90f) : 0f;
            DemWork = WorkUnlocked
                ? Mathf.Clamp(Mathf.Round((1f - HousingRatio) * 70f + activeWorkers * 0.5f), 0f, 88f)
                : 0f;

            SpiritUnlocked = ComUnlocked && WorkUnlocked &&
                             DemRes <= 15f && DemCom <= 20f && DemWork <= 20f;
            DemSpirit = SpiritUnlocked
                ? Mathf.Clamp(Mathf.Round(HousingRatio * 100f * 0.55f), 0f, 100f)
                : 0f;

            WoodShortage = shortage;
        }
    }
}
