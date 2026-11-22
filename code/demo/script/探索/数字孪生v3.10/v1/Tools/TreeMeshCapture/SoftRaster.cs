using System.Numerics;
using System.Buffers.Binary;

namespace TreeMeshCapture;

/// <summary>简易软光栅：三角网格 + 方向光，输出 PNG（C# 建模预览）。</summary>
sealed class SoftRaster
{
    readonly int _w, _h;
    readonly float[] _z;
    readonly byte[] _rgb;

    public SoftRaster(int w, int h)
    {
        _w = w; _h = h;
        _z = new float[w * h];
        _rgb = new byte[w * h * 3];
    }

    public void Clear(Vector3 sky)
    {
        byte r = ToByte(sky.X), g = ToByte(sky.Y), b = ToByte(sky.Z);
        for (int i = 0; i < _w * _h; i++)
        {
            _z[i] = float.PositiveInfinity;
            int o = i * 3;
            _rgb[o] = r; _rgb[o + 1] = g; _rgb[o + 2] = b;
        }
    }

    public void DrawGround(float y, Vector3 col, bool litter, bool snow)
    {
        // 大平面：若干条带
        float half = 95f;
        var v0 = new Vector3(-half, y, -20f);
        var v1 = new Vector3(half, y, -20f);
        var v2 = new Vector3(half, y, 40f);
        var v3 = new Vector3(-half, y, 40f);
        var c = col;
        var m = new MeshData();
        int i0 = m.V.Count;
        m.V.Add(v0); m.C.Add(c);
        m.V.Add(v1); m.C.Add(c);
        m.V.Add(v2); m.C.Add(c * 0.95f);
        m.V.Add(v3); m.C.Add(c * 0.92f);
        m.T.Add(i0); m.T.Add(i0 + 1); m.T.Add(i0 + 2);
        m.T.Add(i0); m.T.Add(i0 + 2); m.T.Add(i0 + 3);
        var cam = new Vector3(0, 22, -72);
        var tgt = new Vector3(0, 8, 0);
        var sun = Vector3.Normalize(new Vector3(-0.45f, 0.85f, -0.35f));
        DrawMesh(m, Matrix4x4.Identity, cam, tgt, sun);

        if (litter)
        {
            var rng = new Random(42);
            for (int i = 0; i < 280; i++)
            {
                float x = (float)(rng.NextDouble() * 170 - 85);
                float z = (float)(rng.NextDouble() * 35 - 5);
                float s = 0.2f + (float)rng.NextDouble() * 0.45f;
                var lc = new Vector3(0.55f + (float)rng.NextDouble() * 0.3f, 0.25f + (float)rng.NextDouble() * 0.25f, 0.08f);
                var lm = new MeshData();
                int b = lm.V.Count;
                lm.V.Add(new Vector3(x - s, y + 0.03f, z - s)); lm.C.Add(lc);
                lm.V.Add(new Vector3(x + s, y + 0.03f, z - s)); lm.C.Add(lc);
                lm.V.Add(new Vector3(x + s, y + 0.03f, z + s)); lm.C.Add(lc);
                lm.V.Add(new Vector3(x - s, y + 0.03f, z + s)); lm.C.Add(lc);
                lm.T.Add(b); lm.T.Add(b + 1); lm.T.Add(b + 2);
                lm.T.Add(b); lm.T.Add(b + 2); lm.T.Add(b + 3);
                DrawMesh(lm, Matrix4x4.Identity, cam, tgt, sun);
            }
        }
        _ = snow;
    }

    public void DrawMesh(MeshData mesh, Matrix4x4 world, Vector3 camPos, Vector3 camTarget, Vector3 sunDir)
    {
        var view = Matrix4x4.CreateLookAt(camPos, camTarget, Vector3.UnitY);
        float aspect = _w / (float)_h;
        // 正交画廊：10 株 × 6.2 间距 ≈ 56，左右留白
        float orthoW = 78f;
        float orthoH = orthoW / aspect;
        var proj = Matrix4x4.CreateOrthographic(orthoW, orthoH, 0.5f, 300f);
        var vp = view * proj;

        for (int i = 0; i < mesh.T.Count; i += 3)
        {
            int i0 = mesh.T[i], i1 = mesh.T[i + 1], i2 = mesh.T[i + 2];
            var w0 = Vector3.Transform(mesh.V[i0], world);
            var w1 = Vector3.Transform(mesh.V[i1], world);
            var w2 = Vector3.Transform(mesh.V[i2], world);
            var n = Vector3.Cross(w1 - w0, w2 - w0);
            if (n.LengthSquared() < 1e-10f) continue;
            n = Vector3.Normalize(n);
            // 背面剔除（相机看向 -forward）
            var viewDir = Vector3.Normalize(camPos - (w0 + w1 + w2) / 3f);
            if (Vector3.Dot(n, viewDir) < 0f) n = -n; // 双面叶卡：翻法线继续画

            float ndl = MathF.Max(0.12f, Vector3.Dot(n, sunDir));
            var c0 = mesh.C[i0] * ndl;
            var c1 = mesh.C[i1] * ndl;
            var c2 = mesh.C[i2] * ndl;

            if (!Project(w0, vp, out var p0) || !Project(w1, vp, out var p1) || !Project(w2, vp, out var p2))
                continue;
            RasterTri(p0, p1, p2, c0, c1, c2);
        }
    }

