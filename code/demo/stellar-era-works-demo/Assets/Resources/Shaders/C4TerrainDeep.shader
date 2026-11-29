Shader "StellarEra/C4TerrainDeep"
{
    Properties
    {
        _ShowOverlay ("Show Overlay", Float) = 0
        _IsRock ("Is Rock (1=Rock, 0=Soil)", Float) = 1
        _CellSize ("Cell Size", Float) = 2
        _LightDir ("Light Dir", Vector) = (0.55, 0.82, 0.48, 0)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            float _ShowOverlay;
            float _IsRock;
            float _CellSize;
            float4 _LightDir;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float4 color : COLOR;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 worldPos : TEXCOORD0;
                float3 worldNormal : TEXCOORD1;
                float soil : TEXCOORD2;
                float slopeDeg : TEXCOORD3;
            };

            float hash21(float2 p)
            {
                p = frac(p * float2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return frac(p.x * p.y);
            }

            float vnoise(float2 p)
            {
                float2 i = floor(p);
                float2 f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                float a = hash21(i);
                float b = hash21(i + float2(1.0, 0.0));
                float c = hash21(i + float2(0.0, 1.0));
                float d = hash21(i + float2(1.0, 1.0));
                return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
            }

            float fbm2(float2 p)
            {
                return vnoise(p) * 0.55 + vnoise(p * 2.1 + 7.3) * 0.30 + vnoise(p * 4.5 + 19.1) * 0.15;
            }

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.worldNormal = UnityObjectToWorldNormal(v.normal);
                o.soil = v.color.r;
                o.slopeDeg = v.color.g * 90.0;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 n = normalize(i.worldNormal);
                float3 L = normalize(_LightDir.xyz);
                float ndl = max(dot(n, L), 0.0);

                // 完整 0°~180° 坡度角（包含 90° 垂直壁与 >90° 倒悬洞顶）
                float geomSlopeDeg = degrees(acos(clamp(n.y, -1.0, 1.0)));
                float effectiveSlope = max(i.slopeDeg, geomSlopeDeg);

                float nMacro = fbm2(i.worldPos.xz * 0.065 + float2(i.worldPos.y * 0.04, 0.0));
                float nDetail = fbm2(i.worldPos.xz * 0.32 + float2(0.0, i.worldPos.y * 0.12));

                float3 grassCol = lerp(float3(0.30, 0.48, 0.24), float3(0.40, 0.56, 0.29), nMacro);
                float3 rockCol = lerp(float3(0.32, 0.34, 0.36), float3(0.49, 0.50, 0.52), 0.45 + 0.55 * nDetail);
                float3 soilCol = lerp(float3(0.50, 0.36, 0.20), float3(0.74, 0.56, 0.33), 0.45 + 0.55 * nDetail);
                float3 earthCol = lerp(soilCol, rockCol, saturate(_IsRock));

                float slopeExpose = smoothstep(18.0, 36.0, effectiveSlope);
                float caveMask = 1.0 - smoothstep(-0.1, 0.35, n.y);
                float earthMask = saturate(max(max(i.soil, slopeExpose), caveMask));
                float3 albedo = lerp(grassCol, earthCol, earthMask);

                // 纯干燥陆地：无海床变黑、无深度截断，深坑内保持柔和基础照明便于看清结构
                float ao = lerp(0.58, 1.0, smoothstep(-0.6, 0.55, n.y));
                float3 lit = albedo * ((0.44 + 0.18 * saturate(n.y)) * ao + 0.58 * ndl * ao);

                // 坡度视图：全深度（含负高程 -294m）与全角度（含 >=90° 陡壁/倒悬）全部绘制格子与红黄标色！
                if (_ShowOverlay > 0.5)
                {
                    float cell = max(_CellSize, 0.1);
                    float2 gXZ = abs(frac(i.worldPos.xz / cell - 0.5) - 0.5);
                    float gY = abs(frac(i.worldPos.y / cell - 0.5) - 0.5);
                    float lineXZ = 1.0 - smoothstep(0.015, 0.05, min(gXZ.x, gXZ.y));
                    float lineY = 1.0 - smoothstep(0.015, 0.05, gY);
                    // 陡壁自动叠加 Y 轴水平网格线，深坑内部格子清晰可见
                    float steepBlend = smoothstep(40.0, 70.0, effectiveSlope);
                    float gridLine = max(lineXZ, lineY * steepBlend);

                    if (effectiveSlope > 45.0)
                    {
                        float3 redCol = float3(0.95, 0.18, 0.16);
                        lit = lerp(lit, redCol, 0.38);
                        lit = lerp(lit, redCol, gridLine * 0.48);
                    }
                    else if (effectiveSlope >= 15.0)
                    {
                        float3 yelCol = float3(0.98, 0.84, 0.16);
                        lit = lerp(lit, yelCol, 0.30);
                        lit = lerp(lit, yelCol, gridLine * 0.36);
                    }
                    else
                    {
                        lit = lerp(lit, float3(0.95, 0.98, 1.0), gridLine * 0.24);
                    }
                }

                return fixed4(lit, 1.0);
            }
            ENDCG
        }
    }
    FallBack "Diffuse"
}
