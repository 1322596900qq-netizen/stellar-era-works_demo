Shader "LittlePlanet/TreeVertexColor"
{
    Properties
    {
        _Color ("Tint", Color) = (1,1,1,1)
        _Shade ("Lambert Boost", Range(0.4, 1.2)) = 0.85
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        LOD 100
        // 树裙可能被绕序/观察角看到背面；双面保证「完整闭合」观感
        Cull Off

        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_fwdbase
            #include "UnityCG.cginc"
            #include "Lighting.cginc"
            #include "AutoLight.cginc"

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
                float3 worldN : TEXCOORD0;
                SHADOW_COORDS(1)
            };

            fixed4 _Color;
            half _Shade;

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.color = v.color * _Color;
                o.worldN = UnityObjectToWorldNormal(v.normal);
                TRANSFER_SHADOW(o);
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 n = normalize(i.worldN);
                float3 l = normalize(_WorldSpaceLightPos0.xyz);
                float ndl = saturate(dot(n, l));
                // Foundation 式 soft-toon：半兰伯特压对比，保留顶点色梯度
                float wrap = ndl * 0.55 + 0.45;
                float atten = SHADOW_ATTENUATION(i);
                float3 ambient = ShadeSH9(float4(n, 1));
                float3 lit = i.color.rgb * (ambient + _LightColor0.rgb * wrap * atten * _Shade);
                return fixed4(lit, 1);
            }
            ENDCG
        }
    }
    FallBack "Diffuse"
}
