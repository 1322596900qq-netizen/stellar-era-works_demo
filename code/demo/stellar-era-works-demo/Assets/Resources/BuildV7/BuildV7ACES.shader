// BuildV7 · 轻量 ACES 色调映射（Built-in 管线，无后处理栈时用于贴近 Three.js 的电影感）
Shader "Hidden/BuildV7/ACES"
{
    Properties
    {
        _MainTex ("Texture", 2D) = "white" {}
        _Exposure ("Exposure", Float) = 1.0
        _Saturation ("Saturation", Float) = 1.0
    }
    SubShader
    {
        Cull Off ZWrite Off ZTest Always

        Pass
        {
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment frag
            #include "UnityCG.cginc"

            sampler2D _MainTex;
            float _Exposure;
            float _Saturation;

            float3 ACESFilm(float3 x)
            {
                // Narkowicz 2015 ACES 拟合曲线
                return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
            }

            fixed4 frag(v2f_img i) : SV_Target
            {
                float3 c = tex2D(_MainTex, i.uv).rgb;
                // 工程为 Gamma 色彩空间：先近似还原线性，再压高光，最后回到 Gamma
                float3 lin = pow(max(c, 1e-4), 2.2) * _Exposure;
                lin = ACESFilm(lin);
                lin = pow(max(lin, 1e-5), 1.0 / 2.2);
                // 轻降饱和：压掉橘红与荧光绿，贴近 JS 的柔和木质色
                float lum = dot(lin, float3(0.2126, 0.7152, 0.0722));
                lin = lerp(lum.xxx, lin, _Saturation);
                return fixed4(lin, 1.0);
            }
            ENDCG
        }
    }
    Fallback Off
}
