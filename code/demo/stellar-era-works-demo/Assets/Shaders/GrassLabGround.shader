Shader "LittlePlanet/GrassLabGround"
{
    // 草地实验室的地面：颜色与星球地表青色一致，仅做简单兰伯特 + 环境光，
    // 用来判断草叶与地面的衔接是否自然（不参与正式星球渲染）。
    Properties
    {
        _Color ("地面颜色", Color) = (0.55, 0.86, 0.32, 1)
        _LightScale ("光照强度", Range(0, 2)) = 0.70
        _AmbientBoost ("环境光增益", Range(0, 2)) = 0.35
    }
    SubShader
    {
        Tags { "Queue"="Geometry" "RenderType"="Opaque" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_fwdbase
            #include "UnityCG.cginc"
            #include "Lighting.cginc"

            fixed4 _Color;
            half _LightScale;
            half _AmbientBoost;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 n : TEXCOORD0;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.n = UnityObjectToWorldNormal(v.normal);
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 n = normalize(i.n);
                float ndl = saturate(dot(n, normalize(_WorldSpaceLightPos0.xyz)));
                fixed3 c = _Color.rgb * (UNITY_LIGHTMODEL_AMBIENT.rgb * (1.0 + _AmbientBoost) + _LightColor0.rgb * ndl * _LightScale);
                return fixed4(c, 1.0);
            }
            ENDCG
        }
    }
    FallBack Off
}
