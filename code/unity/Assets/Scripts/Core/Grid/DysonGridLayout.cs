using System.Collections.Generic;
using System.Text;
using UnityEngine;

public struct GridBand
{
    public int index;
    public float latMin;
    public float latMax;
    public int rows;
    public int lonCount;
    public int chunkRows;
    public int chunkCols;
    public bool isPolarCap;

    public float RowDeg { get { return (latMax - latMin) / Mathf.Max(1, rows); } }
    public float MidLat { get { return (latMin + latMax) * 0.5f; } }
    public int ChunkCount { get { return chunkRows * chunkCols; } }
    public int CellCount { get { return rows * lonCount; } }
}

public struct GridCell
{
    public int band;
    /// <summary>
    /// 常规带：0 = 南边界，由南向北递增。
    /// 极区带（isPolarCap=true）：0 = 最内圈等面积极心三角（r < r0），1..rows-1 = 从 r0 向外每隔 targetCellSize 的近正方形同心环。
    /// </summary>
    public int row;
    public int col;
}

public struct GridChunk
{
    public int band;
    public int row;
    public int col;
}

/// <summary>
/// 戴森球式分段经纬度网格（审核定稿版）：
///   1. 常规带（0°~84°）：等余弦自适应分带，保证 4m×4m 格子长宽比严格可控且 Chunk 对齐 16×16；
///   2. 极区带（84°~90°）：仅最中心 r0 ≈ 6.38m 为 N（默认 8）个等面积三角（每块 ≈ 16 m²），
///      外圈每隔 4m 为一环，每环格子数按 N 的倍数自适应递增，全部保持接近 4m×4m 正方形；
///   3. 完整支持 WorldPosToCell / CellToWorldPos / GetCellMetrics / GetChunkNeighbors / GetCellNeighbors。
/// </summary>
public class DysonGridLayout
{
    public PlanetGridConfig Config { get; private set; }
    public GridBand[] Bands { get; private set; }
    public float[] HemisphereLatMaxDeg { get; private set; }
    public float BandDeg { get; private set; }
    public int TotalChunks { get; private set; }
    public long TotalCells { get; private set; }
    public int HemisphereBands { get { return Bands != null ? Bands.Length / 2 : 0; } }

    const float Deg2Rad = Mathf.Deg2Rad;

