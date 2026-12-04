using UnityEngine;

/// <summary>
/// 天体通用基类（Manager 层，MonoBehaviour 组件）：只放「所有天体都有」的配置与数据。
/// 职责：声明基准半径、细分级别、随机种子、水面参数等通用字段，持有球面方向 / 高程 / 湿顶点等高度场数据，
/// 并提供 icosphere 网格生成的纯算法；具体星球（PlanetManager 地球、未来的真空月球等）继承后实现 Rebuild()。
/// 不做：不创建 Mesh / 材质 / GameObject，不处理大气层、水体、生物群系等「特性」——这些由子类或独立组件负责；
/// 没有大气层的月球直接不挂 AtmosphereManager 即可。
/// 依赖：仅 UnityEngine（Vector3 / Mathf）；被 PlanetManager 继承，radius 被 AtmosphereManager 与相机读取。
/// 线程与生命周期：BuildIcosphere / EdgeMidpoint 只做纯托管计算、不访问 Unity 对象，可在后台线程调用；
/// Directions / Elevation / Wet 由子类在生成后写入，主线程渲染期间不得在后台线程改写这些数组。
/// </summary>
public abstract class CelestialBody : MonoBehaviour
{
    [Header("天体通用")]
    /// <summary>天体基准半径（米），默认 1000；由 Inspector 序列化写入，运行期只读，子类据此把角度换算成米。</summary>
    public float radius = 1000f;
    // v2.4：4km 直径版本用 8 级细分，才能维持约 8.2m 的顶点间距（与 2km/7 级一致）
    /// <summary>icosphere 细分级别，取值 4~8，默认 7；顶点数固定为 10·4^n+2。由 Inspector 写入，重建时读取。</summary>
    [Range(4, 8)] public int subdivisions = 7;
    /// <summary>程序化噪声的随机种子（整数）；由 Inspector 写入，改变它即可整体改变地形，重建时读取。</summary>
    public int seed = 20261119;
    /// <summary>水面相对基准半径的高度（米），默认 -2.6；由 Inspector 写入，重建与高程采样时读取。</summary>
    [Tooltip("水面相对基准半径的高度（米）")]
    public float waterLevel = -2.6f;
    /// <summary>水面覆盖的目标比例，取值 0.05~0.6，默认 0.34；由 Inspector 写入，重建时按该分位数取水线阈值。</summary>
    [Range(0.05f, 0.6f)] public float waterFraction = 0.34f;

    /// <summary>每个顶点的单位球面方向（本地坐标，长度 1）；由子类重建时写入，长度 = 10·4^subdivisions+2。</summary>
    public Vector3[] Directions { get; protected set; }
    /// <summary>每个顶点相对基准半径的高程（米），负值为海/湖底；由子类重建时写入，与 Directions 等长。</summary>
    public float[] Elevation { get; protected set; }
    /// <summary>每个顶点是否在水面以下（高程 ≤ waterLevel）；由子类重建时写入，与 Directions 等长。</summary>
    public bool[] Wet { get; protected set; }
    /// <summary>数据是否已生成完毕；由子类在重建开始 / 完成时写入，外部只读（主线程）。</summary>
    public bool IsBuilt { get; protected set; }

    /// <summary>重建整个天体（子类实现）。</summary>
    /// <returns>void；子类会重算高度场并重建网格等 Unity 对象，必须在主线程调用。</returns>
    public abstract void Rebuild();

    /// <summary>
    /// 给定球面方向（本地坐标系）的地表高程（米，相对基准半径）。
    /// 相机用它做防穿地判定；没有高度场的天体（如真空月球）默认返回 0。
    /// </summary>
    /// <param name="dir">本地坐标系下的球面方向，不要求归一化，不能为零向量。</param>
    /// <returns>相对基准半径的高程（米）；基类默认返回 0，表示无地形起伏。</returns>
    public virtual float SampleElevation(Vector3 dir) => 0f;

    // ------------------------------------------------------------------ 球面网格

