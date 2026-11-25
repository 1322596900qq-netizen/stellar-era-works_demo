// BuildV7 · 平原演示场景与资源驱动建造导演（确定性 Step，可被录制脚本逐帧推进）
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace BuildV7
{
    public class BuildV7DemoDirector : MonoBehaviour
    {
        [Header("时间线（秒）")]
        public float blueprintDuration = 4f;
        public float buildDuration = 14f;
        public float doorOpenDelay = 0.6f;
        public float walkDuration = 5f;
        public float totalDuration = 24.5f;

        [Header("模式")]
        public bool autoPlay = true;

        public ProceduralWoodenHouse House { get; private set; }
        public VillagerDemoActor Villager { get; private set; }
        public BuildingResourceConfig ResourceConfig { get; private set; }
        public Camera Cam { get; private set; }

        public float Elapsed { get; private set; }
        public float Progress { get; private set; }
        /// <summary>当前实际生效的蓝图显示状态（供 HUD/外部查询）。</summary>
        public bool BlueprintMode { get; private set; } = true;
        /// <summary>蓝图开关（交互接口）。开启后，100% 完工前全程显示虚影与 1㎡ 网格。</summary>
        public bool BlueprintEnabled { get; private set; } = true;

        TextMesh _hudTitle, _hudLine1, _hudLine2, _hudLine3;
        Transform _hudCard;
        Transform _hudRoot;
        Transform _barFill, _barBack;
        TextMesh _villagerLabel;
        bool _completed;
        bool _doorTriggered;
        bool _walkTriggered;

        public void BuildAll()
        {
            ClearOld();
            BuildEnvironment();
            BuildCamera();

            var houseGo = new GameObject("House");
            houseGo.transform.SetParent(transform, false);
            House = houseGo.AddComponent<ProceduralWoodenHouse>();
            House.roofStyle = RoofStyle.Shingle;
            House.Build();

            ResourceConfig = gameObject.GetComponent<BuildingResourceConfig>();
            if (ResourceConfig == null) ResourceConfig = gameObject.AddComponent<BuildingResourceConfig>();
            ResourceConfig.ResetToDefault();

            BuildVillager();
            BuildHud();
            ApplyState(0f, true);
        }

        void ClearOld()
        {
            for (int i = transform.childCount - 1; i >= 0; i--)
                DestroyImmediate(transform.GetChild(i).gameObject);
        }

        // ---------------- 环境 ----------------
        void BuildEnvironment()
        {
            var ground = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            ground.name = "GrassPlain";
            DestroyImmediate(ground.GetComponent<Collider>());
            ground.transform.SetParent(transform, false);
            ground.transform.localPosition = new Vector3(0f, -0.22f, 0f);
            ground.transform.localScale = new Vector3(90f, 0.2f, 90f);
            var gmr = ground.GetComponent<MeshRenderer>();
            gmr.sharedMaterial = BuildV7Palette.Get("grass");
            gmr.shadowCastingMode = ShadowCastingMode.Off;
            gmr.receiveShadows = true;

            var pineTrunk = BuildV7Palette.Get("pineTrunk");
            var pineLeaf = BuildV7Palette.Get("pineLeaf");
            float[,] pines =
            {
                { -15f, -11f, 1.1f }, { -11f, -14f, 1.3f }, { -5f, -15f, 1.0f }, { 5f, -16f, 1.25f },
                { 12f, -14f, 1.15f }, { 16f, -11f, 1.35f }, { -17f, 4f, 1.1f }, { 18f, 5f, 1.2f }
            };
            for (int i = 0; i < pines.GetLength(0); i++)
            {
                var g = new GameObject("Pine" + i);
                g.transform.SetParent(transform, false);
                g.transform.localPosition = new Vector3(pines[i, 0], 0f, pines[i, 1]);
                g.transform.localScale = Vector3.one * pines[i, 2];

                var trunk = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                DestroyImmediate(trunk.GetComponent<Collider>());
                trunk.transform.SetParent(g.transform, false);
                trunk.transform.localPosition = new Vector3(0f, 0.6f, 0f);
                trunk.transform.localScale = new Vector3(0.4f, 0.6f, 0.4f);
                BuildV7Primitives.SetMat(trunk, pineTrunk);

                BuildV7Primitives.ConeObject("CanopyLow", g.transform, new Vector3(0f, 2.0f, 0f), 1.1f, 2.2f, pineLeaf);
                BuildV7Primitives.ConeObject("CanopyHigh", g.transform, new Vector3(0f, 3.2f, 0f), 0.85f, 1.8f, pineLeaf);

                foreach (var r in g.GetComponentsInChildren<MeshRenderer>())
                {
                    r.shadowCastingMode = ShadowCastingMode.On;
                    r.receiveShadows = true;
                }
            }

            // 光照与雾（对应 JS 的 hemisphere + directional）
            var sunGo = new GameObject("Sun");
            sunGo.transform.SetParent(transform, false);
            // 与 JS 的 sunLight.position(14,22,12) 对齐：光从前右上方照向原点，正面山墙受光
            sunGo.transform.localRotation = Quaternion.LookRotation(new Vector3(-14f, -22f, -12f).normalized);
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = new Color(1f, 0.945f, 0.839f);   // #fff1d6
            sun.intensity = 1.22f;
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.72f;
            sun.shadowBias = 0.03f;

            var fillGo = new GameObject("Fill");
            fillGo.transform.SetParent(transform, false);
            fillGo.transform.localRotation = Quaternion.Euler(58f, 140f, 0f);
            var fill = fillGo.AddComponent<Light>();
            fill.type = LightType.Directional;
            fill.color = new Color(0.72f, 0.82f, 0.93f);
            fill.intensity = 0.30f;
            fill.shadows = LightShadows.None;

            var porchGo = new GameObject("PorchFill");
            porchGo.transform.SetParent(transform, false);
            porchGo.transform.localPosition = new Vector3(-0.4f, 2.4f, 8.2f);
            var porch = porchGo.AddComponent<Light>();
            porch.type = LightType.Point;
            porch.range = 14f;
            porch.intensity = 1.5f;
            porch.color = new Color(1f, 0.88f, 0.72f);
            porch.shadows = LightShadows.None;

            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.925f, 0.902f, 0.847f);      // #ece6d8 暖米白
            RenderSettings.ambientEquatorColor = new Color(0.784f, 0.749f, 0.659f);  // #c8bfa8 柔和暖灰
            RenderSettings.ambientGroundColor = new Color(0.345f, 0.451f, 0.259f);   // #587342 草地反光
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Exponential;
            RenderSettings.fogDensity = 0.010f;
            RenderSettings.fogColor = new Color(0.608f, 0.757f, 0.812f);
        }

        void BuildCamera()
        {
            var camGo = new GameObject("DemoCamera");
            camGo.transform.SetParent(transform, false);
            Cam = camGo.AddComponent<Camera>();
            Cam.fieldOfView = 40f;
            Cam.nearClipPlane = 0.1f;
            Cam.farClipPlane = 180f;
            Cam.clearFlags = CameraClearFlags.SolidColor;
            Cam.backgroundColor = new Color(0.584f, 0.749f, 0.82f);
            // ACES 色调映射：压掉高光溢出的橘红/荧光绿（工程为 Gamma 色彩空间，见 shader 注释）
            camGo.AddComponent<BuildV7ToneMapper>();
            camGo.AddComponent<AudioListener>();
            Cam.transform.position = new Vector3(7f, 7f, 11f);
            Cam.transform.LookAt(new Vector3(0.4f, 1.9f, 0.3f));
        }

        void BuildVillager()
        {
            var go = new GameObject("Villager_M01_Reference");
            go.transform.SetParent(transform, false);
            Villager = go.AddComponent<VillagerDemoActor>();
            Villager.EnsureLoaded();

            float hd = House.depth * 0.5f;
            float vx = House.DoorCenterX + 1.15f;
            float vz = hd + 1.35f;
            Villager.SetPath(new Vector3(vx, 0f, vz),
                new Vector3(House.DoorCenterX, 0f, hd + 0.85f),
                new Vector3(House.DoorCenterX, 0f, hd - 1.4f));
            Villager.PlaceAt(new Vector3(vx, 0f, vz), 12f);

            _villagerLabel = BuildV7Fonts.Label(transform, "村民 M01 · 1.76m（戴帽 1.90m）",
                new Vector3(vx, 2.34f, vz), 0.020f, new Color(0.96f, 0.94f, 0.86f), TextAnchor.MiddleCenter);
            BuildV7Fonts.AddBackdrop(_villagerLabel, "VillagerTag",
                new Color(20f/255f, 18f/255f, 14f/255f, 0.78f), 0.14f, 0.05f);
        }

        void BuildHud()
        {
            _hudRoot = new GameObject("HUD").transform;
            _hudRoot.SetParent(Cam.transform, false);
            _hudRoot.localPosition = new Vector3(0f, 0f, 1.6f);
            _hudRoot.localRotation = Quaternion.identity;

            // 浅色字 + 半透明深色圆角底板，保证在深绿树冠/木墙前的可读性
            Color hudPanel = new Color(20f/255f, 18f/255f, 14f/255f, 0.78f);
            _hudTitle = BuildV7Fonts.Label(_hudRoot, "", new Vector3(-0.98f, 0.520f, 0f), 0.0044f,
                new Color(1f, 0.97f, 0.90f));
            _hudLine1 = BuildV7Fonts.Label(_hudRoot, "", new Vector3(-0.98f, 0.487f, 0f), 0.0038f,
                new Color(0.93f, 0.95f, 0.97f));
            _hudLine2 = BuildV7Fonts.Label(_hudRoot, "", new Vector3(-0.98f, 0.460f, 0f), 0.0031f,
                new Color(0.88f, 0.93f, 0.94f));
            _hudLine3 = BuildV7Fonts.Label(_hudRoot, "", new Vector3(-0.98f, 0.432f, 0f), 0.0032f,
                new Color(0.42f, 0.88f, 1f));
            // 4 行状态文字共用一整块圆角半透明深色卡片（尺寸在 UpdateHud 中按内容刷新）
            _hudCard = BuildV7Fonts.AddCard(_hudRoot, "HudCard", hudPanel, 0.009f);

            // 进度条
            var back = GameObject.CreatePrimitive(PrimitiveType.Quad);
            DestroyImmediate(back.GetComponent<Collider>());
            back.name = "BarBack";
            back.transform.SetParent(_hudRoot, false);
            back.transform.localPosition = new Vector3(0f, -0.525f, 0.01f);
            back.transform.localScale = new Vector3(1.9f, 0.014f, 1f);
            var bmr = back.GetComponent<MeshRenderer>();
            bmr.sharedMaterial = BuildV7Palette.Transparent("BuildV7/BarBack",
                new Color(0.08f, 0.12f, 0.15f, 0.55f), false);
            bmr.shadowCastingMode = ShadowCastingMode.Off;
            _barBack = back.transform;

            var fill = GameObject.CreatePrimitive(PrimitiveType.Quad);
            DestroyImmediate(fill.GetComponent<Collider>());
            fill.name = "BarFill";
            fill.transform.SetParent(_hudRoot, false);
            fill.transform.localPosition = new Vector3(-0.95f, -0.525f, 0f);
            fill.transform.localScale = new Vector3(0.001f, 0.010f, 1f);
            var fmr = fill.GetComponent<MeshRenderer>();
            fmr.sharedMaterial = BuildV7Palette.UnlitLine("BuildV7/BarFill",
                new Color(0.13f, 0.78f, 1f, 0.95f));
            fmr.shadowCastingMode = ShadowCastingMode.Off;
            _barFill = fill.transform;
        }

        // ---------------- 状态应用 ----------------
        /// <summary>手动切换蓝图开关（交互接口）。开启后 100% 完工前全程显示；完工后自动关闭且不可再开。</summary>
        public void SetBlueprintEnabled(bool on)
        {
            if (_completed) { BlueprintEnabled = false; return; }
            BlueprintEnabled = on;
            ApplyState(Progress, on);
        }

        public void ToggleBlueprint() => SetBlueprintEnabled(!BlueprintEnabled);

        /// <summary>细节特写模式：临时隐藏 HUD、村民标签与村民本体，只保留建筑细节。</summary>
        public void SetDetailShotMode(bool on)
        {
            if (_hudRoot != null) _hudRoot.gameObject.SetActive(!on);
            if (_villagerLabel != null) _villagerLabel.gameObject.SetActive(!on);
            if (Villager != null) Villager.gameObject.SetActive(!on);
        }

        void ApplyState(float pct, bool blueprint)
        {
            Progress = Mathf.Clamp(pct, 0f, 100f);
            BlueprintMode = blueprint;
            if (House != null) House.UpdateBuildState(Progress, BlueprintMode);
            UpdateHud();
        }

        void UpdateHud()
        {
            if (_hudTitle == null) return;
            int stageIdx = ResourceConfig.StageIndexAt(Progress);
            var stage = stageIdx == 0 ? ResourceConfig.stages[0] : ResourceConfig.stages[stageIdx];
            _hudTitle.text = "建筑建设 v7.0 · 方案1 叠压木瓦顶";
            _hudLine1.text = "进度 " + Mathf.RoundToInt(Progress) + "%  ·  " + stage.title;
            _hudLine2.text = stage.description;

            int wood = 0, plank = 0, shingle = 0;
            for (int i = 1; i < ResourceConfig.stages.Count; i++)
            {
                var s = ResourceConfig.stages[i];
                int delivered = 0;
                if (Progress >= s.endPct) delivered = s.amount;
                else if (Progress > s.startPct)
                    delivered = Mathf.RoundToInt(s.amount * (Progress - s.startPct) / Mathf.Max(0.01f, s.endPct - s.startPct));
                if (s.resource == ResourceKind.Wood) wood += delivered;
                else if (s.resource == ResourceKind.Plank) plank += delivered;
                else shingle += delivered;
            }
            _hudLine3.text = "资源 木材 " + wood + "  木板 " + plank + "  木瓦 " + shingle +
                             "   |   " + (BlueprintMode ? "蓝图模式：开" : "蓝图模式：关");

            // 统一卡片：覆盖 4 行文字整体范围，按字数估算宽高（批处理下 TextMesh.bounds 当帧不可靠）
            if (_hudCard != null)
            {
                var labels = new[] { _hudTitle, _hudLine1, _hudLine2, _hudLine3 };
                const float padX = 0.022f, padY = 0.011f;
                float maxW = 0.10f, top = float.MinValue, bottom = float.MaxValue;
                foreach (var tm in labels)
                {
                    if (tm == null) continue;
                    float units = 0f;
                    foreach (char c in tm.text ?? "")
                        units += c > 0x2E80 ? 1.08f : 0.60f;
                    float w = units * tm.characterSize * 6.5f;
                    float h = tm.characterSize * 6.5f * 1.05f;
                    maxW = Mathf.Max(maxW, w);
                    top = Mathf.Max(top, tm.transform.localPosition.y + h * 0.5f);
                    bottom = Mathf.Min(bottom, tm.transform.localPosition.y - h * 0.5f);
                }
                if (top > bottom)
                {
                    float cardW = maxW + padX * 2f;
                    float cardH = (top - bottom) + padY * 2f;
                    _hudCard.GetComponent<RoundedCard>().SetSize(cardW, cardH);
                    // 文字 MiddleLeft 锚定在 x=-0.98，卡片以文字块中心对齐
                    _hudCard.localPosition = new Vector3(-0.98f + maxW * 0.5f, (top + bottom) * 0.5f, 0.012f);
                }
            }

            if (_barFill != null)
            {
                float w = 1.9f * Mathf.Clamp01(Progress / 100f);
                _barFill.localScale = new Vector3(Mathf.Max(0.001f, w), 0.010f, 1f);
                _barFill.localPosition = new Vector3(-0.95f + w * 0.5f, -0.525f, 0f);
            }
        }

        // ---------------- 时间线 ----------------
        public void Step(float dt)
        {
            Elapsed += dt;
            float t = Elapsed;

            // 建造进度：0~blueprintDuration 为蓝图；随后按阶段资源配额推进
            if (t < blueprintDuration)
            {
                ApplyState(0f, BlueprintEnabled);
            }
            else if (t < blueprintDuration + buildDuration)
            {
                float buildT = (t - blueprintDuration) / buildDuration;      // 0..1
                float target = BuildProgressFromResources(buildT);
                // 规则：蓝图开关开启时，100% 完工前全程持续显示虚线虚影与 1㎡ 网格，中途不做任何隐藏
                ApplyState(target, BlueprintEnabled);
            }
            else
            {
                if (!_completed)
                {
                    // 100% 完工 → 关闭蓝图（完工后不再显示虚影/网格）
                    BlueprintEnabled = false;
                    ApplyState(100f, false);
                    House.FinalizeAndCombineStaticMeshes();
                    _completed = true;
                }
                else
                {
                    ApplyState(100f, false);
                }
            }

            // 完工后开门 + 入住
            if (_completed)
            {
                if (!_doorTriggered && t >= blueprintDuration + buildDuration + doorOpenDelay)
                {
                    _doorTriggered = true;
                    if (House.Door != null) House.Door.SetOpen(true);
                }
                if (!_walkTriggered && t >= blueprintDuration + buildDuration + doorOpenDelay + 1.7f)
                {
                    _walkTriggered = true;
                    Villager.BeginWalk();
                }
            }

            if (House != null)
            {
                if (House.Door != null) House.Door.Tick(dt);
                House.TickDust(dt);
            }
            if (Villager != null && Villager.Walking) Villager.Tick(dt, t, walkDuration);

            UpdateCamera(t);
            UpdateVillagerLabel();
            if (House != null && House.BlueprintGrid != null) House.BlueprintGrid.FaceCamera(Cam.transform);

            // 蓝图材质呼吸
            if (BlueprintMode)
            {
                var ghost = BuildV7Palette.Get("blueprintGhost");
                float a = 0.23f + Mathf.Sin(t * 3.2f) * 0.05f;
                var c = ghost.color;
                ghost.color = new Color(c.r, c.g, c.b, a);
            }
        }

        float BuildProgressFromResources(float buildT)
        {
            // 各阶段占据 18/20/22/18/12/10 个百分点；阶段内按"每单位资源一块"离散交付
            float[] bands = { 18f, 20f, 22f, 18f, 12f, 10f };
            var cfg = ResourceConfig;
            float acc = 0f;
            float totalPct = buildT * 100f;
            for (int i = 1; i <= 6; i++)
            {
                var s = cfg.stages[i];
                if (totalPct >= acc + bands[i - 1])
                {
                    acc += bands[i - 1];
                    continue;
                }
                float local = Mathf.Clamp01((totalPct - acc) / bands[i - 1]);
                int units = Mathf.Max(1, s.amount);
                local = Mathf.Floor(local * units) / units;   // 每交付 1 单位资源跳一格
                return s.startPct + (s.endPct - s.startPct) * local;
            }
            return 100f;
        }

        void UpdateCamera(float t)
        {
            Vector3 target;
            float theta, phi, radius;
            // 特写机位会临时改 FOV，每帧回到导演基准
            if (Cam != null) Cam.fieldOfView = 40f;

            float shotAEnd = blueprintDuration;
            float shotBEnd = blueprintDuration + buildDuration;
            if (t < shotAEnd)
            {
                float k = Mathf.Clamp01(t / shotAEnd);
                target = new Vector3(0.4f, 2.25f, 0.4f);
                theta = Mathf.Lerp(-0.98f, -0.42f, k);
                phi = Mathf.Lerp(1.10f, 1.02f, k);
                radius = Mathf.Lerp(18.6f, 16.6f, k);
            }
            else if (t < shotBEnd)
            {
                float k = Mathf.Clamp01((t - shotAEnd) / (shotBEnd - shotAEnd));
                target = new Vector3(0.4f, 2.3f, 0.4f);
                theta = Mathf.Lerp(-0.42f, 0.55f, k);
                phi = Mathf.Lerp(1.02f, 0.96f, k);
                radius = Mathf.Lerp(16.6f, 14.2f, k);
            }
            else
            {
                float k = Mathf.Clamp01((t - shotBEnd) / 6f);
                float kk = Mathf.SmoothStep(0f, 1f, k);
                float hd = House != null ? House.depth * 0.5f : 3.1f;
                float dx = House != null ? House.DoorCenterX : 0f;
                target = Vector3.Lerp(new Vector3(0.4f, 2.3f, 0.4f), new Vector3(dx + 0.15f, 1.35f, hd + 0.6f), kk);
                theta = Mathf.Lerp(0.55f, 0.30f, kk);
                phi = Mathf.Lerp(0.96f, 1.31f, kk);
                radius = Mathf.Lerp(14.2f, 9.2f, kk);
            }

            var sp = Mathf.Sin(phi);
            Cam.transform.position = target + new Vector3(
                radius * sp * Mathf.Sin(theta),
                radius * Mathf.Cos(phi),
                radius * sp * Mathf.Cos(theta));
            Cam.transform.LookAt(target);
        }

        void UpdateVillagerLabel()
        {
            if (_villagerLabel == null || Villager == null) return;
            // 进屋（walkU > 0.6）后隐藏头顶调试标签，避免标签底板被前墙裁切
            bool show = Villager.walkU <= 0.6f;
            if (_villagerLabel.gameObject.activeSelf != show)
                _villagerLabel.gameObject.SetActive(show);
            if (!show) return;
            _villagerLabel.transform.position = Villager.transform.position + new Vector3(0f, 2.34f, 0f);
            _villagerLabel.transform.rotation = Quaternion.LookRotation(
                _villagerLabel.transform.position - Cam.transform.position);
        }

        void Update()
        {
            if (autoPlay) Step(Time.deltaTime);
        }
    }
}
