#ifndef GRASS_BLADE_COMMON_INCLUDED
#define GRASS_BLADE_COMMON_INCLUDED

// v2.6 草地：顶点生成逻辑的唯一来源。
// 主渲染 Pass 与 ShadowCaster Pass 必须用完全相同的顶点公式，
// 否则草影会与草叶本体错位（尤其在风摆时）。

fixed4 _RootColor;
fixed4 _TipColor;
fixed4 _DryColor;
half _DryMix;
half _HeightMin;
half _HeightMax;
half _WidthRatio;
half _WindStrength;
half _WindSpeed;
float4 _SunDir;
fixed4 _SunColor;
fixed4 _Ambient;

float4 _Center;     // xz = 草场中心，y = 地面高度
float _Inner;       // 环内半径
float _Outer;       // 环外半径
float _Seed;        // 每环不同种子，避免各环草完全重合
float _TrisPerBlade;        // LOD：每根草 1 / 2 / 3 个三角形
float _LodWidth;            // LOD：远处加宽倍数
float _LodShade;            // LOD：远处压暗倍数，让草叶能从同色地面读出来
float _WidthScale;          // 投影贴图用：把草叶加宽，避免细叶在阴影图上消失
float _PixelSize;           // 距离 1 米处一个像素对应的世界尺寸（米），用于屏幕空间 LOD
fixed4 _FlatColor;          // v3.8.2：远景草地色，亚像素叶片向它收敛，避免黑白噪点
float4 _NoGrassRects[4];    // xy = 中心 xz，zw = 半尺寸；被挖过的地方不长草

// v3.0 星球模式：草叶贴到球面上，高度/草地遮罩来自运行时生成的采样贴图
float _PlanetMode;
float4 _PatchDir;           // 草场中心方向（单位向量）
float4 _PatchTexDir;        // 采样贴图自己的中心方向（星球本地空间；异步重建时可能略旧于 _PatchDir）
float4x4 _PlanetWorldToLocal; // 世界方向 → 星球本地方向的旋转矩阵（贴图里的高程/遮罩按本地方向存储）
float _PlanetRadius;        // 星球基准半径（米）
float _GroundElev;          // 草场中心高程（米，相对基准半径）
float _PatchSize;           // 采样贴图覆盖的边长（米）
float _HeightRange;         // 贴图 R 通道编码的高程范围（±米）
float _WaterLevel;          // 数据层水位（米，相对基准半径）：低于水面的位置不长草
sampler2D _PatchTex;

// v3.9 远景采样贴图：近贴图只管 0~360m，超出后改查远贴图（2000m），
// 保证画面里所有青色地面都有草，不会在 360m 处出现「草没了」的硬圆边。
sampler2D _FarPatchTex;
float4 _FarPatchTexDir;     // 远景贴图自身中心方向（星球本地空间）
float _FarPatchSize;        // 远景贴图覆盖边长（米）；≤0 表示尚未构建，跳过远景草
float _FarGroundElev;       // 远景贴图中心高程（米，相对基准半径）
float _FarHeightRange;      // 远景贴图 R 通道的高程半幅（米）

// v3.3 世界锚定：叶片挂在「经纬网格的格子」上，而不是相机切平面。
// 相机移动时格子不跟着动，草才真正长在地面上；格子位置只与世界坐标有关。
float4 _CellCam;            // xy = 相机脚下所在的经纬格索引（整数部分有效）
float _CellLatStep;         // 纬度方向每格角度（弧度）
float _CellLonStep;         // 经度方向每格角度（弧度）
float _CellSide;            // 本环带方格边长（格数，奇数）
float4 _Meridian;           // xyz = 经度 0 / 赤道方向（世界单位向量）
float _GrassFade;           // LOD 交界处的密度渐入（0~1，按叶片哈希剔除）
float _BandFadeIn;          // 内边界交叉淡入宽度（米）：与上一带的外边界共用同一数值，概率互补
float _BandFadeOut;         // 外边界交叉淡出宽度（米）：与下一带的内边界共用同一数值

// v3.2：地球三圈环流风场
float4 _PlanetCenter;       // 星球中心（世界坐标）
float4 _PlanetAxis;         // 自转轴（世界坐标，单位向量）
float _GrassTime;           // 风场时间（出视频时由取景脚本按固定步长写入）
float _WindScale;           // v3.8 风摆强度：0=450m 远景不晃，1=100m 以下满摆

