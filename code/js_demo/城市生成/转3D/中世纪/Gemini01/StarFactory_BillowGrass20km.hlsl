// ============================================================================
// StarFactory_BillowGrass20km.hlsl (V2.7 — Unity URP / Tuanjie Engine)
// 20km x 20km Open-World Grassland Shader
//
// Core AAA Architecture (Zero Cantaloupe Aliasing, Zero Contour Loops, Zero Far-Distance Blur):
//   1. Variance-Preserving Nyquist-Filtered 7-Octave World-Space fBm (3600m -> 12m):
//      Each octave is attenuated smoothly by screen-space pixel footprint (ddx/ddy)
//      BEFORE Nyquist aliasing, and normalized by L2 root-sum-square variance so
//      contrast stays crisp at 24m, 680m, 2.8km, and 20km without ever turning flat!
//   2. Loop-Free Countryside Geomorphology (Manor Lords / GDC Wildlands / CS2):
//      Blends deep emerald moisture basins, sunlit meadow, warm golden-olive dry heath,
//      and slope-driven warm soil/scree — ZERO 1-|n| sharp ridge cusps or wormy loops.
//   3. Per-Pixel 3D Raking Sunlight Relief Shading:
//      Finite-difference analytical micro/meso normal from continuous Nyquist relief field
//      adds authentic sunlit ridge flanks and shadowed valleys at every altitude.
// ============================================================================

#ifndef STARFACTORY_BILLOW_GRASS_20KM_HLSL
#define STARFACTORY_BILLOW_GRASS_20KM_HLSL

static const float2x2 SF_ROT = float2x2(0.6184, -0.7859, 0.7859, 0.6184);

