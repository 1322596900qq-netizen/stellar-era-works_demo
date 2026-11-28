using C4Blast.Core;
using UnityEngine;

namespace C4Blast.UnityView
{
    /// <summary>3D 天平：秤盘/支点/横梁/配重/料斗 + 自然锥形砂石堆 + 吨位数字牌。</summary>
    public sealed class C4ScaleView : MonoBehaviour
    {
        Transform _beamPivot, _beam, _counterweight, _hopper, _pile;
        TextMesh _text;
        Material _metal, _pileMat;

        public void Build()
        {
            transform.position = C4Config.ScalePos;
            _metal = Mat(new Color(0.42f, 0.45f, 0.48f), 0.25f, 0.75f);
            _pileMat = Mat(new Color(0.72f, 0.57f, 0.34f), 0f, 0.12f);

            Pad("Base", new Vector3(0f, 0.25f, 0f), new Vector3(13f, 0.5f, 11f));
            for (int i = 0; i < 4; i++)
            {
                float sx = (i == 0 || i == 3) ? -4.6f : 4.6f;
                float sz = (i < 2) ? -4f : 4f;
                Pad("LoadCell" + i, new Vector3(sx, 0.72f, sz), new Vector3(1.1f, 0.5f, 1.1f));
            }
            Pad("Plate", new Vector3(0f, 1.0f, 0f), new Vector3(11.6f, 0.3f, 9.6f));

            Pad("Pillar", new Vector3(-5.9f, 3.3f, 0f), new Vector3(0.55f, 5.2f, 0.55f));
            Pad("PillarFoot", new Vector3(-5.9f, 1.0f, 0f), new Vector3(1.6f, 0.4f, 2.4f));

            _beamPivot = new GameObject("BeamPivot").transform;
            _beamPivot.SetParent(transform, false);
            _beamPivot.localPosition = new Vector3(-5.9f, 5.9f, 0f);
            _beamPivot.localRotation = Quaternion.identity;

            _beam = Pad("Beam", Vector3.zero, new Vector3(11.4f, 0.36f, 0.72f), _beamPivot).transform;
            _beam.localPosition = Vector3.zero;
            _counterweight = Pad("Counterweight", new Vector3(4.4f, -0.9f, 0f), new Vector3(2.2f, 1.9f, 1.6f), _beamPivot).transform;

            _hopper = new GameObject("Hopper").transform;
            _hopper.SetParent(_beamPivot, false);
            _hopper.localPosition = new Vector3(-4.4f, 0.2f, 0f);
            Pad("HopperFloor", new Vector3(0f, 0f, 0f), new Vector3(3.4f, 0.22f, 3.4f), _hopper);
            Pad("HopperW1", new Vector3(0f, 0.5f, 1.65f), new Vector3(3.4f, 1.0f, 0.16f), _hopper);
            Pad("HopperW2", new Vector3(0f, 0.5f, -1.65f), new Vector3(3.4f, 1.0f, 0.16f), _hopper);
            Pad("HopperW3", new Vector3(1.65f, 0.5f, 0f), new Vector3(0.16f, 1.0f, 3.4f), _hopper);
            Pad("HopperW4", new Vector3(-1.65f, 0.5f, 0f), new Vector3(0.16f, 1.0f, 3.4f), _hopper);

            // 程序化自然土堆网格（宽底、32° 休止角缓坡、表面微凹凸），彻底替代原先竖立的椭圆球（土豆）
            var pileGo = new GameObject("Pile");
            pileGo.transform.SetParent(_hopper, false);
            pileGo.transform.localPosition = new Vector3(0f, 0.11f, 0f);
            pileGo.transform.localScale = Vector3.zero;
            var mf = pileGo.AddComponent<MeshFilter>();
            mf.sharedMesh = BuildOrganicMoundMesh(1.52f, 1.15f, 18, 6);
            var mr = pileGo.AddComponent<MeshRenderer>();
            mr.sharedMaterial = _pileMat;
            _pile = pileGo.transform;

            // 数字牌：面向西侧（挖掘机来向）
            Pad("DisplayPost", new Vector3(7.2f, 2.4f, 0f), new Vector3(0.32f, 4.6f, 0.32f));
            Pad("DisplayBoard", new Vector3(7.2f, 4.9f, 0f), new Vector3(3.8f, 1.5f, 0.22f));

            var textGo = new GameObject("ScaleText");
            textGo.transform.SetParent(transform, false);
            textGo.transform.localPosition = new Vector3(7.2f, 4.9f, -0.16f);
            textGo.transform.localRotation = Quaternion.identity;
            textGo.transform.localScale = Vector3.one * 0.16f;
            _text = textGo.AddComponent<TextMesh>();
            _text.text = "0.0 t / 0.0 m³";
            _text.fontSize = 64;
            _text.characterSize = 0.35f;
            _text.anchor = TextAnchor.MiddleCenter;
            _text.alignment = TextAlignment.Center;
            _text.color = new Color(0.55f, 1f, 0.72f);
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            if (font == null) font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            if (font != null)
            {
                _text.font = font;
                _text.GetComponent<MeshRenderer>().sharedMaterial = font.material;
            }
            else
            {
                _text.GetComponent<MeshRenderer>().enabled = false;
            }
        }

