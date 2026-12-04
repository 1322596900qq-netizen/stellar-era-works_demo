using UnityEngine;

namespace TensorRoads.Core
{
    /// <summary>
    /// 1:1 移植 field/tensor.js：对称无迹 2x2 张量（Chen et al. SIGGRAPH 2008）与局部基场源（Grid / Radial）。
    /// </summary>
    public struct Tensor2D
    {
        public float r;
        public float m0;
        public float m1;

        public Tensor2D(float r, float m0, float m1)
        {
            this.r = r;
            this.m0 = m0;
            this.m1 = m1;
        }

        public static Tensor2D Zero => new Tensor2D(0f, 0f, 0f);

        public static Tensor2D FromAngle(float angle)
        {
            return new Tensor2D(1f, Mathf.Cos(2f * angle), Mathf.Sin(2f * angle));
        }

        public void Add(Tensor2D other, float weight = 1f)
        {
            m0 += other.m0 * weight;
            m1 += other.m1 * weight;
            r = Mathf.Sqrt(m0 * m0 + m1 * m1);
        }

        public float GetTheta()
        {
            return r < 1e-8f ? 0f : Mathf.Atan2(m1, m0) * 0.5f;
        }

        public Vec2 GetMajor()
        {
            float th = GetTheta();
            return new Vec2(Mathf.Cos(th), Mathf.Sin(th));
        }

        public Vec2 GetMinor()
        {
            float th = GetTheta() + Mathf.PI * 0.5f;
            return new Vec2(Mathf.Cos(th), Mathf.Sin(th));
        }

        public void Rotate(float da)
        {
            if (da == 0f) return;
            float th = GetTheta() + da;
            float mag = r > 0f ? r : 1f;
            m0 = mag * Mathf.Cos(2f * th);
            m1 = mag * Mathf.Sin(2f * th);
        }
    }

    public sealed class BasisField
    {
        static int _seq = 1;

        public string id;
        public string type; // "grid" | "radial"
        public float x;
        public float y;
        public float size;
        public float decay;
        public float angle;

        public BasisField(string type, float x, float y, float size, float decay, float angle = 0f)
        {
            id = "f_" + (_seq++);
            this.type = type;
            this.x = x;
            this.y = y;
            this.size = size;
            this.decay = decay;
            this.angle = angle;
        }

        public float GetWeight(float px, float py)
        {
            float norm = Vec2.Hypot(px - x, py - y) / Mathf.Max(1f, size);
            return Mathf.Exp(-decay * norm * norm);
        }

        public Tensor2D GetTensor(float px, float py)
        {
            if (type == "grid") return Tensor2D.FromAngle(angle);
            float dx = px - x, dy = py - y;
            float r2 = dx * dx + dy * dy;
            if (r2 < 1e-4f) return Tensor2D.Zero;
            float inv = 1f / r2;
            return new Tensor2D(1f, (dx * dx - dy * dy) * inv, (2f * dx * dy) * inv);
        }
    }
}
