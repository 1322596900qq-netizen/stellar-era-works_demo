Shader "LittlePlanet/SkyDome"
{
    // 地面视角的天空穹顶：始终跟随相机、画在背景层，地形会盖住下半部分。
    // 天顶深蓝 → 地平线浅青，太阳方向加一圈暖白光晕；随高度上升整体淡出到黑色太空。
    Properties
    {
        _ZenithColor ("Zenith", Color) = (0.10, 0.32, 0.78, 1)
        _HorizonColor ("Horizon", Color) = (0.62, 0.82, 0.95, 1)
        _HazeColor ("Ground Haze", Color) = (0.78, 0.86, 0.90, 1)
        _SunColor ("Sun Glow", Color) = (1.0, 0.94, 0.78, 1)
        _SunDir ("Sun Dir", Vector) = (0, 1, 0, 0)
        _UpDir ("Planet Up", Vector) = (0, 1, 0, 0)
        _Fade ("Fade", Range(0, 1)) = 1
        _Exponent ("Zenith Exponent", Range(0.3, 3)) = 0.7
        _SunHalo ("Sun Halo", Range(0, 3)) = 0.5
    }
    SubShader
    {
        Tags { "Queue"="Background-10" "RenderType"="Background" "IgnoreProjector"="True" }
        Cull Front
        ZWrite Off
        ZTest Always
        Blend SrcAlpha OneMinusSrcAlpha

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"

            fixed4 _ZenithColor;
            fixed4 _HorizonColor;
            fixed4 _HazeColor;
            fixed4 _SunColor;
            float4 _SunDir;
            float4 _UpDir;
            half _Fade;
            half _Exponent;
            half _SunHalo;

            struct appdata
            {
                float4 vertex : POSITION;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 wpos : TEXCOORD0;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.wpos = mul(unity_ObjectToWorld, v.vertex).xyz;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 dir = normalize(i.wpos - _WorldSpaceCameraPos);
                float3 up = normalize(_UpDir.xyz);
                float3 sun = normalize(_SunDir.xyz);

                float h = dot(dir, up);
                // 天顶 ↔ 地平线
                float t = pow(saturate(h), _Exponent);
                float3 col = lerp(_HorizonColor.rgb, _ZenithColor.rgb, t);
                // 地平线以下的地面霾（正常被地形盖住，低视角时防止露黑边）
                col = lerp(_HazeColor.rgb, col, saturate(h * 8.0 + 0.10));

                // 太阳圆盘 + 两层光晕
                float sd = saturate(dot(dir, sun));
                float disk = pow(sd, 900.0);
                float halo = pow(sd, 24.0) * 0.22 + pow(sd, 6.0) * 0.06;
                col += _SunColor.rgb * (disk * 2.2 + halo) * _SunHalo * saturate(_Fade);

                return fixed4(col, _Fade);
            }
            ENDCG
        }
    }
    FallBack Off
}