    public void Build(PlanetGridConfig cfg)
    {
        Config = cfg;
        cfg.Rebuild();

        int H = Mathf.Clamp(cfg.hemisphereBandCount, 1, 8);
        BandDeg = 90f / H;
        HemisphereLatMaxDeg = ComputeHemisphereLatEdges(H, cfg.useAdaptiveLatitudeBands, cfg.polarCapStartLat);

        Bands = new GridBand[H * 2];
        TotalChunks = 0;
        TotalCells = 0;

        float r0 = cfg.PolarCoreRadiusMeters;

        for (int k = 0; k < H; k++)
        {
            float absMin = (k == 0) ? 0f : HemisphereLatMaxDeg[k - 1];
            float absMax = HemisphereLatMaxDeg[k];
            float midAbs = (absMin + absMax) * 0.5f;
            bool isPolar = cfg.useAdaptiveLatitudeBands && H >= 2 && k == H - 1;

            float arc = cfg.planetRadius * (absMax - absMin) * Deg2Rad;
            int rows, lonCount, chunkRows, chunkCols;

            if (isPolar)
            {
                int outerRings = Mathf.Max(1, Mathf.RoundToInt(Mathf.Max(0f, arc - r0) / Mathf.Max(0.1f, cfg.targetCellSize)));
                rows = outerRings + 1; // row 0 = 极心 N 三角；row 1..outerRings = 逐环 4m 方格
                lonCount = cfg.polarSectorCount;
                chunkRows = Mathf.Max(1, Mathf.CeilToInt((float)rows / cfg.chunkSize));
                chunkCols = cfg.polarSectorCount;
            }
            else
            {
                rows = Mathf.Max(cfg.chunkSize,
                    Mathf.RoundToInt(arc / Mathf.Max(0.1f, cfg.targetCellSize) / cfg.chunkSize) * cfg.chunkSize);
                if (k == 0)
                {
                    lonCount = cfg.equatorLongitudeCount;
                }
                else
                {
                    float raw = Mathf.PI * 2f * cfg.planetRadius * Mathf.Cos(midAbs * Deg2Rad)
                                / Mathf.Max(0.1f, cfg.targetCellSize);
                    lonCount = Mathf.Max(cfg.chunkSize,
                        Mathf.RoundToInt(raw / cfg.chunkSize) * cfg.chunkSize);
                }
                chunkRows = rows / cfg.chunkSize;
                chunkCols = lonCount / cfg.chunkSize;
            }

            int northIdx = H + k;
            Bands[northIdx] = new GridBand
            {
                index = northIdx, latMin = absMin, latMax = absMax,
                rows = rows, lonCount = lonCount, chunkRows = chunkRows, chunkCols = chunkCols,
                isPolarCap = isPolar,
            };

            int southIdx = H - 1 - k;
            Bands[southIdx] = new GridBand
            {
                index = southIdx, latMin = -absMax, latMax = -absMin,
                rows = rows, lonCount = lonCount, chunkRows = chunkRows, chunkCols = chunkCols,
                isPolarCap = isPolar,
            };
        }

        // 单调性保护（仅常规带）
        for (int i = H - 2; i >= 0; i--)
        {
            if (!Bands[i].isPolarCap && Bands[i].lonCount > Bands[i + 1].lonCount)
            {
                var b = Bands[i];
                b.lonCount = Bands[i + 1].lonCount;
                b.chunkCols = b.lonCount / cfg.chunkSize;
                Bands[i] = b;
            }
        }
        for (int i = H + 1; i < Bands.Length; i++)
        {
            if (!Bands[i].isPolarCap && Bands[i].lonCount > Bands[i - 1].lonCount)
            {
                var b = Bands[i];
                b.lonCount = Bands[i - 1].lonCount;
                b.chunkCols = b.lonCount / cfg.chunkSize;
                Bands[i] = b;
            }
        }

        for (int i = 0; i < Bands.Length; i++)
        {
            TotalChunks += Bands[i].ChunkCount;
            if (Bands[i].isPolarCap)
            {
                long polarCells = cfg.polarSectorCount;
                for (int r = 1; r < Bands[i].rows; r++) polarCells += GetPolarRingLonCount(r);
                TotalCells += polarCells;
            }
            else
            {
                TotalCells += (long)Bands[i].CellCount;
            }
        }
    }

    static float[] ComputeHemisphereLatEdges(int H, bool adaptive, float polarCapStartLat)
    {
        var edges = new float[H];
        if (!adaptive || H <= 1)
        {
            for (int k = 0; k < H; k++) edges[k] = 90f * (k + 1) / H;
            edges[H - 1] = 90f;
            return edges;
        }

        int buildable = H - 1;
        float cosCap = Mathf.Cos(polarCapStartLat * Deg2Rad);
        for (int k = 0; k < buildable; k++)
        {
            float t = (float)(k + 1) / buildable;
            float targetCos = Mathf.Pow(cosCap, t);
            edges[k] = Mathf.Acos(Mathf.Clamp(targetCos, 0f, 1f)) * Mathf.Rad2Deg;
        }
        edges[buildable - 1] = polarCapStartLat;
        edges[H - 1] = 90f;
        return edges;
    }

    /// <summary>极区带第 row 环的经向格子数（row=0 为极心 N 三角；row>=1 为外圈近正方形环）。</summary>
    public int GetPolarRingLonCount(int row)
    {
        int mult = Mathf.Max(4, Config.polarSectorCount);
        if (row <= 0) return mult;
        float r0 = Config.PolarCoreRadiusMeters;
        float ringMidR = r0 + (row - 0.5f) * Config.targetCellSize;
        int n = Mathf.RoundToInt((2f * Mathf.PI * ringMidR) / (Config.targetCellSize * mult)) * mult;
        return Mathf.Max(mult, n);
    }