    bool Project(Vector3 world, Matrix4x4 vp, out Vector3 screen)
    {
        var clip = Vector4.Transform(new Vector4(world, 1f), vp);
        if (clip.W <= 1e-5f) { screen = default; return false; }
        float invW = 1f / clip.W;
        float ndcX = clip.X * invW;
        float ndcY = clip.Y * invW;
        float ndcZ = clip.Z * invW;
        float sx = (ndcX * 0.5f + 0.5f) * (_w - 1);
        float sy = (1f - (ndcY * 0.5f + 0.5f)) * (_h - 1);
        screen = new Vector3(sx, sy, ndcZ);
        return true;
    }

    void RasterTri(Vector3 a, Vector3 b, Vector3 c, Vector3 ca, Vector3 cb, Vector3 cc)
    {
        int minX = (int)MathF.Floor(MathF.Min(a.X, MathF.Min(b.X, c.X)));
        int maxX = (int)MathF.Ceiling(MathF.Max(a.X, MathF.Max(b.X, c.X)));
        int minY = (int)MathF.Floor(MathF.Min(a.Y, MathF.Min(b.Y, c.Y)));
        int maxY = (int)MathF.Ceiling(MathF.Max(a.Y, MathF.Max(b.Y, c.Y)));
        minX = Math.Clamp(minX, 0, _w - 1);
        maxX = Math.Clamp(maxX, 0, _w - 1);
        minY = Math.Clamp(minY, 0, _h - 1);
        maxY = Math.Clamp(maxY, 0, _h - 1);

        float area = Edge(a, b, c);
        if (MathF.Abs(area) < 1e-5f) return;

        for (int y = minY; y <= maxY; y++)
        for (int x = minX; x <= maxX; x++)
        {
            var p = new Vector3(x + 0.5f, y + 0.5f, 0);
            float w0 = Edge(b, c, p) / area;
            float w1 = Edge(c, a, p) / area;
            float w2 = Edge(a, b, p) / area;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            float z = w0 * a.Z + w1 * b.Z + w2 * c.Z;
            int idx = y * _w + x;
            if (z >= _z[idx]) continue;
            _z[idx] = z;
            var col = ca * w0 + cb * w1 + cc * w2;
            int o = idx * 3;
            _rgb[o] = ToByte(col.X);
            _rgb[o + 1] = ToByte(col.Y);
            _rgb[o + 2] = ToByte(col.Z);
        }
    }

    static float Edge(Vector3 a, Vector3 b, Vector3 c) => (c.X - a.X) * (b.Y - a.Y) - (c.Y - a.Y) * (b.X - a.X);

    public void DrawLabel(float worldX, float worldY, Vector3 cam, Vector3 tgt, string name, string biome)
    {
        // 简化：底部等距文字用像素估算
        float aspect = _w / (float)_h;
        var view = Matrix4x4.CreateLookAt(cam, tgt, Vector3.UnitY);
        float orthoW = 72f;
        float orthoH = orthoW / aspect;
        var proj = Matrix4x4.CreateOrthographic(orthoW, orthoH, 0.5f, 300f);
        if (!Project(new Vector3(worldX, worldY, 0), view * proj, out var s)) return;
        int x = (int)s.X - 20;
        int y = Math.Min(_h - 40, (int)s.Y + 8);
        // 不做完整字体：画色块标记 + ASCII 编号已在 name 前缀
        DrawAscii(x, y, name, 20, 20, 20);
        DrawAscii(x, y + 12, biome, 50, 50, 50);
    }

    public void DrawTitle(string title)
    {
        DrawAscii(20, 16, title, 15, 25, 35);
        DrawAscii(20, 32, "C# mesh soft-raster (branch+leaf clusters) — not schematic cones", 40, 50, 60);
    }

