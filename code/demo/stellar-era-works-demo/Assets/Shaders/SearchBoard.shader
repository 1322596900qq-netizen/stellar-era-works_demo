Shader "StellarEra/SearchBoard"
{
    Properties
    {
        _CellSize ("Cell Size (m)", Float) = 2.2
        _LineColor ("Grid Line Color", Color) = (0.06, 0.09, 0.12, 1)
        _LineWidth ("Grid Line Width (0..0.5 cell)", Range(0.002, 0.15)) = 0.032
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        Pass
        {
            // 不依赖光照/阴影：顶点色已经烘好顶面与侧壁的明暗。
            // 之前用 ForwardBase + UNITY_LIGHT_ATTENUATION 在打包后整块棋盘变黑（阴影因子异常），
            // 这里改成纯顶点色 + 法线明暗，保证任何打包环境都能稳定显示地表色。
            Tags { "LightMode"="Always" }
            Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            float _CellSize;
            fixed4 _LineColor;
            float _LineWidth;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                float4 color : COLOR;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 world : TEXCOORD0;
                float3 normal : TEXCOORD1;
                float4 color : COLOR;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.world = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.normal = UnityObjectToWorldNormal(v.normal);
                o.color = v.color;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 n = normalize(i.normal);
                // 顶面亮、侧壁暗，保留一点立体感
                float shade = 0.78 + 0.22 * saturate(n.y);
                float3 c = i.color.rgb * shade;

                // 只在顶面画格线，侧壁保持干净
                if (n.y > 0.55)
                {
                    float2 uv = i.world.xz / max(_CellSize, 0.001);
                    float2 f = frac(uv);
                    float2 d = min(f, 1.0 - f);
                    float edge = min(d.x, d.y);
                    float line = 1.0 - smoothstep(0.0, _LineWidth, edge);
                    c = lerp(c, _LineColor.rgb, line * 0.30);
                }

                return fixed4(c, 1.0);
            }
            ENDCG
        }
    }
    FallBack "Diffuse"
}
