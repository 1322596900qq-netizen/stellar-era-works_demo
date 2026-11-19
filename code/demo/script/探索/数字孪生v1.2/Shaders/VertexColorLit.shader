Shader "LittlePlanet/VertexColorLit"
{
    Properties
    {
        _Color ("Tint", Color) = (1,1,1,1)
        _Glossiness ("Smoothness", Range(0,1)) = 0.25
        _Metallic ("Metallic", Range(0,1)) = 0.0
        _UseVertexColor ("Use Vertex Color", Float) = 1
        _Radius ("Planet Radius (m)", Float) = 1000
        _WaterLevel ("Water Level (m)", Float) = -2.6
        _ShoreWidth ("Shore Width (m)", Float) = 3.2
        _ShoreWarp ("Shore Warp (m)", Float) = 1.0
        _SandColor ("Sand Color", Color) = (0.78, 0.71, 0.52, 1)
        _ShallowColor ("Shallow Water Tint", Color) = (0.20, 0.62, 0.66, 1)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 200

        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.5

        struct Input
        {
            float4 color : COLOR;
            float3 worldPos;
        };

        fixed4 _Color;
        fixed4 _SandColor;
        fixed4 _ShallowColor;
        half _Glossiness;
        half _Metallic;
        float _UseVertexColor;
        float _Radius;
        float _WaterLevel;
        float _ShoreWidth;
        float _ShoreWarp;

        // 3D value noise：只用于岸线扰动，无需额外贴图资源（每像素约 8 次 hash）
        float hash31(float3 p)
        {
            p = frac(p * 0.3183099 + 0.1);
            p *= 17.0;
            return frac(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float vnoise(float3 x)
        {
            float3 i = floor(x);
            float3 f = frac(x);
            f = f * f * (3.0 - 2.0 * f);
            return lerp(
                lerp(lerp(hash31(i + float3(0, 0, 0)), hash31(i + float3(1, 0, 0)), f.x),
                     lerp(hash31(i + float3(0, 1, 0)), hash31(i + float3(1, 1, 0)), f.x), f.y),
                lerp(lerp(hash31(i + float3(0, 0, 1)), hash31(i + float3(1, 0, 1)), f.x),
                     lerp(hash31(i + float3(0, 1, 1)), hash31(i + float3(1, 1, 1)), f.x), f.y), f.z);
        }

        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            fixed4 c = _Color;
            if (_UseVertexColor > 0.5)
                c *= IN.color;

            // 逐像素岸线距离：顶点位置本身就带高程，直接用世界位置算，无需额外顶点数据
            float3 objPos = mul(unity_WorldToObject, float4(IN.worldPos, 1)).xyz;
            float h = length(objPos) - (_Radius + _WaterLevel);

            // 只在水线附近（±8m）扰动，避免整片地形出现噪点
            float near = saturate(1.0 - abs(h) / 8.0);
            float warp = (vnoise(objPos * 0.35) - 0.5) * 1.3
                       + (vnoise(objPos * 1.30) - 0.5) * 0.35;
            float s = h + warp * _ShoreWarp * near;

            // 沙滩带：横跨水线两侧，宽度按米给定，逐像素平滑，不再受 8.8m 顶点间距限制
            float sand = 1.0 - smoothstep(0.0, _ShoreWidth, abs(s - 0.2));
            c.rgb = lerp(c.rgb, _SandColor.rgb, sand * 0.9);

            // 水下浅滩：渐染青绿，配合半透水体让水底更自然
            float shallow = saturate(-s / 2.5);
            c.rgb = lerp(c.rgb, _ShallowColor.rgb, shallow * 0.45);

            o.Albedo = c.rgb;
            o.Metallic = _Metallic;
            o.Smoothness = _Glossiness;
            o.Alpha = c.a;
        }
        ENDCG
    }
    FallBack "Standard"
}
