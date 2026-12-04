using ExcavationV82.Core;
using ExcavationV82.Simulation;
using UnityEngine;

namespace ExcavationV82.UnityView
{
    /// <summary>优先实例化 Blender 导出的 LOD0 FBX（Resources/MiningVehicles），按 Pivot 名驱动。</summary>
    public static class ProceduralMiningVehicles
    {
        public static VehicleView SpawnFbx(Transform parent, string resourceName)
        {
            var prefab = Resources.Load<GameObject>("MiningVehicles/" + resourceName);
            if (prefab == null)
            {
                Debug.LogError("[ExcavationV82] FBX missing: Resources/MiningVehicles/" + resourceName);
                return null;
            }
            var go = Object.Instantiate(prefab, parent);
            go.name = resourceName;
            return Bind(go.transform);
        }

        public static VehicleView Bind(Transform root)
        {
            var v = new VehicleView { Root = root };
            v.Turret = Find(root, "Turret_Pivot");
            v.Boom = Find(root, "Boom_Pivot");
            v.Stick = Find(root, "Stick_Pivot");
            v.Bucket = Find(root, "Bucket_Pivot");
            v.Bed = Find(root, "Bed_Pivot");
            v.Tailgate = Find(root, "Tailgate_Pivot");
            v.Soil = Find(root, "BucketSoil_Deform") ?? Find(root, "BedSoil_Deform");
            if (v.Soil != null)
            {
                v.SoilBaseScale = v.Soil.localScale;
                FixInvertedSoilMesh(v.Soil);
            }
            // Blender FBX (bakeAxisConversion=0) 根节点带有约 -90° X 旋转，
            // 会把 Blender 的车头 +Y 映射到 Unity 的 -Z（导致所有车辆 180° 倒着开！）。
            // 左乘 Euler(0, 180°, 0) 将车头翻正到 Unity 标准 +Z 前进方向，同时保持 +Z(局部) -> +Y(世界向上)。
            v.IsFbxZUp = Quaternion.Angle(root.localRotation, Quaternion.identity) > 45f;
            v.Upright = v.IsFbxZUp
                ? Quaternion.Euler(0f, 180f, 0f) * root.localRotation
                : root.localRotation;
            // 立即应用一次翻正旋转以便 MeasureGround 在正确朝向下量取轴距与轮底
            root.localRotation = v.Upright;
            MeasureGround(v);
            return v;
        }

        /// <summary>
        /// 修复 Blender add_deformable_soil_bed 向下挤出导致的内翻法线（背面剔除）：
        /// 内翻网格在 Unity 中顶面和侧面全部被剔除，从上方只能看到 z=0 的平底面（看起来像薄薄一层）。
        /// 此处通过有向体积检测自动识别内翻网格，翻转三角形绕序并重算法线，无需重新导出 FBX。
        /// </summary>
        static readonly System.Collections.Generic.Dictionary<int, Mesh> _fixedSoilMeshCache =
            new System.Collections.Generic.Dictionary<int, Mesh>();

