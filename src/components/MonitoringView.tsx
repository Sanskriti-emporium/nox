import { useEffect, useState } from 'react';
import { apiFetch, formatBytes, formatUptime } from '../lib/api.ts';
import type { SystemMetrics } from '../types/machina.ts';

export function MonitoringView() {
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);

  useEffect(() => {
    const fetchMetrics = () => {
      apiFetch<SystemMetrics>('/api/system/metrics')
        .then(setMetrics)
        .catch(() => {});
    };
    fetchMetrics();
    const timer = window.setInterval(fetchMetrics, 4000);
    return () => window.clearInterval(timer);
  }, []);

  if (!metrics) {
    return <div className="border border-[#23262E] bg-[#101114] p-8 text-xs text-[#8C8E96]">Loading runtime telemetry...</div>;
  }

  const memPct = Math.round((metrics.memUsedBytes / Math.max(metrics.memTotalBytes, 1)) * 100);

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border border-[#23262E] bg-[#101114] divide-y md:divide-y-0 md:divide-x divide-[#23262E]">
        <div className="p-6 space-y-1.5">
          <div className="text-xs text-[#8C8E96]">CPU Cores & Load (1m)</div>
          <div className="font-mono text-2xl text-[#EAE7E0] tabular-nums">
            {metrics.cpuCores} <span className="text-sm text-[#8C8E96]">/ {metrics.loadAvg1m}</span>
          </div>
          <div className="text-[11px] text-[#8C8E96] truncate">{metrics.cpuModel}</div>
        </div>
        <div className="p-6 space-y-1.5">
          <div className="text-xs text-[#8C8E96]">Host RAM Utilization</div>
          <div className="font-mono text-2xl text-[#38BDF8] tabular-nums">{memPct}%</div>
          <div className="text-[11px] font-mono tabular-nums text-[#8C8E96]">
            {formatBytes(metrics.memUsedBytes)} / {formatBytes(metrics.memTotalBytes)}
          </div>
        </div>
        <div className="p-6 space-y-1.5">
          <div className="text-xs text-[#8C8E96]">Node Process Memory</div>
          <div className="font-mono text-2xl text-[#EAE7E0] tabular-nums">{formatBytes(metrics.processRssBytes)}</div>
          <div className="text-[11px] font-mono tabular-nums text-[#8C8E96]">
            Heap used: {formatBytes(metrics.processHeapUsedBytes)}
          </div>
        </div>
        <div className="p-6 space-y-1.5">
          <div className="text-xs text-[#8C8E96]">Server Uptime</div>
          <div className="font-mono text-2xl text-[#C5A059] tabular-nums">{formatUptime(metrics.uptimeSeconds)}</div>
          <div className="text-[11px] font-mono text-[#8C8E96]">Node {metrics.nodeVersion}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-[#23262E] bg-[#101114]">
          <div className="px-6 py-4 border-b border-[#23262E]">
            <h2 className="text-sm font-semibold text-[#EAE7E0]">Live Execution Host</h2>
          </div>
          <dl className="divide-y divide-[#23262E] text-xs">
            <div className="px-6 py-3 flex justify-between">
              <dt className="text-[#8C8E96]">Mode</dt>
              <dd className="text-[#EAE7E0]">{metrics.runtimeMode}</dd>
            </div>
            <div className="px-6 py-3 flex justify-between">
              <dt className="text-[#8C8E96]">Platform / Arch</dt>
              <dd className="font-mono text-[#EAE7E0]">{metrics.platform} / {metrics.arch}</dd>
            </div>
            <div className="px-6 py-3 flex justify-between">
              <dt className="text-[#8C8E96]">Hostname</dt>
              <dd className="font-mono text-[#EAE7E0]">{metrics.hostname}</dd>
            </div>
            <div className="px-6 py-3 flex justify-between">
              <dt className="text-[#8C8E96]">Free RAM</dt>
              <dd className="font-mono tabular-nums text-[#EAE7E0]">{formatBytes(metrics.memFreeBytes)}</dd>
            </div>
            <div className="px-6 py-3 flex justify-between">
              <dt className="text-[#8C8E96]">Last Poll</dt>
              <dd className="font-mono tabular-nums text-[#8C8E96]">{new Date(metrics.timestamp).toLocaleTimeString()}</dd>
            </div>
          </dl>
        </div>

        <div className="border border-[#23262E] bg-[#101114]">
          <div className="px-6 py-4 border-b border-[#23262E]">
            <h2 className="text-sm font-semibold text-[#EAE7E0]">Target Local Hardware Profile</h2>
          </div>
          <dl className="divide-y divide-[#23262E] text-xs">
            <div className="px-6 py-3 flex justify-between gap-4">
              <dt className="text-[#8C8E96]">Workstation</dt>
              <dd className="text-[#EAE7E0] text-right">Lenovo LOQ · Windows 11 + WSL2</dd>
            </div>
            <div className="px-6 py-3 flex justify-between gap-4">
              <dt className="text-[#8C8E96]">Processor / RAM</dt>
              <dd className="text-[#EAE7E0] text-right">Intel Core i7 13th Gen · 16 GB RAM</dd>
            </div>
            <div className="px-6 py-3 flex justify-between gap-4">
              <dt className="text-[#8C8E96]">GPU / VRAM Status</dt>
              <dd className="text-[#8C8E96] text-right max-w-[260px]">{metrics.gpuStatus}</dd>
            </div>
            <div className="px-6 py-3 flex justify-between gap-4">
              <dt className="text-[#8C8E96]">Recommended Local Budget</dt>
              <dd className="font-mono text-[#C5A059] text-right">4-bit quantized ≤ 4.5 GB VRAM</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
