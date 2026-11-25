Shader "LittlePlanet/PlanetTrees"
{
    Properties
    {
        _Color ("Tint", Color) = (1,1,1,1)
        _UseVertexColor ("Use Vertex Color", Float) = 1
        _LeafWrap ("Leaf Wrap (mesh N·L detail)", Range(0,1)) = 0.35
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry+10" }
        Cull Off
        ZWrite On

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float4 color : COLOR;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float4 color : COLOR;
                float3 worldPos : TEXCOORD0;
                float3 worldN : TEXCOORD1;
            };

            fixed4 _Color;
            float _UseVertexColor;
            float _LeafWrap;
            float4 _SunDir;
            float _ShadeNdlLow;
            float _ShadeNdlHigh;
            float _NightAmbFloor;
            float _DuskNdlHalfWidth;
            float _DuskNightStartNdl;
            float _DuskWarmBlend;
            float4 _DuskWarmTint;
            float4 _SunColor;
            float4 _Ambient;
            float _BlueprintOn;
            float _BlueprintDesat;

            v2f vert(appdata v)
            {
                v2f o;
                float4 wp = mul(unity_ObjectToWorld, v.vertex);
                o.pos = UnityWorldToClipPos(wp.xyz);
                o.worldPos = wp.xyz;
                o.worldN = UnityObjectToWorldNormal(v.normal);
                o.color = v.color;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                fixed3 albedo = _Color.rgb;
                if (_UseVertexColor > 0.5)
                    albedo *= i.color.rgb;

                float3 planetCenterW = mul(unity_ObjectToWorld, float4(0, 0, 0, 1)).xyz;
                float3 planetN = normalize(i.worldPos - planetCenterW);
                float3 sunW = length(_SunDir.xyz) > 1e-4 ? normalize(_SunDir.xyz) : float3(0, 1, 0);
                float ndl = dot(planetN, sunW);

                // 全局量未注入时的兜底（与 CelestialLightingConfig 默认一致）
                float sLo = _ShadeNdlLow;
                float sHi = _ShadeNdlHigh;
                if (abs(sHi - sLo) < 1e-5) { sLo = -0.08; sHi = 0.20; }
                float nFloor = _NightAmbFloor;
                if (nFloor < 1e-6) nFloor = 0.045;

                float shade = smoothstep(sLo, sHi, ndl);
                float ambHemi = lerp(nFloor, 1.0, shade);

                float3 Nw = normalize(i.worldN);
                float leaf = saturate(dot(Nw, sunW));
                leaf = lerp(1.0, leaf, _LeafWrap * shade);

                float3 sunCol = length(_SunColor.rgb) > 1e-4 ? _SunColor.rgb : float3(1, 0.97, 0.90);
                float3 amb = length(_Ambient.rgb) > 1e-4 ? _Ambient.rgb : float3(0.045, 0.05, 0.065);
                // 直射只乘 shade（夜侧为 0）；环境乘 ambHemi —— 禁止夜侧树自发光
                float3 lit = albedo * (sunCol * leaf * shade + amb * ambHemi);

                float halfW = max(_DuskNdlHalfWidth, 1e-4);
                if (halfW < 1e-4) halfW = 0.42;
                float dusk = saturate(1.0 - abs(ndl) / halfW);
                dusk = dusk * dusk * (3.0 - 2.0 * dusk);
                float duskStart = _DuskNightStartNdl;
                float duskW = dusk * saturate(1.0 - ndl / halfW) * step(duskStart, ndl);
                lit = lerp(lit, albedo * _DuskWarmTint.rgb * max(shade, 0.35) + float3(0.05, 0.015, 0.0),
                           duskW * _DuskWarmBlend);

                if (_BlueprintOn > 0.5)
                {
                    float lum = dot(lit, float3(0.299, 0.587, 0.114));
                    lit = lerp(lit, lum.xxx, saturate(_BlueprintDesat));
                }
                return fixed4(lit, 1);
            }
            ENDCG
        }

        // 近景需要投影：树木用自定义 unlit 着色器，没有 ShadowCaster 时即使 Renderer 打开投影也不会进 shadowmap。
        // 双面（Cull Off）与主 Pass 保持一致，避免只投正面、叶冠漏光。
        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode" = "ShadowCaster" }
            ZWrite On ZTest LEqual Cull Off

            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 2.0
            #pragma multi_compile_shadowcaster
            #include "UnityCG.cginc"

            struct v2f { V2F_SHADOW_CASTER; };

            v2f vert(appdata_base v)
            {
                v2f o;
                TRANSFER_SHADOW_CASTER_NORMALOFFSET(o)
                return o;
            }

            float4 frag(v2f i) : SV_Target
            {
                SHADOW_CASTER_FRAGMENT(i)
            }
            ENDCG
        }
    }
    FallBack Off
}
