Shader "ExcavationV83/Terrain"
{
    Properties
    {
        _LightDir ("Sun Dir", Vector) = (0.55, 0.82, 0.48, 0)
        _ShowOverlay ("Show Slope Overlay", Float) = 0
        _CellSize ("Overlay Cell Size", Float) = 4
        _IsRock ("Is SDF Rock", Float) = 1
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        Cull Off

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            float4 _LightDir;
            float _ShowOverlay;
            float _CellSize;
            float _IsRock;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float2 uv : TEXCOORD0; // uv.x = 土壤暴露度
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 worldPos : TEXCOORD0;
                float3 normal : TEXCOORD1;
                float soil : TEXCOORD2;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.normal = normalize(UnityObjectToWorldNormal(v.normal));
                o.soil = v.uv.x;
                return o;
            }

            float hash21(float2 p)
            {
                p = frac(p * float2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return frac(p.x * p.y);
            }

            float vnoise(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                float a = hash21(i), b = hash21(i + float2(1.0, 0.0));
                float c = hash21(i + float2(0.0, 1.0)), d = hash21(i + float2(1.0, 1.0));
                return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
            }

            float fbm2(float2 p)
            {
                return vnoise(p) * 0.55 + vnoise(p * 2.1 + 7.3) * 0.30 + vnoise(p * 4.5 + 19.1) * 0.15;
            }

            float4 frag(v2f i) : SV_Target
            {
                float3 n = normalize(i.normal);
                float3 L = normalize(_LightDir.xyz);
                float ndl = max(dot(n, L), 0.0);
                float slopeDeg = degrees(acos(clamp(n.y, -1.0, 1.0)));

                float nMacro = fbm2(i.worldPos.xz * 0.065);
                float nDetail = fbm2(i.worldPos.xz * 0.32);

                float3 grassCol = lerp(float3(0.30, 0.48, 0.24), float3(0.40, 0.56, 0.29), nMacro);
                float3 sandCol = float3(0.70, 0.63, 0.46);
                float3 seabedCol = float3(0.26, 0.38, 0.43);

                float3 rockA = float3(0.38, 0.39, 0.40);
                float3 rockB = float3(0.49, 0.49, 0.47);
                float3 rockC = float3(0.29, 0.30, 0.32);
                float3 rockCol = lerp(rockC, lerp(rockA, rockB, nMacro), 0.45 + 0.55 * nDetail);

                float3 soilA = float3(0.66, 0.50, 0.28);
                float3 soilB = float3(0.78, 0.61, 0.36);
                float3 soilC = float3(0.52, 0.38, 0.20);
                float3 soilCol = lerp(soilC, lerp(soilA, soilB, nMacro), 0.45 + 0.55 * nDetail);

                float rockBlend = _IsRock * smoothstep(2.8, 7.5, i.worldPos.y);
                float3 mountainCol = lerp(soilCol, rockCol, rockBlend);

                float slopeExpose = smoothstep(lerp(18.0, 26.0, _IsRock), lerp(36.0, 44.0, _IsRock), slopeDeg);
                float caveMask = 1.0 - smoothstep(-0.1, 0.35, n.y);
                float earthMask = clamp(max(max(i.soil * 0.88, slopeExpose), caveMask), 0.0, 1.0);
                float3 landCol = lerp(grassCol, mountainCol, earthMask);

                float3 albedo = landCol;
                if (i.worldPos.y < 1.2) albedo = lerp(sandCol, landCol, smoothstep(-0.6, 1.2, i.worldPos.y));
                if (i.worldPos.y < -0.6) albedo = lerp(seabedCol, sandCol, smoothstep(-3.0, -0.6, i.worldPos.y));

                float ao = lerp(0.46, 1.0, smoothstep(-0.6, 0.55, n.y));
                float skyFill = (0.30 + 0.18 * max(0.0, n.y)) * ao;
                float3 lit = albedo * (skyFill + 0.74 * ndl * ao);

                if (_ShowOverlay > 0.5 && i.worldPos.y > 0.1 && n.y > 0.05)
                {
                    float2 g = abs(frac(i.worldPos.xz / _CellSize - 0.5) - 0.5);
                    float gridLine = 1.0 - smoothstep(0.012, 0.045, min(g.x, g.y));
                    if (slopeDeg > 45.0)
                    {
                        float3 redCol = float3(0.94, 0.20, 0.18);
                        lit = lerp(lit, redCol, 0.30);
                        lit = lerp(lit, redCol, gridLine * 0.40);
                    }
                    else if (slopeDeg >= 15.0)
                    {
                        float3 yelCol = float3(0.98, 0.84, 0.16);
                        lit = lerp(lit, yelCol, 0.30);
                        lit = lerp(lit, yelCol, gridLine * 0.36);
                    }
                    else
                    {
                        lit = lerp(lit, float3(0.95, 0.98, 1.0), gridLine * 0.22);
                    }
                }

                return float4(lit, 1.0);
            }
            ENDCG
        }
    }
}