float sfHash12(float2 p) {
    float3 p3 = frac(float3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float2 sfPerlinGrad(float2 i) {
    float a = sfHash12(i) * 6.2831853;
    return float2(cos(a), sin(a));
}

float sfPerlin(float2 p) {
    float2 i = floor(p);
    float2 f = frac(p);
    float2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = dot(sfPerlinGrad(i + float2(0.0, 0.0)), f - float2(0.0, 0.0));
    float b = dot(sfPerlinGrad(i + float2(1.0, 0.0)), f - float2(1.0, 0.0));
    float c = dot(sfPerlinGrad(i + float2(0.0, 1.0)), f - float2(0.0, 1.0));
    float d = dot(sfPerlinGrad(i + float2(1.0, 1.0)), f - float2(1.0, 1.0));
    return lerp(lerp(a, b, u.x), lerp(c, d, u.x), u.y);
}

// 1) Variance-Preserving Nyquist-Filtered 7-Octave World-Space fBm (3600m -> 12m)
float sfNyquistFbm(float2 wp, float pxSize, float2 seedOffset, float gain) {
    float sum = 0.0;
    float varSum = 0.0;
    float amp = 1.0;
    float lam = 3600.0;
    float2 p = wp;
    [unroll]
    for (int i = 0; i < 7; i++) {
        float nyq = smoothstep(pxSize * 2.4, pxSize * 7.2, lam);
        float w = amp * nyq;
        if (w > 0.001) {
            float n = sfPerlin(p / lam + seedOffset + float2(i * 17.3, i * 9.7));
            sum += w * n;
            varSum += w * w;
        }
        p = mul(SF_ROT, p);
        lam *= 0.395;
        amp *= gain;
    }
    float stdDev = max(sqrt(varSum), 0.08);
    return saturate(0.5 + (sum / stdDev) * 0.42);
}

// 2) Continuous Relief Heightfield for Per-Pixel Raking Sunlight Shading
float sfReliefField(float2 wp, float pxSize) {
    float sum = 0.0;
    float wSum = 0.0;
    float amp = 1.0;
    float lam = 1600.0;
    float2 p = wp;
    [unroll]
    for (int i = 0; i < 6; i++) {
        float nyq = smoothstep(pxSize * 2.8, pxSize * 8.0, lam);
        float w = amp * nyq;
        if (w > 0.001) {
            sum += w * sfPerlin(p / lam + float2(41.2 + i * 11.7, 19.8 + i * 23.1));
            wSum += w * w;
        }
        p = mul(SF_ROT, p);
        lam *= 0.41;
        amp *= 0.62;
    }
    return sum / max(sqrt(wSum), 0.1);
}

float sfReliefSunShade(float2 wp, float pxSize, float3 wNorm, float3 sunDir) {
    float eps = max(pxSize * 1.5, 0.55);
    float h0 = sfReliefField(wp, pxSize);
    float hx = sfReliefField(wp + float2(eps, 0.0), pxSize);
    float hz = sfReliefField(wp + float2(0.0, eps), pxSize);
    float reliefScale = lerp(0.28, 0.48, smoothstep(0.5, 18.0, pxSize));
    float3 microN = normalize(float3((h0 - hx) * reliefScale * 4.5, 1.0, (h0 - hz) * reliefScale * 4.5));
    float3 n = normalize(float3(wNorm.x + microN.x * 0.55, wNorm.y, wNorm.z + microN.z * 0.55));
    float ndl = dot(n, sunDir);
    float baseNdl = dot(float3(0.0, 1.0, 0.0), sunDir);
    return clamp(1.0 + (ndl - baseNdl) * 0.92, 0.72, 1.24);
}

// 3) Main Entry (Call from Unity URP Shader Graph Custom Function or Fragment Shader)
void EvaluateStarFactoryGrass20km_float(
    float3 WorldPos,
    float3 WorldNormal,
    float3 CameraPos,
    float3 SunDir,
    out float3 AlbedoLinear
) {
    float2 wp = WorldPos.xz;
    float camDist = distance(CameraPos, WorldPos);
    float pxSize = max(length(ddx(wp)), length(ddy(wp)));
    pxSize = max(pxSize, camDist * 0.0009);

    float2 warp = float2(
        sfPerlin(wp * 0.00024 + float2(2.3, 6.1)),
        sfPerlin(wp * 0.00024 + float2(9.4, 1.8))
    ) * 480.0;
    float2 q = wp + warp;

    float fertility = sfNyquistFbm(q, pxSize, float2(3.1, 7.4), 0.74);
    float moistRaw  = sfNyquistFbm(mul(SF_ROT, q) + float2(320.0, -190.0), pxSize, float2(15.7, 29.3), 0.68);
    float lushBasin = smoothstep(0.58, 0.84, moistRaw) * smoothstep(26.0, -4.0, WorldPos.y);
    float dryRaw    = sfNyquistFbm(mul(SF_ROT, mul(SF_ROT, q)) - float2(410.0, 270.0), pxSize, float2(44.2, 11.9), 0.70);
    float dryHeath  = smoothstep(0.54, 0.80, dryRaw) * (1.0 - lushBasin * 0.8) * smoothstep(-8.0, 18.0, WorldPos.y + 10.0);

    float3 wNorm = normalize(WorldNormal);
    float slope = saturate(1.0 - wNorm.y);
    float screeNoise = sfNyquistFbm(wp, pxSize, float2(71.5, 33.8), 0.76);
    float scree = saturate(smoothstep(0.025, 0.14, slope) * (0.6 + 0.7 * screeNoise) + smoothstep(26.0, 58.0, WorldPos.y) * 0.35 * screeNoise);

    float localTex = sfNyquistFbm(wp, pxSize, float2(93.1, 51.4), 0.82);

    float3 cDeepMeadow = float3(0.082, 0.198, 0.030);
    float3 cRichMoss   = float3(0.128, 0.258, 0.044);
    float3 cMidPasture = float3(0.215, 0.372, 0.068);
    float3 cBrightTurf = float3(0.325, 0.480, 0.098);
    float3 cDryHeath   = float3(0.415, 0.392, 0.115);
    float3 cEarth      = float3(0.295, 0.228, 0.122);

    float tone = saturate(fertility * 0.56 + localTex * 0.44);
    float3 col = lerp(cRichMoss, cMidPasture, smoothstep(0.18, 0.54, tone));
    col = lerp(col, cBrightTurf, smoothstep(0.50, 0.86, tone));
    col = lerp(col, cDeepMeadow * (0.85 + 0.30 * localTex), lushBasin * 0.72);
    col = lerp(col, cDryHeath * (0.86 + 0.28 * localTex), dryHeath * 0.68);
    col = lerp(col, cEarth * (0.82 + 0.36 * localTex), scree * 0.62);

    float reliefSun = sfReliefSunShade(wp, pxSize, wNorm, normalize(SunDir));
    AlbedoLinear = saturate(col * reliefSun * (0.88 + 0.24 * localTex));
}

#endif
