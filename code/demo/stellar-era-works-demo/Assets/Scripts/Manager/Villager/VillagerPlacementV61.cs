// 【Demo6 放置人】运行时功能：显眼按钮 + V 热键 + 左键在星球地面放置村民（最多 10 个）
//
// 放置规则（与树木一致，禁止写死半径）：
//   1. 左键射线与「基准球面」(radius) 数学求交 → 得到地心连线方向（不依赖物理 collider）；
//   2. dir 交给 PlanetManager.SampleGround() → 三角面重心插值的**真实地表高程** elevation
//      （坑比基准面低、山比基准面高，全部贴合实际地形，绝不是理想球面投影）；
//   3. 位置 = planet.TransformPoint(dir × (radius + elevation))，up = 地心连线方向 → 脚站在地面上。
//
// 光照：FBX 材质存的是 Blender 的线性色，工程是 Gamma 空间 → 直接显示会偏暗。
//   这里按材质名重赋同源 sRGB hex，并给角色单独一层 + 相机跟随补光（只照角色，不影响星球），
//   再叠一点自发光兜底，保证任何角度都不是黑脸。
//
// UI：IMGUI（OnGUI），[DefaultExecutionOrder(2000)] 最后绘制，保证浮在其他 HUD 之上。
// 装配：RuntimeInitializeOnLoadMethod + sceneLoaded，Demo6 直接打开或从菜单加载都能出现。

