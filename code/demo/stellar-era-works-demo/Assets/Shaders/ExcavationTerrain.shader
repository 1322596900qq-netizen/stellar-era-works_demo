Shader "StellarEra/ExcavationTerrain"
{
    Properties
    {
        _ShowOverlay ("Show Overlay", Float) = 1
        _CellSize ("Cell Size", Float) = 4
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            float _ShowOverlay;
            float _CellSize;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float4 color : COLOR;
            };
            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 world : TEXCOORD0;
                float3 worldN : TEXCOORD1;
                float soil : TEXCOORD2;
                float slopeDeg : TEXCOORD3;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.world = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.worldN = UnityObjectToWorldNormal(v.normal);
                o.soil = v.color.r;
                o.slopeDeg = v.color.g * 90.0;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 n = normalize(i.worldN);
                float ndl = saturate(dot(n, normalize(_WorldSpaceLightPos0.xyz)));
                float nLarge = frac(sin(dot(i.world.xz, float2(12.9898, 78.233))) * 43758.5453);
                float3 grassCol = lerp(float3(0.30, 0.49, 0.25), float3(0.38, 0.54, 0.28), nLarge);
                float3 loess = lerp(float3(0.46, 0.33, 0.20), float3(0.76, 0.58, 0.34), saturate(i.world.y * 0.08 + nLarge));
                float slopeExpose = smoothstep(18.0, 34.0, i.slopeDeg);
                float earthMask = saturate(max(i.soil, slopeExpose));
                float3 albedo = lerp(grassCol, loess, earthMask);
                float3 lit = albedo * (0.45 + 0.20 * n.y + 0.62 * ndl);

                if (_ShowOverlay > 0.5)
                {
                    float effectiveSlope = max(i.slopeDeg, degrees(acos(saturate(n.y))));
                    float2 cellUv = abs(frac(i.world.xz / max(_CellSize, 0.001) - 0.5) - 0.5);
                    float gridMask = 1.0 - smoothstep(0.012, 0.045, min(cellUv.x, cellUv.y));
                    if (effectiveSlope > 45.0)
                    {
                        float3 redCol = float3(0.94, 0.20, 0.18);
                        lit = lerp(lit, redCol, 0.30);
                        lit = lerp(lit, redCol, gridMask * 0.40);
                    }
                    else if (effectiveSlope >= 15.0)
                    {
                        float3 yelCol = float3(0.98, 0.84, 0.16);
                        lit = lerp(lit, yelCol, 0.30);
                        lit = lerp(lit, yelCol, gridMask * 0.36);
                    }
                    else
                    {
                        lit = lerp(lit, float3(0.95, 0.98, 1.0), gridMask * 0.22);
                    }
                }
                return fixed4(lit, 1);
            }
            ENDCG
        }
    }
    FallBack "Diffuse"
}
