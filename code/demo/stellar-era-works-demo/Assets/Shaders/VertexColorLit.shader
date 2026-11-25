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
        _MicroRelief ("Micro Relief (0=off)", Float) = 0
        _GrassCarpet ("Grass Carpet (0=off)", Float) = 1
        _ResMaskTex ("Resource Mask (R=forest G=fertile B=ore)", 2D) = "black" {}
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 200

        CGPROGRAM
        // 夜侧明暗只交给主平行光 + Standard；禁止 finalcolor/Albedo 再 × nightAmbFloor（会死黑）。
        // 树木夜侧偷光改走 PlanetTrees 着色器（行星径向 N·L），不在本地表 shader 二次压色。
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.5
        #include "PlanetGridCommon.cginc"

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
        float _MicroRelief;
        float _GrassCarpet;

        // ---- v3.6 资源层（全局 uniform，由 PlanetResourceLayerOverlay 每帧写入） ----
        // 不写进 Properties：没有材质属性值时，Shader.SetGlobal* 才能生效
        sampler2D _ResMaskTex;   // R=森林 G=肥沃度 B=矿脉（等距圆柱投影）
        float _ResLayerOn;       // 0/1 资源层开关
        float4 _ResLayerMask;    // x=森林 y=肥沃 z=矿脉 w=水

        // ---- Demo6 蓝图模式（全局 uniform，由 PlanetBlueprintOverlay 写入）----
        float _GridSurfaceOn;    // 0/1 地表网格叠加
        float _BlueprintOn;      // 0/1 蓝图模式
        float _BlueprintDesat;   // 0~1 去饱和比例
        float _BlueprintStyle;   // 1=蓝图银白网格；0=青色工程网格
        float _WorkLayerOn;      // 0/1 作业图占位层（后续可接真实作业数据）

        // ---- 伪太阳 / 晨昏（全局，由 CelestialLightingConfig.PushShaderGlobals 写入）----
        float4 _SunDir;
        float _DayNightLayerOn;
        float _DuskNdlHalfWidth;
        float _DuskNightStartNdl;
        float _DuskWarmBlend;
        float4 _DuskWarmTint;
        float _ShadeNdlLow;
        float _ShadeNdlHigh;
        // 夜侧明暗只交给平行光/Standard，不再用 _NightAmbFloor 改写 albedo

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
            dist += (vnoise(objPos * 0.018) - 0.5) * 12.0;   // 打断规则等距环，岸线更自然
            dist = max(dist, 0.0);
            float wSand = 1.0 - smoothstep(_SandWidth * 0.45, _SandWidth * 1.5, dist);
            c.rgb = lerp(c.rgb, _SandColor.rgb, wSand * landMask);

            // ---- v3.3 草地毯：让「绿色地面」在任何距离都读成铺满的草原 ----
            // v3.10 按像素跨度分级叠加 0.18m~6m 的草簇噪声：
            // 3D 草叶在 20m 外就窄于一个像素（0.3m 高、约 10° 顶角），60~450m 空中
            // 只能靠地表草绒读出「这里是草」。每一级噪声都在它小于 1.5 像素前淡出，不会混叠。
            float grassBiome = saturate((IN.color.g - IN.color.r) * 8.0) * landMask;
            if (_GrassCarpet > 0.5 && grassBiome > 0.002)
            {
                float px = max(length(fwidth(objPos)), 1e-4);   // 一个像素覆盖的世界尺寸（米）

                // 距离权重：越细的草绒越早淡出，保证任何高度都至少有两级在起作用
                float wA = saturate(1.0 - (px - 0.055) / 0.075);   // 0.18m 草绒，约 130m 内
                float wB = saturate(1.0 - (px - 0.120) / 0.170);   // 0.37m 草簇，约 300m 内
                float wC = saturate(1.0 - (px - 0.300) / 0.550);   // 0.90m 草簇，约 850m 内
                float wFar = saturate(1.0 - (px - 0.900) / 0.600); // 2.2m/6m 草团，约 1400m 外淡出

                float nA = vnoise(float3(objPos.x * 6.2, objPos.y * 4.0, objPos.z * 4.6) + 3.1);
                float nB = vnoise(float3(objPos.x * 3.6, objPos.y * 1.4, objPos.z * 2.0) + 9.7);
                float nC = vnoise(float3(objPos.x * 1.5, objPos.y * 0.8, objPos.z * 0.8) + 21.3);
                float nD = vnoise(objPos * 0.45 + 47.9);
                float nE = vnoise(objPos * 0.16 + 71.3);
                // 各向异性（xz 不同频率）让草簇沿一个方向拉长，读成被风吹伏的草缕，而不是圆斑
                float fuzz = (nA - 0.5) * 1.0 * wA
                           + (nB - 0.5) * 1.0 * wB
                           + (nC - 0.5) * 0.95 * wC
                           + ((nD - 0.5) * 0.85 + (nE - 0.5) * 0.55) * wFar;
                fuzz = clamp(fuzz, -1.0, 1.0);

                // 暗簇压深绿、亮簇偏黄绿。远景（wFar）压暗幅度砍掉，避免星球全景出现「泥斑/死青块」
                // 被误当成夜侧改色；近景仍保留可读草绒层次。
                float darkAmp = lerp(0.28, 0.10, saturate(wFar));
                float litAmp = lerp(0.70, 0.35, saturate(wFar));
                c.rgb *= 1.0 - saturate(-fuzz) * darkAmp * grassBiome;
                c.rgb = lerp(c.rgb, c.rgb * float3(1.10, 1.05, 0.80),
                             saturate(fuzz) * litAmp * grassBiome);
            }

            // v6.3：林地不再压深绿地色——树砍掉后地面应和普通草地一样；
            // 森林的视觉完全由树本身承担，资源层 UI（_ResLayerOn）另有自己的调色。

            // 水下：这里不再把地面涂成青绿色，只做“光在水中衰减”——
            // v3.1：衰减范围拉长到 40m，浅海几乎完整保留亮沙底（通透见底），
            // 只有真正深海（>45m）才逐渐压成深蓝；颜色层次交给半透明水面叠加。
            // 注意：wd 必须保留真实米数，之前用 saturate 把它夹到 1，导致整个水下衰减/深蓝渐变全部失效。
            float wd = max(0.0, -s);
            float atten = smoothstep(1.5, 25.0, wd);
            c.rgb *= lerp(1.0, 0.88, atten);
            // 深水海床：v2.4.1 只做轻微偏青的衰减，不再压成深藏青——
            // 海面看起来发黑发蓝的根因是海床 + 水体两层深蓝叠加，这里先把海床放亮。
            float deepT = smoothstep(4.0, 20.0, wd);
            c.rgb = lerp(c.rgb, float3(0.10, 0.28, 0.38), deepT * 0.60);

            // 焦散：只在水下浅中层，低频低幅，避免远景出现白色颗粒噪点
            float ca1 = vnoise(objPos * 1.45 + float3(_Time.y * 0.06, 0.0, _Time.y * 0.04));
            float ca2 = vnoise(objPos * 1.18 - float3(_Time.y * 0.05, _Time.y * 0.03, 0.0));
            float caus = pow(saturate(1.0 - abs(ca1 - ca2) * 3.4), 4.0);
            float causMask = saturate((wd - 0.5) / 1.0) * saturate(1.0 - wd / 30.0);
            c.rgb += caus * 0.045 * causMask;

            // 草地/海床色斑：三级尺度叠加。星球全景像素跨度大时压暗幅度砍掉，
            // 否则低频 mott 会在昼侧草绿上糊出「泥斑」。
            float mott = vnoise(objPos * 0.011) * 0.5
                       + vnoise(objPos * 0.055) * 0.3
                       + vnoise(objPos * 0.16) * 0.2;
            float mottPx = max(length(fwidth(objPos)), 1e-4);
            float mottFar = saturate((mottPx - 1.5) / 12.0); // >~1.5m/px 开始收
            float mottLo = lerp(0.90, 0.97, mottFar);
            float mottHi = lerp(1.05, 1.02, mottFar);
            c.rgb *= lerp(mottLo, mottHi, mott);

            // 水底沙纹：透过半透明水面能看见底部细碎纹理，水才有“可透视”的实感
            float sandDetail = vnoise(objPos * 0.14 + float3(0.0, 0.0, objPos.x * 0.03));
            c.rgb *= 1.0 + (sandDetail - 0.5) * 0.14 * (1.0 - landMask);

            // ---- v2.3 近景微起伏（5~10cm 级）----
            // 顶点间距 8.8m 表达不了厘米级起伏，这里用高频噪声的二维梯度伪造凹凸法线：
            // 只算明暗（不动真实法线，也不加贴图/顶点/绘制批次），近景地面立刻有密集凹凸；
            // 远处按像素尺寸自动淡出，星球全景视角零开销、零闪烁。
            if (_MicroRelief > 0.5)
            {
                float px = max(length(fwidth(objPos)) * 0.5, 1e-4);   // 单像素覆盖米数
                float microFade = saturate(1.0 - (px - 0.08) / 0.55) * landMask;
                if (microFade > 0.002)
                {
            float3 Nw = normalize(IN.worldNormal);
            float3 Lw = normalize(length(_SunDir.xyz) > 1e-4 ? _SunDir.xyz : _WorldSpaceLightPos0.xyz);
            float3 T1 = normalize(cross(Nw, abs(Nw.y) < 0.9 ? float3(0.0, 1.0, 0.0) : float3(1.0, 0.0, 0.0)));
            float3 T2 = cross(Nw, T1);
            float3 p = objPos * 7.0;
            float n0 = vnoise(p);
            float n1 = vnoise(p + T1 * 0.35);
            float n2 = vnoise(p + T2 * 0.35);
            float2 g = float2(n1 - n0, n2 - n0);
            float2 l = float2(dot(Lw, T1), dot(Lw, T2));
            float shade = dot(g, l) * 7.0;
                    c.rgb *= 1.0 + shade * 0.12 * microFade;        // 凹凸明暗（压低，避免地面视角出现斜向条纹）
                    c.rgb *= 1.0 + (n0 - 0.5) * 0.05 * microFade;   // 细颗粒色差
                }
            }

            // v1.2.1 陡坡露岩：用插值法线算坡度，山脊清晰且不依赖顶点色分辨率
            // v3.1：只对露出水面的陆地生效。之前水下也混入岩灰，整片海床被染成灰色死水。
            // 远景粗法线会把大片缓坡误判成「陡」，岩灰糊成昼侧泥灰斑；按像素跨度淡出。
            float slope = 1.0 - saturate(dot(normalize(IN.worldNormal), normalize(objPos)));
            float rock = smoothstep(0.34, 0.56, slope);
            float rockPx = max(length(fwidth(objPos)), 1e-4);
            float rockFade = 1.0 - saturate((rockPx - 1.2) / 10.0);
            c.rgb = lerp(c.rgb, float3(0.34, 0.34, 0.36), rock * 0.55 * landMask * rockFade);

            // v3.0 大气边缘光：正面几乎为 0，掠射角越强越亮，模拟贴着一层淡蓝大气
            // 这是“戴森球行星”最标志性的一笔，不用后处理、不用第二套 Pass
            // v2.3：地面视角整片地形都处于掠射角，若不按相机高度淡出，会把地面洗成一片蓝白
            //       （这就是“地面土地难看”的根因）。只在太空/高空视角才启用。
            float3 viewDir = normalize(_WorldSpaceCameraPos - IN.worldPos);
            float rim = pow(1.0 - saturate(dot(normalize(IN.worldNormal), viewDir)), 5.0);
            float3 camObj = mul(unity_WorldToObject, float4(_WorldSpaceCameraPos, 1.0)).xyz;
            float camAlt = length(camObj) - _Radius;
            float rimFade = smoothstep(150.0, 800.0, camAlt);

            // ---- 昼夜诊断：行星径向 N·L（非网格法线）；不改写 albedo ----
            // 明暗只交给主平行光 + Standard；ndl 仅供「昼夜图」假彩色与昼侧 rim。
            float3 planetCenterW = mul(unity_ObjectToWorld, float4(0, 0, 0, 1)).xyz;
            float3 planetN = normalize(IN.worldPos - planetCenterW);
            float3 sunW = length(_SunDir.xyz) > 1e-4
                ? normalize(_SunDir.xyz)
                : normalize(_WorldSpaceLightPos0.xyz);
            float ndl = dot(planetN, sunW);
            float halfW = max(_DuskNdlHalfWidth, 1e-4);
            float shadeDiag = smoothstep(_ShadeNdlLow, _ShadeNdlHigh, ndl);
            float dusk = saturate(1.0 - abs(ndl) / halfW);
            dusk = dusk * dusk * (3.0 - 2.0 * dusk);

            // ---- 昼夜图诊断层（按钮打开才假彩色；默认游玩关闭）----
            if (_DayNightLayerOn > 0.5)
            {
                float3 dayCol  = float3(0.55, 0.92, 0.38);
                float3 duskCol = float3(0.95, 0.48, 0.18);
                float3 nightCol= float3(0.06, 0.10, 0.28);
                float3 dnCol = lerp(nightCol, dayCol, shadeDiag);
                dnCol = lerp(dnCol, duskCol, dusk * 0.95);
                c.rgb = dnCol;
                rim = 0.0;
            }

            // ---- v3.6 资源层：整屏去饱和 + 资源区域按色高亮 ----
            // 掩码贴图由 PlanetManager 从逐顶点数据烘成（R=森林 G=肥沃度 B=矿脉），
            // 开关与配色全部由全局 uniform 控制，资源层关闭时这段只多一次 compare。
            if (_ResLayerOn > 0.5)
            {
                float lum = dot(c.rgb, float3(0.299, 0.587, 0.114));
                c.rgb = lerp(c.rgb, lum.xxx, 0.92);

                float3 dn = normalize(objPos);
                float2 ruv = float2(atan2(dn.z, dn.x) * 0.15915494 + 0.5,
                                    asin(clamp(dn.y, -1.0, 1.0)) * 0.31830989 + 0.5);
                float3 rm = tex2D(_ResMaskTex, ruv).rgb;

                float fForest  = smoothstep(0.22, 0.68, rm.r) * _ResLayerMask.x;
                float fFertile = smoothstep(0.52, 0.80, rm.g) * _ResLayerMask.y;
                float fOre     = smoothstep(0.35, 0.72, rm.b) * _ResLayerMask.z;

                c.rgb = lerp(c.rgb, float3(0.16, 0.86, 0.30), fForest  * 0.82 * landMask);
                c.rgb = lerp(c.rgb, float3(0.98, 0.82, 0.26), fFertile * 0.78 * landMask);
                c.rgb = lerp(c.rgb, float3(0.98, 0.45, 0.14), fOre     * 0.88 * landMask);

                // 资源层下关掉大气边缘光，避免蓝色辉光破坏灰白底
                rim = 0.0;
            }

            // ---- v7.0 作业图占位层：真实作业数据接入前，先给玩家一块可辨认的暖色作业区 ----
            if (_WorkLayerOn > 0.5)
            {
                float work = smoothstep(0.48, 0.74,
                    sin(objPos.x * 0.018 + 0.7) * cos(objPos.z * 0.021 - 0.4) + 0.35);
                c.rgb = lerp(c.rgb, float3(0.96, 0.72, 0.18), work * 0.30 * landMask);
            }

            // ---- v7.0 蓝图模式：整星亮度去饱和，保留地形明暗；网格随后叠加 ----
            if (_BlueprintOn > 0.5)
            {
                float lum = dot(c.rgb, float3(0.299, 0.587, 0.114));
                float3 mono = float3(lum * 0.86 + 0.10, lum * 0.86 + 0.10, lum * 0.86 + 0.10) * float3(0.94, 0.97, 1.02);
                c.rgb = lerp(c.rgb, mono, saturate(_BlueprintDesat));
                rim = 0.0;
            }

            // ---- v7.0 地表网格：按像素 LOD，远景只留 Chunk/纬带，近景浮现 4m 细格 ----
            if (_GridSurfaceOn > 0.5)
            {
                GridMask g = SamplePlanetGrid(normalize(objPos));
                if (_BlueprintStyle > 0.5)
                {
                    // 蓝图去饱和后灰地对比变弱，加粗 4m 细格混合，避免“看起来像没格子”。
                    c.rgb = lerp(c.rgb, float3(0.98, 0.99, 1.00), saturate(g.fine) * 0.88);
                    c.rgb = lerp(c.rgb, float3(1.00, 1.00, 1.00), saturate(g.chunk) * 0.92);
                    c.rgb = lerp(c.rgb, float3(0.55, 0.82, 1.00), saturate(g.band) * 0.80);
                }
                else
                {
                    c.rgb = lerp(c.rgb, float3(0.32, 0.80, 1.00), saturate(g.fine) * 0.70);
                    c.rgb = lerp(c.rgb, float3(0.58, 0.96, 1.00), saturate(g.chunk) * 0.88);
                    c.rgb = lerp(c.rgb, float3(1.00, 0.70, 0.26), saturate(g.band) * 0.92);
                }
            }

            o.Albedo = c.rgb;
            o.Metallic = _Metallic;
            o.Smoothness = _Glossiness;
            // 大气边缘光：只在迎光半球露一点，不改 albedo
            o.Emission = rim * float3(0.22, 0.58, 0.98) * 0.90 * _RimStrength * rimFade * saturate(ndl);
            o.Alpha = c.a;
        }
        ENDCG
    }
    FallBack "Standard"
}