// v3.1 草地投影（草影）：沿太阳方向把草正交投影到一张贴图。
// 用显式的两个平面轴 + 中心点算 UV，不依赖 UNITY_MATRIX_VP 的平台翻转，
// 保证“画进贴图”和“地面采样”用的是同一套坐标，影子不会镜像或错位。
float4 _GrassShadowRight;   // xyz = 投影平面右轴（单位向量）
float4 _GrassShadowFwd;     // xyz = 投影平面前轴（单位向量）
float4 _GrassShadowCenter;  // xyz = 草场中心，w = 2 / 覆盖边长
float _GrassShadowVFlip;    // 纹理原点在顶部 +1 / 底部 -1

float hash11(float p)
{
    p = frac(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return frac(p);
}

float2 hash21(float p)
{
    float3 p3 = frac(float3(p, p, p) * float3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.xx + p3.yz) * p3.zy);
}

// ---- 草簇明暗斑（草与地面共用同一套公式，保证两者光影一致） ----
float hash21v(float2 p)
{
    float3 p3 = frac(float3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float vnoise2(float2 p)
{
    float2 i = floor(p);
    float2 f = frac(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21v(i);
    float b = hash21v(i + float2(1.0, 0.0));
    float c = hash21v(i + float2(0.0, 1.0));
    float d = hash21v(i + float2(1.0, 1.0));
    return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
}

/// 草簇阴影：大斑 ~6m + 中斑 ~1.6m + 细斑 ~0.4m。
/// 真实草原在阳光下不是一片均匀绿，而是被草簇切出一块块明暗，这一层就是那个“光落下来”的层次。
/// 坐标必须锚在地表；禁止按太阳方位旋转采样（否则整片明暗斑随太阳刷屏，见问题反思 20261122-世界条纹）。
float GrassClumpShadow(float2 xz)
{
    // v3.13：坐标必须锚在地表上，绝不能随太阳方位旋转。
    // 之前用 atan2(_SunDir.z, _SunDir.x) 旋转采样坐标，等于把整片草地的明暗斑按太阳方位刚性转动；
    // 太阳 0.5°/s（1×）在 2000m 半径上就是约 17m/s 的图案滑动（5× 约 87m/s），
    // 斑块只有 0.4~7m，于是整片草看起来是「世界条纹以几十米每秒刷过去」。
    // 现在只保留固定各向异性（拉长、不是圆团），图案本身不动。
    float2 r = xz;
    r.y *= 0.80;

    float n = vnoise2(r * 0.13) * 0.55
            + vnoise2(r * 0.47 + 13.7) * 0.30
            + vnoise2(r * 1.80 + 51.3) * 0.15;
    // 对比度从 ±18% 收到 ±9%，中远距离不再把噪点放大成环带
    return lerp(0.84, 1.02, smoothstep(0.34, 0.66, n));
}

// ---- v3.2 地球三圈环流风场 ----
// 按真实环流分带：0~30° 信风（自东向西）、30~60° 西风（自西向东）、60~90° 极地东风（自东向西）。
// 周期同样分带：信风 12s、西风 15s、极地 18s；同一纬度带内再按经度做 ±55% 的快慢差（最低 12s），
// 这样既有“有的地方快、有的地方慢”，又不会为了风场多烧 GPU。
// 返回切线方向（单位向量）乘摆幅，摆幅直接是 tan(最大倾角)，峰值对应约 10~15°。
float3 PlanetWindVector(float3 radial, float t)
{
    float3 axis = normalize(_PlanetAxis.xyz);
    float latSin = clamp(dot(radial, axis), -1.0, 1.0);
    float latAbs = degrees(asin(abs(latSin)));

    // 东向 = 沿纬线、自西向东；三带的权重之间留 12° 过渡，避免草叶在 30°/60° 突然换向
    float3 east = normalize(cross(radial, axis));
    float3 north = normalize(cross(east, radial));
    float trade = 1.0 - smoothstep(24.0, 36.0, latAbs);
    float west = smoothstep(24.0, 36.0, latAbs) * (1.0 - smoothstep(54.0, 66.0, latAbs));
    float polar = smoothstep(54.0, 66.0, latAbs);

    // 信风/极地东风向西（-1），西风带向东（+1）；经向分量：信风偏赤道、西风偏极地
    float zonal = west - trade - polar;
    float meridional = (west * 0.22 - trade * 0.28 - polar * 0.18) * sign(latSin);
    float3 dir = normalize(east * zonal + north * meridional + radial * 0.0 + float3(0.0, 0.0, 1e-6));

    // 周期（秒）：分带基础周期 × 经度上的大尺度快慢差，下限 12s
    float lon = degrees(atan2(radial.z, radial.x));
    float period = trade * 12.0 + west * 15.0 + polar * 18.0;
    period *= 1.0 + 0.55 * vnoise2(float2(lon * 0.055, latSin * 4.0));
    period = max(period, 12.0);

    // 沿风向行波（波长约 30m）+ 慢阵风，整片草不会像梳子一样同相位摆动
    float wave = sin(dot(radial * _PlanetRadius, dir) * 0.21 - t * 6.2831853 / period);
    float gust = 0.90 + 0.10 * sin(t * 0.70 + lon * 0.11);

    // 峰值倾角：信风约 12°、西风约 15°、极地约 10°
    float amp = _WindStrength * (trade * 0.90 + west * 1.12 + polar * 0.82);
    return dir * (amp * gust * wave);
}

// 一片草叶的局部轮廓（x = 半宽方向，y = 高度方向）
float2 BladeLocal(int li)
{
    if (li == 0) return float2(-1.0, 0.0);
    if (li == 1) return float2( 1.0, 0.0);
    if (li == 2) return float2(-0.55, 0.62);
    if (li == 3) return float2( 0.55, 0.62);
    return float2(0.0, 1.0);
}

struct GrassVertexOut
{
    float3 wpos;    // 世界坐标
    fixed3 col;     // 叶片颜色（阴影 Pass 不用）
};

/// 格子哈希：一个整数格坐标 → [0,1)。用整数混合，避免大经纬索引在 float 里丢精度。
float CellHash(int ix, int iy, int ik)
{
    uint h = ((uint)ix * 73856093u) ^ ((uint)iy * 19349663u) ^ ((uint)ik * 83492791u);
    h ^= h >> 13;
    h *= 1274126177u;
    h ^= h >> 16;
    return (float)(h & 0x00FFFFFFu) * (1.0 / 16777216.0);
}

GrassVertexOut GrassBuildVertex(uint vid)
{
    GrassVertexOut g;
    uint vpb = (uint)max(_TrisPerBlade, 1.0) * 3u;   // 每根草的顶点数
    uint blade = vid / vpb;
    uint corner = vid % vpb;

    int li;
    if (vpb == 3u)
    {
        // 极简剪影：根部两点 + 叶尖
        li = corner == 0u ? 0 : (corner == 1u ? 1 : 4);
    }
    else if (vpb == 6u)
    {
        // 两个三角形：(0,1,4) 整片剪影 + (2,3,4) 中段到叶尖
        li = corner == 0u ? 0 : (corner == 1u ? 1 : (corner == 2u ? 4 : (corner == 3u ? 2 : (corner == 4u ? 3 : 4))));
    }
    else
    {
        // 9 个顶点 → 3 个三角形：[v0,v1,v2] [v1,v3,v2] [v2,v3,v4]
        if (corner == 0) li = 0;
        else if (corner == 1) li = 1;
        else if (corner == 2) li = 2;
        else if (corner == 3) li = 1;
        else if (corner == 4) li = 3;
        else if (corner == 5) li = 2;
        else if (corner == 6) li = 2;
        else if (corner == 7) li = 3;
        else li = 4;
    }

    // ---- v3.3 世界锚定：叶片所属的格子只由「世界经纬索引」决定，与相机位置无关 ----
    // 相机移动只会让窗口边缘整格进出，叶子本身不会跟着相机游泳。
    float bf;
    float lat = 0.0;
    float lon = 0.0;
    float clat = 1.0;
    float slat = 0.0;

    if (_PlanetMode > 0.5)
    {
        int side = max((int)(_CellSide + 0.5), 1);
        int cells = side * side;
        int s = (int)(blade % (uint)cells);        // 格子在本环带方格里的序号
        int k = (int)(blade / (uint)cells);        // 格内第几根草
        int2 pcam = int2((int)floor(_CellCam.x + 0.5), (int)floor(_CellCam.y + 0.5));
        int2 pcell = pcam + int2(s % side - side / 2, s / side - side / 2);

        bf = CellHash(pcell.x, pcell.y, k);
        lat = (float)pcell.y * _CellLatStep;
        lon = (float)pcell.x * _CellLonStep;
        clat = cos(lat);
        slat = sin(lat);
    }
    else
    {
        bf = (float)blade;
    }

    // 每根草独立参数
    // v3.2 草高随机：最高与最低相差不超过 30%（0.70~1.00 × _HeightMax）。
    // 之前用 0.18~0.34 的固定区间，视觉上是一片整齐切面；改成围绕最大值做窄幅随机后，
    // 每根草自身就有高低差，才看得出“草海”的层次。
    float h = _HeightMax * lerp(0.70, 1.0, hash11(bf * 1.37 + _Seed));
    // v3.8.2：叶宽只跟高度成固定比例（宽/高 ≈ 0.085，约 10° 锐角）。
    // 之前用「最小像素宽度」硬撑亚像素叶片，把 0.34m 高的草横向拉到 1m 宽，
    // 变成用户看到的钝角大三角；现在亚像素问题只靠颜色收敛去噪，不再加宽、不再剔除。
    float wRatio = _WidthRatio * (0.80 + 0.40 * hash11(bf * 2.19 + _Seed)) * _LodWidth * _WidthScale;
    float w = h * wRatio;
    float yaw = hash11(bf * 3.71 + _Seed) * 6.2831853;

    float3 upDir;
    float3 baseX;
    float3 baseZ;
    float3 rootPos;

    if (_PlanetMode > 0.5)
    {
        // 经纬网格 → 球面：格中心方向 + 格内抖动
        float3 axis = normalize(_PlanetAxis.xyz);
        float3 M = _Meridian.xyz;                   // 经度 0 方向（已单位、已垂直轴）
        float3 E0 = cross(axis, M);

        float cL = cos(lon);
        float sL = sin(lon);
        float3 radialL = M * cL + E0 * sL;          // 该经度的水平方向
        float3 cdir = axis * slat + radialL * clat; // 格中心方向
        float3 east = -M * sL + E0 * cL;            // 沿纬线向东
        float3 north = axis * clat - radialL * slat; // 沿经线向北

        float2 j = hash21(bf + _Seed * 3.17) * 2.0 - 1.0;
        float cellLatM = _CellLatStep * _PlanetRadius;
        float cellLonM = _CellLonStep * _PlanetRadius * clat;
        float3 rootDir = normalize(cdir * _PlanetRadius
                                 + east * (j.x * cellLonM * 0.5)
                                 + north * (j.y * cellLatM * 0.5));

        // 环带裁剪：以草场中心（相机脚下）为圆心，按真实米距切环。
        // 边界做交叉淡入：相邻两带在交界附近同时存在、各自按哈希随机剔除，
        // 否则相机一移动，整条环带边界就“换一批草”（各带格宽不同 → 叶片位置整体跳变）。
        // 两带哈希互相独立，期望密度互补，过渡区内总密度仍然守恒。
        float3 pd = normalize(_PatchDir.xyz);
        float3 relC = rootDir * _PlanetRadius - pd * _PlanetRadius;
        float distC = length(relC);
        float bandWIn = max(_BandFadeIn, 1e-3);
        float bandWOut = max(_BandFadeOut, 1e-3);
        float bandFade = 1.0;
        if (_Inner > 0.01)
            bandFade *= smoothstep(_Inner - bandWIn * 0.5, _Inner + bandWIn * 0.5, distC);
        bandFade *= 1.0 - smoothstep(_Outer - bandWOut * 0.5, _Outer + bandWOut * 0.5, distC);
        if (hash11(bf * 31.7 + _Seed * 2.03) > bandFade)
        {
            h = 0.0;
            w = 0.0;
        }

        // 高纬补偿：经线收敛后每格面积变小，按 cos(lat) 概率剔除以保持每平方米密度一致
        if (hash11(bf * 17.31 + _Seed * 0.77) > saturate(clat / max(_CellCam.z, 1e-3)))
        {
            h = 0.0;
            w = 0.0;
        }

        // LOD 交界处的密度渐入（用叶片哈希剔除，几何不变）
        if (hash11(bf * 23.17 + _Seed * 1.31) > _GrassFade)
        {
            h = 0.0;
            w = 0.0;
        }

        // 采样贴图的 UV 必须由「世界位置」反算：贴图中心可能落后于草场中心（异步重建），
        // 用世界坐标算 UV 才能保证草根永远对得上地面（之前按相机切平面算，草会长到湖里）。
        // v3.5 修复：贴图内容存的是星球本地方向（高程数组按本地方向生成），
        // rootDir 是世界方向，必须先乘世界→本地旋转再查表；否则星球一被拖拽/中键旋转，
        // 草根就会套用「转过去之前那块地形」的高度，整片草地悬空或埋进地里。
        float3 rootDirL = mul(_PlanetWorldToLocal, float4(rootDir, 0.0)).xyz;
        float3 td = normalize(_PatchTexDir.xyz);
        float3 tref = abs(td.y) > 0.98 ? float3(1.0, 0.0, 0.0) : float3(0.0, 1.0, 0.0);
        float3 tt = normalize(cross(tref, td));
        float3 tb = normalize(cross(td, tt));
        float3 relT = (rootDirL - td) * _PlanetRadius;
        float2 uv = float2(dot(relT, tt), dot(relT, tb)) / max(_PatchSize, 1.0) + 0.5;

        float4 hm;
        float elev;
        bool inNear = uv.x >= 0.002 && uv.x <= 0.998 && uv.y >= 0.002 && uv.y <= 0.998;
        if (inNear)
        {
            hm = tex2Dlod(_PatchTex, float4(uv, 0.0, 0.0));
            elev = _GroundElev + (hm.r * 2.0 - 1.0) * _HeightRange;
        }
        else
        {
            // v3.9：近贴图之外改查远贴图；远贴图没构建好就整根不画，避免插到错误高度
            float3 ftd = normalize(_FarPatchTexDir.xyz);
            float3 ftref = abs(ftd.y) > 0.98 ? float3(1.0, 0.0, 0.0) : float3(0.0, 1.0, 0.0);
            float3 ftt = normalize(cross(ftref, ftd));
            float3 ftb = normalize(cross(ftd, ftt));
            float3 frel = (rootDirL - ftd) * _PlanetRadius;
            float2 fuv = float2(dot(frel, ftt), dot(frel, ftb)) / max(_FarPatchSize, 1.0) + 0.5;
            bool inFar = _FarPatchSize > 0.0 &&
                fuv.x >= 0.002 && fuv.x <= 0.998 && fuv.y >= 0.002 && fuv.y <= 0.998;
            if (!inFar)
            {
                h = 0.0;
                w = 0.0;
                hm = 0.0;
                elev = 0.0;
            }
            else
            {
                hm = tex2Dlod(_FarPatchTex, float4(fuv, 0.0, 0.0));
                elev = _FarGroundElev + (hm.r * 2.0 - 1.0) * _FarHeightRange;
            }
        }

        // 只长在草地上：遮罩低的叶片按随机数剔除，边界是自然变稀而不是一条硬边
        if (hm.g * 0.999 < hash11(bf * 9.13 + _Seed * 1.7))
        {
            h = 0.0;
            w = 0.0;
        }

        // 数据层水位裁剪：草根必须站在数据层的地表高程上，低于水面（湖/海）一律不长草。
        // 只靠采样贴图的 G 通道不够——贴图是有限分辨率的，岸线附近会被双线性插值抹过去，
        // 出现「草长在水里」。这里用高程硬裁一刀，保证任何水深 > 0.35m 的位置绝对无草。
        if (elev <= _WaterLevel + 0.35)
        {
            h = 0.0;
            w = 0.0;
        }
        rootPos = _PlanetCenter.xyz + rootDir * (_PlanetRadius + elev);
        upDir = rootDir;
        baseX = east;
        baseZ = north;

        // v3.2 高度分层：
        //   B 通道 = 富饶度 → 富饶土壤上的草额外长高 30%；
        //   G 通道 = 草地遮罩 → 越靠近草原/普通土壤边界，草越矮，
        //   但只矮到 -30%（0.70 倍），不会变成贴地的一层皮；稀疏清理由上面的随机剔除负责。
        float edgeH = lerp(0.70, 1.0, smoothstep(0.55, 1.0, hm.g));
        h *= edgeH * (1.0 + 0.30 * hm.b);
    }
    else
    {
        // 平原模式：切平面上的偏移（米），环内面积均匀 → sqrt
        float2 rnd = hash21(bf + _Seed);
        float rad = sqrt(lerp(_Inner * _Inner, _Outer * _Outer, rnd.x));
        float ang = rnd.y * 6.2831853;
        float2 off = float2(cos(ang), sin(ang)) * rad;
        float2 rootXZ = _Center.xz + off;

        // 人为挖掘过的地方不再长草（矩形遮罩，覆盖坑口与土堆）
        [unroll]
        for (int mi = 0; mi < 4; mi++)
        {
            float4 r = _NoGrassRects[mi];
            if (r.z > 0.0 && r.w > 0.0 && abs(rootXZ.x - r.x) < r.z && abs(rootXZ.y - r.y) < r.w)
            {
                h = 0.0;
                w = 0.0;
            }
        }

        // 注意：不要按环做外圈淡出——每圈都淡一次会在草地上留下同心“缺失带”。
        // 环与环之间靠平滑的密度梯度衔接，草叶保持完整高度直到草场最外缘。
        rootPos = float3(rootXZ.x, _Center.y, rootXZ.y);
        upDir = float3(0.0, 1.0, 0.0);
        baseX = float3(1.0, 0.0, 0.0);
        baseZ = float3(0.0, 0.0, 1.0);
    }

    // 分支里会按地形遮罩/富饶度修正高度，叶宽必须跟着重算，任何距离都保持锐角比例。
    w = h * wRatio;

    // v3.11：屏幕空间尺寸只算一次，叶宽下限 / 去噪 / 颜色收敛共用。
    float dcam = 0.0;
    float hPx = 0.0;
    if (h > 0.0001 && _PixelSize > 0.0)
    {
        dcam = distance(_WorldSpaceCameraPos, rootPos);
        hPx = h / max(dcam * _PixelSize, 1e-6);

        // 0.34m 高的草在 40m 外只有约 1 像素宽，1080p 下会碎成一片黑白噪点。
        // 屏幕高 ≥4px 的近景叶片把整叶宽补到约 1.8px：40m 处叶尖夹角约 13°，
        // 仍然接近用户要求的「约 10° 锐角」，但覆盖率翻倍、成片而不是散点。
        // 70m 以外（屏幕高 <4px）完全不补宽，远景仍是细锐角，不会出现宽幅钝角三角。
        if (_WidthScale <= 1.001)
        {
            float wGate = smoothstep(3.5, 6.0, hPx);
            w = max(w, 0.9 * dcam * _PixelSize * wGate);
        }
    }

    // v3.9 远景处理（关键纠偏）：
    // 450~100m 的草必须一直在，不能因为「小于 1 像素」就删掉——用户要的是不抽稀、只降三角形。
    // 这里只做颜色收敛：越远越向地表草色靠拢，消除黑白噪点，但最多收敛 62%，
    // 保留一点明暗差，248m 俯视也能看出「地上有草」。
    float farFlat = 0.0;
    if (hPx > 0.0 && _WidthScale <= 1.001)
    {
        // v3.9.2：收敛系数 0.62→0.18。0.62 时远景草几乎与地面同色、1080p 下看不见；
        // 只收敛不到两成，保留绝大部分草叶本色，远看才读得出一片草。
        farFlat = saturate(1.0 - (hPx - 1.0) / 7.0) * 0.18;
    }

    // v3.12 远端压暗：原来靠「每个环带一个 _LodShade 常量」相乘，相邻环带常量不同（0.88/0.86/0.84…），
    // 环带边界就留下 2~8% 的亮度台阶，60m 俯视时正好是三道同心圆环。
    // 现在改成按「相机到这根草的真实距离」连续插值：同一根草的颜色只跟距离有关，
    // 与它属于哪个环带无关，环带边界不再存在任何亮度突变。
    float shadeFar = lerp(1.0, 0.80, saturate((dcam - 30.0) / 500.0));

    float2 lv = BladeLocal(li);
    float3 lp = float3(lv.x * w, lv.y * h, 0.0);

    float cy = cos(yaw);
    float sy = sin(yaw);
    float3 bx = baseX * cy + baseZ * sy;
    float3 bz = -baseX * sy + baseZ * cy;
    g.wpos = rootPos + bx * lp.x + upDir * lp.y + bz * lp.z;

    // 风摆：越靠近叶尖摆幅越大，位移方向取“真实风向”而不是每根草自己的朝向。
    // GRASS_WIND_OFF 由 Benchmark 打开，用来单独测量风场顶点开销（几何量完全不变）。
#ifndef GRASS_WIND_OFF
    float bend = h * lv.y * lv.y;
    if (_PlanetMode > 0.5)
    {
        // 球面：按纬度带取地球环流风向与周期，幅度已经写成 tan(倾角)
        float3 radial = normalize(g.wpos - _PlanetCenter.xyz);
        g.wpos += PlanetWindVector(radial, _GrassTime) * (bend * _WindScale);
    }
    else
    {
        // 平原（GrassLab）：保留原来的行波，供实验室对比用
        float wind = sin(_GrassTime * _WindSpeed + dot(rootPos, float3(0.35, 0.0, 0.27)));
        g.wpos += float3(wind, 0.0, wind * 0.35) * (_WindStrength * bend);
    }
#endif

    // 颜色：根深尖浅 + 每根草亮度扰动 + 少量枯叶
    float shade = 0.86 + 0.16 * hash11(bf * 5.11 + _Seed);
    // v3.11：只有屏幕高度够的草才配「一根一个样」；不足 10px 的叶片把亮度扰动与草簇明暗都收平，
    // 否则 ±20% 的单根随机 + 草簇斑会碎成一地黑白噪点（用户反馈的「噪点圆环」就是它）。
    float smallBlade = saturate(1.0 - (hPx - 2.0) / 8.0);
    shade = lerp(shade, 0.96, smallBlade);
    fixed3 col = lerp(_RootColor.rgb, _TipColor.rgb, lv.y);
    col = lerp(col, _DryColor.rgb, _DryMix * hash11(bf * 7.73 + _Seed));

    // 光照：草叶是竖直薄片，法线基本沿叶片朝向（bx），再明显往上抬。
    // 往上抬是因为看草大多是俯视、阳光也来自上方，法线完全不抬会让整片草偏暗。
    // 法线必须「每根草一个方向」——不能带 lv.x，否则同一片叶子左右顶点法线相反，
    // 插值到中间正好垂直于太阳，整片草会大面积变黑。
    float3 nrm = normalize(bx + upDir * 1.25);
    float3 sunDir = normalize(_SunDir.xyz);
    half ndl = saturate(dot(nrm, sunDir));
    // 草叶很薄，阳光会透过来：背面不是纯黑，而是透过来的暖光（背光草叶不发蓝）
    half nak = saturate(-dot(nrm, sunDir));

    // 冷色天光 + 暖色直射（正面强、背面透射弱）。正对太阳的草叶亮、背对的暗绿，
    // 整片草地才有“光扫过去”的层次；上限压在 1 以内，叶尖不会过曝发白。
    half3 lit = _Ambient.rgb * 0.70 + _SunColor.rgb * (0.18 + ndl * 0.86 + nak * 0.40);

    // 根部自遮挡：越靠近地面越暗，草叶才有扎根感。
    // v3.11：屏幕高不足 8px 的叶片逐步取消根部压暗 —— 这类叶片只有 1~2 像素宽，
    // 压暗的根会变成满地黑点（远景噪点环），取消后是一片柔和的草色薄雾。
    half ao = lerp(0.48, 1.0, pow(saturate(lv.y), 0.55));
    ao = lerp(ao, 1.0, saturate(1.0 - (hPx - 2.0) / 6.0) * 0.90);
    // 草簇明暗斑：阳光穿过草簇形成的块状亮/暗（小叶片收平，见上）
    // v3.13：图案坐标必须锚在星球本地（跟随/观测模式都不动），禁止用随太阳旋转的世界坐标。
    float2 clumpXZ = rootPos.xz;
    if (_PlanetMode > 0.5)
    {
        float3 dirL = mul(_PlanetWorldToLocal, float4(upDir, 0.0)).xyz;
        clumpXZ = dirL.xz * _PlanetRadius;
    }
    half clump = lerp(GrassClumpShadow(clumpXZ), 1.0, smallBlade);

    col *= lit * ao * clump * shade * _LodShade * shadeFar;

    // v3.8.2：远景收敛到地表草色。只保留光照与草簇明暗，去掉根尖渐变和根部自遮挡，
    // 这样亚像素叶片不会在草毯上留下「黑白色噪点」；near 档 farFlat=0，完全不受影响。
    fixed3 flatCol = _FlatColor.rgb * lit * clump * shade * shadeFar;
    col = lerp(col, flatCol, farFlat);

    g.col = col;
    return g;
}

#endif
