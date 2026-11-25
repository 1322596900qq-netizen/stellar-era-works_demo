// 星球网格 Demo：可建造空间的半透明壳层（上空间顶盖 / 地下分层壳 / 基岩内壳通用，审核修订版）。
// 修订：新增 VFACE 背面衰减（_BackfaceAtten），让多层壳层叠放时正面清晰、背面退隐不杂乱。
Shader "StellarEra/PlanetGridShell"
{
    Properties
    {
        _TintColor ("Tint", Color) = (0.18, 0.62, 1.0, 1)
        _LineColor ("Line Color", Color) = (0.45, 0.92, 1.0, 1)
        _BandColor ("Band Line Color", Color) = (1.0, 0.74, 0.32, 1)
        _RimColor ("Rim Color", Color) = (0.35, 0.85, 1.0, 1)
        _Alpha ("Shell Alpha", Float) = 0.05
        _LineIntensity ("Line Intensity", Float) = 0.30
        _BandIntensity ("Band Intensity", Float) = 0.24
        _RimPower ("Rim Power", Float) = 2.2
        _RimIntensity ("Rim Intensity", Float) = 0.55
        _FineWidth ("Fine Width px", Float) = 1.0
        _ChunkWidth ("Chunk Width px", Float) = 1.4
        _BandWidth ("Band Width px", Float) = 2.0
        _BackfaceAtten ("Backface Attenuation", Range(0.0, 1.0)) = 0.20
        _ZoneColor ("Region Color (reserved)", Color) = (1.0, 0.22, 0.16, 1)
        _ZoneStrength ("Region Color Strength", Range(0.0, 1.0)) = 0.0
    }

    SubShader
    {
        Tags { "Queue"="Transparent+20" "RenderType"="Transparent" "IgnoreProjector"="True" }

        Pass
        {
            Blend One One
            ZWrite Off
            ZTest LEqual
            Cull Off

            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            #include "PlanetGridCommon.cginc"

            fixed4 _TintColor;
            fixed4 _LineColor;
            fixed4 _BandColor;
            fixed4 _RimColor;
            float _Alpha;
            float _LineIntensity;
            float _BandIntensity;
            float _RimPower;
            float _RimIntensity;
            float _BackfaceAtten;
            fixed4 _ZoneColor;
            float _ZoneStrength;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 dir : TEXCOORD0;
                float3 worldPos : TEXCOORD1;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.dir = v.normal;
                o.worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
                return o;
            }

            fixed4 frag(v2f i, fixed facing : VFACE) : SV_Target
            {
                float sideAtten = facing > 0 ? 1.0 : _BackfaceAtten;
                if (sideAtten <= 0.001) discard;

                float3 dir = normalize(i.dir);
                GridMask g = SamplePlanetGrid(dir);

                float3 viewDir = normalize(_WorldSpaceCameraPos - i.worldPos);
                float ndotv = abs(dot(dir, viewDir));
                float rim = pow(1.0 - ndotv, _RimPower);

                // 压低边缘菲涅尔：远景极点/轮廓不再过曝糊白；网格线仍靠 g.chunk / g.band 显形。
                float3 col = _TintColor.rgb * _Alpha * (0.05 + 0.55 * rim);
                col += _LineColor.rgb * saturate(max(g.chunk, g.fine * 0.5)) * _LineIntensity;
                col += _BandColor.rgb * saturate(g.band) * _BandIntensity;
                col += _RimColor.rgb * rim * _RimIntensity * 0.55;
                // 预留：后续划定下挖区 / 上堆区时，由 C# 写 _ZoneStrength 与 _ZoneColor。
                col = lerp(col, _ZoneColor.rgb * (0.35 + rim * 0.8), saturate(_ZoneStrength) * 0.75);
                col *= sideAtten;

                float a = saturate(_Alpha * (0.30 + rim * 0.55) + g.chunk * _LineIntensity * 0.7
                                   + g.band * _BandIntensity + rim * _RimIntensity * 0.18) * sideAtten;
                return fixed4(col, a);
            }
            ENDCG
        }
    }
    FallBack Off
}
