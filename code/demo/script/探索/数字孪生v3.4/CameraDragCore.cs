using UnityEngine;

/// <summary>
/// 星球拖拽角度换算（Core 层，纯函数）。
/// 职责：把鼠标在屏幕上的像素位移换算成「绕球心旋转的角度」，让鼠标抓住的地表点始终跟着指针走；
/// 换算基于当前相机到被抓取地表的距离与 FOV，因此缩放级别不同时手感一致（拖 100px 画面也走 100px）。
/// 不做：不读输入、不持有状态、不碰 Transform/Camera 对象。
/// 依赖：仅 UnityEngine.Mathf；被 PlanetCameraManager.DragGlobeByPixels 调用。
/// 线程：纯数学，可在任意线程调用；参数由主线程传入。
/// </summary>
public static class CameraDragCore
{
    /// <summary>
    /// 每像素对应的绕球心旋转角度（度）。
    /// 推导：像素在「焦点地表点」处的世界尺寸 = 2·d·tan(FOV/2)/屏高（d = 相机到焦点的距离）；
    /// 该世界尺寸除以星球半径即得弧长对应的弧度。d 随缩放变化，因此近远视角的跟手比例一致。
    /// </summary>
    /// <param name="focusDistance">相机到被抓取地表点的距离（米），须大于 0；小于 0.1 时按 0.1 处理。</param>
    /// <param name="planetRadius">星球基准半径（米），须大于 0.01；否则返回 0。</param>
    /// <param name="verticalFovDeg">相机垂直视场角（度）。</param>
    /// <param name="screenHeight">屏幕高度（像素），须大于 0；小于 1 时按 1 处理。</param>
    /// <returns>角度/像素（度），恒为非负；调用方按拖拽方向取正负。</returns>
    public static float DegreesPerPixel(float focusDistance, float planetRadius, float verticalFovDeg, float screenHeight)
    {
        if (planetRadius < 0.01f) return 0f;
        float depth = Mathf.Max(0.1f, focusDistance);
        float worldPerPixel = 2f * depth * Mathf.Tan(verticalFovDeg * Mathf.Deg2Rad * 0.5f) / Mathf.Max(1f, screenHeight);
        return worldPerPixel / planetRadius * Mathf.Rad2Deg;
    }
}