        static void FixInvertedSoilMesh(Transform soilTf)
        {
            if (soilTf == null) return;
            var mf = soilTf.GetComponent<MeshFilter>();
            if (mf == null || mf.sharedMesh == null) return;
            var src = mf.sharedMesh;
            int key = src.GetInstanceID();
            if (_fixedSoilMeshCache.TryGetValue(key, out Mesh cached) && cached != null)
            {
                mf.sharedMesh = cached;
                return;
            }
            var verts = src.vertices;
            if (verts == null || verts.Length < 4) return;
            Vector3 center = src.bounds.center;
            double outwardSum = 0.0;
            for (int sub = 0; sub < src.subMeshCount; sub++)
            {
                var tris = src.GetTriangles(sub);
                for (int i = 0; i + 2 < tris.Length; i += 3)
                {
                    Vector3 v0 = verts[tris[i]];
                    Vector3 v1 = verts[tris[i + 1]];
                    Vector3 v2 = verts[tris[i + 2]];
                    Vector3 cross = Vector3.Cross(v1 - v0, v2 - v0);
                    Vector3 triCenter = (v0 + v1 + v2) * (1f / 3f);
                    outwardSum += Vector3.Dot(cross, triCenter - center);
                }
            }
            if (outwardSum < 0.0)
            {
                var fixedMesh = Object.Instantiate(src);
                fixedMesh.name = src.name + "_FixedNormals";
                for (int sub = 0; sub < fixedMesh.subMeshCount; sub++)
                {
                    var tris = fixedMesh.GetTriangles(sub);
                    for (int i = 0; i + 2 < tris.Length; i += 3)
                    {
                        int tmp = tris[i + 1];
                        tris[i + 1] = tris[i + 2];
                        tris[i + 2] = tmp;
                    }
                    fixedMesh.SetTriangles(tris, sub);
                }
                fixedMesh.RecalculateNormals();
                fixedMesh.RecalculateBounds();
                _fixedSoilMeshCache[key] = fixedMesh;
                mf.sharedMesh = fixedMesh;
                Debug.Log("[ExcavationV82] Fixed inverted soil mesh normals on " + soilTf.name);
            }
        }

        static void MeasureGround(VehicleView v)
        {
            float minY = float.PositiveInfinity;
            float minX = float.PositiveInfinity, maxX = float.NegativeInfinity;
            float minZ = float.PositiveInfinity, maxZ = float.NegativeInfinity;
            var filters = v.Root.GetComponentsInChildren<MeshFilter>(true);
            var corner = new Vector3[8];
            for (int i = 0; i < filters.Length; i++)
            {
                var mf = filters[i];
                if (mf == null || mf.sharedMesh == null) continue;
                var b = mf.sharedMesh.bounds;
                Vector3 c = b.center, e = b.extents;
                int k = 0;
                for (int x = -1; x <= 1; x += 2)
                for (int y = -1; y <= 1; y += 2)
                for (int z = -1; z <= 1; z += 2)
                    corner[k++] = mf.transform.TransformPoint(c + Vector3.Scale(e, new Vector3(x, y, z)));
                for (int n = 0; n < 8; n++)
                {
                    if (corner[n].y < minY) minY = corner[n].y;
                    if (corner[n].x < minX) minX = corner[n].x;
                    if (corner[n].x > maxX) maxX = corner[n].x;
                    if (corner[n].z < minZ) minZ = corner[n].z;
                    if (corner[n].z > maxZ) maxZ = corner[n].z;
                }
            }
            if (float.IsPositiveInfinity(minY)) minY = v.Root.position.y;
            // 相对根节点的轮底。只上抬，避免把已经贴地的模型再压进地里。
            v.GroundOffset = Mathf.Max(0f, v.Root.position.y - minY);
            // 根据实际包围盒估算轴距半长与轮距半宽，用于 4 轮贴坡采样（巨卡 ~2.85m/2.6m，皮卡 ~1.5m/0.95m）
            if (!float.IsPositiveInfinity(minZ) && maxZ > minZ)
            {
                v.HalfLen = Mathf.Clamp((maxZ - minZ) * 0.32f, 1.4f, 3.0f);
                v.HalfWid = Mathf.Clamp((maxX - minX) * 0.38f, 0.9f, 2.6f);
            }
            Debug.Log("[ExcavationV82] feet " + v.Root.name + " offset=" + v.GroundOffset.ToString("F2")
                + " wheelbase=" + (v.HalfLen * 2f).ToString("F2") + "x" + (v.HalfWid * 2f).ToString("F2")
                + " fbxZUp=" + v.IsFbxZUp);
        }

