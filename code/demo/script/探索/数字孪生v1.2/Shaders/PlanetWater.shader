Shader "LittlePlanet/PlanetWater"
{
    Properties
    {
        _Color ("Shallow Tint", Color) = (0.18, 0.62, 0.72, 1)
        _DeepColor ("Deep Tint", Color) = (0.04, 0.24, 0.50, 1)
        _Glossiness ("Smoothness", Range(0,1)) = 0.92
        _FresnelPower ("Fresnel Power", Range(0.5,8)) = 3.0
        _FresnelBoost ("Fresnel Alpha Boost", Range(0,1)) = 0.08
        _ShallowAlpha ("Shallow Alpha", Range(0,1)) = 0.30
        _DeepAlpha ("Deep Alpha", Range(0,1)) = 0.62
        _DepthFade ("Depth Fade (m)", Float) = 12
        _UseVertexColor ("Use Vertex Color", Float) = 0
        _FoamColor ("Foam Color", Color) = (0.82, 0.94, 0.95, 1)
        _FoamStrength ("Foam Strength", Range(0,2)) = 0.55
        _FoamWidth ("Foam Width (m)", Float) = 2.4
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        LOD 200
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Back

        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows alpha:fade
        #pragma target 3.0

        struct Input
        {
            float4 color : COLOR;
            float3 viewDir;
            float3 worldNormal;
            float3 worldPos;
            float4 screenPos;
        };

        fixed4 _Color;
        fixed4 _DeepColor;
        half _Glossiness;
        half _FresnelPower;
        half _FresnelBoost;
        half _ShallowAlpha;
        half _DeepAlpha;
        float _DepthFade;
        float _UseVertexColor;
        fixed4 _FoamColor;
        half _FoamStrength;
        float _FoamWidth;

        UNITY_DECLARE_DEPTH_TEXTURE(_CameraDepthTexture);

        // 2D value noise：给泡沫带做低频起伏，避免整圈等宽的“描边”感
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

        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            fixed3 tint = _UseVertexColor > 0.5 ? IN.color.rgb : _Color.rgb;

            float ndv = saturate(dot(normalize(IN.worldNormal), normalize(IN.viewDir)));
            float fres = pow(1.0 - ndv, _FresnelPower);

            // 水体厚度：场景深度 - 水面深度（透视下 screenPos.w 即线性眼深）
            float sceneZ = LinearEyeDepth(SAMPLE_DEPTH_TEXTURE_PROJ(_CameraDepthTexture, UNITY_PROJ_COORD(IN.screenPos)));
            float surfaceZ = IN.screenPos.w;
            float thickness = max(0.0, sceneZ - surfaceZ);
            float depthT = saturate(thickness / max(_DepthFade, 0.01));

            // 浅处偏青、可见底；深处偏蓝、变浊
            fixed3 col = lerp(tint, _DeepColor.rgb, depthT * 0.85);
            float a = lerp(_ShallowAlpha, _DeepAlpha, depthT);
            a = saturate(a + fres * _FresnelBoost);
            a = lerp(a, max(a, _DeepAlpha), fres * 0.35);

            // 岸线泡沫：逐像素深度差，与网格密度无关，可掩盖地形交线的折角
            float foam = 1.0 - saturate(thickness / max(_FoamWidth, 0.01));
            foam = foam * foam;
            float n = vnoise2(IN.worldPos.xz * 0.06);
            foam *= lerp(0.72, 1.0, n);
            a = saturate(a + foam * 0.12);

            o.Albedo = col;
            o.Metallic = 0.0;
            o.Smoothness = _Glossiness;
            o.Alpha = a;
            o.Emission = col * 0.02 + _FoamColor.rgb * foam * _FoamStrength;
        }
        ENDCG
    }
    FallBack "Transparent/Diffuse"
}
