Shader "Stellar/SkyGradient"
{
    Properties
    {
        _Top ("Top", Color) = (0.427, 0.616, 0.741, 1)
        _Mid ("Mid", Color) = (0.722, 0.824, 0.863, 1)
        _Bottom ("Bottom", Color) = (0.902, 0.933, 0.902, 1)
    }
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" }
        Cull Front
        ZWrite Off

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            fixed4 _Top, _Mid, _Bottom;

            struct appdata { float4 vertex : POSITION; };
            struct v2f { float4 pos : SV_POSITION; float3 dir : TEXCOORD0; };

            v2f vert (appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.dir = v.vertex.xyz;
                return o;
            }

            fixed4 frag (v2f i) : SV_Target
            {
                float h = clamp(normalize(i.dir).y, -1.0, 1.0);
                float3 c = h > 0.18
                    ? lerp(_Mid.rgb, _Top.rgb, saturate((h - 0.18) / 0.62))
                    : lerp(_Bottom.rgb, _Mid.rgb, saturate((h + 0.35) / 0.53));
                return fixed4(c, 1);
            }
            ENDCG
        }
    }
    FallBack Off
}