        /// <summary>
        /// 基于四轮/履带四角采样的真实贴坡对齐（俯仰 Pitch + 横滚 Roll + 防穿地抬升）：
        /// 1. 在前后轴距 HalfLen、左右轮距 HalfWid 处采样 4 角 + 中心共 5 点高度；
        /// 2. 计算精确坡度俯仰角（上坡抬头、下坡低头，限幅 ±35°）与横坡侧倾角（限幅 ±26°）；
        /// 3. 高度取 max(中心高度, 四轮平面平均高度) + 坡度防穿地余量，保证上坡车头不栽地、翻坡底盘不穿地。
        /// </summary>
        public static void PlaceOnGround(VehicleView v, Vector3 pos, float yawRad, LogicalTerrain terrain)
        {
            if (v?.Root == null) return;
            if (terrain == null)
            {
                v.LastPitchDeg = 0f;
                v.Root.rotation = Quaternion.Euler(0f, yawRad * Mathf.Rad2Deg, 0f) * v.Upright;
                v.Root.position = new Vector3(pos.x, v.GroundOffset + 0.05f, pos.z);
                return;
            }

            float sinY = Mathf.Sin(yawRad);
            float cosY = Mathf.Cos(yawRad);
            // 前进单位向量 fwd = (sinY, 0, cosY)，右向单位向量 right = (cosY, 0, -sinY)
            float fx = sinY * v.HalfLen;
            float fz = cosY * v.HalfLen;
            float rx = cosY * v.HalfWid;
            float rz = -sinY * v.HalfWid;

            float hC  = terrain.SampleHeight(pos.x, pos.z);
            float hFL = terrain.SampleHeight(pos.x + fx - rx, pos.z + fz - rz);
            float hFR = terrain.SampleHeight(pos.x + fx + rx, pos.z + fz + rz);
            float hRL = terrain.SampleHeight(pos.x - fx - rx, pos.z - fz - rz);
            float hRR = terrain.SampleHeight(pos.x - fx + rx, pos.z - fz + rz);

            float hFront = 0.5f * (hFL + hFR);
            float hRear  = 0.5f * (hRL + hRR);
            float hRight = 0.5f * (hFR + hRR);
            float hLeft  = 0.5f * (hFL + hRL);
            float hPlane = 0.25f * (hFL + hFR + hRL + hRR);

            // Unity 左手系：绕 +X 负角度抬起 +Z(车头)，绕 +Z 正角度抬起 +X(右侧)
            float pitchRad = -Mathf.Atan2(hFront - hRear, Mathf.Max(0.5f, 2f * v.HalfLen));
            float rollRad  =  Mathf.Atan2(hRight - hLeft, Mathf.Max(0.5f, 2f * v.HalfWid));

            const float maxPitch = 35f * Mathf.Deg2Rad;
            const float maxRoll  = 26f * Mathf.Deg2Rad;
            pitchRad = Mathf.Clamp(pitchRad, -maxPitch, maxPitch);
            rollRad  = Mathf.Clamp(rollRad,  -maxRoll,  maxRoll);
            v.LastPitchDeg = pitchRad * Mathf.Rad2Deg;

            // 组合顺序：先由 Upright 将 FBX 转正且车头对准 +Z，再施加局部俯仰/横滚，最后绕世界 Y 轴转向
            var yawQ  = Quaternion.Euler(0f, yawRad * Mathf.Rad2Deg, 0f);
            var tiltQ = Quaternion.Euler(pitchRad * Mathf.Rad2Deg, 0f, rollRad * Mathf.Rad2Deg);
            v.Root.rotation = yawQ * tiltQ * v.Upright;

            // 防穿地高度：在凹坡底取四轮平面高度、在凸坡顶取中心高度，并随坡度增加少量离地余量避免长车身前后悬垂插地
            float slopeClearance = Mathf.Sin(Mathf.Abs(pitchRad)) * 0.26f + Mathf.Sin(Mathf.Abs(rollRad)) * 0.14f;
            float baseH = Mathf.Max(hC, hPlane);
            v.Root.position = new Vector3(pos.x, baseH + v.GroundOffset + 0.08f + slopeClearance, pos.z);
        }

