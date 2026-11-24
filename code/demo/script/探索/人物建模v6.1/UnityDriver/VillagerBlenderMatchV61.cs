// 【人物建模 v6.1】Unity 光影对齐 Blender（2026-11-24 验证通过版）
//
// 作用：让 Unity 里渲染出的村民颜色/光影与 Blender EEVEE 渲染一致。
// 已排查出的三个色彩差异根因与修法：
//   1. 工程色彩空间必须是 Linear（PlayerSettings → Color Space → Linear）。
//      Gamma 空间下光照乘法在 sRGB 数值上直接做，整体偏暗偏饱和。
//   2. FBX 导出的材质颜色是线性值，Unity 按 sRGB 再转线性 → 双重变暗偏橙。
//      本脚本用 Blender 脚本同源 sRGB hex 直接重赋材质色（SetColor 会正确转线性）。
//   3. 光照参数对齐：Flat 环境光 = Blender 世界背景色；方向光 intensity ≈ Blender
//      SUN energy / π，方向 = Blender SUN 的旋转换算到 Unity 坐标。
//
// 用法：与 VillagerPlainSceneV61 同放 Assets/Scripts/，无需手动挂载
//       （RuntimeInitializeOnLoadMethod 在场景加载后自动执行，覆盖前面的灯光设置）。

using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace ChibiV61
{
    public class VillagerBlenderMatchV61 : MonoBehaviour
    {
        // Blender Build_Villagers_V61_Walk.py 渲染设置里的世界背景色（线性 0.72,0.78,0.66）
        static readonly Color32 BgSrgb = new Color32(222, 228, 215, 255);   // 线性值经 sRGB 编码后的显示值

        // 与 Chibi_Foundation_Villagers_V61_r10.py build_palette() 同源的 sRGB hex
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

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Bootstrap()
        {
            // 1) 灯光对齐 Blender：
            //    世界背景 (0.72,0.78,0.66)@1.0（线性）→ Flat ambient 传 sRGB 显示值
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = BgSrgb;

            //    Blender SUN energy 3.5、rotation_euler=(0.85,0,0.4)
            //    照射方向 = (-0.293, 0.692, -0.660)（Blender 坐标）
            //    → Unity 坐标 (x,z,-y) = (-0.293, -0.660, -0.692)，intensity ≈ 3.5/π ≈ 1.1
            foreach (var l in Object.FindObjectsByType<Light>(FindObjectsSortMode.None))
            {
                if (l.type != LightType.Directional) continue;
                l.color = Color.white;
                l.intensity = 1.1f;
                l.transform.rotation = Quaternion.LookRotation(new Vector3(-0.293f, -0.660f, -0.692f).normalized);
            }

            // 2) 全场景村民材质颜色同源化
            foreach (var rend in Object.FindObjectsByType<Renderer>(FindObjectsSortMode.None))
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
