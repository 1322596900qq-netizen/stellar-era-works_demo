Shader "LittlePlanet/AtmosphereShell"
{
    // 从太空看星球时的大气边缘光：只渲染朝前的壳层，菲涅尔在星球边缘最强。
    // 参考戴森球：星球轮廓外一圈亮青色辉光，向太阳一侧更亮、晨昏线偏暖。
    Properties
    {
        _DayColor ("Day Rim", Color) = (0.35, 0.66, 1.0, 1)
        _NightColor ("Night Rim", Color) = (0.05, 0.12, 0.35, 1)
        _SunsetColor ("Sunset Rim", Color) = (1.0, 0.66, 0.36, 1)
        _Intensity ("Intensity", Range(0, 3)) = 1.0
        _Power ("Rim Power", Range(0.5, 8)) = 2.6
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        Blend One One
        ZWrite Off
        Cull Back

        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            #include "Lighting.cginc"

            fixed4 _DayColor;
            fixed4 _NightColor;
            fixed4 _SunsetColor;
            half _Intensity;
            half _Power;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 wpos : TEXCOORD0;
                float3 wn : TEXCOORD1;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.wpos = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.wn = UnityObjectToWorldNormal(v.normal);
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 N = normalize(i.wn);
                float3 V = normalize(_WorldSpaceCameraPos - i.wpos);
                float3 L = normalize(_WorldSpaceLightPos0.xyz);

                // 边缘最强：球心方向几乎为 0，只在轮廓处发光
                float rim = pow(1.0 - saturate(dot(N, V)), _Power);

                float sd = saturate(dot(N, L));
                float3 day = lerp(_NightColor.rgb, _DayColor.rgb, 0.28 + 0.72 * sd);
                // 晨昏线附近偏暖
                float term = saturate(1.0 - abs(sd - 0.16) / 0.24);
                day = lerp(day, _SunsetColor.rgb, term * 0.35);

                float3 col = day * rim * _Intensity;
                return fixed4(col, 1);
            }
            ENDCG
        }
    }
    FallBack Off
}
