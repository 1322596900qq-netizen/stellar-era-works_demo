// BuildV7 · 1:1 比例参考小人（直接复用工程内 Resources/Villagers/Villager_M01.fbx）
using UnityEngine;

namespace BuildV7
{
    public class VillagerDemoActor : MonoBehaviour
    {
        public GameObject ModelRoot { get; private set; }
        public float targetBodyHeight = 1.76f;
        public bool Loaded { get; private set; }

        public Vector3 outPos;
        public Vector3 doorFrontPos;
        public Vector3 insidePos;
        public float walkU;                    // 0=门外站位, 1=屋内
        public bool Walking { get; private set; }
        float _baseYaw = -20f;

        public void EnsureLoaded()
        {
            if (Loaded) return;
            // 2026-12-04：比例参考小人同样换成城镇方块人 v3.0（农夫，1.79m）
            var blocky = Stellar.TownCharacters.TownVillagerFactory.SpawnHost(
                Stellar.TownCharacters.TownVillagerFactory.RoleForLegacyIndex(0),
                transform, Vector3.zero, 0f, out float h, out _);
            if (blocky != null)
            {
                ModelRoot = blocky;
                ModelRoot.name = "Villager_Blocky_M01";
                targetBodyHeight = h;
                Loaded = true;
                return;
            }

            var prefab = Resources.Load<GameObject>("Villagers/Villager_M01");
            if (prefab == null)
            {
                Debug.LogWarning("[BuildV7] Villager_M01.fbx 未找到，使用胶囊体占位。");
                ModelRoot = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                DestroyImmediate(ModelRoot.GetComponent<Collider>());
                ModelRoot.transform.SetParent(transform, false);
                ModelRoot.transform.localPosition = new Vector3(0f, 0.88f, 0f);
                Loaded = true;
                return;
            }

            ModelRoot = Instantiate(prefab, transform);
            ModelRoot.name = "Villager_M01";
            ModelRoot.transform.localPosition = Vector3.zero;
            ModelRoot.transform.localRotation = Quaternion.identity;

            // 关掉可能存在的 Animator，避免抢占姿态（本 Demo 用位移+起伏表现行走）
            foreach (var anim in ModelRoot.GetComponentsInChildren<Animator>(true))
                anim.enabled = false;

            NormalizeHeight();
            Loaded = true;
        }

        void NormalizeHeight()
        {
            // Villager_M01.fbx 导出时已是 1:1 真实米制（脚底 0.00m、裸头顶 1.76m、含草帽 1.90m）。
            // 不做任何缩放：保持 localScale = Vector3.one，仅把脚底对齐 y=0。
            ModelRoot.transform.localScale = Vector3.one;

            var renderers = ModelRoot.GetComponentsInChildren<Renderer>(true);
            if (renderers.Length == 0) return;
            var bounds = renderers[0].bounds;
            foreach (var r in renderers) bounds.Encapsulate(r.bounds);
            float bottom = bounds.min.y - transform.position.y;
            ModelRoot.transform.localPosition = new Vector3(0f, -bottom, 0f);
        }

        public void PlaceAt(Vector3 worldPos, float yawDeg)
        {
            transform.position = worldPos;
            transform.rotation = Quaternion.Euler(0f, yawDeg, 0f);
            _baseYaw = yawDeg;
            walkU = 0f;
            Walking = false;
        }

        public void SetPath(Vector3 outP, Vector3 doorP, Vector3 insideP)
        {
            outPos = outP;
            doorFrontPos = doorP;
            insidePos = insideP;
        }

        public void BeginWalk()
        {
            Walking = true;
            walkU = 0f;
        }

        /// <summary>确定性推进入住动画：先到门前，再穿过门洞进屋。</summary>
        public void Tick(float dt, float elapsed, float duration = 5.0f)
        {
            if (!Walking) return;
            walkU = Mathf.Clamp01(walkU + dt / Mathf.Max(0.1f, duration));

            Vector3 pos;
            float yaw;
            if (walkU < 0.4f)
            {
                float k = walkU / 0.4f;
                pos = Vector3.Lerp(outPos, doorFrontPos, k);
                // 模型默认朝向 -Z；进屋方向也是 -Z，因此行走时转到 0°
                yaw = Mathf.LerpAngle(_baseYaw, 180f, Mathf.Clamp01(k));
            }
            else
            {
                float k = (walkU - 0.4f) / 0.6f;
                pos = Vector3.Lerp(doorFrontPos, insidePos, k);
                yaw = 180f;
            }

            float bob = Mathf.Abs(Mathf.Sin(elapsed * 11f)) * 0.12f;
            transform.position = new Vector3(pos.x, bob, pos.z);
            transform.rotation = Quaternion.Euler(0f, yaw, 0f);
        }

        public void SnapInside()
        {
            Walking = false;
            walkU = 1f;
            transform.position = insidePos;
            transform.rotation = Quaternion.Euler(0f, 180f, 0f);
        }
    }
}
