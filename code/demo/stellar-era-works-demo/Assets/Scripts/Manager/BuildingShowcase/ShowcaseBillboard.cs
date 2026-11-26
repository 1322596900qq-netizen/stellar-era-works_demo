using UnityEngine;

/// <summary>让 TextMesh 始终正对相机（与工程里村民标签同一做法）。</summary>
public class ShowcaseBillboard : MonoBehaviour
{
    public Camera cam;

    void LateUpdate()
    {
        if (cam == null)
        {
            cam = Camera.main;
            if (cam == null) return;
        }
        transform.rotation = Quaternion.LookRotation(
            transform.position - cam.transform.position, Vector3.up);
    }
}
