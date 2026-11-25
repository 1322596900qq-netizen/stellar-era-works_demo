// 星球分段经纬网格公共采样代码（审核定稿版）：
//   1. 支持自适应非均匀纬度带（_BandLatMaxA / _BandLatMaxB）；
//   2. 极区仅最内圈 r0 ≈ 6.38m 为等面积 N（默认 8）三角，外圈每隔 _CellSize(4m) 为一环并按 N 的倍数自适应递增；
//   3. 消除 0° 经线 fwidth 破口与橙色错位线虚线闪烁；
//   4. 放宽细格淡出阈值，确保高纬度 4m 小格子清晰可见。
#ifndef PLANET_GRID_COMMON_INCLUDED
#define PLANET_GRID_COMMON_INCLUDED

float  _PlanetRadius;   // 星球半径（米，如 3000）
float  _CellSize;       // 目标格宽（米，如 4）
float  _BandCount;      // 单半球带数（1~8）
float4 _BandLatMaxA;    // 带 0~3 的北边界绝对纬度（度）
float4 _BandLatMaxB;    // 带 4~7 的北边界绝对纬度（度）
float4 _BandLonA;       // 带 0~3 的环向列数
float4 _BandLonB;       // 带 4~7 的环向列数
float4 _BandRowsA;      // 带 0~3 的纬向行数
float4 _BandRowsB;      // 带 4~7 的纬向行数
float  _UsePolarCap;    // 1 = 启用等面积极心三角 + 逐环方格
float  _PolarSectors;   // 极心三角数（默认 8）
float  _ChunkSize;      // 每 Chunk 格数（16）
float  _FineWidth;      // 细格线宽（像素）
float  _ChunkWidth;     // Chunk 边线宽（像素）
float  _BandWidth;      // 纬带分界线宽（像素）
float  _ShowFine;
float  _ShowChunk;
float  _ShowBand;
float  _ShowSpoke;
float  _SpokeCount;

struct GridMask
{
    float fine;
    float chunk;
    float band;
    float spoke;
    float bandNorm;
    float isPolarCore;
};

float PickBand(float4 a, float4 b, int i)
{
    if (i == 0) return a.x;
    if (i == 1) return a.y;
    if (i == 2) return a.z;
    if (i == 3) return a.w;
    if (i == 4) return b.x;
    if (i == 5) return b.y;
    if (i == 6) return b.z;
    return b.w;
}

float GridLineWithFw(float coord, float period, float fwCoord, float widthPx)
{
    period = max(period, 1e-4);
    float c = coord / period;
    float f = abs(frac(c + 0.5) - 0.5);
    float fw = max(fwCoord / period, 1e-6);
    float dpx = f / fw;
    float mask = 1.0 - smoothstep(0.0, max(widthPx, 0.85), dpx);
    float fade = 1.0 - smoothstep(0.38, 0.95, fw);
    return mask * fade;
}

float GridLine(float coord, float period, float widthPx)
{
    period = max(period, 1e-4);
    float c = coord / period;
    float cShift = frac(c + 0.5) - 0.5;
    float f = abs(cShift);
    float fw = min(fwidth(c), fwidth(cShift));
    float dpx = f / max(fw, 1e-6);
    float mask = 1.0 - smoothstep(0.0, max(widthPx, 0.85), dpx);
    float fade = 1.0 - smoothstep(0.38, 0.95, fw);
    return mask * fade;
}

