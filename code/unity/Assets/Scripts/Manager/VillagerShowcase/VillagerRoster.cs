using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// 村民名录与外观装配。
/// 十位村民（M01~M05 / F01~F05）由 Blender 脚本 Chibi_Foundation_Villagers_V61_r10.py 程序化生成，
/// 1:1 米制、14 骨骼 Generic 蒙皮、脚底在 y=0、裸头顶约 1.76m。
/// 这里统一处理三件事，避免每个 Demo 各写一遍：
///   ① 从 Resources/Villagers 加载并关掉 Animator（步态由代码直接驱动骨骼）；
///   ② 按 Blender 同源 sRGB 重赋材质色（FBX 里存的是线性值，Gamma 工程直读会暗一档）；
///   ③ 用渲染包围盒把脚底对到父节点 y=0，并量出实际身高。
/// </summary>
public static class VillagerRoster
{
    /// <summary>一位村民的静态信息（与 Blender VILLAGER_SPECS 同源）。</summary>
    public sealed class Entry
    {
        public readonly string id;      // M01
        public readonly string title;   // 农夫
        public readonly string sex;     // 男 / 女
        public readonly string path;    // Villagers/Villager_M01

        public Entry(string id, string title, string sex)
        {
            this.id = id;
            this.title = title;
            this.sex = sex;
            path = "Villagers/Villager_" + id;
        }
    }

    public static readonly Entry[] All =
    {
        new Entry("M01", "农夫",     "男"),
        new Entry("M02", "伐木工",   "男"),
        new Entry("M03", "铁匠",     "男"),
        new Entry("M04", "木匠",     "男"),
        new Entry("M05", "村卫兵",   "男"),
        new Entry("F01", "采集农妇", "女"),
        new Entry("F02", "面包师",   "女"),
        new Entry("F03", "织布女工", "女"),
        new Entry("F04", "牧羊女",   "女"),
        new Entry("F05", "草药师",   "女"),
    };

    public static int Count => All.Length;

    // 与 Blender build_palette() 同源的 sRGB hex。
    // FBX 内嵌的 _Color 是线性值，而本工程是 Gamma 色彩空间，必须按材质名重赋，
    // 否则衣服会整体偏暗偏橙（Demo6 放置人用的是同一份表）。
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

    /// <summary>
    /// 生成一位村民：在 <paramref name="parent"/> 下建一个 host（脚本挂这里），模型作为子节点。
    /// 父节点假定为无旋转的平地坐标系（本工程 All Demo 都是 y-up 平地）。
    /// </summary>
    /// <returns>host 物体；加载失败时返回 null。</returns>
    public static GameObject Spawn(int index, Transform parent, Vector3 localPos, float yawDeg,
        out float heightM, out int triangleCount)
    {
        heightM = 0f;
        triangleCount = 0;
        Entry e = All[((index % Count) + Count) % Count];

        // 2026-12-04：全工程人物统一换成「城镇方块人 v3.0」，不再读 Chibi FBX。
        int roleIndex = Stellar.TownCharacters.TownVillagerFactory.RoleForLegacyIndex(index);
        GameObject blocky = Stellar.TownCharacters.TownVillagerFactory.SpawnHost(
            roleIndex, parent, localPos, yawDeg, out heightM, out triangleCount);
        if (blocky != null)
        {
            blocky.name = "Villager_" + e.id;
            return blocky;
        }

        GameObject prefab = Resources.Load<GameObject>(e.path);
        if (prefab == null)
        {
            Debug.LogWarning("[VillagerRoster] 找不到人物资源：" + e.path);
            return null;
        }

        var host = new GameObject("Villager_" + e.id);
        host.transform.SetParent(parent, false);
        host.transform.localPosition = localPos;
        host.transform.localRotation = Quaternion.Euler(0f, yawDeg, 0f);

        GameObject model = Object.Instantiate(prefab, host.transform, false);
        model.name = "Model";
        // 步态由 VillagerGaitView 直接写骨骼，绝不让人形动画抢姿态
        foreach (Animator a in model.GetComponentsInChildren<Animator>(true)) a.enabled = false;

        ApplyPalette(model);
        MakeMatte(model);
        heightM = AlignFeet(model.transform, host.transform);
        triangleCount = CountTriangles(model);
        return host;
    }

