Shader "LittlePlanet/PlanetWater"
{
    // v2.1 戴森球风格水面：
    //  - 水深由孪生网格顶点色 r 传入（0~120m），不依赖深度纹理，离屏/批处理渲染也稳定
    //  - 自带简易光照（主方向光 + 高光 + 菲涅尔 + 泡沫），避免被环境灰色调冲淡成“死水”
    Properties
    {
        _Color ("Shallow Tint", Color) = (0.20, 0.86, 0.88, 1)
        _DeepColor ("Deep Tint", Color) = (0.03, 0.32, 0.62, 1)
        _MinAlpha ("Min Alpha", Range(0,1)) = 0.05
        _MaxAlpha ("Max Alpha", Range(0,1)) = 0.45
        _DepthFade ("Deep Fade (m)", Float) = 45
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

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float4 color : COLOR;   // r = 归一化水深（0~120m）
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 wpos : TEXCOORD0;
                float3 wn : TEXCOORD1;
                float3 view : TEXCOORD2;
                float depth : TEXCOORD3;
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
                float3 L = normalize(_WorldSpaceLightPos0.xyz);
                float3 H = normalize(L + V);

                // 程序化微波纹：扰动法线，让高光有细碎流动（不改变大形态）
                float t = _Time.y * _WaveSpeed;
                float2 p = i.wpos.xz * _WaveScale;
                float n1 = vnoise2(p + float2(t, t * 0.7)) - 0.5;
                float n2 = vnoise2(p * 2.3 - float2(t * 0.9, t)) - 0.5;
                N = normalize(N + float3(n1, 0.0, n2) * _Ripple * 0.35);

                float ndv = saturate(dot(N, V));
                float fres = pow(1.0 - ndv, _FresnelPower);
                float ndl = saturate(dot(N, L));

                float depthT = saturate(depth / _DepthFade);
                float3 tint = lerp(_Color.rgb, _DeepColor.rgb, depthT);

                // 自身颜色随光照变化：受光面亮、背光面押暗，但保留足够基色（不变成灰）
                float3 lit = tint * (_LightColor0.rgb * (0.72 + 0.50 * ndl));

                // 太阳高光：紧 + 柔，两级
                float spec = pow(saturate(dot(N, H)), _SpecPower) * _SpecStrength
                           + pow(saturate(dot(N, H)), _SpecPower * 0.12) * _SpecStrength * 0.12;

                // 岸线泡沫：浅水处一圈白浪
                float foamMask = 1.0 - saturate(depth / max(_FoamWidth, 0.01));
                foamMask = foamMask * foamMask * (0.55 + 0.45 * vnoise2(p * 9.0 + t * 2.0));
                float3 foam = _FoamColor.rgb * foamMask * _FoamStrength;

                fixed3 col = lit + _LightColor0.rgb * spec + foam;

                // 透明度：浅水几乎全透（水下地表着色器已给出饱和青绿），深水更饱和
                float a = lerp(0.05, _MaxAlpha, smoothstep(0.5, 30.0, depth));
                a = saturate(a + fres * _FresnelBoost + foamMask * 0.5);
                a = max(a, _MinAlpha * 0.5);

                UNITY_APPLY_FOG(i.fogCoord, col);
                return fixed4(col, a);
            }
            ENDCG
        }
    }
    FallBack Off
}
