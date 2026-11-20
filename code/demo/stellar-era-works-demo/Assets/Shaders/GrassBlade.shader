Shader "LittlePlanet/GrassBlade"
{
    // v2.5 草地：程序化草叶（零资源）。
    // 不使用任何贴图/网格：顶点着色器用 SV_VertexID 直接生成每根草的 3 个三角形。
    // 画风对齐《国王与城堡》：纯色、硬边、低对比、无 alpha 测试。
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
        _EdgeFade ("外圈淡出比例", Range(0.01, 0.5)) = 0.14
    }

    SubShader
    {
        Tags { "Queue"="Geometry" "RenderType"="Opaque" "IgnoreProjector"="True" }
        Cull Off
        ZWrite On

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 4.0
            #include "UnityCG.cginc"

            fixed4 _RootColor;
            fixed4 _TipColor;
            fixed4 _DryColor;
            half _DryMix;
            half _HeightMin;
            half _HeightMax;
            half _WidthRatio;
            half _WindStrength;
            half _WindSpeed;
            float4 _SunDir;
            fixed4 _SunColor;
            fixed4 _Ambient;
            half _EdgeFade;

            float4 _Center;     // xz = 草场中心，y = 地面高度
            float _Inner;       // 环内半径
            float _Outer;       // 环外半径
            float _Seed;        // 每环不同种子，避免各环草完全重合
            float _TrisPerBlade;        // LOD：每根草 1 / 2 / 3 个三角形
            float _LodWidth;            // LOD：远处加宽倍数
            float _LodShade;            // LOD：远处压暗倍数，让草叶能从同色地面读出来
            float4 _NoGrassRects[4];    // xy = 中心 xz，zw = 半尺寸；被挖过的地方不长草

            struct appdata
            {
                uint vid : SV_VertexID;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                fixed3 col : COLOR0;
            };

            float hash11(float p)
            {
                p = frac(p * 0.1031);
                p *= p + 33.33;
                p *= p + p;
                return frac(p);
            }

            float2 hash21(float p)
            {
                float3 p3 = frac(float3(p, p, p) * float3(0.1031, 0.1030, 0.0973));
                p3 += dot(p3, p3.yzx + 33.33);
                return frac((p3.xx + p3.yz) * p3.zy);
            }

            // 一片草叶的局部轮廓（x = 半宽方向，y = 高度方向）
            float2 BladeLocal(int li)
            {
                if (li == 0) return float2(-1.0, 0.0);
                if (li == 1) return float2( 1.0, 0.0);
                if (li == 2) return float2(-0.55, 0.62);
                if (li == 3) return float2( 0.55, 0.62);
                return float2(0.0, 1.0);
            }

            v2f vert(appdata v)
            {
                v2f o;
                uint vid = v.vid;
                uint vpb = (uint)max(_TrisPerBlade, 1.0) * 3u;   // 每根草的顶点数
                uint blade = vid / vpb;
                uint corner = vid % vpb;

                int li;
                if (vpb == 3u)
                {
                    // 极简剪影：根部两点 + 叶尖
                    li = corner == 0u ? 0 : (corner == 1u ? 1 : 4);
                }
                else if (vpb == 6u)
                {
                    // 两个三角形：(0,1,4) 整片剪影 + (2,3,4) 中段到叶尖
                    li = corner == 0u ? 0 : (corner == 1u ? 1 : (corner == 2u ? 4 : (corner == 3u ? 2 : (corner == 4u ? 3 : 4))));
                }
                else
                {
                    // 9 个顶点 → 3 个三角形：[v0,v1,v2] [v1,v3,v2] [v2,v3,v4]
                    if (corner == 0) li = 0;
                    else if (corner == 1) li = 1;
                    else if (corner == 2) li = 2;
                    else if (corner == 3) li = 1;
                    else if (corner == 4) li = 3;
                    else if (corner == 5) li = 2;
                    else if (corner == 6) li = 2;
                    else if (corner == 7) li = 3;
                    else li = 4;
                }

                float bf = (float)blade;
                float2 rnd = hash21(bf + _Seed);

                // 环内均匀分布（面积均匀 → sqrt）
                float rad = sqrt(lerp(_Inner * _Inner, _Outer * _Outer, rnd.x));
                float ang = rnd.y * 6.2831853;
                float2 rootXZ = _Center.xz + float2(cos(ang), sin(ang)) * rad;

                // 每根草独立参数
                float h = lerp(_HeightMin, _HeightMax, hash11(bf * 1.37 + _Seed));
                float w = h * _WidthRatio * (0.80 + 0.40 * hash11(bf * 2.19 + _Seed)) * _LodWidth;
                float yaw = hash11(bf * 3.71 + _Seed) * 6.2831853;

                // 人为挖掘过的地方不再长草（矩形遮罩，覆盖坑口与土堆）
                [unroll]
                for (int mi = 0; mi < 4; mi++)
                {
                    float4 r = _NoGrassRects[mi];
                    if (r.z > 0.0 && r.w > 0.0 && abs(rootXZ.x - r.x) < r.z && abs(rootXZ.y - r.y) < r.w)
                    {
                        h = 0.0;
                        w = 0.0;
                    }
                }

                // 外圈高度淡出，避免环边界出现清晰圆边
                float fade = saturate((_Outer - rad) / max(_Outer * _EdgeFade, 1e-4));
                h *= fade;
                w *= fade;

                float2 lv = BladeLocal(li);
                float3 lp = float3(lv.x * w, lv.y * h, 0.0);

                // 风摆：越靠近叶尖摆幅越大
                float wind = sin(_Time.y * _WindSpeed + rootXZ.x * 0.35 + rootXZ.y * 0.27);
                lp.x += wind * _WindStrength * h * lv.y * lv.y;
                lp.z += wind * _WindStrength * 0.35 * h * lv.y * lv.y;

                float cy = cos(yaw);
                float sy = sin(yaw);
                float3 wpos = float3(
                    rootXZ.x + lp.x * cy - lp.z * sy,
                    _Center.y + lp.y,
                    rootXZ.y + lp.x * sy + lp.z * cy);

                o.pos = mul(UNITY_MATRIX_VP, float4(wpos, 1.0));

                // 颜色：根深尖浅 + 每根草亮度扰动 + 少量枯叶
                float shade = 0.88 + 0.24 * hash11(bf * 5.11 + _Seed);
                fixed3 col = lerp(_RootColor.rgb, _TipColor.rgb, lv.y);
                col = lerp(col, _DryColor.rgb, _DryMix * hash11(bf * 7.73 + _Seed));

                // 简化光照：叶片法线偏向 +z 并向上抬，得到硬边的明暗差
                float3 n = normalize(float3(lv.x, 0.55, 0.83));
                float ndl = saturate(dot(n, normalize(_SunDir.xyz)));
                col *= (_Ambient.rgb + _SunColor.rgb * (ndl * 0.72 + 0.28)) * shade * _LodShade;

                o.col = col;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                return fixed4(i.col, 1.0);
            }
            ENDCG
        }
    }
    FallBack Off
}
