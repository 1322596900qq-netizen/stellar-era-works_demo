using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// 网格可视化用的 Mesh 构建工具（纯函数，不持有场景对象）。
/// 职责：生成「纬度带扇区球面片」与「整球壳层」两类网格，以及线段网格（垂直标尺）。
/// 不做：不创建 GameObject、不赋材质、不处理 LOD（由 PlanetGridDemoController 负责）。
/// </summary>
public static class PlanetGridMeshBuilder
{
    /// <summary>
    /// 生成一条纬度带在指定经度扇区内的球面片。
    /// UV0 存 (经度01, 纬度01)，供调试；着色器按顶点方向自行反算经纬度。
    /// </summary>
    /// <param name="radius">球面半径（米）。</param>
    /// <param name="latMinDeg">带南边界纬度（度）。</param>
    /// <param name="latMaxDeg">带北边界纬度（度）。</param>
    /// <param name="lon0Rad">扇区起始经度（弧度，0~2π）。</param>
    /// <param name="lon1Rad">扇区结束经度（弧度）。</param>
    /// <param name="lonSeg">经向分段数（≥1）。</param>
    /// <param name="latSeg">纬向分段数（≥1）。</param>
    /// <returns>新建 Mesh（顶点在球面上，法线朝外，三角形朝外）。</returns>
    public static Mesh BuildBandSector(float radius, float latMinDeg, float latMaxDeg,
                                       float lon0Rad, float lon1Rad, int lonSeg, int latSeg)
    {
        lonSeg = Mathf.Max(1, lonSeg);
        latSeg = Mathf.Max(1, latSeg);

        int cols = lonSeg + 1;
        int rows = latSeg + 1;
        var verts = new Vector3[cols * rows];
        var normals = new Vector3[cols * rows];
        var uvs = new Vector2[cols * rows];
        var tris = new int[lonSeg * latSeg * 6];

        // 纬度从北往南遍历，保证与整球球体的绕序一致（外表面朝外）
        for (int i = 0; i < rows; i++)
        {
            float t = (float)i / latSeg;                       // 0 = 北边界
            float latDeg = Mathf.Lerp(latMaxDeg, latMinDeg, t);
            float lat = latDeg * Mathf.Deg2Rad;
            float cl = Mathf.Cos(lat);
            for (int j = 0; j < cols; j++)
            {
                float u = (float)j / lonSeg;
                float lon = Mathf.Lerp(lon0Rad, lon1Rad, u);
                var dir = new Vector3(cl * Mathf.Cos(lon), Mathf.Sin(lat), cl * Mathf.Sin(lon));
                int k = i * cols + j;
                verts[k] = dir * radius;
                normals[k] = dir;
                uvs[k] = new Vector2(u, 1f - t);
            }
        }

        int ti = 0;
        for (int i = 0; i < latSeg; i++)
        {
            for (int j = 0; j < lonSeg; j++)
            {
                int a = i * cols + j;
                int b = a + 1;
                int c = a + cols;
                int d = c + 1;
                tris[ti++] = a; tris[ti++] = b; tris[ti++] = c;
                tris[ti++] = b; tris[ti++] = d; tris[ti++] = c;
            }
        }

        var mesh = new Mesh();
        mesh.name = "GridBandSector";
        mesh.vertices = verts;
        mesh.normals = normals;
        mesh.uv = uvs;
        mesh.triangles = tris;
        mesh.RecalculateBounds();
        return mesh;
    }

    /// <summary>生成整球壳层网格（用于上空间顶盖 / 下空间内壳）。</summary>
    /// <param name="radius">球半径（米）。</param>
    /// <param name="lonSeg">经向分段数。</param>
    /// <param name="latSeg">纬向分段数。</param>
    /// <returns>新建 Mesh，法线朝外。</returns>
    public static Mesh BuildSphere(float radius, int lonSeg, int latSeg)
    {
        lonSeg = Mathf.Max(8, lonSeg);
        latSeg = Mathf.Max(4, latSeg);

        int cols = lonSeg + 1;
        int rows = latSeg + 1;
        var verts = new Vector3[cols * rows];
        var normals = new Vector3[cols * rows];
        var uvs = new Vector2[cols * rows];
        var tris = new int[lonSeg * latSeg * 6];

        for (int i = 0; i < rows; i++)
        {
            float v = (float)i / latSeg;
            float lat = Mathf.PI * 0.5f - Mathf.PI * v;        // 北极 → 南极
            float cl = Mathf.Cos(lat);
            float y = Mathf.Sin(lat);
            for (int j = 0; j < cols; j++)
            {
                float u = (float)j / lonSeg;
                float lon = u * Mathf.PI * 2f;
                var dir = new Vector3(cl * Mathf.Cos(lon), y, cl * Mathf.Sin(lon));
                int k = i * cols + j;
                verts[k] = dir * radius;
                normals[k] = dir;
                uvs[k] = new Vector2(u, 1f - v);
            }
        }

        int ti = 0;
        for (int i = 0; i < latSeg; i++)
        {
            for (int j = 0; j < lonSeg; j++)
            {
                int a = i * cols + j;
                int b = a + 1;
                int c = a + cols;
                int d = c + 1;
                tris[ti++] = a; tris[ti++] = b; tris[ti++] = c;
                tris[ti++] = b; tris[ti++] = d; tris[ti++] = c;
            }
        }

        var mesh = new Mesh();
        mesh.name = "GridShell";
        mesh.vertices = verts;
        mesh.normals = normals;
        mesh.uv = uvs;
        mesh.triangles = tris;
        mesh.RecalculateBounds();
        return mesh;
    }

    /// <summary>
    /// 把一串「线段端点对」打包成 Line 拓扑网格。
    /// </summary>
    /// <param name="points">端点列表，长度必须为偶数，按 (a0,b0,a1,b1,…) 排列。</param>
    /// <returns>Line 拓扑 Mesh；点数不足 2 时返回 null。</returns>
    public static Mesh BuildLineMesh(List<Vector3> points)
    {
        if (points == null || points.Count < 2) return null;
        int n = points.Count - (points.Count & 1);
        var verts = new Vector3[n];
        var idx = new int[n];
        for (int i = 0; i < n; i++)
        {
            verts[i] = points[i];
            idx[i] = i;
        }
        var mesh = new Mesh();
        mesh.name = "GridLines";
        mesh.vertices = verts;
        mesh.SetIndices(idx, MeshTopology.Lines, 0);
        mesh.RecalculateBounds();
        return mesh;
    }
}
