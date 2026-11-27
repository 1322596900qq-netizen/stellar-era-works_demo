using UnityEngine;
using CityBuilder.Core;

namespace CityBuilder.UnityView
{
    /// <summary>
    /// 100 名居民表现：复用工程已有 Resources/Villagers 角色 Prefab + VillagerGaitRig 步态，
    /// 逻辑位置完全由 CitySimulation 驱动。
    /// </summary>
    public sealed class CityVillagerView : MonoBehaviour
    {
        CitySimulation _sim;
        GameObject[] _hosts;
        VillagerGaitRig[] _rigs;
        VillagerGaitParams _gait;

        public int Spawned { get; private set; }

        public static CityVillagerView Create(Transform parent, CitySimulation sim)
        {
            var go = new GameObject("CityVillagers");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<CityVillagerView>();
            v._sim = sim;
            v.SpawnAll();
            return v;
        }

        void SpawnAll()
        {
            _gait = VillagerGaitParams.Default;
            int n = _sim.Agents.Count;
            _hosts = new GameObject[n];
            _rigs = new VillagerGaitRig[n];
            for (int i = 0; i < n; i++)
            {
                GameObject host = VillagerRoster.Spawn(i, transform, Vector3.zero, 0f, out _, out _);
                if (host == null) break;
                var rig = new VillagerGaitRig();
                rig.Bind(host.transform);
                _hosts[i] = host;
                _rigs[i] = rig;
                Spawned++;
            }
        }

        public void Sync()
        {
            if (_hosts == null) return;
            var agents = _sim.Agents;
            int n = Mathf.Min(agents.Count, _hosts.Length);
            for (int i = 0; i < n; i++)
            {
                var a = agents[i];
                var host = _hosts[i];
                if (host == null) continue;

                float y = CityHeightField.Sample(a.Pos);
                float bob = 0f;
                float weight = a.GaitWeight;
                if (a.State == AgentState.Working)
                {
                    weight = 0.18f;
                    bob = Mathf.Sin(_sim.SimTime * 7f + a.Id) * 0.05f;
                }
                host.transform.localPosition = new Vector3(a.Pos.x, y + 0.02f + bob, a.Pos.y);
                host.transform.localRotation = Quaternion.Euler(0f, a.Yaw, 0f);

                var rig = _rigs[i];
                if (rig != null && rig.Bound)
                {
                    float phase = Mathf.Repeat(a.GaitPhase / (Mathf.PI * 2f), 1f);
                    rig.Apply(_gait, host.transform.right, Vector3.up, phase, weight);
                }
            }
        }
    }
}
