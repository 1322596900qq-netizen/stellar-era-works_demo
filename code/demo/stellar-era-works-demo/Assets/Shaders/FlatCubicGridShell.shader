Shader "StellarEra/FlatCubicGridShell"
{
    Properties
    {
        _Color ("Tint", Color) = (0.4, 0.75, 1, 0.18)
        _CellSize ("Cell Size", Float) = 4
        _LineWidth ("Line Width", Float) = 0.06
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Off
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            float4 _Color;
            float _CellSize;
            float _LineWidth;

            struct appdata { float4 vertex : POSITION; };
            struct v2f { float4 pos : SV_POSITION; float3 world : TEXCOORD0; };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.world = mul(unity_ObjectToWorld, v.vertex).xyz;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float cell = max(_CellSize, 0.001);
                float3 p = i.world / cell;
                float3 f = abs(frac(p) - 0.5);
                float halfW = max(_LineWidth, 0.001);
                float wx = 1.0 - smoothstep(0.0, halfW, f.x);
                float wz = 1.0 - smoothstep(0.0, halfW, f.z);
                float wy = 1.0 - smoothstep(0.0, halfW * 0.8, f.y);
                float gridMask = saturate(max(max(wx, wz), wy * 0.35));
                fixed4 c = _Color;
                c.a *= gridMask;
                // discard empty cells so terrain/buildings show through
                clip(c.a - 0.01);
                return c;
            }
            ENDCG
        }
    }
    FallBack Off
}
