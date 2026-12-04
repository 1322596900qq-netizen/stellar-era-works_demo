// 星球网格 Demo：不透明地表 + 片元程序化经纬网格（细格 / Chunk 边 / 纬带界 / 主经线）。
// 网格全部在片元里画，不生成逐格几何；远景按 fwidth 自动淡出细格，避免摩尔纹。
Shader "StellarEra/PlanetGridSurface"
{
    Properties
    {
        _BaseColor ("Base Color", Color) = (0.016, 0.038, 0.068, 1)
        _BaseColor2 ("Base Color 2", Color) = (0.034, 0.075, 0.118, 1)
        _FineColor ("Fine Line Color", Color) = (0.26, 0.70, 0.95, 1)
        _ChunkColor ("Chunk Line Color", Color) = (0.52, 0.94, 1.0, 1)
        _BandColor ("Band Line Color", Color) = (1.0, 0.70, 0.28, 1)
        _SpokeColor ("Spoke Color", Color) = (0.34, 0.86, 0.95, 1)
        _RimColor ("Rim Color", Color) = (0.22, 0.60, 0.95, 1)
        _RimPower ("Rim Power", Float) = 3.2
        _RimIntensity ("Rim Intensity", Float) = 0.65
        _FineWidth ("Fine Width px", Float) = 1.0
        _ChunkWidth ("Chunk Width px", Float) = 1.8
        _BandWidth ("Band Width px", Float) = 2.4
        _FineIntensity ("Fine Intensity", Float) = 0.50
        _ChunkIntensity ("Chunk Intensity", Float) = 0.95
        _BandIntensity ("Band Intensity", Float) = 1.0
        _SpokeIntensity ("Spoke Intensity", Float) = 0.55
    }

    SubShader
    {
        Tags { "Queue"="Geometry" "RenderType"="Opaque" "IgnoreProjector"="True" }

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            #include "PlanetGridCommon.cginc"

            fixed4 _BaseColor;
            fixed4 _BaseColor2;
            fixed4 _FineColor;
            fixed4 _ChunkColor;
            fixed4 _BandColor;
            fixed4 _SpokeColor;
            fixed4 _RimColor;
            float _RimPower;
            float _RimIntensity;
            float _FineIntensity;
            float _ChunkIntensity;
            float _BandIntensity;
            float _SpokeIntensity;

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

            fixed4 frag(v2f i) : SV_Target
            {
                float3 dir = normalize(i.dir);
                GridMask g = SamplePlanetGrid(dir);

                // 底色：按纬度带做极轻微的明暗分层，避免整球一片死色
                float3 base = lerp(_BaseColor.rgb, _BaseColor2.rgb, g.bandNorm * 0.65);

                float3 col = base;
                col = lerp(col, _FineColor.rgb, saturate(g.fine) * _FineIntensity);
                col = lerp(col, _ChunkColor.rgb, saturate(g.chunk) * _ChunkIntensity);
                col = lerp(col, _SpokeColor.rgb, saturate(g.spoke) * _SpokeIntensity);
                col = lerp(col, _BandColor.rgb, saturate(g.band) * _BandIntensity);

                // 边缘菲涅尔：让球体轮廓有一层大气感，也让"球是球"读得出来
                float3 viewDir = normalize(_WorldSpaceCameraPos - i.worldPos);
                float rim = pow(saturate(1.0 - dot(dir, viewDir)), _RimPower);
                col += _RimColor.rgb * rim * _RimIntensity;

                return fixed4(col, 1.0);
            }
            ENDCG
        }
    }
    FallBack "Diffuse"
}