        /// <summary>同 PlaceOnGround，但高度来自任意采样函数（用于 C4 爆破 demo 的 SDF 洞底/砂石面）。</summary>
        public static void PlaceOnGround(VehicleView v, Vector3 pos, float yawRad, System.Func<float, float, float> sampleHeight)
        {
            if (v?.Root == null) return;
            if (sampleHeight == null)
            {
                v.LastPitchDeg = 0f;
                v.Root.rotation = Quaternion.Euler(0f, yawRad * Mathf.Rad2Deg, 0f) * v.Upright;
                v.Root.position = new Vector3(pos.x, v.GroundOffset + 0.05f, pos.z);
                return;
            }

            float sinY = Mathf.Sin(yawRad);
            float cosY = Mathf.Cos(yawRad);
            float fx = sinY * v.HalfLen;
            float fz = cosY * v.HalfLen;
            float rx = cosY * v.HalfWid;
            float rz = -sinY * v.HalfWid;

            float hC = sampleHeight(pos.x, pos.z);
            float hFL = sampleHeight(pos.x + fx - rx, pos.z + fz - rz);
            float hFR = sampleHeight(pos.x + fx + rx, pos.z + fz + rz);
            float hRL = sampleHeight(pos.x - fx - rx, pos.z - fz - rz);
            float hRR = sampleHeight(pos.x - fx + rx, pos.z - fz + rz);

            float hFront = 0.5f * (hFL + hFR);
            float hRear = 0.5f * (hRL + hRR);
            float hRight = 0.5f * (hFR + hRR);
            float hLeft = 0.5f * (hFL + hRL);
            float hPlane = 0.25f * (hFL + hFR + hRL + hRR);

            float pitchRad = -Mathf.Atan2(hFront - hRear, Mathf.Max(0.5f, 2f * v.HalfLen));
            float rollRad = Mathf.Atan2(hRight - hLeft, Mathf.Max(0.5f, 2f * v.HalfWid));
            const float maxPitch = 35f * Mathf.Deg2Rad;
            const float maxRoll = 26f * Mathf.Deg2Rad;
            pitchRad = Mathf.Clamp(pitchRad, -maxPitch, maxPitch);
            rollRad = Mathf.Clamp(rollRad, -maxRoll, maxRoll);
            v.LastPitchDeg = pitchRad * Mathf.Rad2Deg;

            var yawQ = Quaternion.Euler(0f, yawRad * Mathf.Rad2Deg, 0f);
            var tiltQ = Quaternion.Euler(pitchRad * Mathf.Rad2Deg, 0f, rollRad * Mathf.Rad2Deg);
            v.Root.rotation = yawQ * tiltQ * v.Upright;

            float slopeClearance = Mathf.Sin(Mathf.Abs(pitchRad)) * 0.26f + Mathf.Sin(Mathf.Abs(rollRad)) * 0.14f;
            float baseH = Mathf.Max(hC, hPlane);
            v.Root.position = new Vector3(pos.x, baseH + v.GroundOffset + 0.08f + slopeClearance, pos.z);
        }

        static Transform Find(Transform root, string name)
        {
            var all = root.GetComponentsInChildren<Transform>(true);
            for (int i = 0; i < all.Length; i++)
                if (all[i].name == name) return all[i];
            return null;
        }

        static Material Mat(Color c)
        {
            var m = new Material(Shader.Find("Standard") ?? Shader.Find("Diffuse"));
            m.color = c;
            return m;
        }

