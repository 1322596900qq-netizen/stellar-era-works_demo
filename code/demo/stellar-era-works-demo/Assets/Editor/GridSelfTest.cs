using System.Text;
using UnityEditor;
using UnityEngine;

/// <summary>
/// 网格数据层自检（审核定稿版）：验证等面积极心 8 三角、外圈 4m 方格环、高纬形变阈值与全量坐标往返。
/// </summary>
public static class GridSelfTest
{
    public static void Run()
    {
        var cfg = new PlanetGridConfig();
        cfg.Rebuild();
        var layout = new DysonGridLayout();
        layout.Build(cfg);

        var sb = new StringBuilder();
        int fail = 0;

        sb.AppendLine("=== PlanetGridConfig (Final Audited) ===");
        sb.AppendFormat("R={0}m  目标格={1}m  极心={2}三角(r0={3:F2}m)  挖层={4}m  立体块={5}m\n\n",
            cfg.planetRadius, cfg.targetCellSize, cfg.polarSectorCount, cfg.PolarCoreRadiusMeters,
            cfg.digLayerHeight, cfg.voxelCubeHeight);

        fail += Check(sb, "赤道列数 % (chunk×4) == 0", cfg.equatorLongitudeCount % (cfg.chunkSize * 4) == 0,
            cfg.equatorLongitudeCount.ToString());

        bool alignOk = true;
        for (int i = 0; i < layout.Bands.Length; i++)
        {
            var b = layout.Bands[i];
            if (b.isPolarCap) continue;
            if (b.rows % cfg.chunkSize != 0 || b.lonCount % cfg.chunkSize != 0) alignOk = false;
        }
        fail += Check(sb, "所有常规带 行数/列数 % chunkSize == 0", alignOk, layout.Bands.Length + " 带");

        // 极心 8 三角等面积验证（精确等于 targetCellSize^2）
        float wP, hP, areaP, rP;
        int northPolarIdx = layout.Bands.Length - 1;
        layout.GetCellMetrics(northPolarIdx, 0, out wP, out hP, out areaP, out rP);
        float targetArea = cfg.targetCellSize * cfg.targetCellSize;
        fail += Check(sb, "极心等面积三角面积 ≈ 16.0m²", Mathf.Abs(areaP - targetArea) < 0.05f,
            string.Format("实测 {0:F2}m² (目标 {1:F2}m²)", areaP, targetArea));

        // 极区外圈第 2 环近正方形验证
        float wR2, hR2, areaR2, rR2;
        layout.GetCellMetrics(northPolarIdx, 2, out wR2, out hR2, out areaR2, out rR2);
        fail += Check(sb, "极区外圈 4m 方格环长宽比 ∈ [0.70, 1.35]", rR2 >= 0.70f && rR2 <= 1.35f,
            string.Format("{0:F2}m×{1:F2}m ({2:F2}x)", wR2, hR2, rR2));

        // 非极区常规带长宽比阈值
        float minRatio = 999f, maxRatio = 0f;
        for (int i = 0; i < layout.Bands.Length; i++)
        {
            var b = layout.Bands[i];
            if (b.isPolarCap) continue;
            float w, h, a, r0, r1;
            layout.GetCellMetrics(i, 0, out w, out h, out a, out r0);
            layout.GetCellMetrics(i, b.rows - 1, out w, out h, out a, out r1);
            minRatio = Mathf.Min(minRatio, Mathf.Min(r0, r1));
            maxRatio = Mathf.Max(maxRatio, Mathf.Max(r0, r1));
        }
        fail += Check(sb, "全部常规可建造带长宽比 ∈ [0.65, 1.45]", minRatio >= 0.65f && maxRatio <= 1.45f,
            string.Format("{0:F2}x ~ {1:F2}x", minRatio, maxRatio));

        // 经纬↔坐标往返（含极心 8 三角与极圈方格环）
        int roundTripFails = 0, tested = 0;
        var bandFails = new int[layout.Bands.Length];
        var rng = new System.Random(20261125);
        for (int i = 0; i < layout.Bands.Length; i++)
        {
            var b = layout.Bands[i];
            for (int k = 0; k < 200; k++)
            {
                int row = rng.Next(0, b.rows);
                int maxCol = b.isPolarCap ? layout.GetPolarRingLonCount(row) : b.lonCount;
                int col = rng.Next(0, maxCol);
                Vector3 p = layout.CellToWorldPos(i, row, col, 0f);
                GridCell back;
                float alt;
                if (!layout.WorldPosToCell(p, out back, out alt)) { roundTripFails++; bandFails[i]++; continue; }
                tested++;
                if (back.band != i || back.row != row || back.col != col)
                {
                    roundTripFails++;
                    bandFails[i]++;
                }
            }
        }
        fail += Check(sb, "全带(含极心/极圈环) Cell→World→Cell 往返一致", roundTripFails == 0,
            string.Format("{0} 个抽样，失败 {1}", tested, roundTripFails));
        for (int i = 0; i < bandFails.Length; i++)
            if (bandFails[i] > 0) sb.AppendFormat("      往返失败 band {0}: {1}\n", i, bandFails[i]);

        // 极心三角邻居检查（左右 + 对侧跨极 + 外圈第 1 环）
        var cellNeighbors = new System.Collections.Generic.List<GridCell>();
        layout.GetCellNeighbors(new GridCell { band = northPolarIdx, row = 0, col = 0 }, cellNeighbors, false);
        fail += Check(sb, "极心三角 GetCellNeighbors 合法连通", cellNeighbors.Count >= 4, "邻居 " + cellNeighbors.Count + " 个");

        sb.AppendLine();
        sb.AppendLine("=== 带宽与极区摘要 ===");
        sb.AppendLine(layout.BandSummary());
        sb.AppendLine();
        sb.AppendLine(fail == 0 ? "RESULT: ALL PASS" : "RESULT: " + fail + " FAILED");

        Debug.Log("[GridSelfTest]\n" + sb);
        EditorApplication.Exit(fail == 0 ? 0 : 1);
    }

    static int Check(StringBuilder sb, string name, bool ok, string detail)
    {
        sb.AppendFormat("{0}  {1}  {2}\n", ok ? "[PASS]" : "[FAIL]", name, detail);
        return ok ? 0 : 1;
    }
}