    /// <summary>按材质名重赋 sRGB 颜色，并给一点自发光兜底，避免背光面糊成黑块。</summary>
    public static void ApplyPalette(GameObject model)
    {
        foreach (Renderer rend in model.GetComponentsInChildren<Renderer>(true))
        {
            Material[] mats = rend.materials;
            bool changed = false;
            for (int i = 0; i < mats.Length; i++)
            {
                Material m = mats[i];
                if (m == null) continue;
                string core = m.name.Replace(" (Instance)", "").Trim();
                if (!MatHex.TryGetValue(core, out string hex)) continue;

                Color c = HexColor(hex);
                if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
                if (m.HasProperty("_Color")) m.SetColor("_Color", c);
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

    /// <summary>哑光黏土质感：压平滑度；铁件（Metallic &gt; 0.45）保留金属反射。</summary>
    public static void MakeMatte(GameObject model, float smoothness = 0.18f)
    {
        foreach (Renderer rend in model.GetComponentsInChildren<Renderer>(true))
        {
            Material[] mats = rend.materials;
            bool changed = false;
            for (int i = 0; i < mats.Length; i++)
            {
                Material m = mats[i];
                if (m == null) continue;
                if (m.HasProperty("_Metallic") && m.GetFloat("_Metallic") > 0.45f) continue;
                if (m.HasProperty("_Smoothness")) { m.SetFloat("_Smoothness", smoothness); changed = true; }
                if (m.HasProperty("_Glossiness")) { m.SetFloat("_Glossiness", smoothness); changed = true; }
            }
            if (changed) rend.materials = mats;
        }
    }

    /// <summary>
    /// 把模型脚底对齐到 host 的 y=0，返回量到的身高（米）。
    /// FBX 本身脚底≈0，这里做保险并顺带给出准确身高给标签/HUD 用。
    /// </summary>
    public static float AlignFeet(Transform model, Transform host)
    {
        if (!TryGetBounds(model.gameObject, out Bounds b)) return 1.76f;
        // bounds 是世界坐标；host 假定无旋转，直接换算到 host 局部高度
        float minLocalY = host.InverseTransformPoint(b.min).y;
        model.localPosition -= Vector3.up * minLocalY;
        return b.size.y;
    }

    /// <summary>合并统计模型三角面数（不含阴影/隐藏物体）。</summary>
    public static int CountTriangles(GameObject model)
    {
        int tris = 0;
        foreach (MeshRenderer mr in model.GetComponentsInChildren<MeshRenderer>(true))
        {
            MeshFilter mf = mr.GetComponent<MeshFilter>();
            if (mf != null && mf.sharedMesh != null) tris += mf.sharedMesh.triangles.Length / 3;
        }
        foreach (SkinnedMeshRenderer smr in model.GetComponentsInChildren<SkinnedMeshRenderer>(true))
        {
            if (smr.sharedMesh != null) tris += smr.sharedMesh.triangles.Length / 3;
        }
        return tris;
    }

    /// <summary>渲染包围盒（同时覆盖 MeshRenderer 与 SkinnedMeshRenderer）。</summary>
    public static bool TryGetBounds(GameObject root, out Bounds bounds)
    {
        bounds = default;
        bool any = false;
        foreach (Renderer r in root.GetComponentsInChildren<Renderer>(true))
        {
            if (!r.enabled || !r.gameObject.activeInHierarchy) continue;
            if (!any) { bounds = r.bounds; any = true; }
            else bounds.Encapsulate(r.bounds);
        }
        return any;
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