    /// <summary>
    /// 生成 icosphere 的方向与三角形索引。
    /// 边中点去重用手写的开放寻址表（int 数组）而不是 Dictionary&lt;long,int&gt;：
    /// Mono 下 Dictionary 在数十万级插入时会退化到分钟级，实测 8 级从 380s 降到 0.2s。
    /// </summary>
    /// <param name="subdiv">细分级别，建议 4~8；每升一级三角形数量 ×4。</param>
    /// <param name="dirs">输出：每个顶点的单位球面方向，长度为 10·4^subdiv+2。</param>
    /// <param name="tris">输出：统一朝外绕序的三角形索引，每 3 个一组。</param>
    /// <returns>void；只做纯托管计算，不访问 Unity 对象，可在后台线程调用。</returns>
    protected static void BuildIcosphere(int subdiv, out Vector3[] dirs, out int[] tris)
    {
        // n 级细分后的顶点数固定为 10·4^n+2，可直接定长分配
        int vertCapacity = 10 * (1 << (2 * subdiv)) + 2;
        var verts = new Vector3[vertCapacity];
        float t = (1f + Mathf.Sqrt(5f)) * 0.5f;
        verts[0] = new Vector3(-1, t, 0); verts[1] = new Vector3(1, t, 0);
        verts[2] = new Vector3(-1, -t, 0); verts[3] = new Vector3(1, -t, 0);
        verts[4] = new Vector3(0, -1, t); verts[5] = new Vector3(0, 1, t);
        verts[6] = new Vector3(0, -1, -t); verts[7] = new Vector3(0, 1, -t);
        verts[8] = new Vector3(t, 0, -1); verts[9] = new Vector3(t, 0, 1);
        verts[10] = new Vector3(-t, 0, -1); verts[11] = new Vector3(-t, 0, 1);
        int vc = 12;

        var faces = new int[60]
        {
            0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
            1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
            3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
            4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1
        };

        // 边 → 中点顶点索引的哈希表（keyHi &lt; 0 表示空槽）
        int size = 1;
        while (size < vertCapacity + vertCapacity / 2) size <<= 1;
        int mask = size - 1;
        var keyLo = new int[size];
        var keyHi = new int[size];
        for (int i = 0; i < size; i++) keyHi[i] = -1;
        var slotVert = new int[size];

        for (int s = 0; s < subdiv; s++)
        {
            var next = new int[faces.Length * 4];
            int w = 0;
            for (int f = 0; f < faces.Length; f += 3)
            {
                int a = faces[f], b = faces[f + 1], c = faces[f + 2];
                int ab = EdgeMidpoint(a, b, verts, ref vc, keyLo, keyHi, slotVert, mask);
                int bc = EdgeMidpoint(b, c, verts, ref vc, keyLo, keyHi, slotVert, mask);
                int ca = EdgeMidpoint(c, a, verts, ref vc, keyLo, keyHi, slotVert, mask);
                next[w++] = a; next[w++] = ab; next[w++] = ca;
                next[w++] = ab; next[w++] = b; next[w++] = bc;
                next[w++] = ca; next[w++] = bc; next[w++] = c;
                next[w++] = ab; next[w++] = bc; next[w++] = ca;
            }
            faces = next;
        }

        dirs = new Vector3[vc];
        for (int i = 0; i < vc; i++) dirs[i] = verts[i].normalized;
        tris = faces;

        // 统一朝外绕序
        for (int f = 0; f < tris.Length; f += 3)
        {
            int a = tris[f], b = tris[f + 1], c = tris[f + 2];
            Vector3 nrm = Vector3.Cross(dirs[b] - dirs[a], dirs[c] - dirs[a]);
            if (Vector3.Dot(nrm, dirs[a] + dirs[b] + dirs[c]) < 0f)
            {
                tris[f + 1] = c;
                tris[f + 2] = b;
            }
        }
    }

    /// <summary>取（或新建）一条边的球面中点顶点索引。</summary>
    /// <param name="a">边的端点 A 的顶点下标。</param>
    /// <param name="b">边的端点 B 的顶点下标。</param>
    /// <param name="verts">顶点缓冲；新建的中点会写入 vc 位置。</param>
    /// <param name="vc">当前顶点数，新建中点时自增。</param>
    /// <param name="keyLo">开放寻址表：较小端点下标。</param>
    /// <param name="keyHi">开放寻址表：较大端点下标，-1 表示空槽。</param>
    /// <param name="slotVert">开放寻址表：槽位对应的顶点下标。</param>
    /// <param name="mask">哈希表容量 - 1，用于取模定位槽位。</param>
    /// <returns>该边中点的顶点下标；只做纯托管计算，可在后台线程调用。</returns>
    static int EdgeMidpoint(int a, int b, Vector3[] verts, ref int vc,
                            int[] keyLo, int[] keyHi, int[] slotVert, int mask)
    {
        int lo = a < b ? a : b, hi = a < b ? b : a;
        int idx = unchecked((lo * 73856093) ^ (hi * 19349663)) & mask;
        while (true)
        {
            if (keyHi[idx] < 0)
            {
                keyLo[idx] = lo;
                keyHi[idx] = hi;
                int v = vc++;
                verts[v] = ((verts[lo] + verts[hi]) * 0.5f).normalized;
                slotVert[idx] = v;
                return v;
            }
            if (keyLo[idx] == lo && keyHi[idx] == hi) return slotVert[idx];
            idx = (idx + 1) & mask;
        }
    }
}
