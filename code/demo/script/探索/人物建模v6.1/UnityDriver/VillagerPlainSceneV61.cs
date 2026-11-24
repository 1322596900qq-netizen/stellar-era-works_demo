// 【人物建模 v6.1】平原行走场景装配（材质哑光 + 柔和天空补光修复版）
//
// 接入方式：
//   1. 把 10 个新版垂臂贴面眼 FBX 放到 Assets/Resources/Villagers/（Villager_M01 ~ Villager_F05）
//   2. 把本脚本与 VillagerWalkDriverV61.cs 拷进 Assets/Scripts/（任意空场景都可以）
//   3. 直接 Play：自动生成草地平原、柔和三色天空光、哑光材质修正，排布 5 男 5 女两排村民自然走来

using UnityEngine;
using UnityEngine.Rendering;

namespace ChibiV61
{
    public class VillagerPlainSceneV61 : MonoBehaviour
    {
        static readonly string[] VillagerIds =
        {
            "Villager_M01", "Villager_M02", "Villager_M03", "Villager_M04", "Villager_M05",
            "Villager_F01", "Villager_F02", "Villager_F03", "Villager_F04", "Villager_F05",
        };

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Bootstrap()
        {
            if (GameObject.Find("V61_PlainScene") != null) return;

            GameObject root = new GameObject("V61_PlainScene");

            SetupSoftLighting();
            BuildGround(root.transform);

            const float rowZ = -6f;          // 男排起点（远），女排再远 7 米
            const float gapX = 1.8f;
            const float walkTime = 8f;       // 观察窗（秒）
            int index = 0;
            for (int row = 0; row < 2; row++)
            {
                for (int i = 0; i < 5; i++)
                {
                    string id = VillagerIds[row * 5 + i];
                    GameObject prefab = Resources.Load<GameObject>("Villagers/" + id);
                    if (prefab == null)
                    {
                        Debug.LogWarning($"[V61] Resources 里找不到 Villagers/{id}，跳过");
                        continue;
                    }
                    Vector3 pos = new Vector3((i - 2) * gapX, 0f, rowZ - row * 7f);
                    GameObject villager = Instantiate(prefab, pos, Quaternion.identity, root.transform);
                    villager.name = id;

                    // 将 FBX 导入后默认偏油亮的材质压回 Blender 同款哑光黏土质感
                    ApplyMatteClayMaterials(villager);

                    var driver = villager.GetComponent<VillagerWalkDriverV61>();
                    if (driver == null) driver = villager.AddComponent<VillagerWalkDriverV61>();
                    driver.phase = (index * 0.37f) % 1f;
                    driver.groundY = 0f;
                    driver.walkSpeed = 1f;   // 几何精确速度（步幅联动），勿随意改
                    driver.armsDownRestPose = true;
                    index++;
                }
            }

            if (index == 0)
            {
                Debug.LogWarning("[V61] 一个村民都没加载到：请把 10 个 FBX 放进 Assets/Resources/Villagers/");
            }

            // 主相机放到人群前方上方，看向朝镜头走来的人群
            Camera cam = Camera.main;
            if (cam != null)
            {
                cam.transform.position = new Vector3(0f, 2.4f, 8.6f);
                cam.transform.rotation = Quaternion.LookRotation(new Vector3(0f, -0.25f, -1f), Vector3.up);
                var follow = cam.gameObject.AddComponent<VillagerCameraFollowV61>();
                follow.target = root.transform;
            }

            Debug.Log($"[V61] 平原行走场景就绪：{index} 位村民，行走 {walkTime} 秒后自动停止");
        }

        /// <summary>还原 Blender 棚拍柔和补光，避免单盏硬平行光造成阴影发黑与肤色偏橙红。</summary>
        static void SetupSoftLighting()
        {
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.84f, 0.88f, 0.93f);
            RenderSettings.ambientEquatorColor = new Color(0.76f, 0.74f, 0.70f);
            RenderSettings.ambientGroundColor = new Color(0.56f, 0.60f, 0.48f);

            Light[] lights = Object.FindObjectsByType<Light>(FindObjectsSortMode.None);
            foreach (var l in lights)
            {
                if (l.type == LightType.Directional)
                {
                    l.color = new Color(1.0f, 0.97f, 0.91f);
                    l.intensity = Mathf.Min(l.intensity, 1.05f);
                    l.shadowStrength = 0.45f;
                }
            }
        }

        /// <summary>修正 FBX 导入后的塑料高光，把衣服和皮肤的光滑度压回哑光黏土范围。</summary>
        static void ApplyMatteClayMaterials(GameObject villager)
        {
            foreach (var rend in villager.GetComponentsInChildren<Renderer>(true))
            {
                var mats = rend.materials;
                for (int i = 0; i < mats.Length; i++)
                {
                    var m = mats[i];
                    if (m == null) continue;

                    // 铁盔/金属保持适度微光，其余布料与皮肤压成柔和哑光
                    bool isSteel = m.name.Contains("Steel");
                    float smoothness = isSteel ? 0.55f : 0.18f;

                    if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", smoothness);
                    if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", smoothness);
                    if (m.HasProperty("_SpecularHighlights") && !isSteel)
                    {
                        m.SetFloat("_SpecularHighlights", 0.35f);
                    }
                }
            }
        }

        static void BuildGround(Transform parent)
        {
            var shader = Shader.Find("Universal Render Pipeline/Lit");
            if (shader == null) shader = Shader.Find("Standard");
            var mat = new Material(shader);
            var grassColor = new Color(0.55f, 0.61f, 0.43f);
            if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", grassColor);
            if (mat.HasProperty("_Color")) mat.SetColor("_Color", grassColor);
            if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", 0.10f);
            if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.10f);

            var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "Plain_Ground";
            ground.transform.SetParent(parent, false);
            ground.transform.localScale = new Vector3(6f, 1f, 5f);   // 60m x 50m
            ground.GetComponent<Renderer>().sharedMaterial = mat;
        }
    }

    /// 轻量跟随：相机随人群前进方向缓慢移动，保持人群在画面中。
    public class VillagerCameraFollowV61 : MonoBehaviour
    {
        public Transform target;
        public float followSpeed = 0.63f;   // 对齐步幅联动速度 0.63 m/s

        void LateUpdate()
        {
            if (target == null) return;
            Vector3 p = transform.position;
            p.z += followSpeed * Time.deltaTime;
            transform.position = p;
        }
    }
}