GridMask SamplePlanetGrid(float3 dir)
{
    GridMask g;
    g.fine = 0; g.chunk = 0; g.band = 0; g.spoke = 0; g.bandNorm = 0; g.isPolarCore = 0;

    float lat = degrees(asin(clamp(dir.y, -1.0, 1.0)));
    float absLat = min(abs(lat), 89.9999);
    float lonRad = atan2(dir.z, dir.x);
    float lon01 = frac(lonRad / 6.28318530718 + 1.0);
    float fwLon01 = min(fwidth(lon01), fwidth(frac(lon01 + 0.5) - 0.5));

    int bc = (int)max(_BandCount, 1.0);
    int bi = bc - 1;
    float latMin = 0.0;
    float latMax = 90.0;
    bool found = false;

    [unroll]
    for (int k = 0; k < 8; k++)
    {
        if (k < bc && !found)
        {
            float edge = PickBand(_BandLatMaxA, _BandLatMaxB, k);
            if (absLat < edge)
            {
                bi = k;
                latMax = edge;
                latMin = (k == 0) ? 0.0 : PickBand(_BandLatMaxA, _BandLatMaxB, k - 1);
                found = true;
            }
        }
    }
    if (!found && bc > 1)
    {
        latMin = PickBand(_BandLatMaxA, _BandLatMaxB, bc - 2);
        latMax = 90.0;
    }

    float rows = PickBand(_BandRowsA, _BandRowsB, bi);
    float lonCount = PickBand(_BandLonA, _BandLonB, bi);
    float bandSpan = max(latMax - latMin, 1e-4);
    float rowH = bandSpan / max(rows, 1.0);
    float cs = max(_ChunkSize, 1.0);

    bool isPolarBand = (_UsePolarCap > 0.5) && (bi == bc - 1) && (bc >= 2);
    if (isPolarBand)
    {
        float R = max(_PlanetRadius, 1.0);
        float cellM = max(_CellSize, 0.1);
        float sectors = max(_PolarSectors, 4.0);

        float poleDistM = radians(90.0 - absLat) * R;
        float fwDistM = max(fwidth(poleDistM), 1e-4);
        float r0 = sqrt(sectors * cellM * cellM / 3.14159265);

        float coreRingLine = 1.0 - smoothstep(0.0, max(_ChunkWidth * 1.1, 1.0), abs(poleDistM - r0) / fwDistM);

        if (poleDistM < r0)
        {
            g.isPolarCore = 1.0;
            float triDiv = GridLineWithFw(lon01 * sectors, 1.0, fwLon01 * sectors, _ChunkWidth * 1.05);
            g.fine = 0.0;
            g.chunk = max(triDiv, coreRingLine) * _ShowChunk;
            g.spoke = 0.0;
        }
        else
        {
            float ringF = (poleDistM - r0) / cellM;
            float ringIdx = floor(ringF);
            float ringMidR = r0 + (ringIdx + 0.5) * cellM;
            float ringLonCount = max(sectors, sectors * floor((6.2831853 * ringMidR / (cellM * sectors)) + 0.5));

            float majorSpoke = GridLineWithFw(lon01 * sectors, 1.0, fwLon01 * sectors, _ChunkWidth * 0.9);
            // 壳层（_ShowFine≈0）：极区只保留 8 条极心射线 + r0 外环，压掉 84°~90° 约 77 圈细环发白。
            // 地表近景（_ShowFine≈1）：保留 4m 细环与 chunk 主环。
            if (_ShowFine > 0.5)
            {
                float uLine = GridLineWithFw(lon01 * ringLonCount, 1.0, fwLon01 * ringLonCount, _FineWidth);
                float vLine = GridLineWithFw(ringF, 1.0, fwDistM / cellM, _FineWidth);
                g.fine = max(uLine, vLine) * _ShowFine;
                float majorRing = GridLineWithFw(ringF, 4.0, fwDistM / cellM, _ChunkWidth * 0.85);
                g.chunk = max(max(majorSpoke, majorRing), coreRingLine) * _ShowChunk;
            }
            else
            {
                g.fine = 0.0;
                g.chunk = max(majorSpoke, coreRingLine) * _ShowChunk;
            }
            g.spoke = 0.0;
        }
    }
    else
    {
        float v = (absLat - latMin) / rowH;
        float u = lon01 * max(lonCount, 1.0);
        g.fine = max(GridLine(u, 1.0, _FineWidth), GridLine(v, 1.0, _FineWidth)) * _ShowFine;
        g.chunk = max(GridLine(u, cs, _ChunkWidth), GridLine(v, cs, _ChunkWidth)) * _ShowChunk;
        g.spoke = GridLine(lon01, 1.0 / max(_SpokeCount, 1.0), 1.6) * _ShowSpoke;
    }

    float dLatEdge = min(absLat - latMin, latMax - absLat);
    float edgeDist = (bi == bc - 1) ? (absLat - latMin) : dLatEdge;
    float fwLat = max(fwidth(absLat), 1e-6);
    g.band = (1.0 - smoothstep(0.0, max(_BandWidth, 0.9), edgeDist / fwLat)) * _ShowBand;
    g.bandNorm = (bi + 0.5) / max(_BandCount, 1.0);
    return g;
}

#endif
