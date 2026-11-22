using UnityEngine;

/// <summary>
/// 地球轨道/太阳方向纯计算（Core 层）。
/// 职责：由公转相位给出黄道系下「指向太阳」的单位方向（世界空间，在倾角未施加前）。
/// 昼夜由 planetRoot 自转产生；本类不读写 Transform。
/// </summary>
public static class EarthOrbitCore
{
    /// <summary>
    /// 黄道系下从地球看向太阳的方向（单位向量）。
    /// 简化圆轨道：太阳在 XZ 黄道面内绕转；Y 为黄道法向。
    /// </summary>
    /// <param name="yearPhase01">回归年相位 0～1。</param>
    public static Vector3 SunDirectionEcliptic(float yearPhase01)
    {
        float ang = yearPhase01 * Mathf.PI * 2f;
        // 光从太阳射向地球：着色器/平行光使用的「太阳所在方向」
        return new Vector3(Mathf.Cos(ang), 0f, Mathf.Sin(ang)).normalized;
    }
}
