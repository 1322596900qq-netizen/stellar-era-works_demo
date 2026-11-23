// Demo3 星球建造网格线：不受光的叠加发光线，按相机距离自动淡出（远景抽稀）。
Shader "StellarEra/PlanetGridLine"
{
    Properties
    {
        _Color ("Tint", Color) = (0.45, 1, 0.65, 1)
        _Intensity ("Intensity", Float) = 1
        _FadeStart ("Fade Start Distance", Float) = 100000
        _FadeEnd ("Fade End Distance", Float) = 200000
    }

    SubShader
    {
        Tags { "Queue"="Transparent+10" "RenderType"="Transparent" "IgnoreProjector"="True" }
        Blend SrcAlpha One
        ZWrite Off
        ZTest LEqual
        Cull Off

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            fixed4 _Color;
            float _Intensity;
            float _FadeStart;
            float _FadeEnd;

            struct appdata
            {
                float4 vertex : POSITION;
                fixed4 color : COLOR;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                fixed4 color : COLOR;
                float fade : TEXCOORD0;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                float3 worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
                float d = distance(_WorldSpaceCameraPos, worldPos);
                o.fade = saturate((_FadeEnd - d) / max(_FadeEnd - _FadeStart, 1.0));
                o.color = v.color * _Color;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                fixed4 c = i.color;
                c.a *= i.fade * _Intensity;
                return c;
            }
            ENDCG
        }
    }
}
