Shader "LittlePlanet/GrassLabGround"
{
    // 草地实验室的地面：与草共用同一套光照参数（太阳方向 / 阳光色 / 环境光）和同一套草簇明暗斑，
    // 再叠加 GrassField 沿太阳方向投影出的草地遮罩，得到“阳光照在草地上 + 草影”的效果。
    // 不参与正式星球渲染（星球地表另有 ProceduralPlanet 着色器）。
    Properties
    {
        _Color ("地面颜色", Color) = (0.52, 0.80, 0.30, 1)
        _LightScale ("光照强度（保留兼容）", Range(0, 2)) = 0.70
        _AmbientBoost ("环境光增益（保留兼容）", Range(0, 2)) = 0.35
    }
    SubShader
    {
        Tags { "Queue"="Geometry" "RenderType"="Opaque" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            // 光照公式、草簇明暗斑、投影坐标都取自草叶的同一份实现，草和地面不会两套光影
            #include "GrassBladeCommon.cginc"

            fixed4 _Color;
            half _LightScale;
            half _AmbientBoost;

            sampler2D _GrassShadowTex;
            half _GrassShadowStrength;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 n : TEXCOORD0;
                float3 wpos : TEXCOORD1;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.n = UnityObjectToWorldNormal(v.normal);
                o.wpos = mul(unity_ObjectToWorld, v.vertex).xyz;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 n = normalize(i.n);
                float ndl = saturate(dot(n, normalize(_SunDir.xyz)));

                // 与草叶完全一致：冷色天光 + 暖色阳光，合计 ≈ 1
                float3 lit = _Ambient.rgb * 0.70 + _SunColor.rgb * (0.18 + ndl * 0.86);

                // 草簇明暗斑与草叶同源，但这里弱化：地面多在缝隙和远处以极掠射角出现，
                // 强度一样会在屏幕上拉成一条条横向拖影。
                half clump = lerp(1.0, GrassClumpShadow(i.wpos.xz), 0.55);

                // 草地投影：世界坐标 → 以太阳方向为法线的正交平面 → UV。
                // 地面几乎总是极掠射角出现，阴影纹理一个纹素会被拉成长条；
                // 所以这里必须大半径多次采样，把细叶剪影糊成柔软的草团阴影，而不是一条条硬条纹。
                half shadow = 0;
                float3 d = i.wpos - _GrassShadowCenter.xyz;
                float2 clipXY = float2(dot(d, _GrassShadowRight.xyz), dot(d, _GrassShadowFwd.xyz)) * _GrassShadowCenter.w;
                float2 uv = float2(clipXY.x * 0.5 + 0.5, 0.5 - clipXY.y * 0.5 * _GrassShadowVFlip);
                if (uv.x > 0.02 && uv.x < 0.98 && uv.y > 0.02 && uv.y < 0.98)
                {
                    float2 t = float2(10.0, 10.0) / 1024.0;
                    shadow  = tex2D(_GrassShadowTex, uv).a;
                    shadow += tex2D(_GrassShadowTex, uv + float2( t.x, 0)).a;
                    shadow += tex2D(_GrassShadowTex, uv + float2(-t.x, 0)).a;
                    shadow += tex2D(_GrassShadowTex, uv + float2(0,  t.y)).a;
                    shadow += tex2D(_GrassShadowTex, uv + float2(0, -t.y)).a;
                    shadow += tex2D(_GrassShadowTex, uv + float2( t.x,  t.y)).a;
                    shadow += tex2D(_GrassShadowTex, uv + float2(-t.x,  t.y)).a;
                    shadow += tex2D(_GrassShadowTex, uv + float2( t.x, -t.y)).a;
                    shadow += tex2D(_GrassShadowTex, uv + float2(-t.x, -t.y)).a;
                    shadow *= 0.1111;
                }

                fixed3 c = _Color.rgb * lit * clump * (1.0 - saturate(shadow) * _GrassShadowStrength);
                return fixed4(c, 1.0);
            }
            ENDCG
        }
    }
    FallBack Off
}
