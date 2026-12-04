Shader "Stellar/BlockVillager"
{
    Properties
    {
        _Tint ("Tint", Color) = (1,1,1,1)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        LOD 200

        CGPROGRAM
        #pragma surface surf BlockLambert vertex:vert addshadow
        #pragma multi_compile_instancing
        #pragma target 3.5

        fixed4 _Tint;

        struct Input { float4 vcol : COLOR; };

        void vert (inout appdata_full v)
        {
            v.color = v.color;
        }

        half4 LightingBlockLambert (SurfaceOutput s, half3 lightDir, half atten)
        {
            half ndl = max(0, dot(s.Normal, lightDir));
            half4 c;
            c.rgb = s.Albedo * _Tint.rgb * _LightColor0.rgb * (ndl * atten);
            c.a = 1;
            return c;
        }

        void surf (Input IN, inout SurfaceOutput o)
        {
            o.Albedo = IN.vcol.rgb;
            o.Alpha = 1;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
