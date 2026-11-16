Shader "LittlePlanet/ThinAtmosphere"
{
    Properties
    {
        _RimColor ("Rim Color", Color) = (0.45, 0.72, 1.00, 1)
        _RimPower ("Rim Power", Range(1,24)) = 8.0
        _RimIntensity ("Rim Intensity", Range(0,1)) = 0.08
    }
    SubShader
    {
        Tags { "Queue"="Transparent+40" "RenderType"="Transparent" "IgnoreProjector"="True" }
        Blend One One
        ZWrite Off
        // Front faces only: avoid back-face filling the whole disk with rim=1
        Cull Back
        Lighting Off
        LOD 100

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            struct appdata {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
            };
            struct v2f {
                float4 pos : SV_POSITION;
                float3 worldNormal : TEXCOORD0;
                float3 worldPos : TEXCOORD1;
            };

            fixed4 _RimColor;
            float _RimPower;
            float _RimIntensity;

            v2f vert (appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.worldNormal = UnityObjectToWorldNormal(v.normal);
                o.worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
                return o;
            }

            fixed4 frag (v2f i) : SV_Target
            {
                float3 N = normalize(i.worldNormal);
                float3 V = normalize(_WorldSpaceCameraPos - i.worldPos);
                float ndv = saturate(dot(N, V));
                // Only grazing silhouette; face-on ~0 so space stays camera clear color
                float rim = pow(1.0 - ndv, _RimPower);
                float a = saturate(rim * _RimIntensity);
                fixed3 rgb = _RimColor.rgb * a;
                return fixed4(rgb, a);
            }
            ENDCG
        }
    }
}
