// BuildV7.1 · 全时代建造基类与模块端口预留（模板层 / 模块化层共用）
using System.Collections.Generic;
using UnityEngine;
using BuildV7;

namespace BuildV71
{
    public enum SnapPortType { Road, Conveyor, Pipe, Structural, SpaceDock, DoorEntry }

    [System.Serializable]
    public struct SnapPort
    {
        public string id;
        public SnapPortType type;
        public Vector3 localPos;
        public Vector3 localNormal;
    }

    public interface IModularSnapNode
    {
        IReadOnlyList<SnapPort> Ports { get; }
    }

    /// <summary>
    /// 模板建筑与未来模块化构件的统一底座：蓝图、分阶段进度、落位动画、完工合批。
    /// </summary>
    public abstract class ConstructableBuildingBase : MonoBehaviour, IModularSnapNode
    {
        public readonly List<BuildPart> parts = new List<BuildPart>();
        public readonly List<HingedDoorController> doors = new List<HingedDoorController>();
        public readonly List<Transform> animatedWheels = new List<Transform>();
        public readonly List<Transform> animatedBells = new List<Transform>();
        public readonly List<SnapPort> ports = new List<SnapPort>();

        public BlueprintGridRenderer BlueprintGrid { get; protected set; }
        public GameObject Root { get; protected set; }
        public float buildProgress;
        public bool isBlueprintMode = true;
        public float footprintW = 6f;
        public float footprintD = 6f;
        public float totalHeight = 6f;
        public string displayName;
        public string costLine;

        bool _combined;
        const float LandDrop = 0.44f;

        public IReadOnlyList<SnapPort> Ports => ports;

        public abstract void BuildGeometry();

        public void Build()
        {
            if (Root != null) DestroyImmediate(Root);
            parts.Clear();
            doors.Clear();
            animatedWheels.Clear();
            animatedBells.Clear();
            ports.Clear();
            _combined = false;

            Root = new GameObject("BuildingRoot");
            Root.transform.SetParent(transform, false);

            BlueprintGrid = Root.AddComponent<BlueprintGridRenderer>();
            BlueprintGrid.Build(footprintW, footprintD, Mathf.Min(totalHeight, 4f), Mathf.Max(0.5f, totalHeight - 3f));

            BuildGeometry();
            // 默认入口端口：供村民寻路预留
            ports.Add(new SnapPort
            {
                id = "DoorEntry",
                type = SnapPortType.DoorEntry,
                localPos = new Vector3(0f, 0f, footprintD * 0.5f + 0.8f),
                localNormal = Vector3.forward
            });

            UpdateBuildState(buildProgress, isBlueprintMode);
        }

        public BuildPart Reg(GameObject obj, float start, float end, bool dynamic = false)
        {
            BuildV7Primitives.SetShadows(obj, true, true);
            var rs = obj.GetComponentsInChildren<Renderer>(true);
            var mats = new Material[rs.Length];
            for (int i = 0; i < rs.Length; i++) mats[i] = rs[i] != null ? rs[i].sharedMaterial : null;
            var p = new BuildPart
            {
                obj = obj,
                renderers = rs,
                origMats = mats,
                start = start,
                end = end,
                anim = PartAnim.Rise,
                basePos = obj.transform.localPosition,
                baseScale = obj.transform.localScale,
                dynamic = dynamic
            };
            parts.Add(p);
            return p;
        }

        public void UpdateBuildState(float pct, bool blueprintMode)
        {
            buildProgress = Mathf.Clamp(pct, 0f, 100f);
            isBlueprintMode = blueprintMode;
            var ghost = BuildV7Palette.Get("blueprintGhost");

            foreach (var part in parts)
            {
                if (part.obj == null) continue;
                bool unbuilt = buildProgress <= part.start;
                if (unbuilt)
                {
                    if (blueprintMode)
                    {
                        part.obj.SetActive(true);
                        part.obj.transform.localPosition = part.basePos;
                        part.obj.transform.localScale = part.baseScale;
                        for (int i = 0; i < part.renderers.Length; i++)
                        {
                            if (part.renderers[i] == null) continue;
                            part.renderers[i].sharedMaterial = ghost;
                            part.renderers[i].shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                        }
                    }
                    else part.obj.SetActive(false);
                }
                else
                {
                    part.obj.SetActive(true);
                    float localT = Mathf.Clamp01((buildProgress - part.start) / Mathf.Max(0.1f, part.end - part.start));
                    float ease = 1f - Mathf.Pow(1f - localT, 3f);
                    part.obj.transform.localScale = part.baseScale;
                    part.obj.transform.localPosition = part.basePos + new Vector3(0f, (1f - ease) * LandDrop, 0f);
                    for (int i = 0; i < part.renderers.Length; i++)
                    {
                        if (part.renderers[i] == null) continue;
                        part.renderers[i].sharedMaterial = part.origMats[i];
                        part.renderers[i].shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
                    }
                }
            }

            if (BlueprintGrid != null) BlueprintGrid.SetVisible(blueprintMode && buildProgress < 100f);

            if (buildProgress >= 100f && !_combined)
                CombineStaticMeshes();
        }

