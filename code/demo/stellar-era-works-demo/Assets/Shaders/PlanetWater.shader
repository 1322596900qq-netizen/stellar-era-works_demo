Shader "LittlePlanet/PlanetWater"
{
    Properties
    {
        _Color ("Tint", Color) = (0.30, 0.78, 0.84, 0.32)
        _DeepColor ("Deep Tint", Color) = (0.03, 0.20, 0.45, 0.55)
        _Glossiness ("Smoothness", Range(0,1)) = 0.85
        _FresnelPower ("Fresnel Power", Range(0.5,8)) = 2.5
        _FresnelBoost ("Fresnel Alpha Boost", Range(0,1)) = 0.35
        _UseVertexColor ("Use Vertex Color", Float) = 1
        _MinAlpha ("Min Alpha", Range(0,1)) = 0.18
        _MaxAlpha ("Max Alpha", Range(0,1)) = 0.62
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
        };

        fixed4 _Color;
        fixed4 _DeepColor;
        half _Glossiness;
        half _FresnelPower;
        half _FresnelBoost;
        float _UseVertexColor;
        half _MinAlpha;
        half _MaxAlpha;

        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            fixed3 tint = _Color.rgb;
            if (_UseVertexColor > 0.5)
                tint = IN.color.rgb;

            float ndv = saturate(dot(normalize(IN.worldNormal), normalize(IN.viewDir)));
            float fres = pow(1.0 - ndv, _FresnelPower);
            fixed3 col = lerp(tint, _DeepColor.rgb, fres * 0.55);
            float a = lerp(_MinAlpha, _MaxAlpha, fres);
            a = saturate(a + fres * _FresnelBoost);

            o.Albedo = col;
            o.Metallic = 0.05;
            o.Smoothness = _Glossiness;
            o.Alpha = a;
            o.Emission = col * 0.04;
        }
        ENDCG
    }
    FallBack "Transparent/Diffuse"
}
