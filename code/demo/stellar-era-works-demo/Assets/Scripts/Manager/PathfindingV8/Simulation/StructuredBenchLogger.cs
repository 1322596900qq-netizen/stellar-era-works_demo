using System;
using System.IO;
using System.Text;

namespace PathfindingV8.Simulation
{
    public sealed class StructuredBenchLogger
    {
        readonly StringBuilder _sb = new StringBuilder(256 * 1024);
        readonly string _path;

        public StructuredBenchLogger(string path) => _path = path;

        public void Line(string tag, string msg)
        {
            // 场景现在可以无限运行，缓冲超过 2MB 就丢弃旧内容，避免长时间挂机内存无界增长
            if (_sb.Length > 2 * 1024 * 1024) _sb.Clear();
            _sb.Append('[').Append(tag).Append("] ").Append(msg).Append('\n');
            // 关键事件即时落盘，避免中途崩溃丢日志
            if (tag == "SELFTEST" || tag == "INIT" || tag == "EVENT" || tag == "SUMMARY" || tag == "WARN")
            {
                try { Flush(); } catch { /* ignore */ }
            }
        }

        public void Flush()
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_path) ?? ".");
                File.WriteAllText(_path, _sb.ToString(), Encoding.UTF8);
            }
            catch
            {
                // 换机器后日志目录可能不存在 / 不可写：静默跳过，不能因此让 demo 崩掉
            }
        }

        public string Text => _sb.ToString();
    }
}
