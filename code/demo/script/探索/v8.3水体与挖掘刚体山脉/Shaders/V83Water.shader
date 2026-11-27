Shader "ExcavationV83/Water"
{
    Properties
    {
        _ShallowColor ("Shallow", Color) = (0.196, 0.800, 0.961, 1)
        _MidColor ("Mid", Color) = (0.047, 0.518, 0.800, 1)
        _DeepColor ("Deep", Color) = (0.027, 0.275, 0.502, 1)
        _SkyColor ("Sky", Color) = (0.651, 0.863, 0.976, 1)
        _FoamColor ("Foam", Color) = (0.918, 0.973, 1.0, 1)
        _SunDir ("Sun Dir", Vector) = (0.55, 0.82, 0.48, 0)
    }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Off

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            float4 _ShallowColor, _MidColor, _DeepColor, _SkyColor, _FoamColor;
            float4 _SunDir;
            float _V83Time;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float2 flow : TEXCOORD0;
                float2 depthInfo : TEXCOORD1; // x = 水深
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 worldPos : TEXCOORD0;
                float3 normal : TEXCOORD1;
                float2 flow : TEXCOORD2;
                float depth : TEXCOORD3;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.normal = normalize(UnityObjectToWorldNormal(v.normal));
                o.flow = v.flow;
                o.depth = v.depthInfo.x;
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
                float2 u = f * f * (3.0 - 2.0 * f);
                float a = hash21(i), b = hash21(i + float2(1.0, 0.0));
                float c = hash21(i + float2(0.0, 1.0)), d = hash21(i + float2(1.0, 1.0));
                return lerp(lerp(a, b, u.x), lerp(c, d, u.x), u.y);
            }

            float waveHeight(float2 uv, float t)
            {
                return vnoise(uv * 0.28 + float2(t * 0.45, -t * 0.35)) * 0.65
                     + vnoise(uv * 0.58 + float2(-t * 0.65, t * 0.52)) * 0.35;
            }

            float4 frag(v2f i) : SV_Target
            {
                if (i.depth < 0.012) discard;
                float t = _V83Time;
                float speed = length(i.flow);
                float cascadeBoost = smoothstep(0.25, 1.2, speed);
                float edgeAlpha = smoothstep(0.012, lerp(0.22, 0.08, cascadeBoost), i.depth);

                // 逐格流速平移会让相邻顶点的噪声采样错位，陡坡上叠出锯齿状纹理；
                // 改用全局缓流漂移，水流感由波纹与泡沫表达，画面干净无格点跳变。
                float2 advect = float2(0.34, -0.27) * t;
                float2 uv = i.worldPos.xz + advect;
                float eps = 0.6;
                float hC = waveHeight(uv, t);
                float hX = waveHeight(uv + float2(eps, 0.0), t);
                float hZ = waveHeight(uv + float2(0.0, eps), t);

                float rStr = lerp(0.14, 0.30, clamp(speed * 0.32, 0.0, 1.0));
                float3 rippleN = normalize(float3((hC - hX) * rStr, 1.0, (hC - hZ) * rStr));
                float3 N = normalize(lerp(normalize(i.normal), rippleN, 0.55));
                float3 V = normalize(_WorldSpaceCameraPos - i.worldPos);
                float3 L = normalize(_SunDir.xyz);
                float3 Hvec = normalize(L + V);

                float dMid = clamp(i.depth / 2.2, 0.0, 1.0);
                float dDeep = clamp((i.depth - 1.8) / 7.0, 0.0, 1.0);
                float3 baseCol = lerp(lerp(_ShallowColor.rgb, _MidColor.rgb, dMid), _DeepColor.rgb, dDeep);

                float ndotl = max(dot(N, L), 0.0);
                float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
                float spec = pow(max(dot(N, Hvec), 0.0), 70.0) * 0.55;

                float3 col = baseCol * (0.68 + 0.36 * ndotl);
                col = lerp(col, _SkyColor.rgb, clamp(fresnel * 0.22, 0.0, 0.26));
                col += float3(0.85, 0.96, 1.0) * spec;

                float foamNoise = vnoise(uv * 0.72 + float2(t * 0.75, -t * 0.55));
                float rapidFoam = smoothstep(0.85, 3.2, speed) * smoothstep(0.46, 0.82, foamNoise);
                float shoreFoam = (1.0 - smoothstep(0.04, 0.26, i.depth)) * smoothstep(0.68, 0.90, foamNoise) * 0.12;
                float foam = clamp(rapidFoam * 0.34 + shoreFoam, 0.0, 0.36);
                col = lerp(col, _FoamColor.rgb, foam);

                float alpha = edgeAlpha * lerp(0.64, 0.88, clamp(i.depth * 0.18 + cascadeBoost * 0.35 + foam * 0.25, 0.0, 1.0));
                return float4(col, alpha);
            }
            ENDCG
        }
    }
}
