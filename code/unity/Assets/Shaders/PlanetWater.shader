Shader "LittlePlanet/PlanetWater"
{
    // v2.1 戴森球风格水面：
    //  - 水深由孪生网格顶点色 r 传入（0~120m），不依赖深度纹理，离屏/批处理渲染也稳定
    //  - 自带简易光照（主方向光 + 高光 + 菲涅尔 + 泡沫），避免被环境灰色调冲淡成“死水”
    Properties
    {
        _Color ("Shallow Tint", Color) = (0.12, 0.78, 0.92, 1)
        _DeepColor ("Deep Tint", Color) = (0.14, 0.50, 0.74, 1)
        _MinAlpha ("Shallow Alpha", Range(0,1)) = 0.36
        _MaxAlpha ("Deep Alpha", Range(0,1)) = 0.82
        _ShelfDepth ("Shelf Depth (m)", Float) = 2
        _DepthFade ("Deep Fade (m)", Float) = 36
        _FresnelPower ("Fresnel Power", Range(0.5,8)) = 3.5
        _FresnelBoost ("Fresnel Alpha Boost", Range(0,1)) = 0.12
        _SpecPower ("Spec Power", Float) = 120
        _SpecStrength ("Spec Strength", Range(0,4)) = 0.55
        _Ripple ("Ripple Strength", Range(0,1)) = 0.28
        _WaveScale ("Wave Scale", Float) = 0.032
        _WaveSpeed ("Wave Speed", Float) = 0.11
        _FoamColor ("Foam Color", Color) = (0.90, 0.97, 0.98, 1)
        _FoamStrength ("Foam Strength", Range(0,2)) = 0.35
        _FoamWidth ("Foam Width (m)", Float) = 1.4
        // 近岸亮浅水带：g 通道存归一化离岸距离，岸边一圈水色明显更亮更透
        _RimColor ("Shallow Rim Color", Color) = (0.55, 0.95, 0.90, 1)
        _RimBand ("Shallow Rim Band (0~1)", Range(0,1)) = 0.40
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        LOD 200
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Back

        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #pragma multi_compile_fwdbase
            #pragma multi_compile_fog
            #include "UnityCG.cginc"
            #include "Lighting.cginc"

            fixed4 _Color;
            fixed4 _DeepColor;
            half _MinAlpha;
            half _MaxAlpha;
            float _ShelfDepth;
            float _DepthFade;
            half _FresnelPower;
            half _FresnelBoost;
            half _SpecPower;
            half _SpecStrength;
            half _Ripple;
            float _WaveScale;
            float _WaveSpeed;
            fixed4 _FoamColor;
            half _FoamStrength;
            float _FoamWidth;
            fixed4 _RimColor;
            half _RimBand;

            // v3.6 资源层：全局 uniform（由 PlanetResourceLayerOverlay 写入）
            float _ResLayerOn;
            float4 _ResLayerMask;    // w=水资源开关
            // v4.0 伪太阳 / 昼夜图
            float4 _SunDir;
            float _DayNightLayerOn;
            float _DuskNdlHalfWidth;
            float _DuskNightStartNdl;
            float _DuskWarmBlend;
            float4 _DuskWarmTint;
            float _ShadeNdlLow;
            float _ShadeNdlHigh;
            // 游戏速率器模拟时（秒）；_UseGameSimTime>0.5 时启用
            float _GameSimTime;
            float _UseGameSimTime;
            float _BlueprintOn;
            float _BlueprintDesat;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float4 color : COLOR;   // r = 归一化水深（0~120m），g = 归一化离岸距离（0~120m）
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 wpos : TEXCOORD0;
                float3 wn : TEXCOORD1;
                float3 view : TEXCOORD2;
                float depth : TEXCOORD3;
                float shore : TEXCOORD5;
                UNITY_FOG_COORDS(4)
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.wpos = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.wn = UnityObjectToWorldNormal(v.normal);
                o.view = WorldSpaceViewDir(v.vertex);
                o.depth = v.color.r * 120.0;
                o.shore = v.color.g;
                UNITY_TRANSFER_FOG(o, o.pos);
                return o;
            }

            float hash21(float2 p)
            {
                p = frac(p * float2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return frac(p.x * p.y);
            }

            float vnoise2(float2 x)
            {
                float2 i = floor(x);
                float2 f = frac(x);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(hash21(i), hash21(i + float2(1, 0)), f.x),
                            lerp(hash21(i + float2(0, 1)), hash21(i + float2(1, 1)), f.x), f.y);
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float depth = i.depth;
                float3 N = normalize(i.wn);
                float3 V = normalize(i.view);
                // 优先伪太阳 _SunDir（指向太阳）；与地表同一套，避免「光跟着相机」
                float3 L = normalize(length(_SunDir.xyz) > 1e-4 ? _SunDir.xyz : _WorldSpaceLightPos0.xyz);
                float3 H = normalize(L + V);

                // 程序化微波纹：优先游戏速率器 _GameSimTime（暂停/倍速），否则 _Time.y
                float simT = _UseGameSimTime > 0.5 ? _GameSimTime : _Time.y;
                float t = simT * _WaveSpeed;
                float2 p = i.wpos.xz * _WaveScale;
                float n1 = vnoise2(p + float2(t, t * 0.7)) - 0.5;
                float n2 = vnoise2(p * 2.3 - float2(t * 0.9, t)) - 0.5;
                N = normalize(N + float3(n1, 0.0, n2) * _Ripple * 0.35);

                float ndv = saturate(dot(N, V));
                float fres = pow(1.0 - ndv, _FresnelPower);
                float ndl = saturate(dot(N, L));

                float depthT = saturate(depth / _DepthFade);
                // v3.2：色相按水深过渡——本行星海域多为 0~20m 的浅海陆架，
                // 渐变尺度必须贴合真实深度分布，浅海大片亮青、外围才翻成饱和蓝。
                float3 tint = lerp(_Color.rgb, _DeepColor.rgb, depthT);

                // 近岸亮浅水带：离岸越近水色越亮、越透，形成“岸边一圈清浅亮青”的戴森球观感
                float rimT = 1.0 - smoothstep(0.0, _RimBand, i.shore);
                tint = lerp(tint, _RimColor.rgb, rimT * 0.60);

                // 水面：tint 不变；明暗只跟平行光 N·L（不再 hemi×夜底 / 晨昏改色）
                float3 lit = tint * (_LightColor0.rgb * (0.22 + 0.90 * ndl) + float3(0.03, 0.035, 0.045));

                float spec = pow(saturate(dot(N, H)), _SpecPower) * _SpecStrength
                           + pow(saturate(dot(N, H)), _SpecPower * 0.12) * _SpecStrength * 0.12;
                spec *= ndl;

                float foamMask = 1.0 - saturate(depth / max(_FoamWidth, 0.01));
                foamMask = foamMask * foamMask * (0.55 + 0.45 * vnoise2(p * 9.0 + t * 2.0));
                float3 foam = _FoamColor.rgb * foamMask * _FoamStrength * ndl;

                fixed3 col = lit + _LightColor0.rgb * spec + foam;

                if (_DayNightLayerOn > 0.5)
                {
                    float halfW = max(_DuskNdlHalfWidth, 1e-4);
                    float hemi = smoothstep(_ShadeNdlLow, _ShadeNdlHigh, ndl);
                    float duskBand = saturate(1.0 - abs(ndl) / halfW);
                    duskBand = duskBand * duskBand * (3.0 - 2.0 * duskBand);
                    float duskW = duskBand * saturate(1.0 - ndl / halfW) * step(_DuskNightStartNdl, ndl);
                    float3 dayCol = float3(0.25, 0.75, 0.95);
                    float3 duskColF = float3(0.95, 0.48, 0.18);
                    float3 nightCol = float3(0.04, 0.08, 0.22);
                    col = lerp(nightCol, dayCol, hemi);
                    col = lerp(col, duskColF, duskW * 0.95);
                }

                // 透明度按水深：大陆架浅海几乎透明（透出亮沙底），随着水深增加逐渐变实，
                // 只有深海才是近乎不透明的饱和蓝——这是戴森球海水的层次感来源。
                float a = lerp(_MinAlpha, _MaxAlpha, smoothstep(_ShelfDepth, _DepthFade, depth));
                // 近岸更透，透过亮沙底直接看到水下地形细节
                a = lerp(a, _MinAlpha * 0.55, rimT * 0.45);
                a = saturate(a + fres * _FresnelBoost + foamMask * 0.45);
                a = max(a, _MinAlpha * 0.45);

                // ---- v3.6 资源层：水面去饱和并按「水资源」统一高亮 ----
                if (_ResLayerOn > 0.5)
                {
                    float lum = dot(col, float3(0.299, 0.587, 0.114));
                    col = lerp(col, lum.xxx, 0.85);
                    col = lerp(col, float3(0.16, 0.58, 0.98), _ResLayerMask.w * 0.85);
                    a = lerp(a, 0.90, _ResLayerMask.w);
                }

                if (_BlueprintOn > 0.5)
                {
                    float lum = dot(col, float3(0.299, 0.587, 0.114));
                    col = lerp(col, lum.xxx, saturate(_BlueprintDesat));
                }

                UNITY_APPLY_FOG(i.fogCoord, col);
                return fixed4(col, a);
            }
            ENDCG
        }
    }
    FallBack Off
}