    public int BandIndexAt(float latDeg)
    {
        float clamped = Mathf.Clamp(latDeg, -89.9999f, 89.9999f);
        int H = HemisphereBands;
        float absLat = Mathf.Abs(clamped);
        int k = H - 1;
        for (int i = 0; i < H; i++)
            if (absLat < HemisphereLatMaxDeg[i]) { k = i; break; }
        return clamped >= 0f ? (H + k) : (H - 1 - k);
    }

    public static Vector3 LatLonToDir(float latDeg, float lonDeg)
    {
        float lat = latDeg * Deg2Rad;
        float lon = lonDeg * Deg2Rad;
        float cl = Mathf.Cos(lat);
        return new Vector3(cl * Mathf.Cos(lon), Mathf.Sin(lat), cl * Mathf.Sin(lon));
    }

    public static void DirToLatLon(Vector3 dir, out float latDeg, out float lonDeg)
    {
        dir = dir.normalized;
        latDeg = Mathf.Asin(Mathf.Clamp(dir.y, -1f, 1f)) * Mathf.Rad2Deg;
        lonDeg = Mathf.Atan2(dir.z, dir.x) * Mathf.Rad2Deg;
    }

    public bool WorldPosToCell(Vector3 localPos, out GridCell cell, out float altitude)
    {
        cell = default(GridCell);
        altitude = 0f;
        float len = localPos.magnitude;
        if (len < 1e-4f) return false;
        Vector3 dir = localPos / len;
        altitude = len - Config.planetRadius;

        float latDeg, lonDeg;
        DirToLatLon(dir, out latDeg, out lonDeg);

        int bi = BandIndexAt(latDeg);
        var b = Bands[bi];
        float lon01 = lonDeg / 360f;
        lon01 -= Mathf.Floor(lon01);

        if (b.isPolarCap)
        {
            float absLat = Mathf.Abs(latDeg);
            float poleDistM = (90f - absLat) * Deg2Rad * Config.planetRadius;
            float r0 = Config.PolarCoreRadiusMeters;
            if (poleDistM < r0)
            {
                int sec = Mathf.Clamp(Mathf.FloorToInt(lon01 * Config.polarSectorCount), 0, Config.polarSectorCount - 1);
                cell = new GridCell { band = bi, row = 0, col = sec };
            }
            else
            {
                int ringIdx = Mathf.Clamp(Mathf.FloorToInt((poleDistM - r0) / Config.targetCellSize) + 1, 1, b.rows - 1);
                int ringLon = GetPolarRingLonCount(ringIdx);
                int col = Mathf.Clamp(Mathf.FloorToInt(lon01 * ringLon), 0, ringLon - 1);
                cell = new GridCell { band = bi, row = ringIdx, col = col };
            }
            return true;
        }

        int row = Mathf.Clamp(Mathf.FloorToInt((latDeg - b.latMin) / b.RowDeg), 0, b.rows - 1);
        int c = Mathf.Clamp(Mathf.FloorToInt(lon01 * b.lonCount), 0, b.lonCount - 1);
        cell = new GridCell { band = bi, row = row, col = c };
        return true;
    }

    public Vector3 CellToWorldPos(int band, int row, int col, float altitude)
    {
        band = Mathf.Clamp(band, 0, Bands.Length - 1);
        var b = Bands[band];
        row = Mathf.Clamp(row, 0, b.rows - 1);

        if (b.isPolarCap)
        {
            int ringLon = GetPolarRingLonCount(row);
            col = ((col % ringLon) + ringLon) % ringLon;
            float lon01 = (col + 0.5f) / ringLon;
            float r0 = Config.PolarCoreRadiusMeters;
            float poleDistM = (row == 0) ? (r0 * 0.6f) : (r0 + (row - 0.5f) * Config.targetCellSize);
            // 极区横跨 |lat| ∈ [84°, 90°]；南极为 latMin=-90 / latMax=-84，不能拿 |latMin| 当 84° 下限。
            float minAbsLat = Mathf.Min(Mathf.Abs(b.latMin), Mathf.Abs(b.latMax));
            float absLat = Mathf.Clamp(90f - (poleDistM / Config.planetRadius) * Mathf.Rad2Deg, minAbsLat, 89.999f);
            float lat = (b.latMax > 0f) ? absLat : -absLat;
            return LatLonToDir(lat, lon01 * 360f) * (Config.planetRadius + altitude);
        }

        col = ((col % b.lonCount) + b.lonCount) % b.lonCount;
        float u = (col + 0.5f) / b.lonCount;
        float latDeg = b.latMin + (row + 0.5f) * b.RowDeg;
        return LatLonToDir(latDeg, u * 360f) * (Config.planetRadius + altitude);
    }

