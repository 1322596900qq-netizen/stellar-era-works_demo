Shader "LittlePlanet/IceGlass"
{
    Properties
    {
        _Color ("Ice Tint", Color) = (0.68, 0.80, 0.985, 1)
        _DeepColor ("Deep Ice Tint", Color) = (0.42, 0.62, 0.86, 1)
        _Glossiness ("Smoothness", Range(0,1)) = 0.92
        _FresnelPower ("Fresnel Power", Range(0.5,8)) = 1.6
        _MinAlpha ("Core Alpha", Range(0,1)) = 0.22
        _MaxAlpha ("Rim Alpha", Range(0,1)) = 0.88
        _RimEmission ("Rim Emission", Range(0,1)) = 0.22
        _InnerGlow ("Inner Glow", Range(0,1)) = 0.10
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        LOD 300
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Back

        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows alpha:fade
        #pragma target 3.0

        struct Input
        {
            float3 viewDir;
            float3 worldNormal;
        };

        fixed4 _Color;
        fixed4 _DeepColor;
        half _Glossiness;
        half _FresnelPower;
        half _MinAlpha;
        half _MaxAlpha;
        half _RimEmission;
        half _InnerGlow;

        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            float ndv = saturate(dot(normalize(IN.worldNormal), normalize(IN.viewDir)));
            float fres = pow(1.0 - ndv, _FresnelPower);

            // 正对视线时很透（能看到内部发光核心），掠射角变成奶白冰边
            fixed3 col = lerp(_DeepColor.rgb, _Color.rgb, fres);
            float a = lerp(_MinAlpha, _MaxAlpha, fres);

            o.Albedo = col;
            o.Metallic = 0.0;
            o.Smoothness = _Glossiness;
            o.Alpha = a;
            o.Emission = _Color.rgb * (_InnerGlow * 0.35) + _Color.rgb * _RimEmission * fres;
        }
        ENDCG
    }
    FallBack "Transparent/Diffuse"
}
