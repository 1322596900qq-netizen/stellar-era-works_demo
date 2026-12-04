using System.Threading;

namespace PathfindingV8.Core
{
    /// <summary>地形变更前等待当帧在途寻路任务全部收口。</summary>
    public sealed class FramePathJobBarrier
    {
        int _inflight;

        public void BeginJob() => Interlocked.Increment(ref _inflight);

        public void EndJob() => Interlocked.Decrement(ref _inflight);

        public int InFlight => Volatile.Read(ref _inflight);

        public void WaitAll(int timeoutMs = 60000)
        {
            var sw = System.Diagnostics.Stopwatch.StartNew();
            while (Volatile.Read(ref _inflight) > 0)
            {
                if (sw.ElapsedMilliseconds > timeoutMs)
                    throw new System.TimeoutException("FramePathJobBarrier WaitAll timeout inflight=" + _inflight);
                Thread.Sleep(0);
            }
        }
    }
}
