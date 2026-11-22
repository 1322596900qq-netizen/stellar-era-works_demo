Shader "LittlePlanet/SkyDome"
{
    // v3.0.1：整个大气只有这一套连续模型。
    // 没有“太空模式 / 地面模式”，也没有任何按高度开关的分支：
    // 每个像素的视线与行星、大气外球求交，沿视线按指数密度积分得到光学厚度，
    // 再用瑞利式的分通道消光算出颜色。
    // 太空里看到的是行星边缘向外连续衰减的蓝环；一路下降到地面，
    // 同一个公式自然变成头顶的蓝天、地平线的亮青色，中间没有任何切换点。
    Properties
    {
        _SkyColor ("Thin Path (zenith / far from limb)", Color) = (0.13, 0.40, 0.88, 1)
        _ThickColor ("Thick Path (horizon / limb)", Color) = (0.68, 0.87, 1.0, 1)
        _NightColor ("Night Side", Color) = (0.03, 0.10, 0.34, 1)
        _SunsetColor ("Sunset", Color) = (1.0, 0.70, 0.42, 1)
        _SunDir ("Sun Dir", Vector) = (0, 1, 0, 0)
        _PlanetCenter ("Planet Center", Vector) = (0, 0, 0, 0)
        _PlanetRadius ("Planet Radius", Float) = 2000
        _AtmosphereHeight ("Atmosphere Height", Float) = 760
        _DensityScale ("Density Scale Height (x atmosphere)", Range(0.05, 1)) = 0.20
        _Intensity ("Intensity", Range(0, 3)) = 1.0
    }
    SubShader
    {
        Tags { "Queue"="Background-10" "RenderType"="Background" "IgnoreProjector"="True" }
        Cull Front
        ZWrite Off
        ZTest Always
        Blend One One

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"

            fixed4 _SkyColor;
            fixed4 _ThickColor;
            fixed4 _NightColor;
            fixed4 _SunsetColor;
            float4 _SunDir;
            float4 _PlanetCenter;
            float _PlanetRadius;
            float _AtmosphereHeight;
            float _DensityScale;
            half _Intensity;
            float _ResLayerOn;
            // 晨昏带宽 / 分档色：CelestialLightingConfig.PushShaderGlobals
            float _SkyTermHalfWidth;
            float _SkyTermBlend;
            float4 _SkyGoldRgb;
            float4 _SkyAmberRgb;
            float4 _SkySunsetPeak;
            float4 _SkySunsetRgbMul;

            struct appdata
            {
                float4 vertex : POSITION;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 wpos : TEXCOORD0;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.wpos = mul(unity_ObjectToWorld, v.vertex).xyz;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 ro = _WorldSpaceCameraPos;
                float3 rd = normalize(i.wpos - ro);
                float3 C = _PlanetCenter.xyz;
                float R = _PlanetRadius;
                float Ra = R + _AtmosphereHeight;
                float3 oc = ro - C;
                float b = dot(oc, rd);

                // 视线打到行星本体：大气在行星后方，不画（行星由不透明几何覆盖）
                float c = dot(oc, oc) - R * R;
                float disc = b * b - c;
                if (disc > 0.0)
                {
                    float tHit = -b - sqrt(disc);
                    if (tHit > 0.0) return fixed4(0.0, 0.0, 0.0, 1.0);
                }

                // 与大气外球求交
                float ca = dot(oc, oc) - Ra * Ra;
                float discA = b * b - ca;
                if (discA <= 0.0) return fixed4(0.0, 0.0, 0.0, 1.0);
                float sq = sqrt(discA);
                float t0 = max(-b - sq, 0.0);
                float t1 = -b + sq;
                if (t1 <= t0) return fixed4(0.0, 0.0, 0.0, 1.0);

                // 指数密度积分（8 段中点法）：a = 密度积分 / 地面天顶柱密度
                float H = max(_AtmosphereHeight * _DensityScale, 1e-3);
                float dt = (t1 - t0) / 8.0;
                float tau = 0.0;
                [unroll]
                for (int k = 0; k < 8; k++)
                {
                    float t = t0 + dt * (k + 0.5);
                    float3 p = ro + rd * t;
                    float h = max(length(p - C) - R, 0.0);
                    // 顶部渐隐窗：密度在“大气顶”处平滑归零。
                    // 直接截断时顶部仍有三四成密度，会在太空里结成生硬的一圈亮边；
                    // 这里把外层 65% 的厚度用来做“亮蓝 → 深蓝 → 太空黑”的连续渐变。
                    float taper = 1.0 - smoothstep(0.35, 1.0, h / _AtmosphereHeight);
                    tau += exp(-h / H) * taper * dt;
                }
                float a = tau / H;

                // 视线离行星最近的点：太阳光照 / 晨昏判断
                float tc = clamp(-b, t0, t1);
                float3 n = normalize(ro + rd * tc - C);
                float sd = dot(n, normalize(_SunDir.xyz));

                // 瑞利式分通道消光：薄路径正好等于 _SkyColor，厚路径收敛到 _ThickColor
                float3 sig = -log(max(1.0 - _SkyColor.rgb, 1e-3));
                float3 col = 1.0 - exp(-a * sig);
                col = min(col, _ThickColor.rgb);

                // 昼夜只由太阳角度决定，不按区域写死任何配色
                float lit = saturate(sd * 0.5 + 0.5);
                float3 nightCol = _NightColor.rgb * saturate(a * 0.6);
                col = lerp(nightCol, col, smoothstep(0.25, 0.75, lit));
                // 晨昏暖带：蓝 → 金黄 → 橘黄（峰值对齐 preview_05，不做偏红尖峰）
                float termHalf = max(_SkyTermHalfWidth, 1e-4);
                float term = saturate(1.0 - abs(sd) / termHalf);
                // 宽缓包络，避免中心一块突兀热斑
                float termSoft = smoothstep(0.0, 1.0, term);
                termSoft = termSoft * termSoft * (3.0 - 2.0 * termSoft);
                float3 gold = length(_SkyGoldRgb.rgb) > 1e-4
                    ? _SkyGoldRgb.rgb : float3(0.92, 0.55, 0.28);
                float3 amber = length(_SkyAmberRgb.rgb) > 1e-4
                    ? _SkyAmberRgb.rgb : float3(0.90, 0.40, 0.16);
                float3 peak = length(_SkySunsetPeak.rgb) > 1e-4
                    ? _SkySunsetPeak.rgb : float3(0.90, 0.33, 0.12);
                float3 mul = length(_SkySunsetRgbMul.rgb) > 1e-4
                    ? _SkySunsetRgbMul.rgb : float3(1.0, 0.88, 0.75);
                // 宽区间柔和分档：金黄 → 橘黄 → 峰值橘黄（同色相，只加深）
                float3 warm = lerp(gold, amber, smoothstep(0.05, 0.55, termSoft));
                warm = lerp(warm, peak, smoothstep(0.45, 0.92, termSoft));
                warm *= mul;
                warm = lerp(warm, saturate(_SunsetColor.rgb), 0.22);
                col = lerp(col, warm * saturate(a * 0.9 + 0.15), termSoft * _SkyTermBlend);

                // ---- v3.6 资源层：天空去饱和（仍是加法混合，只是把蓝调压成灰白） ----
                if (_ResLayerOn > 0.5) col = dot(col, float3(0.299, 0.587, 0.114)).xxx;

                return fixed4(col * _Intensity, 1.0);
            }
            ENDCG
        }
    }
    FallBack Off
}
