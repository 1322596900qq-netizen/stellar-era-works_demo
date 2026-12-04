// 星球网格 Demo：X-Ray 透视地表（下空间模式用，审核修订版）。
// 修订：利用 VFACE 区分正背面并引入 _BackfaceAtten，正面保持清晰、背面柔和退后，消除"毛线球"杂乱感。
Shader "StellarEra/PlanetGridXray"
{
    Properties
    {
        _BaseColor ("Base Tint", Color) = (0.05, 0.16, 0.26, 1)
        _FineColor ("Fine Line Color", Color) = (0.30, 0.85, 1.0, 1)
        _ChunkColor ("Chunk Line Color", Color) = (0.70, 0.95, 1.0, 1)
        _BandColor ("Band Line Color", Color) = (1.0, 0.66, 0.25, 1)
        _SpokeColor ("Spoke Color", Color) = (0.45, 0.95, 1.0, 1)
        _FineWidth ("Fine Width px", Float) = 1.0
        _ChunkWidth ("Chunk Width px", Float) = 1.6
        _BandWidth ("Band Width px", Float) = 2.2
        _BodyAlpha ("Body Alpha", Float) = 0.04
        _FineIntensity ("Fine Intensity", Float) = 0.20
        _ChunkIntensity ("Chunk Intensity", Float) = 0.40
        _BandIntensity ("Band Intensity", Float) = 0.50
        _SpokeIntensity ("Spoke Intensity", Float) = 0.18
        _BackfaceAtten ("Backface Attenuation", Range(0.0, 1.0)) = 0.14
    }

    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }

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

            fixed4 _BaseColor;
            fixed4 _FineColor;
            fixed4 _ChunkColor;
            fixed4 _BandColor;
            fixed4 _SpokeColor;
            float _BodyAlpha;
            float _FineIntensity;
            float _ChunkIntensity;
            float _BandIntensity;
            float _SpokeIntensity;
            float _BackfaceAtten;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 dir : TEXCOORD0;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.dir = v.normal;
                return o;
            }

            fixed4 frag(v2f i, fixed facing : VFACE) : SV_Target
            {
                float sideAtten = facing > 0 ? 1.0 : _BackfaceAtten;
                if (sideAtten <= 0.001) discard;

                float3 dir = normalize(i.dir);
                GridMask g = SamplePlanetGrid(dir);

                float3 col = _BaseColor.rgb * _BodyAlpha;
                col += _FineColor.rgb * saturate(g.fine) * _FineIntensity;
                col += _ChunkColor.rgb * saturate(g.chunk) * _ChunkIntensity;
                col += _SpokeColor.rgb * saturate(g.spoke) * _SpokeIntensity;
                col += _BandColor.rgb * saturate(g.band) * _BandIntensity;
                col *= sideAtten;

                float a = saturate(_BodyAlpha + g.fine * _FineIntensity + g.chunk * _ChunkIntensity
                                   + g.band * _BandIntensity + g.spoke * _SpokeIntensity) * sideAtten;
                return fixed4(col, a);
            }
            ENDCG
        }
    }
    FallBack Off
}
