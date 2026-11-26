using UnityEngine;

namespace PathfindingV8.UnityView
{
    /// <summary>平整立方体 4m 网格 + 上/下空间 ±40m 半透明壳（中近距焦点区）。</summary>
    public sealed class FlatCubicGridOverlay : MonoBehaviour
    {
        public void Build(int gridW)
        {
            float map = gridW * PathV8VisualScale.ChunkMeters;
            float mid = map * 0.5f;
            // 框选核心城镇交界：约 90 Chunk ≈ 1620m 宽，避免整图 4.5km 壳挡景
            float focusSpan = Mathf.Min(map, 90f * PathV8VisualScale.ChunkMeters);
            float u = PathV8VisualScale.UpperSpaceM;
            float d = PathV8VisualScale.LowerSpaceM;

            var shader = Shader.Find("StellarEra/FlatCubicGridShell");
            if (shader == null)
            {
                Debug.LogWarning("[PathV8] FlatCubicGridShell missing, fallback Unlit/Color");
                shader = Shader.Find("Unlit/Color") ?? Shader.Find("Sprites/Default");
            }

            CreateShell("SurfaceGrid", new Vector3(mid, 0.08f, mid), new Vector3(focusSpan, 0.12f, focusSpan),
                new Color(0.55f, 0.85f, 1f, 0.55f), shader);
            CreateShell("UpperMid", new Vector3(mid, u * 0.5f, mid), new Vector3(focusSpan, 0.12f, focusSpan),
                new Color(0.45f, 0.9f, 1f, 0.50f), shader);
            CreateShell("UpperTop", new Vector3(mid, u, mid), new Vector3(focusSpan, 0.12f, focusSpan),
                new Color(0.35f, 0.75f, 1f, 0.55f), shader);
            CreateShell("LowerMid", new Vector3(mid, -d * 0.5f, mid), new Vector3(focusSpan, 0.12f, focusSpan),
                new Color(1f, 0.55f, 0.35f, 0.50f), shader);
            CreateShell("LowerBottom", new Vector3(mid, -d, mid), new Vector3(focusSpan, 0.12f, focusSpan),
                new Color(1f, 0.4f, 0.3f, 0.55f), shader);

            float half = focusSpan * 0.5f;
            CreateRuler(new Vector3(mid - half, 0, mid - half), u, d);
            CreateRuler(new Vector3(mid + half, 0, mid - half), u, d);
            CreateRuler(new Vector3(mid - half, 0, mid + half), u, d);
            CreateRuler(new Vector3(mid + half, 0, mid + half), u, d);
        }

        void CreateShell(string name, Vector3 pos, Vector3 scale, Color tint, Shader shader)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            go.transform.SetParent(transform, false);
            go.transform.position = pos;
            go.transform.localScale = scale;
            Object.DestroyImmediate(go.GetComponent<Collider>());
            var mat = new Material(shader);
            mat.SetColor("_Color", tint);
            mat.color = tint;
            mat.SetFloat("_CellSize", PathV8VisualScale.CellMeters);
            mat.SetFloat("_LineWidth", 0.08f);
            var mr = go.GetComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
        }

        void CreateRuler(Vector3 basePos, float u, float d)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = "SpaceRuler";
            go.transform.SetParent(transform, false);
            go.transform.position = new Vector3(basePos.x, (u - d) * 0.5f, basePos.z);
            go.transform.localScale = new Vector3(0.8f, u + d, 0.8f);
            Object.DestroyImmediate(go.GetComponent<Collider>());
            var mat = new Material(Shader.Find("Unlit/Color") ?? Shader.Find("Sprites/Default"));
            mat.color = new Color(0.95f, 0.95f, 1f, 0.55f);
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
        }
    }
}
