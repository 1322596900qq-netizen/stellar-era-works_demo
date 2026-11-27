Shader "ExcavationV83/WaterBall"
{
    Properties
    {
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

            float4 _SunDir;
            float _V83Time;

            struct appdata
            {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 worldPos : TEXCOORD0;
                float3 normal : TEXCOORD1;
            };

            v2f vert(appdata v)
            {
                v2f o;
                float wob = sin(v.vertex.x * 4.0 + _V83Time * 3.0) * cos(v.vertex.y * 4.0 - _V83Time * 2.5) * 0.018;
                float4 wp = mul(unity_ObjectToWorld, v.vertex * (1.0 + wob));
                o.pos = UnityWorldToClipPos(wp);
                o.worldPos = wp.xyz;
                o.normal = normalize(UnityObjectToWorldNormal(v.normal));
                return o;
            }

            float4 frag(v2f i) : SV_Target
            {
                float3 N = normalize(i.normal);
                float3 V = normalize(_WorldSpaceCameraPos - i.worldPos);
                float3 L = normalize(_SunDir.xyz);
                float3 H = normalize(L + V);
                float ndotv = max(dot(N, V), 0.0);
                float fresnel = pow(1.0 - ndotv, 2.4);
                float spec1 = pow(max(dot(N, H), 0.0), 120.0) * 1.4;
                float3 H2 = normalize(float3(-0.5, 0.6, -0.5) + V);
                float spec2 = pow(max(dot(N, H2), 0.0), 40.0) * 0.35;
                float3 col = lerp(float3(0.14, 0.68, 0.92), float3(0.62, 0.92, 1.00), fresnel) + float3(1.0, 1.0, 1.0) * (spec1 + spec2);
                float alpha = clamp(0.22 + fresnel * 0.62 + spec1 * 0.45, 0.0, 0.92);
                return float4(col, alpha);
            }
            ENDCG
        }
    }
}
