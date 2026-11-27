Shader "StellarEra/PathV8TerrainVertex"
{
    Properties
    {
        _CellSize ("Grid Cell Size (m)", Float) = 4.0
        _OverlayAlpha ("Passability Overlay Alpha", Range(0, 1)) = 0.30
        _GridLineWidth ("Grid Border Width", Range(0.01, 0.25)) = 0.06
        _ShowPassOverlay ("Show 2.5D Passability Overlay", Float) = 1.0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            #include "Lighting.cginc"

            float _CellSize;
            float _OverlayAlpha;
            float _GridLineWidth;
            float _ShowPassOverlay;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float4 color : COLOR; // rgb = terrain albedo, a = road mask (1 = medieval dirt road, 0 = natural)
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 worldPos : TEXCOORD0;
                float3 worldN : TEXCOORD1;
                fixed4 color : COLOR;
            };

            float hash21(float2 p)
            {
                p = frac(p * float2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return frac(p.x * p.y);
            }

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.worldN = UnityObjectToWorldNormal(v.normal);
                o.color = v.color;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 n = normalize(i.worldN);
                float3 l = normalize(_WorldSpaceLightPos0.xyz);
                float ndl = saturate(dot(n, l));

                // 1) Base terrain albedo + procedural medieval dirt road texture
                float3 baseCol = i.color.rgb;
                float roadMask = saturate(i.color.a);
                if (roadMask > 0.05)
                {
                    // Warm medieval packed-earth dirt grain + subtle worn rut variation
                    float grain = hash21(floor(i.worldPos.xz * 2.5)) * 0.12 - 0.06;
                    float pebble = hash21(floor(i.worldPos.xz * 0.7)) * 0.08 - 0.04;
                    float3 dirtCol = float3(0.56, 0.42, 0.26) + float3(grain + pebble, (grain + pebble) * 0.85, (grain + pebble) * 0.6);
                    baseCol = lerp(baseCol, dirtCol, roadMask);
                }
                else
                {
                    // Subtle grass/soil micro-variation so terrain does not look plastic
                    float gVar = hash21(floor(i.worldPos.xz * 0.5)) * 0.06 - 0.03;
                    baseCol += float3(gVar * 0.5, gVar, gVar * 0.4);
                }

                // Matte Lambert + soft trilight ambient (no plastic specular)
                float3 litCol = baseCol * (0.48 + 0.58 * ndl * _LightColor0.rgb);

                // 2) Captain-of-Industry style 2.5D surface-projected passability overlay (30% opacity + 4m cell border)
                if (_ShowPassOverlay > 0.5)
                {
                    // True slope angle from surface normal:
                    //   < 15 deg  -> White  (30% opacity, plains/walkable flat - NOT green since grass is green)
                    //   15..45 deg -> Yellow (30% opacity, walkable slope)
                    //   > 45 deg  -> Red    (30% opacity, steep cliff / chasm impassable)
                    float cosSlope = saturate(n.y);
                    float slopeDeg = degrees(acos(cosSlope));

                    float3 passCol;
                    if (slopeDeg < 15.0)
                        passCol = float3(0.96, 0.97, 0.98); // White for flat (<15°)
                    else if (slopeDeg <= 45.0)
                        passCol = float3(0.98, 0.84, 0.18); // Yellow for slope (15°~45°)
                    else
                        passCol = float3(0.92, 0.20, 0.18); // Red for steep cliff / chasm (>45°)

                    // Anti-aliased 4m x 4m surface grid cell outline via fwidth (zero moire!)
                    float2 uv = i.worldPos.xz / max(0.5, _CellSize);
                    float2 fw = max(fwidth(uv), float2(1e-4, 1e-4));
                    float2 g = abs(frac(uv - 0.5) - 0.5) / fw;
                    float lineDist = min(g.x, g.y);
                    float border = 1.0 - smoothstep(0.6, 1.8, lineDist);

                    // Distance fade for crisp far view without aliasing
                    float camDist = distance(_WorldSpaceCameraPos, i.worldPos);
                    float distFade = 1.0 - smoothstep(220.0, 620.0, camDist);

                    // 30% fill opacity on terrain surface + slightly crisper 4m cell border
                    float fillAlpha = _OverlayAlpha;
                    // On medieval dirt roads, keep overlay slightly lighter so the dirt road reads naturally
                    if (roadMask > 0.5 && slopeDeg < 15.0)
                        fillAlpha = _OverlayAlpha * 0.45;

                    float3 overlaid = lerp(litCol, passCol, fillAlpha);
                    float borderAlpha = border * distFade * (_OverlayAlpha * 1.45);
                    litCol = lerp(overlaid, passCol, saturate(borderAlpha));
                }

                return fixed4(litCol, 1.0);
            }
            ENDCG
        }
    }
    FallBack "Diffuse"
}
