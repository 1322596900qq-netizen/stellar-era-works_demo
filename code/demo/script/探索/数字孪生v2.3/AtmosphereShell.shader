Shader "LittlePlanet/AtmosphereShell"
{
    // 太空视角的大气辉光：不是"一层壳"，而是从星球边缘向外平滑衰减的蓝色微光。
    // 做法：面向相机的公告板，按"视线与行星中心的夹角"计算衰减，
    // 行星本体通过深度测试自然遮挡内侧，所以只看到边缘向外的柔和光晕。
    Properties
    {
        _DayColor ("Day Glow", Color) = (0.30, 0.60, 1.0, 1)
        _NightColor ("Night Glow", Color) = (0.04, 0.10, 0.30, 1)
        _SunsetColor ("Sunset Glow", Color) = (0.95, 0.60, 0.38, 1)
        _Intensity ("Intensity", Range(0, 3)) = 0.95
        _Width ("Glow Width (x planet radius)", Range(0.05, 1.5)) = 0.40
        _Power ("Falloff Power", Range(0.5, 6)) = 2.2
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        Blend One One
        ZWrite Off
        ZTest LEqual
        Cull Off

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"

            fixed4 _DayColor;
            fixed4 _NightColor;
            fixed4 _SunsetColor;
            half _Intensity;
            half _Width;
            half _Power;

            float4 _PlanetCenter;
            float _PlanetRadius;
            float4 _SunDir;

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
                float3 center = _PlanetCenter.xyz;
                float3 toCenter = center - _WorldSpaceCameraPos;
                float D = length(toCenter);
                float3 cd = toCenter / max(D, 1e-4);
                float3 dir = normalize(i.wpos - _WorldSpaceCameraPos);

                // 视线与行星中心的夹角
                float alpha = acos(clamp(dot(dir, cd), -1.0, 1.0));
                // 行星角半径
                float theta = asin(clamp(_PlanetRadius / max(D, _PlanetRadius), 0.0, 1.0));

                // 0 = 行星边缘，1 = 辉光外缘；平滑衰减到 0，没有硬边
                float t = saturate((alpha - theta) / max(theta * _Width, 1e-5));
                float glow = pow(1.0 - t, _Power);

                // 向阳侧更亮，晨昏线偏暖，夜侧保留一点微光
                float3 n = normalize(i.wpos - center);
                float sd = dot(n, normalize(_SunDir.xyz));
                float lit = lerp(0.30, 1.0, saturate(sd * 0.5 + 0.5));
                float3 col = lerp(_NightColor.rgb, _DayColor.rgb, saturate(sd * 0.5 + 0.5));
                float term = saturate(1.0 - abs(sd) / 0.22);
                col = lerp(col, _SunsetColor.rgb, term * 0.45);

                return fixed4(col * glow * lit * _Intensity, 1);
            }
            ENDCG
        }
    }
    FallBack Off
}
