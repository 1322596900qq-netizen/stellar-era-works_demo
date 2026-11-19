Shader "LittlePlanet/VertexColorLit"
{
    Properties
    {
        _Color ("Tint", Color) = (1,1,1,1)
        _Glossiness ("Smoothness", Range(0,1)) = 0.25
        _Metallic ("Metallic", Range(0,1)) = 0.0
        _UseVertexColor ("Use Vertex Color", Float) = 1
        _Radius ("Planet Radius (m)", Float) = 1000
        _WaterLevel ("Water Level (m)", Float) = -2.6
        _SandWidth ("Sand Band (m)", Float) = 20
        _SandColor ("Sand Color", Color) = (0.97, 0.90, 0.66, 1)
        _ShallowColor ("Shallow Water Tint", Color) = (0.28, 0.90, 0.86, 1)
        _RimStrength ("Atmosphere Rim", Range(0,2)) = 1
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 200

        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.5

        struct Input
        {
            float4 color : COLOR;     // v2.1：a = 归一化离岸距离（0~160m），陆地顶点填充
            float3 worldPos;
            float3 worldNormal;
        };

        fixed4 _Color;
        fixed4 _SandColor;
        fixed4 _ShallowColor;
        half _Glossiness;
        half _Metallic;
        float _UseVertexColor;
        float _Radius;
        float _WaterLevel;
        float _SandWidth;
        float _RimStrength;

        // 3D value noise：只用于岸线扰动，无需额外贴图资源（每像素约 8 次 hash）
        float hash31(float3 p)
        {
            p = frac(p * 0.3183099 + 0.1);
            p *= 17.0;
            return frac(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float vnoise(float3 x)
        {
            float3 i = floor(x);
            float3 f = frac(x);
            f = f * f * (3.0 - 2.0 * f);
            return lerp(
                lerp(lerp(hash31(i + float3(0, 0, 0)), hash31(i + float3(1, 0, 0)), f.x),
                     lerp(hash31(i + float3(0, 1, 0)), hash31(i + float3(1, 1, 0)), f.x), f.y),
                lerp(lerp(hash31(i + float3(0, 0, 1)), hash31(i + float3(1, 0, 1)), f.x),
                     lerp(hash31(i + float3(0, 1, 1)), hash31(i + float3(1, 1, 1)), f.x), f.y), f.z);
        }

        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            fixed4 c = _Color;
            if (_UseVertexColor > 0.5)
                c *= IN.color;

            // 逐像素岸线距离：顶点位置本身就带高程，直接用世界位置算，无需额外顶点数据
            float3 objPos = mul(unity_WorldToObject, float4(IN.worldPos, 1)).xyz;
            float h = length(objPos) - (_Radius + _WaterLevel);

            // 注意：不要在这里做“按高度扰动水线”。近岸地形坡度极小（约 1%），
            // 0.5m 的高度扰动会横向放大成几十上百米，水线处就会出现大片沙/水交错的斑驳。
            float s = h;

            // 戴森球式暖沙岸：窄亮黄沙带，向内直接渐变成鲜绿草地（不再经过卡其色草原带）
            // 关键：用孪生烘焙的“离岸距离”而不是高度，否则整块低平原都会被判成沙滩
            float landMask = smoothstep(-0.20, 0.20, s);
            float dist = IN.color.a * 160.0;
            dist += (vnoise(objPos * 0.018) - 0.5) * 22.0;   // 打断规则等距环，岸线更自然
            dist = max(dist, 0.0);
            float wSand = 1.0 - smoothstep(_SandWidth * 0.45, _SandWidth * 1.5, dist);
            c.rgb = lerp(c.rgb, _SandColor.rgb, wSand * landMask);

            // 水下：三条干净色带（极浅青绿 → 礁湖绿松石 → 深海饱和蓝）。
            // 0.35m 就完全转青绿，水线处不会残留一层“沙+水”混出来的灰绿过渡带。
            float wd = saturate(-s);
            float3 wShallow = float3(0.12, 0.76, 0.80);
            float3 wLagoon = float3(0.06, 0.62, 0.82);
            float3 wDeepCol = float3(0.02, 0.24, 0.58);
            float kShallow = smoothstep(0.02, 0.35, wd);
            float kLagoon = smoothstep(0.5, 3.5, wd);
            float kDeep = smoothstep(5.0, 22.0, wd);
            c.rgb = lerp(c.rgb, wShallow, kShallow * 0.96);
            c.rgb = lerp(c.rgb, wLagoon, kLagoon * 0.90);
            c.rgb = lerp(c.rgb, wDeepCol, kDeep * 0.95);

            // 焦散：降低频率与强度，避免远景水面出现一片白色颗粒噪点
            float ca1 = vnoise(objPos * 1.45 + float3(_Time.y * 0.06, 0.0, _Time.y * 0.04));
            float ca2 = vnoise(objPos * 1.18 - float3(_Time.y * 0.05, _Time.y * 0.03, 0.0));
            float caus = pow(saturate(1.0 - abs(ca1 - ca2) * 3.4), 4.0);
            float causMask = saturate((wd - 0.5) / 1.0) * saturate(1.0 - wd / 9.0);
            c.rgb += caus * 0.05 * causMask;

            // 草地色斑：三级尺度叠加，既有大块深浅分区，也有细碎变化（戴森球那种有层次的草地）
            float mott = vnoise(objPos * 0.011) * 0.5
                       + vnoise(objPos * 0.055) * 0.3
                       + vnoise(objPos * 0.16) * 0.2;
            c.rgb *= lerp(0.82, 1.12, mott);

            // v1.2.1 陡坡露岩：用插值法线算坡度，山脊清晰且不依赖顶点色分辨率
            float slope = 1.0 - saturate(dot(normalize(IN.worldNormal), normalize(objPos)));
            float rock = smoothstep(0.34, 0.56, slope);
            c.rgb = lerp(c.rgb, float3(0.34, 0.34, 0.36), rock * 0.55);

            // v3.0 大气边缘光：正面几乎为 0，掠射角越强越亮，模拟贴着一层淡蓝大气
            // 这是“戴森球行星”最标志性的一笔，不用后处理、不用第二套 Pass
            float3 viewDir = normalize(_WorldSpaceCameraPos - IN.worldPos);
            float rim = pow(1.0 - saturate(dot(normalize(IN.worldNormal), viewDir)), 5.0);

            o.Albedo = c.rgb;
            o.Metallic = _Metallic;
            o.Smoothness = _Glossiness;
            o.Emission = rim * float3(0.22, 0.58, 0.98) * 0.90 * _RimStrength;
            o.Alpha = c.a;
        }
        ENDCG
    }
    FallBack "Standard"
}









