Shader "IsometricCity/FlatLayerVertex"
{
    // 扁平地表专用（地面/地块/道路/标线/铁路）：全部落在 y=0，靠 RenderQueue + 三角形写入顺序做纯画家算法。
    // ZWrite Off + ZTest LEqual：不写深度、不与同层共面几何打架；建筑等立体层随后用 ZWrite On 压上来。
    // RenderType 设为 Opaque（无 Alpha Blend，输出 alpha=1），避免后续挂深度图/SSAO/描边 ReplacementShader 时被跳过。
    Properties
    {
        _Ambient ("环境光", Range(0, 1)) = 0.70
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry+10" "IgnoreProjector" = "True" }
        Pass
        {
            Cull Back
            ZWrite Off
            ZTest LEqual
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

            float4 _IC_SunDir;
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