        public static VehicleView CreateExcavator(Transform parent)
        {
            var root = new GameObject("Excavator_Heavy");
            root.transform.SetParent(parent, false);
            Body(root.transform, new Vector3(0, 0.9f, 0), new Vector3(3.2f, 1.1f, 4.2f), new Color(0.96f, 0.65f, 0.08f));
            var tracks = Body(root.transform, new Vector3(0, 0.35f, 0), new Vector3(3.4f, 0.5f, 5.2f), new Color(0.35f, 0.32f, 0.28f));
            var turret = new GameObject("Turret").transform;
            turret.SetParent(root.transform, false);
            turret.localPosition = new Vector3(0, 1.5f, -0.2f);
            Body(turret, Vector3.zero, new Vector3(2.4f, 1.2f, 2.8f), new Color(0.96f, 0.65f, 0.08f));
            var boom = Pivot(turret, "Boom_Pivot", new Vector3(0, 0.4f, 1.0f));
            Body(boom, new Vector3(0, 0, 1.6f), new Vector3(0.45f, 0.45f, 3.4f), new Color(0.85f, 0.55f, 0.08f));
            var stick = Pivot(boom, "Stick_Pivot", new Vector3(0, 0, 3.2f));
            Body(stick, new Vector3(0, 0, 1.1f), new Vector3(0.35f, 0.35f, 2.4f), new Color(0.75f, 0.48f, 0.08f));
            var bucket = Pivot(stick, "Bucket_Pivot", new Vector3(0, 0, 2.2f));
            Body(bucket, new Vector3(0, -0.2f, 0.4f), new Vector3(1.4f, 0.8f, 1.1f), new Color(0.25f, 0.28f, 0.32f));
            var soil = Body(bucket, new Vector3(0, 0.15f, 0.2f), new Vector3(1.2f, 0.25f, 0.8f), new Color(0.62f, 0.45f, 0.26f));
            soil.name = "BucketSoil_Deform";
            return new VehicleView
            {
                Root = root.transform,
                Turret = turret,
                Boom = boom,
                Stick = stick,
                Bucket = bucket,
                Soil = soil.transform,
                SoilBaseScale = soil.transform.localScale,
                IsFbxZUp = false,
                HalfLen = 2.25f,
                HalfWid = 1.25f
            };
        }

        public static VehicleView CreatePickup(Transform parent)
        {
            var root = new GameObject("Truck_PickupDump");
            root.transform.SetParent(parent, false);
            Body(root.transform, new Vector3(0, 0.7f, 0.4f), new Vector3(2.0f, 1.0f, 2.4f), new Color(0.2f, 0.45f, 0.75f));
            Wheel(root.transform, new Vector3(-0.9f, 0.35f, 1.4f));
            Wheel(root.transform, new Vector3(0.9f, 0.35f, 1.4f));
            Wheel(root.transform, new Vector3(-0.9f, 0.35f, -1.5f));
            Wheel(root.transform, new Vector3(0.9f, 0.35f, -1.5f));
            var bed = Pivot(root.transform, "Bed_Pivot", new Vector3(0, 1.05f, -1.6f));
            Body(bed, new Vector3(0, 0.35f, 1.1f), new Vector3(2.0f, 0.7f, 2.4f), new Color(0.55f, 0.55f, 0.58f));
            var gate = Pivot(bed, "Tailgate_Pivot", new Vector3(0, 0.2f, -0.15f));
            Body(gate, new Vector3(0, 0.25f, -0.05f), new Vector3(1.9f, 0.55f, 0.12f), new Color(0.4f, 0.4f, 0.42f));
            var soil = Body(bed, new Vector3(0, 0.55f, 1.0f), new Vector3(1.85f, 0.15f, 2.1f), new Color(0.62f, 0.45f, 0.26f));
            soil.name = "BedSoil_Deform";
            return new VehicleView
            {
                Root = root.transform,
                Bed = bed,
                Tailgate = gate,
                Soil = soil.transform,
                SoilBaseScale = soil.transform.localScale,
                IsFbxZUp = false,
                HalfLen = 1.50f,
                HalfWid = 0.95f
            };
        }