    /// <summary>查询任意格子的物理尺寸、面积（m²）与长宽比。</summary>
    public void GetCellMetrics(int band, int row, out float widthM, out float heightM, out float areaM2, out float aspectRatio)
    {
        band = Mathf.Clamp(band, 0, Bands.Length - 1);
        var b = Bands[band];
        row = Mathf.Clamp(row, 0, b.rows - 1);

        if (b.isPolarCap)
        {
            float r0 = Config.PolarCoreRadiusMeters;
            if (row == 0)
            {
                widthM = (2f * Mathf.PI * r0) / Config.polarSectorCount;
                heightM = r0;
                areaM2 = (Mathf.PI * r0 * r0) / Config.polarSectorCount;
                aspectRatio = widthM / Mathf.Max(1e-4f, heightM);
                return;
            }
            int ringLon = GetPolarRingLonCount(row);
            float ringMidR = r0 + (row - 0.5f) * Config.targetCellSize;
            widthM = (2f * Mathf.PI * ringMidR) / ringLon;
            heightM = Config.targetCellSize;
            areaM2 = widthM * heightM;
            aspectRatio = widthM / Mathf.Max(1e-4f, heightM);
            return;
        }

        float lat = b.latMin + (row + 0.5f) * b.RowDeg;
        heightM = Config.planetRadius * b.RowDeg * Deg2Rad;
        widthM = 2f * Mathf.PI * Config.planetRadius * Mathf.Cos(lat * Deg2Rad) / b.lonCount;
        areaM2 = widthM * heightM;
        aspectRatio = widthM / Mathf.Max(1e-4f, heightM);
    }

    public GridChunk CellToChunk(GridCell c)
    {
        var b = Bands[Mathf.Clamp(c.band, 0, Bands.Length - 1)];
        int cs = Config.chunkSize;
        if (b.isPolarCap)
        {
            int ringLon = GetPolarRingLonCount(c.row);
            int sec = Mathf.Clamp(Mathf.FloorToInt(((float)c.col / ringLon) * b.chunkCols), 0, b.chunkCols - 1);
            return new GridChunk { band = c.band, row = c.row / cs, col = sec };
        }
        return new GridChunk { band = c.band, row = c.row / cs, col = c.col / cs };
    }

    public void GetChunkNeighbors(GridChunk chunk, List<GridChunk> outChunks)
    {
        outChunks.Clear();
        if (Bands == null || chunk.band < 0 || chunk.band >= Bands.Length) return;

        var b = Bands[chunk.band];
        int left = (chunk.col - 1 + b.chunkCols) % b.chunkCols;
        int right = (chunk.col + 1) % b.chunkCols;
        AddUniqueChunk(outChunks, new GridChunk { band = chunk.band, row = chunk.row, col = left });
        AddUniqueChunk(outChunks, new GridChunk { band = chunk.band, row = chunk.row, col = right });

        int south = chunk.row - 1;
        if (south >= 0) AddUniqueChunk(outChunks, new GridChunk { band = chunk.band, row = south, col = chunk.col });
        else if (chunk.band > 0) AddBandCrossChunkNeighbors(chunk, chunk.band - 1, Bands[chunk.band - 1].chunkRows - 1, outChunks);
        else AddUniqueChunk(outChunks, new GridChunk { band = chunk.band, row = 0, col = (chunk.col + b.chunkCols / 2) % b.chunkCols });

        int north = chunk.row + 1;
        if (north < b.chunkRows) AddUniqueChunk(outChunks, new GridChunk { band = chunk.band, row = north, col = chunk.col });
        else if (chunk.band < Bands.Length - 1) AddBandCrossChunkNeighbors(chunk, chunk.band + 1, 0, outChunks);
        else AddUniqueChunk(outChunks, new GridChunk { band = chunk.band, row = b.chunkRows - 1, col = (chunk.col + b.chunkCols / 2) % b.chunkCols });
    }