        void CombineStaticMeshes()
        {
            _combined = true;
            // 按材质合批静态件；动态门/水车/铜钟保留独立物体。
            var buckets = new Dictionary<Material, List<CombineInstance>>();
            var toDestroy = new List<GameObject>();

            foreach (var part in parts)
            {
                if (part.obj == null || part.dynamic) continue;
                var mfs = part.obj.GetComponentsInChildren<MeshFilter>(true);
                for (int i = 0; i < mfs.Length; i++)
                {
                    var mf = mfs[i];
                    if (mf == null || mf.sharedMesh == null) continue;
                    var mr = mf.GetComponent<MeshRenderer>();
                    if (mr == null || mr.sharedMaterial == null) continue;
                    // 跳过铰链门叶等动态子树
                    if (mf.GetComponentInParent<HingedDoorController>() != null) continue;
                    bool wheelOrBell = false;
                    foreach (var t in animatedWheels) if (t != null && mf.transform.IsChildOf(t)) { wheelOrBell = true; break; }
                    foreach (var t in animatedBells) if (t != null && mf.transform.IsChildOf(t)) { wheelOrBell = true; break; }
                    if (wheelOrBell) continue;

                    var mat = mr.sharedMaterial;
                    if (!buckets.TryGetValue(mat, out var list))
                    {
                        list = new List<CombineInstance>();
                        buckets[mat] = list;
                    }
                    list.Add(new CombineInstance
                    {
                        mesh = mf.sharedMesh,
                        transform = Root.transform.worldToLocalMatrix * mf.transform.localToWorldMatrix
                    });
                    toDestroy.Add(mf.gameObject);
                }
            }

            var batchRoot = new GameObject("CombinedStatic");
            batchRoot.transform.SetParent(Root.transform, false);
            int bi = 0;
            foreach (var kv in buckets)
            {
                if (kv.Value.Count == 0) continue;
                var go = new GameObject("Batch_" + bi++);
                go.transform.SetParent(batchRoot.transform, false);
                var mf = go.AddComponent<MeshFilter>();
                var mesh = new Mesh { name = go.name, indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
                mesh.CombineMeshes(kv.Value.ToArray(), true, true);
                mf.sharedMesh = mesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = kv.Key;
                mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
            }

            for (int i = 0; i < toDestroy.Count; i++)
            {
                if (toDestroy[i] != null) DestroyImmediate(toDestroy[i]);
            }
        }

        public void TickDynamics(float dt, float elapsed)
        {
            for (int i = 0; i < doors.Count; i++)
                if (doors[i] != null) doors[i].Tick(dt);
            for (int i = 0; i < animatedWheels.Count; i++)
            {
                var t = animatedWheels[i];
                if (t != null) t.Rotate(Vector3.right, 55f * dt, Space.Self);
            }
            for (int i = 0; i < animatedBells.Count; i++)
            {
                var t = animatedBells[i];
                if (t != null)
                {
                    float a = Mathf.Sin(elapsed * 2.2f) * 8f;
                    t.localRotation = Quaternion.Euler(0f, 0f, a);
                }
            }
        }

        public void SetDoorsOpen(bool open)
        {
            for (int i = 0; i < doors.Count; i++)
                if (doors[i] != null) doors[i].SetOpen(open);
        }

        public Vector3 DoorWorldPos()
        {
            if (doors.Count > 0 && doors[0] != null)
                return doors[0].transform.position;
            return transform.TransformPoint(new Vector3(0f, 0f, footprintD * 0.5f));
        }
    }
}