using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ChibiV61
{
    [DefaultExecutionOrder(2000)]
    public class VillagerPlacementV61 : MonoBehaviour
    {
        const int MaxVillagers = 10;
        const int VillagerLayer = 6;          // TagManager 第 7 层（索引 6）命名为 Villager
        const string ResDir = "Villagers/";

        static readonly string[] VillagerIds =
        {
            "Villager_M01", "Villager_M02", "Villager_M03", "Villager_M04", "Villager_M05",
            "Villager_F01", "Villager_F02", "Villager_F03", "Villager_F04", "Villager_F05",
        };

        // 与 Gemini Chibi_Foundation_Villagers_V61_r10.py build_palette() 同源的 sRGB hex
        // （FBX 里的 _Color 是线性值，Gamma 工程直接显示会暗一档，必须按名字重赋 sRGB）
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
        Light _charFill;
        string _hint = "";
        readonly List<GameObject> _placed = new List<GameObject>();
        readonly Dictionary<Material, Color> _baseColors = new Dictionary<Material, Color>();
        float _lastBlueprintDesat = -1f;
        int _lastBlueprintCount = -1;
        bool _placing;
        Rect _btnRect;
        bool _pointerOverUi;
        int _uiClickFrame = -1;
        GUIStyle _btnStyle, _hintStyle, _panelStyle, _crossStyle, _toastStyle;
        float _toastUntil;
        bool _guiLogged;

        public int PlacedCount => _placed.Count;
        public bool IsPlacing => _placing;

        /// <summary>取第 i 个已放置村民（0 基）；供调试截图 / 后续行为系统遍历。</summary>
        public GameObject GetPlacedAt(int i) => (i >= 0 && i < _placed.Count) ? _placed[i] : null;

        static bool _hooked;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Bootstrap()
        {
            if (!_hooked)
            {
                _hooked = true;
                SceneManager.sceneLoaded += (s, m) => TryBootstrap(s);
            }
            TryBootstrap(SceneManager.GetActiveScene());
        }

        static void TryBootstrap(Scene scene)
        {
            if (!scene.IsValid() || string.IsNullOrEmpty(scene.name)) return;
            if (scene.name.IndexOf("Demo6", System.StringComparison.OrdinalIgnoreCase) < 0) return;
            if (FindObjectOfType<VillagerPlacementV61>() != null) return;
            var go = new GameObject("VillagerPlacementV61");
            go.AddComponent<VillagerPlacementV61>();
            Debug.Log("[Place] VillagerPlacementV61 bootstrapped in " + scene.name);
        }

        void Awake()
        {
            EnsureCharFill();
            _toastUntil = Time.time + 10f;      // 开局提示 10 秒，保证一眼看到按钮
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

            // 设置/资源层/昼夜等模态面板打开时不抢输入
            if (PlanetCameraInputController.SettingsOpen
                || PlanetResourceLayerOverlay.IsOpen
                || PlanetDayNightLayerOverlay.IsOpen
                || PlanetStripeDebugOverlay.IsOpen)
            {
                _pointerOverUi = false;
                return;
            }

            EnsureStyles();

            const float W = 360f, H = 64f, Margin = 26f;
            _btnRect = new Rect((Screen.width - W) * 0.5f, Screen.height - H - Margin, W, H);

            // 提示条（按钮上方）
            string tip = _placing
                ? (_hint.Length > 0 ? _hint : "左键点击地面放置村民")
                : "点下方按钮 或 按 V 进入放置模式（上限 10 人）";
            var tipRect = new Rect((Screen.width - 620f) * 0.5f, _btnRect.y - 46f, 620f, 34f);
            GUI.Box(tipRect, GUIContent.none, _panelStyle);
            GUI.Label(tipRect, tip, _hintStyle);

            // 主按钮：变色 + 大字，保证一眼能看到
            GUI.backgroundColor = _placing
                ? new Color(1f, 0.55f, 0.22f)
                : new Color(0.25f, 0.72f, 0.98f);
            if (GUI.Button(_btnRect, _placing ? "● 放置中（点此退出）" : "放置人  (" + _placed.Count + "/10)", _btnStyle))
                TogglePlacing();
            GUI.backgroundColor = Color.white;

            // 指针在按钮或提示条上都不算放置点击
            var e = Event.current;
            _pointerOverUi = e != null && (tipRect.Contains(e.mousePosition) || _btnRect.Contains(e.mousePosition));

            // 放置模式：鼠标位置画准星
            if (_placing && e != null)
            {
                var mr = new Rect(e.mousePosition.x - 16f, e.mousePosition.y - 16f, 32f, 32f);
                GUI.Label(mr, "+", _crossStyle);
            }

            // 开局提示：10 秒内常驻，明确告诉玩家按钮在哪
            if (Time.time < _toastUntil && !_placing)
            {
                var tr = new Rect((Screen.width - 700f) * 0.5f, Screen.height * 0.32f, 700f, 84f);
                GUI.Box(tr, GUIContent.none, _panelStyle);
                GUI.Label(tr, "要放人？按 V 或点屏幕底部中间的「放置人」按钮\n然后左键点地面（最多 10 人）", _toastStyle);
            }

            if (!_guiLogged)
            {
                _guiLogged = true;
                Debug.Log("[Place] OnGUI 已绘制：按钮 rect=" + _btnRect);
            }
        }

        void Update()
        {
            if (Input.GetKeyDown(KeyCode.V)) TogglePlacing();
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

        void LateUpdate()
        {
            // 角色补光跟随相机：始终从镜头方向补，脸不会黑
            EnsureCharFill();
            if (_cam == null) _cam = Camera.main;
            if (_charFill == null || _cam == null) return;
            _charFill.transform.rotation = Quaternion.LookRotation(_cam.transform.forward, _cam.transform.up);
        }

        /// <summary>确保角色补光存在（截图脚本在编辑模式下也要显式调一次）。</summary>
        public void EnsureCharFill()
        {
            if (_charFill != null) return;
            var go = new GameObject("VillagerFillLight");
            go.transform.SetParent(transform, false);
            _charFill = go.AddComponent<Light>();
            _charFill.type = LightType.Directional;
            _charFill.color = new Color(1f, 0.97f, 0.92f);
            _charFill.intensity = 0.40f;
            _charFill.shadows = LightShadows.None;
            _charFill.cullingMask = 1 << VillagerLayer;   // 只照角色层，不影响星球
        }

        void EnsureStyles()
        {
            if (_btnStyle != null) return;
            _btnStyle = new GUIStyle(GUI.skin.button)
            {
                fontSize = 24,
                fontStyle = FontStyle.Bold,
                alignment = TextAnchor.MiddleCenter,
            };
            _hintStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 18,
                alignment = TextAnchor.MiddleCenter,
            };
            _hintStyle.normal.textColor = new Color(1f, 0.95f, 0.78f);
            _panelStyle = new GUIStyle(GUI.skin.box);
            _crossStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 30,
                fontStyle = FontStyle.Bold,
                alignment = TextAnchor.MiddleCenter,
            };
            _crossStyle.normal.textColor = new Color(1f, 0.85f, 0.35f);
            _toastStyle = new GUIStyle(GUI.skin.label)
            {
                fontSize = 22,
                alignment = TextAnchor.MiddleCenter,
                wordWrap = true,
            };
            _toastStyle.normal.textColor = new Color(1f, 0.96f, 0.85f);
        }

        /// <summary>屏幕射线 → 与「真实高程场」迭代求交 → 落点方向（星球本地坐标）。miss 返回 false。</summary>
        bool TryGetGroundDir(Ray ray, out Vector3 dirLocal)
        {
            dirLocal = Vector3.zero;
            Transform tr = _planet.transform;
            Vector3 o = tr.InverseTransformPoint(ray.origin);
            Vector3 d = tr.InverseTransformDirection(ray.direction);
            if (d.sqrMagnitude < 1e-8f) return false;
            d.Normalize();

            float R = _planet.radius;
            if (!RaySphere(o, d, R, out float t)) return false;      // 先命中基准球，作为初值

            // 固定点迭代：每次用「当前方向的真实高程」重建目标半径，再沿射线重新求交。
            // 这样落点收敛到**鼠标射线真正打到的那块地表**（山比基准球高、坑比基准球低），
            // 而不是基准球面上偏后/偏前的位置 —— 之前「不在鼠标下面」就是缺了这一步。
            for (int i = 0; i < 8; i++)
            {
                Vector3 p = o + d * t;
                if (p.sqrMagnitude < 1e-6f) break;
                Vector3 dir = p.normalized;
                var g = _planet.SampleGround(dir);
                float target = R + (g.valid ? g.elevation : 0f);
                if (!RaySphere(o, d, target, out float t2)) break;
                if (Mathf.Abs(t2 - t) < 0.02f) { t = t2; break; }
                t = t2;
            }
            Vector3 hit = o + d * t;
            dirLocal = hit.normalized;
            return true;
        }

        /// <summary>屏幕坐标 → 地表落点方向（与左键放置同一套射线/高程迭代）。供自检与工具调用。</summary>
        public bool TryGetGroundDirFromScreen(Vector2 screenPos, out Vector3 dirLocal)
        {
            Camera cam = _cam != null ? _cam : Camera.main;
            if (cam == null) { dirLocal = Vector3.zero; return false; }
            return TryGetGroundDir(cam.ScreenPointToRay(screenPos), out dirLocal);
        }

        /// <summary>射线与以球心为原点的球求交（本地空间）；相机在球内时取远交点。</summary>
        static bool RaySphere(Vector3 o, Vector3 d, float r, out float t)
        {
            t = 0f;
            float b = Vector3.Dot(o, d);
            float c = Vector3.Dot(o, o) - r * r;
            float disc = b * b - c;
            if (disc < 0f) return false;
            float s = Mathf.Sqrt(disc);
            t = -b - s;
            if (t < 0f) t = -b + s;
            return t >= 0f;
        }

        /// <summary>经纬度（度）→ 星球本地单位方向。约定与 PlanetCameraManager 一致：lon=atan2(z,x)，lat=asin(y)。</summary>
        public static Vector3 LatLonToDir(float latDeg, float lonDeg)
        {
            float lat = latDeg * Mathf.Deg2Rad;
            float lon = lonDeg * Mathf.Deg2Rad;
            float cl = Mathf.Cos(lat);
            return new Vector3(cl * Mathf.Cos(lon), Mathf.Sin(lat), cl * Mathf.Sin(lon));
        }

        /// <summary>星球本地方向 → 经纬度（度）。</summary>
        public static void DirToLatLon(Vector3 dir, out float latDeg, out float lonDeg)
        {
            dir = dir.normalized;
            latDeg = Mathf.Asin(Mathf.Clamp(dir.y, -1f, 1f)) * Mathf.Rad2Deg;
            lonDeg = Mathf.Atan2(dir.z, dir.x) * Mathf.Rad2Deg;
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

            // 规范坐标：经纬度 + 该点真实高程（以后做网格/存档都用它，XYZ 只作派生）
            DirToLatLon(dirLocal, out float latDeg, out float lonDeg);
            float height = g.elevation;

            string id = VillagerIds[_placed.Count % VillagerIds.Length];
            // 2026-12-04：星球上放置的村民也换成城镇方块人 v3.0
            int roleIndex = Stellar.TownCharacters.TownVillagerFactory.RoleForLegacyIndex(_placed.Count);
            var go = Stellar.TownCharacters.TownVillagerFactory.SpawnHost(
                roleIndex, null, Vector3.zero, 0f, out _, out _);
            if (go == null)
            {
                var prefabFallback = Resources.Load<GameObject>(ResDir + id);
                if (prefabFallback == null) { Debug.LogError("[Place] 无法生成人物 " + id); return null; }
                go = Instantiate(prefabFallback);
            }
            go.name = "Villager_" + _placed.Count.ToString("00") + "_" + id;

            // ★ 挂到星球 transform 下：星球自转/拖拽时人物跟着一起转，不再「贴屏幕上漂走」。
            //   局部坐标 = 地心连线 ×（基准半径 + 该经纬度的真实高程），up = 地心连线。
            go.transform.SetParent(_planet.transform, false);
            go.transform.localRotation = GroundRotation(dirLocal);
            go.transform.localPosition = dirLocal * (_planet.radius + height - 0.02f);

            var site = go.AddComponent<VillagerSiteTag>();
            site.latDeg = latDeg;
            site.lonDeg = lonDeg;
            site.height = height;

            SetLayerRecursive(go, VillagerLayer);
            ApplyHexColors(go);
            _placed.Add(go);
            Debug.Log("[Place] " + go.name + " lat=" + latDeg.ToString("F3") + " lon=" + lonDeg.ToString("F3") +
                      " h=" + height.ToString("F1") + "m grass=" + g.grass.ToString("F2"));
            return go;
        }

        /// <summary>按经纬度放置（供以后网格/存档/程序化工具调用），返回实例。</summary>
        public GameObject PlaceAtLatLon(float latDeg, float lonDeg)
        {
            return PlaceVillagerAt(LatLonToDir(latDeg, lonDeg));
        }

        static void SetLayerRecursive(GameObject go, int layer)
        {
            go.layer = layer;
            foreach (Transform child in go.transform) SetLayerRecursive(child.gameObject, layer);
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

        /// <summary>
        /// 蓝图模式：把已放置村民的实例材质按亮度去饱和；0=原色，1=灰白。
        /// 只在比例或人数变化时重扫，避免每帧遍历材质。
        /// </summary>
        public void SetBlueprintDesaturation(float amount)
        {
            amount = Mathf.Clamp01(amount);
            if (Mathf.Abs(amount - _lastBlueprintDesat) < 0.001f && _placed.Count == _lastBlueprintCount) return;
            _lastBlueprintDesat = amount;
            _lastBlueprintCount = _placed.Count;

            for (int i = 0; i < _placed.Count; i++)
            {
                var go = _placed[i];
                if (go == null) continue;
                foreach (var rend in go.GetComponentsInChildren<Renderer>(true))
                {
                    var mats = rend.materials;
                    bool changed = false;
                    for (int m = 0; m < mats.Length; m++)
                    {
                        var mat = mats[m];
                        if (mat == null) continue;
                        if (!_baseColors.TryGetValue(mat, out Color baseCol))
                        {
                            baseCol = mat.HasProperty("_BaseColor") ? mat.GetColor("_BaseColor")
                                    : (mat.HasProperty("_Color") ? mat.GetColor("_Color") : Color.white);
                            _baseColors[mat] = baseCol;
                        }
                        float lum = baseCol.r * 0.299f + baseCol.g * 0.587f + baseCol.b * 0.114f;
                        Color c = Color.Lerp(baseCol, new Color(lum, lum, lum, baseCol.a), amount);
                        if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", c);
                        if (mat.HasProperty("_Color")) mat.SetColor("_Color", c);
                        if (amount > 0.001f && mat.HasProperty("_EmissionColor"))
                            mat.SetColor("_EmissionColor", new Color(lum, lum, lum) * 0.12f);
                        changed = true;
                    }
                    if (changed) rend.materials = mats;
                }
            }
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
                    // 微弱自发光兜底：背光面不会压成黑块（Standard 需要 _EMISSION 关键字）
                    if (m.HasProperty("_EmissionColor"))
                    {
                        m.EnableKeyword("_EMISSION");
                        m.SetColor("_EmissionColor", c * 0.16f);
                        m.globalIlluminationFlags = MaterialGlobalIlluminationFlags.None;
                    }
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

    /// <summary>
    /// 村民落点数据（规范坐标）：经纬度（度）+ 高程（米，相对基准半径）。
    /// 以后做网格、存档、行为系统时以这份数据为准；世界 XYZ 由它派生，不单独存。
    /// </summary>
    public sealed class VillagerSiteTag : MonoBehaviour
    {
        public float latDeg;
        public float lonDeg;
        public float height;

        /// <summary>星球本地单位方向（由经纬度反算）。</summary>
        public Vector3 LocalDir => VillagerPlacementV61.LatLonToDir(latDeg, lonDeg);
    }
}
