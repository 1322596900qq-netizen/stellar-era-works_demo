using System.Text;
using C4Blast.Core;
using UnityEngine;

namespace C4Blast.UnityView
{
    public sealed class C4Hud3D : MonoBehaviour
    {
        TextMesh _white;
        readonly TextMesh[] _outline = new TextMesh[4];
        readonly StringBuilder _sb = new StringBuilder(320);
        float _timer;
        int _lastSpeed = -1;

        public static C4Hud3D Create(Camera cam)
        {
            var go = new GameObject("C4_Hud3D");
            go.transform.SetParent(cam.transform, false);
            var hud = go.AddComponent<C4Hud3D>();
            hud.Build(cam);
            return hud;
        }

        void Build(Camera cam)
        {
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            if (font == null) font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            const float dist = 1.6f;
            float halfH = dist * Mathf.Tan(cam.fieldOfView * 0.5f * Mathf.Deg2Rad);
            float halfW = halfH * cam.aspect;
            transform.localPosition = new Vector3(-halfW + 0.05f, halfH - 0.04f, dist);

            var offs = new[]
            {
                new Vector3(0.0045f, 0f, 0.004f), new Vector3(-0.0045f, 0f, 0.004f),
                new Vector3(0f, 0.0045f, 0.004f), new Vector3(0f, -0.0045f, 0.004f)
            };
            for (int k = 0; k < 4; k++)
            {
                _outline[k] = MakeText(font, "C4_HudOutline" + k, new Color(0f, 0f, 0f, 1f));
                _outline[k].transform.localPosition = offs[k];
            }
            _white = MakeText(font, "C4_HudText", new Color(1f, 0.98f, 0.90f, 1f));
            _white.transform.localPosition = Vector3.zero;
        }

        TextMesh MakeText(Font font, string name, Color color)
        {
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            var tm = go.AddComponent<TextMesh>();
            tm.font = font;
            tm.fontSize = 56;
            tm.characterSize = 0.010f;
            tm.anchor = TextAnchor.UpperLeft;
            tm.alignment = TextAlignment.Left;
            tm.richText = false;
            tm.lineSpacing = 0.9f;
            tm.color = color;
            var mr = go.GetComponent<MeshRenderer>();
            mr.sharedMaterial = font.material;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            return tm;
        }

        public void Refresh(C4Simulation sim, float dt)
        {
            _timer += dt;
            int spd = Mathf.RoundToInt(sim.Speed);
            if (_timer < 0.1f && spd == _lastSpeed) return;
            _timer = 0f;
            _lastSpeed = spd;

            _sb.Clear();
            _sb.Append("体积守恒监控  ·  ").Append(SceneName(sim.Scene)).Append("  ·  ").Append(spd).Append("×\n");
            _sb.Append("已爆破   ").Append(sim.BlastedTotal.ToString("F1")).Append(" m³\n");
            _sb.Append("地面散料 ").Append(sim.GroundRubble.ToString("F1")).Append(" m³\n");
            _sb.Append("铲斗/直升机 ").Append(sim.BucketVol.ToString("F1")).Append(" / ").Append(sim.HeliCargoVol.ToString("F1")).Append(" m³\n");
            _sb.Append("天平称重 ").Append(sim.WeighedVol.ToString("F1")).Append(" m³ / ")
               .Append(sim.WeighedTons.ToString("F1")).Append(" t\n");
            _sb.Append("守恒率   ").Append(sim.ConservationPct.ToString("F2")).Append(" %\n");
            if (C4Config.IsPlainScene(sim.Scene))
                _sb.Append("下炸次数 ").Append(sim.StageIdx).Append(" 次（清完再续炸加深）\n");
            else
                _sb.Append("爆破段   ").Append(sim.StageIdx).Append('/').Append(sim.StageCount).Append(" 段\n");
            _sb.Append("爆破手 ").Append(sim.BomberLabel).Append(" · 挖机 ").Append(sim.ExcLabel)
               .Append(" · 直升机 ").Append(sim.HeliLabel);
            string text = _sb.ToString();
            if (_white != null) _white.text = text;
            for (int k = 0; k < _outline.Length; k++) if (_outline[k] != null) _outline[k].text = text;
        }

        static string SceneName(C4SceneType s)
        {
            switch (s)
            {
                case C4SceneType.HardRock: return "硬质山体 · 穿山隧道";
                case C4SceneType.SoftSoil: return "软质山体 · 渐进塌方";
                case C4SceneType.HardRockPlain: return "硬质岩石地面 · 逐层深坑";
                default: return "软土平原 · 干土弹坑";
            }
        }
    }
}