        static Mesh BuildOrganicMoundMesh(float radius, float height, int segs, int rings)
        {
            var mesh = new Mesh { name = "HopperSoilMound" };
            int ringVerts = segs + 1;
            var verts = new Vector3[(rings + 1) * ringVerts + 1];
            var tris = new System.Collections.Generic.List<int>();

            // 顶点 0：土堆顶部中心
            verts[0] = new Vector3(0f, height, 0f);
            for (int r = 1; r <= rings; r++)
            {
                float t = r / (float)rings; // 0=顶, 1=底边
                // 平滑锥形 + 顶部微圆润
                float yBase = height * Mathf.Pow(1f - t, 1.35f);
                for (int s = 0; s <= segs; s++)
                {
                    float ang = (s / (float)segs) * Mathf.PI * 2f;
                    // 轻微非对称扰动，模拟真实散落砂石堆
                    float n = 1f + 0.06f * Mathf.Sin(ang * 3f + r * 1.1f) + 0.04f * Mathf.Cos(ang * 5f - r * 0.7f);
                    float rad = radius * t * (r == rings ? 1f : n);
                    float y = r == rings ? 0f : Mathf.Max(0f, yBase * (0.94f + 0.08f * Mathf.Sin(ang * 4f + r)));
                    // 贴合方形料斗内壁（最大不超过 ±radius）
                    float vx = Mathf.Clamp(Mathf.Cos(ang) * rad, -radius, radius);
                    float vz = Mathf.Clamp(Mathf.Sin(ang) * rad, -radius, radius);
                    verts[1 + (r - 1) * ringVerts + s] = new Vector3(vx, y, vz);
                }
            }

            // 顶部扇面
            for (int s = 0; s < segs; s++)
            {
                tris.Add(0);
                tris.Add(1 + s + 1);
                tris.Add(1 + s);
            }
            // 侧面环带
            for (int r = 1; r < rings; r++)
            {
                int rowA = 1 + (r - 1) * ringVerts;
                int rowB = 1 + r * ringVerts;
                for (int s = 0; s < segs; s++)
                {
                    tris.Add(rowA + s);
                    tris.Add(rowA + s + 1);
                    tris.Add(rowB + s);

                    tris.Add(rowA + s + 1);
                    tris.Add(rowB + s + 1);
                    tris.Add(rowB + s);
                }
            }

            mesh.SetVertices(verts);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        GameObject Pad(string name, Vector3 localPos, Vector3 scale, Transform parent = null)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            DestroyImmediate(go.GetComponent<Collider>());
            go.transform.SetParent(parent != null ? parent : transform, false);
            go.transform.localPosition = localPos;
            go.transform.localScale = scale;
            go.GetComponent<MeshRenderer>().sharedMaterial = _metal;
            return go;
        }

        public static Material Mat(Color c, float metallic, float smooth)
        {
            var sh = Shader.Find("Standard");
            var m = new Material(sh != null ? sh : Shader.Find("Diffuse"));
            m.color = c;
            if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", metallic);
            if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", smooth);
            return m;
        }

        public void UpdateView(C4Simulation sim, Camera cam)
        {
            float tons = sim.WeighedTons;
            float tilt = Mathf.Clamp(sim.WeighedVol / 40f, 0f, 1f) * 7f;
            _beamPivot.localRotation = Quaternion.Euler(0f, 0f, -tilt);

            if (sim.WeighedVol <= 0.05f)
            {
                _pile.gameObject.SetActive(false);
            }
            else
            {
                _pile.gameObject.SetActive(true);
                // 宽底矮锥：横向快速铺满料斗，纵向按立方根平缓隆起，绝不再变成竖立椭圆土豆
                float fill = Mathf.Clamp01(Mathf.Pow(sim.WeighedVol / 450f, 0.38f));
                float sx = Mathf.Lerp(0.45f, 1.0f, fill);
                float sy = Mathf.Lerp(0.18f, 1.15f, fill);
                _pile.localScale = new Vector3(sx, sy, sx);
            }

            if (_text != null)
            {
                _text.text = tons.ToString("F1") + " t\n" + sim.WeighedVol.ToString("F1") + " m³";
                if (cam != null)
                {
                    var dir = _text.transform.position - cam.transform.position;
                    dir.y = 0f;
                    if (dir.sqrMagnitude > 0.001f)
                        _text.transform.rotation = Quaternion.LookRotation(dir.normalized, Vector3.up);
                }
            }
        }
    }
}
