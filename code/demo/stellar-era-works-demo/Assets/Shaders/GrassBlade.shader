Shader "LittlePlanet/GrassBlade"
{
    // v2.6 草地：程序化草叶（零资源）。
    // 不使用任何贴图/网格：顶点着色器用 SV_VertexID 直接生成每根草的 3 个三角形。
    // 画风对齐《国王与城堡》：纯色、硬边、低对比、无 alpha 测试。
    // 顶点公式统一放在 GrassBladeCommon.cginc，主 Pass 与 ShadowCaster Pass 共用，
    // 保证风摆时草影与草叶本体严格同步。
    Properties
    {
        _RootColor ("根部颜色", Color) = (0.26, 0.56, 0.19, 1)
        _TipColor ("叶尖颜色", Color) = (0.62, 0.93, 0.40, 1)
        _DryColor ("枯叶色", Color) = (0.72, 0.82, 0.36, 1)
        _DryMix ("枯叶比例", Range(0, 1)) = 0.10
        _HeightMin ("最小高度(米)", Float) = 0.30
        _HeightMax ("最大高度(米)", Float) = 0.62
        _WidthRatio ("草宽/草高", Range(0.02, 0.30)) = 0.075
        _WindStrength ("风摆强度", Range(0, 1)) = 0.14
        _WindSpeed ("风速", Float) = 1.35
        _SunDir ("太阳方向", Vector) = (0.35, 0.82, 0.45, 0)
        _SunColor ("阳光颜色", Color) = (1.00, 0.98, 0.90, 1)
        _Ambient ("环境光", Color) = (0.36, 0.40, 0.36, 1)
    }

    SubShader
    {
        Tags { "Queue"="Geometry" "RenderType"="Opaque" "IgnoreProjector"="True" }
        Cull Off
        ZWrite On

        // ---- 主渲染 ----
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 4.0
            // 风场默认开启；Benchmark 打开 GRASS_WIND_OFF 可单独测风摆顶点开销。
            #pragma multi_compile _ GRASS_WIND_OFF
            #include "UnityCG.cginc"
            #include "GrassBladeCommon.cginc"

            struct appdata
            {
                uint vid : SV_VertexID;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                fixed3 col : COLOR0;
            };

            v2f vert(appdata v)
            {
                v2f o;
                GrassVertexOut g = GrassBuildVertex(v.vid);
                o.pos = mul(UNITY_MATRIX_VP, float4(g.wpos, 1.0));
                o.col = g.col;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                return fixed4(i.col, 1.0);
            }
            ENDCG
        }

        // ---- 阴影投射 ----
        // 由 GrassField 的 Light CommandBuffer 在 LightEvent.BeforeShadowMapPass 中
        // 以 pass 1 绘制。只写深度，不写颜色。
        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            Cull Off
            ZWrite On
            ZTest LEqual
            ColorMask 0

            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 4.0
            #pragma multi_compile _ GRASS_WIND_OFF
            #include "UnityCG.cginc"
            #include "GrassBladeCommon.cginc"

            struct appdata
            {
                uint vid : SV_VertexID;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
            };

            v2f vert(appdata v)
            {
                v2f o;
                GrassVertexOut g = GrassBuildVertex(v.vid);
                // 阴影 Pass 里 UNITY_MATRIX_VP 是光源阴影相机矩阵
                o.pos = mul(UNITY_MATRIX_VP, float4(g.wpos, 1.0));
                return o;
            }

            float4 frag(v2f i) : SV_Target
            {
                return 0;
            }
            ENDCG
        }
    }
    FallBack Off
}
