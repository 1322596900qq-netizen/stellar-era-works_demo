Shader "IsometricCity/FlatVertex"
{
    // 平涂 + 顶点色 + 单一方向光：复刻 isometric-city「styled」风格的看相
    // （墙面按朝向明暗，屋顶/地面按太阳方向轻微明暗；斯图加特预设不投cast shadow）。
    Properties
    {
        _Ambient ("环境光", Range(0, 1)) = 0.70
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        Pass
        {
            Cull Back
            ZWrite On
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float4 color  : COLOR;
            };

            struct v2f
            {
                float4 pos   : SV_POSITION;
                float4 color : COLOR;
                float3 nrm   : TEXCOORD0;
            };

            float4 _IC_SunDir;   // 指向太阳的世界方向（单位向量）
            float _Ambient;

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.color = v.color;
                o.nrm = UnityObjectToWorldNormal(v.normal);
                return o;
            }

            float4 frag(v2f i) : SV_Target
            {
                float d = saturate(dot(normalize(i.nrm), _IC_SunDir.xyz));
                float l = _Ambient + (1.0 - _Ambient) * d;
                return float4(i.color.rgb * l, 1.0);
            }
            ENDCG
        }
    }
}