        public static VehicleView CreateMega(Transform parent)
        {
            var root = new GameObject("Truck_Mega797F");
            root.transform.SetParent(parent, false);
            Body(root.transform, new Vector3(0, 1.6f, 1.5f), new Vector3(5.8f, 2.2f, 4.5f), new Color(0.96f, 0.65f, 0.08f));
            for (int i = 0; i < 3; i++)
            {
                float z = 3.5f - i * 2.8f;
                Wheel(root.transform, new Vector3(-2.6f, 0.9f, z), 1.6f);
                Wheel(root.transform, new Vector3(2.6f, 0.9f, z), 1.6f);
            }
            var bed = Pivot(root.transform, "Bed_Pivot", new Vector3(0, 2.4f, -3.2f));
            Body(bed, new Vector3(0, 0.9f, 2.8f), new Vector3(6.0f, 1.8f, 6.5f), new Color(0.96f, 0.65f, 0.08f));
            var soil = Body(bed, new Vector3(0, 1.4f, 2.6f), new Vector3(5.6f, 0.35f, 5.8f), new Color(0.62f, 0.45f, 0.26f));
            soil.name = "BedSoil_Deform";
            return new VehicleView
            {
                Root = root.transform,
                Bed = bed,
                Soil = soil.transform,
                SoilBaseScale = soil.transform.localScale,
                IsFbxZUp = false,
                HalfLen = 2.85f,
                HalfWid = 2.60f
            };
        }

        static Transform Pivot(Transform parent, string name, Vector3 localPos)
        {
            var t = new GameObject(name).transform;
            t.SetParent(parent, false);
            t.localPosition = localPos;
            return t;
        }

        static GameObject Body(Transform parent, Vector3 localPos, Vector3 scale, Color color)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            Object.DestroyImmediate(go.GetComponent<Collider>());
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            go.transform.localScale = scale;
            go.GetComponent<MeshRenderer>().sharedMaterial = Mat(color);
            return go;
        }

