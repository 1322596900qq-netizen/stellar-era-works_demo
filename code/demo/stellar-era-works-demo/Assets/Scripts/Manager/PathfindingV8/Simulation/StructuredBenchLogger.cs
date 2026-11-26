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
            _sb.Append('[').Append(tag).Append("] ").Append(msg).Append('\n');
            // 关键事件即时落盘，避免中途崩溃丢日志
            if (tag == "SELFTEST" || tag == "INIT" || tag == "EVENT" || tag == "SUMMARY" || tag == "WARN")
            {
                try { Flush(); } catch { /* ignore */ }
            }
        }

        public void Flush()
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_path) ?? ".");
            File.WriteAllText(_path, _sb.ToString(), Encoding.UTF8);
        }

        public string Text => _sb.ToString();
    }
}
