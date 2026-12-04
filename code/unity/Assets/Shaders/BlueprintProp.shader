// Demo6 蓝图模式演示建筑材质：普通状态彩色，蓝图模式按全局去饱和比例变灰。
Shader "StellarEra/BlueprintProp"
{
    Properties
    {
        _BaseColor ("Base Color", Color) = (0.82, 0.76, 0.64, 1)
        _Glossiness ("Smoothness", Range(0,1)) = 0.12
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        LOD 200

        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.0
        #include "UnityCG.cginc"

        fixed4 _BaseColor;
        half _Glossiness;
        float _BlueprintOn;
        float _BlueprintDesat;

        struct Input { float3 worldNormal; };

        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            fixed3 c = _BaseColor.rgb;
            if (_BlueprintOn > 0.5)
            {
                float lum = dot(c, float3(0.299, 0.587, 0.114));
                c = lerp(c, lum.xxx, saturate(_BlueprintDesat));
            }
            o.Albedo = c;
            o.Metallic = 0;
            o.Smoothness = _Glossiness;
            o.Alpha = 1;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