    void AddBandCrossChunkNeighbors(GridChunk src, int dstBand, int dstChunkRow, List<GridChunk> outChunks)
    {
        var sb = Bands[src.band];
        var db = Bands[dstBand];
        if (dstChunkRow < 0 || dstChunkRow >= db.chunkRows) return;
        float lon0 = (float)src.col / sb.chunkCols;
        float lon1 = (float)(src.col + 1) / sb.chunkCols;
        int c0 = Mathf.Clamp(Mathf.FloorToInt(lon0 * db.chunkCols), 0, db.chunkCols - 1);
        int c1 = Mathf.Clamp(Mathf.FloorToInt(lon1 * db.chunkCols - 1e-4f), c0, db.chunkCols - 1);
        for (int c = c0; c <= c1; c++)
            AddUniqueChunk(outChunks, new GridChunk { band = dstBand, row = dstChunkRow, col = c });
    }

    static void AddUniqueChunk(List<GridChunk> list, GridChunk n)
    {
        for (int i = 0; i < list.Count; i++)
            if (list[i].band == n.band && list[i].row == n.row && list[i].col == n.col) return;
        list.Add(n);
    }

    /// <summary>格子级邻居查询（完整支持常规带、极心 8 三角、极圈逐环 4m 方格与跨带衔接）。</summary>
    public void GetCellNeighbors(GridCell cell, List<GridCell> outCells, bool includeDiagonals = false)
    {
        outCells.Clear();
        if (Bands == null || cell.band < 0 || cell.band >= Bands.Length) return;

        var b = Bands[cell.band];
        if (b.isPolarCap)
        {
            int curLon = GetPolarRingLonCount(cell.row);
            int left = (cell.col - 1 + curLon) % curLon;
            int right = (cell.col + 1) % curLon;
            AddUniqueCell(outCells, new GridCell { band = cell.band, row = cell.row, col = left });
            AddUniqueCell(outCells, new GridCell { band = cell.band, row = cell.row, col = right });

            // 向极心方向
            if (cell.row == 0)
                AddUniqueCell(outCells, new GridCell { band = cell.band, row = 0, col = (cell.col + curLon / 2) % curLon });
            else
                AddMappedRingNeighbors(cell.band, cell.row, cell.col, curLon, cell.band, cell.row - 1, GetPolarRingLonCount(cell.row - 1), includeDiagonals, outCells);

            // 向赤道外扩方向
            if (cell.row + 1 < b.rows)
                AddMappedRingNeighbors(cell.band, cell.row, cell.col, curLon, cell.band, cell.row + 1, GetPolarRingLonCount(cell.row + 1), includeDiagonals, outCells);
            else
            {
                int adjBand = (cell.band == 0) ? 1 : (cell.band - 1);
                int adjRow = (cell.band == 0) ? 0 : (Bands[adjBand].rows - 1);
                AddMappedRingNeighbors(cell.band, cell.row, cell.col, curLon, adjBand, adjRow, Bands[adjBand].lonCount, includeDiagonals, outCells);
            }
            return;
        }

        int l = (cell.col - 1 + b.lonCount) % b.lonCount;
        int r = (cell.col + 1) % b.lonCount;
        AddUniqueCell(outCells, new GridCell { band = cell.band, row = cell.row, col = l });
        AddUniqueCell(outCells, new GridCell { band = cell.band, row = cell.row, col = r });

        int south = cell.row - 1;
        if (south >= 0)
        {
            AddUniqueCell(outCells, new GridCell { band = cell.band, row = south, col = cell.col });
            if (includeDiagonals)
            {
                AddUniqueCell(outCells, new GridCell { band = cell.band, row = south, col = l });
                AddUniqueCell(outCells, new GridCell { band = cell.band, row = south, col = r });
            }
        }
        else if (cell.band > 0)
        {
            var sb = Bands[cell.band - 1];
            int dstRow = sb.rows - 1;
            int dstLon = sb.isPolarCap ? GetPolarRingLonCount(dstRow) : sb.lonCount;
            AddMappedRingNeighbors(cell.band, cell.row, cell.col, b.lonCount, cell.band - 1, dstRow, dstLon, includeDiagonals, outCells);
        }

        int north = cell.row + 1;
        if (north < b.rows)
        {
            AddUniqueCell(outCells, new GridCell { band = cell.band, row = north, col = cell.col });
            if (includeDiagonals)
            {
                AddUniqueCell(outCells, new GridCell { band = cell.band, row = north, col = l });
                AddUniqueCell(outCells, new GridCell { band = cell.band, row = north, col = r });
            }
        }
        else if (cell.band < Bands.Length - 1)
        {
            var nb = Bands[cell.band + 1];
            int dstRow = nb.isPolarCap ? (nb.rows - 1) : 0;
            int dstLon = nb.isPolarCap ? GetPolarRingLonCount(dstRow) : nb.lonCount;
            AddMappedRingNeighbors(cell.band, cell.row, cell.col, b.lonCount, cell.band + 1, dstRow, dstLon, includeDiagonals, outCells);
        }
    }

