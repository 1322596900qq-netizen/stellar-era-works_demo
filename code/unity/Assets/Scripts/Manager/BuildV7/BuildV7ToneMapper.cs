// BuildV7 · 相机 ACES 色调映射（Built-in 管线；对应 Three.js 的 ACESFilmicToneMapping）
using UnityEngine;

namespace BuildV7
{
    [RequireComponent(typeof(Camera))]
    public class BuildV7ToneMapper : MonoBehaviour
    {
        public float exposure = 1.0f;
        [Range(0.5f, 1.15f)] public float saturation = 0.92f;

        Material _mat;

        void OnRenderImage(RenderTexture src, RenderTexture dst)
        {
            if (_mat == null)
            {
                var sh = Shader.Find("Hidden/BuildV7/ACES");
                if (sh == null || !sh.isSupported)
                {
                    Graphics.Blit(src, dst);
                    return;
                }
                _mat = new Material(sh) { hideFlags = HideFlags.HideAndDontSave };
            }
            _mat.SetFloat("_Exposure", exposure);
            _mat.SetFloat("_Saturation", saturation);
            Graphics.Blit(src, dst, _mat);
        }
    }
}
