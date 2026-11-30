Shader "StellarEra/C4RubbleSolid"
{
    Properties
    {
        _IsRock ("Is Rock Powder (1=Rock, 0=Soil)", Float) = 1
        _LightDir ("Light Dir", Vector) = (0.55, 0.82, 0.48, 0)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        Cull Back
        ZWrite On

        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_fwdbase
            #include "UnityCG.cginc"
            #include "AutoLight.cginc"

            float _IsRock;
            float4 _LightDir;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 worldPos : TEXCOORD0;
                float3 worldNormal : TEXCOORD1;
                SHADOW_COORDS(2)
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

            float fbm(float2 p)
            {
                float v = 0.0;
                v += vnoise(p) * 0.55;
                v += vnoise(p * 2.13 + float2(7.1, 3.7)) * 0.30;
                v += vnoise(p * 4.37 + float2(15.3, 11.9)) * 0.15;
                return v;
            }

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.worldNormal = UnityObjectToWorldNormal(v.normal);
                TRANSFER_SHADOW(o);
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 n = normalize(i.worldNormal);

                // 多尺度平滑微凹凸（彻底去掉单像素椒盐白噪声贴纸感）
                float2 uv = i.worldPos.xz * 0.65 + float2(i.worldPos.y * 0.25, -i.worldPos.y * 0.18);
                float nMacro = fbm(uv * 0.45);
                float nMid = fbm(uv * 1.45);
                float hX = fbm(uv * 1.45 + float2(0.08, 0.0)) - nMid;
                float hZ = fbm(uv * 1.45 + float2(0.0, 0.08)) - nMid;
                float3 bumpN = normalize(n + float3(-hX * 1.6, 0.0, -hZ * 1.6));

                float3 lightDir = normalize(_LightDir.xyz);
                float ndl = saturate(dot(bumpN, lightDir));
                float shadow = SHADOW_ATTENUATION(i);

                // 硬岩：浅灰/青灰岩石粉末；软土：暖褐色松土
                float3 rockDark = float3(0.50, 0.52, 0.55);
                float3 rockLight = float3(0.76, 0.77, 0.79);
                float3 rockCol = lerp(rockDark, rockLight, saturate(nMacro * 0.65 + nMid * 0.45));

                float3 soilDark = float3(0.52, 0.37, 0.22);
                float3 soilLight = float3(0.76, 0.59, 0.36);
                float3 soilCol = lerp(soilDark, soilLight, saturate(nMacro * 0.65 + nMid * 0.45));

                float3 albedo = lerp(soilCol, rockCol, saturate(_IsRock));

                // 坡面与底部轻微环境遮蔽，增强 3D 闭合堆体厚重感
                float ao = lerp(0.68, 1.0, saturate(bumpN.y * 0.7 + 0.35));
                float3 lit = albedo * ((0.44 + 0.16 * saturate(bumpN.y)) * ao + 0.62 * ndl * (0.45 + 0.55 * shadow));
                return fixed4(lit, 1.0);
            }
            ENDCG
        }
        UsePass "Legacy Shaders/VertexLit/SHADOWCASTER"
    }
    FallBack "Diffuse"
}