    void AddMappedRingNeighbors(int srcBand, int srcRow, int srcCol, int srcLon,
                                int dstBand, int dstRow, int dstLon, bool includeDiagonals, List<GridCell> outCells)
    {
        float lon0 = (float)srcCol / srcLon;
        float lon1 = (float)(srcCol + 1) / srcLon;
        int c0 = Mathf.Clamp(Mathf.FloorToInt(lon0 * dstLon), 0, dstLon - 1);
        int c1 = Mathf.Clamp(Mathf.FloorToInt(lon1 * dstLon - 1e-4f), c0, dstLon - 1);
        if (includeDiagonals)
        {
            AddUniqueCell(outCells, new GridCell { band = dstBand, row = dstRow, col = (c0 - 1 + dstLon) % dstLon });
            AddUniqueCell(outCells, new GridCell { band = dstBand, row = dstRow, col = (c1 + 1) % dstLon });
        }
        for (int c = c0; c <= c1; c++)
            AddUniqueCell(outCells, new GridCell { band = dstBand, row = dstRow, col = c });
    }

    static void AddUniqueCell(List<GridCell> list, GridCell n)
    {
        for (int i = 0; i < list.Count; i++)
            if (list[i].band == n.band && list[i].row == n.row && list[i].col == n.col) return;
        list.Add(n);
    }

    public string BandSummary()
    {
        var sb = new StringBuilder();
        for (int i = 0; i < Bands.Length; i++)
        {
            var b = Bands[i];
            if (i > 0) sb.Append('\n');
            if (b.isPolarCap)
            {
                float w0, h0, a0, r0;
                GetCellMetrics(i, 0, out w0, out h0, out a0, out r0);
                sb.AppendFormat("{0,2}: {1,5:0.#}°~{2,5:0.#}°  极心{3}三角({4:0.0}m²) + 外圈{5}环×4m方格",
                    i, b.latMin, b.latMax, Config.polarSectorCount, a0, b.rows - 1);
            }
            else
            {
                float w0, h0, a0, r0, w1, h1, a1, r1;
                GetCellMetrics(i, 0, out w0, out h0, out a0, out r0);
                GetCellMetrics(i, b.rows - 1, out w1, out h1, out a1, out r1);
                sb.AppendFormat("{0,2}: {1,5:0.#}°~{2,5:0.#}°  行{3}×列{4}  Chunk {5}×{6}  比 {7:0.00}~{8:0.00}",
                    i, b.latMin, b.latMax, b.rows, b.lonCount, b.chunkRows, b.chunkCols,
                    Mathf.Min(r0, r1), Mathf.Max(r0, r1));
            }
        }
        return sb.ToString();
    }
}
