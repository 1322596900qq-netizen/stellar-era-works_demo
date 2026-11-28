using C4Blast.Core;
using UnityEngine;

namespace C4Blast.UnityView
{
    /// <summary>3D 天平：秤盘/支点/横梁/配重/料斗 + 动态砂石堆 + 吨位数字牌。</summary>
    public sealed class C4ScaleView : MonoBehaviour
    {
        Transform _beamPivot, _beam, _counterweight, _hopper, _pile;
        TextMesh _text;
        Vector3 _pileBaseScale;
        Material _metal, _pileMat, _textMat;

        public void Build()
        {
            transform.position = C4Config.ScalePos;
            _metal = Mat(new Color(0.42f, 0.45f, 0.48f), 0.25f, 0.75f);
            _pileMat = Mat(new Color(0.72f, 0.58f, 0.34f), 0f, 0.25f);

            Pad("Base", new Vector3(0f, 0.25f, 0f), new Vector3(13f, 0.5f, 11f));
            for (int i = 0; i < 4; i++)
            {
                float sx = (i == 0 || i == 3) ? -4.6f : 4.6f;
                float sz = (i < 2) ? -4f : 4f;
                Pad("LoadCell" + i, new Vector3(sx, 0.72f, sz), new Vector3(1.1f, 0.5f, 1.1f));
            }
            Pad("Plate", new Vector3(0f, 1.0f, 0f), new Vector3(11.6f, 0.3f, 9.6f));

            var pillar = Pad("Pillar", new Vector3(-5.9f, 3.3f, 0f), new Vector3(0.55f, 5.2f, 0.55f));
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

            var pile = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            pile.name = "Pile";
            DestroyImmediate(pile.GetComponent<Collider>());
            pile.transform.SetParent(_hopper, false);
            pile.transform.localPosition = new Vector3(0f, 0.22f, 0f);
            pile.transform.localScale = new Vector3(0.5f, 0.5f, 0.5f);
            pile.GetComponent<MeshRenderer>().sharedMaterial = _pileMat;
            _pile = pile.transform;
            _pileBaseScale = pile.transform.localScale;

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
            float h = Mathf.Clamp(sim.WeighedVol / 14f, 0f, 2.6f);
            _pile.localScale = new Vector3(_pileBaseScale.x + h * 0.25f, Mathf.Max(0.05f, h), _pileBaseScale.z + h * 0.25f);
            _pile.localPosition = new Vector3(0f, 0.22f + h * 0.45f, 0f);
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