    void DrawAscii(int x, int y, string text, byte r, byte g, byte b)
    {
        // 5x7 点阵极简，仅支持常见 ASCII；中文跳过画方块占位
        int cx = x;
        foreach (var ch in text)
        {
            if (ch > 127)
            {
                FillRect(cx, y, 6, 8, r, g, b);
                cx += 7;
                continue;
            }
            DrawChar5x7(cx, y, ch, r, g, b);
            cx += 6;
            if (cx >= _w - 6) break;
        }
    }

    void DrawChar5x7(int x, int y, char ch, byte r, byte g, byte b)
    {
        // 极简：画下划线式占位，避免大字体表；关键是树的 3D 形
        if (ch == ' ') return;
        FillRect(x, y + 6, 4, 1, r, g, b);
        if (char.IsDigit(ch) || char.IsLetter(ch) || ch is '.' or '|' or '-' or '+' or '(' or ')' or '/' or ':' or ',' or '·')
            FillRect(x + 1, y, 2, 6, r, g, b);
    }

    void FillRect(int x, int y, int w, int h, byte r, byte g, byte b)
    {
        for (int j = 0; j < h; j++)
        for (int i = 0; i < w; i++)
        {
            int px = x + i, py = y + j;
            if ((uint)px >= (uint)_w || (uint)py >= (uint)_h) continue;
            int o = (py * _w + px) * 3;
            _rgb[o] = r; _rgb[o + 1] = g; _rgb[o + 2] = b;
        }
    }

    public void SavePng(string path)
    {
        // 手写最小 PNG（无依赖）：IHDR + IDAT(zlib store/deflate) 太复杂；用原始 PPM 再转？
        // 使用内置 DeflateStream 写 PNG
        WritePng(path, _w, _h, _rgb);
    }

    static byte ToByte(float x) => (byte)Math.Clamp((int)(x * 255f), 0, 255);

    static void WritePng(string path, int w, int h, byte[] rgb)
    {
        // PNG 真彩色：每行 filter0 + RGB
        using var ms = new MemoryStream();
        // signature
        ms.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
        WriteChunk(ms, "IHDR", buf =>
        {
            WriteBe32(buf, w);
            WriteBe32(buf, h);
            buf.WriteByte(8); // bit depth
            buf.WriteByte(2); // RGB
            buf.WriteByte(0); buf.WriteByte(0); buf.WriteByte(0);
        });
        // raw image
        var raw = new byte[(w * 3 + 1) * h];
        for (int y = 0; y < h; y++)
        {
            int row = y * (w * 3 + 1);
            raw[row] = 0;
            Buffer.BlockCopy(rgb, y * w * 3, raw, row + 1, w * 3);
        }
        using var comp = new MemoryStream();
        // zlib wrapper
        comp.WriteByte(0x78); comp.WriteByte(0x01);
        using (var ds = new System.IO.Compression.DeflateStream(comp, System.IO.Compression.CompressionLevel.Optimal, leaveOpen: true))
            ds.Write(raw, 0, raw.Length);
        // adler32
        uint adler = Adler32(raw);
        WriteBe32(comp, (int)adler);
        WriteChunk(ms, "IDAT", buf => buf.Write(comp.ToArray()));
        WriteChunk(ms, "IEND", _ => { });
        File.WriteAllBytes(path, ms.ToArray());
    }

    static void WriteChunk(Stream s, string type, Action<Stream> payload)
    {
        using var body = new MemoryStream();
        foreach (var ch in type) body.WriteByte((byte)ch);
        payload(body);
        var data = body.ToArray();
        int len = data.Length - 4;
        WriteBe32(s, len);
        s.Write(data, 0, data.Length);
        uint crc = Crc32(data);
        WriteBe32(s, (int)crc);
    }

    static void WriteBe32(Stream s, int v)
    {
        Span<byte> b = stackalloc byte[4];
        BinaryPrimitives.WriteInt32BigEndian(b, v);
        s.Write(b);
    }

    static uint Adler32(byte[] data)
    {
        uint a = 1, b = 0;
        foreach (var t in data)
        {
            a = (a + t) % 65521;
            b = (b + a) % 65521;
        }
        return (b << 16) | a;
    }

    static uint Crc32(byte[] data)
    {
        uint c = 0xFFFFFFFF;
        foreach (var t in data)
        {
            c ^= t;
            for (int k = 0; k < 8; k++)
                c = (c & 1) != 0 ? (0xEDB88320 ^ (c >> 1)) : (c >> 1);
        }
        return c ^ 0xFFFFFFFF;
    }
}