        static void Wheel(Transform parent, Vector3 localPos, float size = 0.7f)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            Object.DestroyImmediate(go.GetComponent<Collider>());
            go.name = "Wheel";
            go.transform.SetParent(parent, false);
            go.transform.localPosition = localPos;
            go.transform.localRotation = Quaternion.Euler(0, 0, 90);
            go.transform.localScale = new Vector3(size, 0.2f, size);
            go.GetComponent<MeshRenderer>().sharedMaterial = Mat(new Color(0.12f, 0.12f, 0.12f));
        }

        /// <summary>
        /// 统一驱动挖掘机关节（弧度输入，遵循 Three.js Y-up 语义）。
        /// </summary>
        public static void ApplyExcavatorJoints(VehicleView v, float turretYawRad, float boomXRad, float stickXRad, float bucketXRad, float bucketFill, float slump = 0f)
        {
            if (v == null) return;
            if (v.IsFbxZUp)
            {
                if (v.Turret) v.Turret.localRotation = Quaternion.Euler(0f, 0f, turretYawRad * Mathf.Rad2Deg);
                if (v.Boom) v.Boom.localRotation = Quaternion.Euler(-boomXRad * Mathf.Rad2Deg, 0f, 0f);
                if (v.Stick) v.Stick.localRotation = Quaternion.Euler(-stickXRad * Mathf.Rad2Deg, 0f, 0f);
                if (v.Bucket) v.Bucket.localRotation = Quaternion.Euler(-bucketXRad * Mathf.Rad2Deg, 0f, 0f);
            }
            else
            {
                if (v.Turret) v.Turret.localRotation = Quaternion.Euler(0f, turretYawRad * Mathf.Rad2Deg, 0f);
                if (v.Boom) v.Boom.localRotation = Quaternion.Euler(boomXRad * Mathf.Rad2Deg, 0f, 0f);
                if (v.Stick) v.Stick.localRotation = Quaternion.Euler(stickXRad * Mathf.Rad2Deg, 0f, 0f);
                if (v.Bucket) v.Bucket.localRotation = Quaternion.Euler(bucketXRad * Mathf.Rad2Deg, 0f, 0f);
            }
            ApplySoilScale(v, bucketFill, slump, false);
        }

        /// <summary>
        /// 统一驱动自卸车关节（弧度输入，遵循 Three.js 语义）。
        /// </summary>
        public static void ApplyTruckJoints(VehicleView v, float bedTipRad, float tailTipRad, float soilFill, float soilSlump, bool isTruckBed = true)
        {
            if (v == null) return;
            if (v.IsFbxZUp)
            {
                if (v.Bed) v.Bed.localRotation = Quaternion.Euler(-bedTipRad * Mathf.Rad2Deg, 0f, 0f);
                if (v.Tailgate) v.Tailgate.localRotation = Quaternion.Euler(-tailTipRad * Mathf.Rad2Deg, 0f, 0f);
            }
            else
            {
                if (v.Bed) v.Bed.localRotation = Quaternion.Euler(bedTipRad * Mathf.Rad2Deg, 0f, 0f);
                if (v.Tailgate) v.Tailgate.localRotation = Quaternion.Euler(tailTipRad * Mathf.Rad2Deg, 0f, 0f);
            }
            ApplySoilScale(v, soilFill, soilSlump, isTruckBed);
        }

        public static void ApplySoilScale(VehicleView v, float fill, float slump, bool isTruckBed = true)
        {
            if (v?.Soil == null) return;
            float clamped = Mathf.Clamp01(fill);
            bool visible = clamped > 0.015f;
            if (v.Soil.gameObject.activeSelf != visible)
                v.Soil.gameObject.SetActive(visible);
            if (!visible) return;

            var b = v.SoilBaseScale.sqrMagnitude > 0.0001f ? v.SoilBaseScale : v.Soil.localScale;
            // 修复法线后，满载 1.28× 缩放使厚实拱形土堆明显高出巨卡货箱上沿，形成饱满堆尖。
            float hScale = isTruckBed
                ? Mathf.Max(0.12f, 0.20f + clamped * 1.08f)
                : Mathf.Max(0.08f, 0.16f + clamped * 0.90f);
            float lScale = Mathf.Max(0.55f, 1f - Mathf.Clamp01(slump) * 0.25f);
            if (v.IsFbxZUp)
                // FBX 局部空间：X=宽，Y=前后长度，Z=垂直高度
                v.Soil.localScale = new Vector3(b.x, b.y * lScale, b.z * hScale);
            else
                // 程序化兜底网格：X=宽，Y=垂直高度，Z=前后长度
                v.Soil.localScale = new Vector3(b.x, b.y * hScale, b.z * lScale);
        }

        public static void SyncExcavator(VehicleView v, ExcavatorUnit u, LogicalTerrain terrain)
        {
            if (v?.Root == null || u == null) return;
            PlaceOnGround(v, u.Pos, u.Yaw, terrain);
            ApplyExcavatorJoints(v, u.TurretYaw, u.BoomX, u.StickX, u.BucketX, u.BucketFill);
        }

        public static void SyncTruck(VehicleView v, TruckUnit t, LogicalTerrain terrain)
        {
            if (v?.Root == null || t == null) return;
            PlaceOnGround(v, t.Pos, t.Yaw, terrain);
            ApplyTruckJoints(v, t.BedTip, t.TailTip, t.SoilFill, t.SoilSlump, true);
        }
    }

    public sealed class VehicleView
    {
        public Transform Root, Turret, Boom, Stick, Bucket, Bed, Tailgate, Soil;
        public Vector3 SoilBaseScale;
        public float GroundOffset;
        public float HalfLen = 1.8f;
        public float HalfWid = 1.2f;
        public float LastPitchDeg;
        public Quaternion Upright = Quaternion.identity;
        public bool IsFbxZUp;
    }
}
