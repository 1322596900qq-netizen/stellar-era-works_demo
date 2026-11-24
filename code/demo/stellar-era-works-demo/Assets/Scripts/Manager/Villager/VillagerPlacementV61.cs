// 【Demo6 放置人】运行时功能：IMGUI 按钮 + 左键在星球地面放置村民（最多 10 个）
//
// 放置规则（与树木一致，禁止写死半径）：
//   1. 左键射线与「基准球面」(radius) 数学求交 → 得到地心连线方向（不依赖物理 collider）；
//   2. dir 交给 PlanetManager.SampleGround() → 三角面重心插值的**真实地表高程** elevation
//      （坑比基准面低、山比基准面高，全部贴合实际地形，绝不是理想球面投影）；
//   3. 位置 = planet.TransformPoint(dir × (radius + elevation))，up = 地心连线方向 → 脚站在地面上。
//
// UI 采用工程同款 IMGUI（OnGUI），避免 uGUI 包依赖。
// 装配：RuntimeInitializeOnLoadMethod 自动执行，只在 Demo6 场景生效。

using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ChibiV61
{
    public class VillagerPlacementV61 : MonoBehaviour
    {
        const int MaxVillagers = 10;
        const string ResDir = "Villagers/";

        static readonly string[] VillagerIds =
        {
            "Villager_M01", "Villager_M02", "Villager_M03", "Villager_M04", "Villager_M05",
            "Villager_F01", "Villager_F02", "Villager_F03", "Villager_F04", "Villager_F05",
        };

        // 与 Gemini Chibi_Foundation_Villagers_V61_r10.py build_palette() 同源的 sRGB hex
        // （FBX 导出的线性色被 Unity 按 sRGB 二次转换会偏橙，按名字重赋同源色）
        static readonly Dictionary<string, string> MatHex = new Dictionary<string, string>
        {
            { "Mat_Skin", "#F2B47E" }, { "Mat_Villager_Face", "#F2B47E" },
            { "Mat_Eye", "#3E241B" }, { "Mat_Linen", "#ECE1CC" }, { "Mat_WhiteApron", "#F4EFE6" },
            { "Mat_Straw", "#D8B36A" }, { "Mat_MossGreen", "#5A744D" }, { "Mat_SageGreen", "#6C896C" },
            { "Mat_ForestShawl", "#3E5B50" }, { "Mat_RussetRed", "#A84A3A" }, { "Mat_BrickDress", "#B95845" },
            { "Mat_Ochre", "#C89340" }, { "Mat_Mustard", "#B88435" }, { "Mat_Cobalt", "#3B5A87" },
            { "Mat_DustyBlue", "#527292" }, { "Mat_SlatePants", "#46505E" }, { "Mat_Plum", "#7D4E6B" },
            { "Mat_Charcoal", "#423F3D" }, { "Mat_EarthBrown", "#5D4535" }, { "Mat_Leather", "#543624" },
            { "Mat_Boot", "#442C1E" }, { "Mat_GoldTrim", "#D4A34A" }, { "Mat_Steel", "#838E9A" },
            { "Mat_HairBrown", "#6A4631" }, { "Mat_HairDark", "#3A2B24" },
            { "Mat_HairAuburn", "#964C34" }, { "Mat_HairBlonde", "#D9AE5B" },
        };

        PlanetManager _planet;
        Camera _cam;
        string _hint = "";
        readonly List<GameObject> _placed = new List<GameObject>();
        bool _placing;
        Rect _btnRect;
        bool _pointerOverUi;
        int _uiClickFrame = -1;

        public int PlacedCount => _placed.Count;

        /// <summary>取第 i 个已放置村民（0 基）；供调试截图 / 后续行为系统遍历。</summary>
        public GameObject GetPlacedAt(int i) => (i >= 0 && i < _placed.Count) ? _placed[i] : null;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Bootstrap()
        {
            string scene = SceneManager.GetActiveScene().name;
            if (!scene.Contains("Demo6")) return;               // 只在 Demo6 生效
            if (FindObjectOfType<VillagerPlacementV61>() != null) return;
            var go = new GameObject("VillagerPlacementV61");
            go.AddComponent<VillagerPlacementV61>();
        }

        void TogglePlacing()
        {
            if (_planet == null || !_planet.IsBuilt)
            {
                _hint = "星球尚未生成，稍等……";
                return;
            }
            if (_placed.Count >= MaxVillagers)
            {
                _hint = "已达上限 10 人";
                return;
            }
            _placing = !_placing;
            _uiClickFrame = Time.frameCount;      // 本帧的这次点击只算 UI，不算放置
            _hint = _placing ? "放置模式：左键点击地面放置村民（最多 " + MaxVillagers + " 个）" : "";
        }

        void OnGUI()
        {
            if (_planet == null) _planet = FindObjectOfType<PlanetManager>();
            string btnLabel = _placing ? "放置中…点击退出" : "放置人 (" + _placed.Count + "/10)";
            _btnRect = new Rect((Screen.width - 240f) * 0.5f, 20f, 240f, 44f);

            // IMGUI 与 Update 同一帧：记录指针是否在按钮上，避免「点按钮顺便放了一个人」
            var e = Event.current;
            if (e != null)
                _pointerOverUi = _btnRect.Contains(e.mousePosition);
            else
                _pointerOverUi = false;

            if (GUI.Button(_btnRect, btnLabel)) TogglePlacing();
            if (!string.IsNullOrEmpty(_hint))
            {
                var style = new GUIStyle(GUI.skin.label) { alignment = TextAnchor.MiddleCenter, fontSize = 20 };
                style.normal.textColor = new Color(1f, 0.95f, 0.72f);
                GUI.Label(new Rect((Screen.width - 800f) * 0.5f, 72f, 800f, 34f), _hint, style);
            }
        }

        void Update()
        {
            if (!_placing || _planet == null || !_planet.IsBuilt) return;
            if (Time.frameCount == _uiClickFrame) return;      // 切模式的那一下不放置
            if (_pointerOverUi) return;                        // 指针在按钮上不放置
            if (_cam == null) _cam = Camera.main;
            if (_cam == null) return;

            if (Input.GetMouseButtonDown(0) && _placed.Count < MaxVillagers)
            {
                Ray ray = _cam.ScreenPointToRay(Input.mousePosition);
                if (TryGetGroundDir(ray, out Vector3 dirLocal))
                {
                    var go = PlaceVillagerAt(dirLocal);
                    if (go != null)
                    {
                        _hint = _placed.Count >= MaxVillagers
                            ? "已放满 10 人"
                            : "已放置 " + _placed.Count + "/" + MaxVillagers + "，继续左键放置";
                    }
                }
            }
        }

        /// <summary>屏幕射线 → 基准球面交点 → 地心连线方向（本地坐标）。miss 返回 false。</summary>
        bool TryGetGroundDir(Ray ray, out Vector3 dirLocal)
        {
            dirLocal = Vector3.zero;
            Vector3 oc = ray.origin - transform.position;
            float b = Vector3.Dot(oc, ray.direction);
            float c = Vector3.Dot(oc, oc) - _planet.radius * _planet.radius;
            float disc = b * b - c;
            if (disc < 0f) return false;                        // 射线没打到星球
            float t = -b - Mathf.Sqrt(disc);
            if (t < 0f) return false;
            Vector3 hit = ray.origin + ray.direction * t;
            dirLocal = _planet.transform.InverseTransformDirection((hit - transform.position).normalized);
            return true;
        }

        /// <summary>
        /// 沿地心连线放置一个村民（核心 API，UI 左键与截图脚本共用）。
        /// dirLocal：星球本地坐标的单位方向。位置取 SampleGround 的真实地表高程，脚贴地面。
        /// </summary>
        public GameObject PlaceVillagerAt(Vector3 dirLocal)
        {
            if (_planet == null || !_planet.IsBuilt) _planet = FindObjectOfType<PlanetManager>();
            if (_planet == null || !_planet.IsBuilt) { Debug.LogWarning("[Place] 星球未生成"); return null; }
            if (_placed.Count >= MaxVillagers) { Debug.LogWarning("[Place] 已达上限 10 人"); return null; }

            dirLocal = dirLocal.normalized;
            var g = _planet.SampleGround(dirLocal);
            if (!g.valid) { Debug.LogWarning("[Place] 采样失败"); return null; }
            if (g.wet) { _hint = "该处是水面，禁止放置"; return null; }

            // 位置 = 地心连线 × (基准半径 + 真实地表高程)，绝不写死半径
            // 微沉 2cm：三角面插值高程与网格表面在斜面上有极小误差，略沉可避免脚底悬空
            Vector3 posLocal = dirLocal * (_planet.radius + g.elevation - 0.02f);
            Vector3 pos = _planet.transform.TransformPoint(posLocal);
            Vector3 up = _planet.transform.TransformDirection(dirLocal);

            string id = VillagerIds[_placed.Count % VillagerIds.Length];
            var prefab = Resources.Load<GameObject>(ResDir + id);
            if (prefab == null) { Debug.LogError("[Place] Resources 缺少 " + ResDir + id); return null; }
            var go = Instantiate(prefab, pos, GroundRotation(up));
            go.name = "Villager_" + _placed.Count.ToString("00") + "_" + id;
            ApplyHexColors(go);
            _placed.Add(go);
            Debug.Log("[Place] " + go.name + " @ elev=" + g.elevation.ToString("F1") + "m grass=" + g.grass.ToString("F2"));
            return go;
        }

        /// <summary>
        /// 地心姿态：局部 +Y 对齐地心连线（脚踩地面），+Z 保持稳定的切向朝向。
        /// 旧写法 Quaternion.LookRotation(Cross(up, Vector3.right), up) 在 up≈±X 时叉积退化，
        /// 会造成村民随机翻转；这里先投影一个参考方向到切平面，再构造无 roll 的旋转。
        /// </summary>
        static Quaternion GroundRotation(Vector3 up)
        {
            up = up.normalized;
            Vector3 fwd = Vector3.ProjectOnPlane(Vector3.forward, up);
            if (fwd.sqrMagnitude < 1e-4f) fwd = Vector3.ProjectOnPlane(Vector3.right, up);
            if (fwd.sqrMagnitude < 1e-4f) fwd = Vector3.ProjectOnPlane(Vector3.up, up);
            fwd.Normalize();
            return Quaternion.LookRotation(fwd, up);
        }

        static void ApplyHexColors(GameObject go)
        {
            foreach (var rend in go.GetComponentsInChildren<Renderer>(true))
            {
                var mats = rend.materials;
                bool changed = false;
                for (int i = 0; i < mats.Length; i++)
                {
                    var m = mats[i];
                    if (m == null) continue;
                    string core = m.name.Replace(" (Instance)", "").Trim();
                    if (!MatHex.TryGetValue(core, out string hex)) continue;
                    Color c = HexColor(hex);
                    if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
                    if (m.HasProperty("_Color")) m.SetColor("_Color", c);
                    changed = true;
                }
                if (changed) rend.materials = mats;
            }
        }

        static Color HexColor(string hex)
        {
            hex = hex.TrimStart('#');
            return new Color(
                System.Convert.ToInt32(hex.Substring(0, 2), 16) / 255f,
                System.Convert.ToInt32(hex.Substring(2, 2), 16) / 255f,
                System.Convert.ToInt32(hex.Substring(4, 2), 16) / 255f);
        }
    }
}
