using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Stellar.TownCharacters
{
    /// <summary>
    /// 把 v3.0 方块人接到工程里所有「老村民」出现的地方：
    /// 星球的放置人、城镇 demo 的居民、寻路 demo 的行人、建筑 demo 的访客……
    /// 对外只暴露一个 Transform 根 + 一个步态入口，旧的 VillagerGaitRig 会自动转接到这里。
    /// </summary>
    [DisallowMultipleComponent]
    public class TownVillagerActor : MonoBehaviour
    {
        static Material _sharedMat;

        Transform[] _joints;      // legL legR armL armR torso head
        Vector3[] _pivots;
        float _idlePhase;
        bool _drivenExternally;

        public float Height { get; private set; } = 1.79f;
        public int TriangleCount { get; private set; }
        public int RoleIndex { get; private set; }
        public bool Ready { get { return _joints != null; } }

        public static Material SharedMaterial
        {
            get
            {
                if (_sharedMat == null)
                {
                    var sh = Shader.Find("Stellar/BlockVillager");
                    _sharedMat = new Material(sh != null ? sh : Shader.Find("Standard")) { enableInstancing = true };
                    _sharedMat.name = "BlockVillager_Shared";
                }
                return _sharedMat;
            }
        }

        /// <summary>在 parent 下建一个方块人（model 根是 host 的子物体）。</summary>
        public static TownVillagerActor Build(Transform parent, int roleIndex, bool castShadow = true)
        {
            var role = TownRoleCatalog.Get(roleIndex);
            if (role == null) return null;

            var host = new GameObject("BlockVillager_" + role.num);
            host.transform.SetParent(parent, false);
            var actor = host.AddComponent<TownVillagerActor>();
            actor.RoleIndex = roleIndex;
            actor.BuildModel(castShadow);
            return actor;
        }

        void BuildModel(bool castShadow)
        {
            var parts = BlockCharacterBuilder.Build(TownRoleCatalog.Get(RoleIndex), false, false);
            _joints = new Transform[parts.Count];
            _pivots = new Vector3[parts.Count];

            int tris = 0;
            for (int i = 0; i < parts.Count; i++)
            {
                var go = new GameObject(parts[i].key);
                go.transform.SetParent(transform, false);
                go.transform.localPosition = parts[i].pivot;
                go.AddComponent<MeshFilter>().sharedMesh = parts[i].mesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = SharedMaterial;
                mr.shadowCastingMode = castShadow ? ShadowCastingMode.On : ShadowCastingMode.Off;
                mr.receiveShadows = true;
                _joints[i] = go.transform;
                _pivots[i] = parts[i].pivot;
                tris += parts[i].mesh.triangles.Length / 3;
            }

            TriangleCount = tris;
            Height = BlockCharacterBuilder.Height(TownRoleCatalog.Get(RoleIndex), false);
            _idlePhase = Random.value * Mathf.PI * 2f;
            Pose(0f, 0f, 21f, 18f, 0.015f, 2f, 0f);
        }

        void LateUpdate()
        {
            if (!Ready) return;
            if (_drivenExternally) { _drivenExternally = false; return; }
            // 没被外部步态驱动的（比如星球上摆着不动的村民）就轻微呼吸
            Pose(0f, 0f, 21f, 18f, 0.015f, 2f, _idlePhase + Time.time);
        }

        /// <summary>旧 VillagerGaitRig 转接进来：phase01 由真实位移推进，weight 0 即站姿。</summary>
        public void ApplyGait(VillagerGaitParams p, float phase01, float weight)
        {
            _drivenExternally = true;
            Pose(phase01, weight, p.ampThigh, p.ampArm, p.ampBob, p.spineLean, 0f);
        }

        /// <summary>纯站姿（带一点呼吸）。</summary>
        public void StandIdle()
        {
            _drivenExternally = true;
            Pose(0f, 0f, 21f, 18f, 0.015f, 2f, _idlePhase + Time.time);
        }

        void Pose(float phase01, float weight, float ampThigh, float ampArm, float ampBob, float spineLean, float idleTime)
        {
            if (_joints == null) return;

            float a = Mathf.Repeat(phase01, 1f) * Mathf.PI * 2f;
            float sL = Mathf.Sin(a);
            float sR = Mathf.Sin(a + Mathf.PI);

            float legL, legR, armL, armR, bob, lean, headYaw;
            if (idleTime > 0f)
            {
                float b = Mathf.Sin(idleTime * 1.6f);
                legL = 0f; legR = 0f;
                armL = b * 0.05f; armR = -b * 0.05f;
                bob = b * 0.008f;
                lean = 0f;
                headYaw = Mathf.Sin(idleTime * 0.55f) * 6f;
            }
            else
            {
                legL = ampThigh * sL * weight;
                legR = ampThigh * sR * weight;
                armL = -ampArm * sL * weight;
                armR = -ampArm * sR * weight;
                bob = ampBob * (0.5f + 0.5f * Mathf.Cos(2f * a)) * weight;
                lean = spineLean * weight;
                headYaw = -sL * 3f * weight;
            }

            Vector3 pos = _pivots[4] + Vector3.up * bob;
            _joints[4].localPosition = pos;
            _joints[4].localRotation = Quaternion.Euler(lean, 0f, 0f);

            _joints[0].localRotation = Quaternion.Euler(legL, 0f, 0f);
            _joints[1].localRotation = Quaternion.Euler(legR, 0f, 0f);
            _joints[2].localRotation = Quaternion.Euler(armL, 0f, 0f);
            _joints[3].localRotation = Quaternion.Euler(armR, 0f, 0f);

            // 头挂在躯干上，跟着躯干前倾走，额外给一点左右张望
            _joints[5].localPosition = _pivots[5];
            _joints[5].localRotation = Quaternion.Euler(-lean * 0.6f, headYaw, 0f);
        }
    }

    /// <summary>工程里各处统一从这里拿「新村民」。</summary>
    public static class TownVillagerFactory
    {
        /// <summary>10 位老村民 → 53 职业里的对应角色。</summary>
        public static readonly int[] LegacyEntryRoles =
        {
            4,   // M01 农夫   → 农夫（草帽）
            3,   // M02 伐木工 → 伐木工
            9,   // M03 铁匠   → 窑工/铁匠
            1,   // M04 木匠   → 木匠
            16,  // M05 卫兵   → 火枪兵
            0,   // F01 农妇   → 采集者
            5,   // F02 面包师 → 面包师
            11,  // F03 织布工 → 织布工
            10,  // F04 牧羊女 → 牧民
            32   // F05 草药师 → 医生/护士
        };

        public static int RoleForLegacyIndex(int index)
        {
            int i = ((index % LegacyEntryRoles.Length) + LegacyEntryRoles.Length) % LegacyEntryRoles.Length;
            return LegacyEntryRoles[i];
        }

        /// <summary>建一个方块人，返回它的 model 根（脚底 y=0）。</summary>
        public static Transform SpawnModel(Transform parent, int roleIndex)
        {
            var actor = TownVillagerActor.Build(parent, roleIndex);
            return actor != null ? actor.transform : null;
        }

        public static GameObject SpawnHost(int roleIndex, Transform parent, Vector3 localPos, float yawDeg,
            out float heightM, out int triangleCount)
        {
            var actor = TownVillagerActor.Build(parent, roleIndex);
            if (actor == null) { heightM = 0f; triangleCount = 0; return null; }
            actor.transform.localPosition = localPos;
            actor.transform.localRotation = Quaternion.Euler(0f, yawDeg, 0f);
            heightM = actor.Height;
            triangleCount = actor.TriangleCount;
            return actor.gameObject;
        }
    }
}
