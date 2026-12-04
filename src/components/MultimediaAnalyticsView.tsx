import React, { useState, useEffect } from 'react';
import {
  Activity,
  Film,
  Cpu,
  Thermometer,
  Wifi,
  Gauge,
  Download,
  Eye,
} from 'lucide-react';
import type { Device, MediaFrame, TelemetryRecord } from '../types/edge';
import { apiFetch, formatBytes, formatRelativeTime } from '../lib/api';

interface MultimediaAnalyticsViewProps {
  orgId: number;
  token: string;
  devices: Device[];
  liveFrames: Record<number, MediaFrame>;
  focusedDeviceId?: number;
}

interface AnalyticsPayload {
  summary: {
    totalDevices: number;
    onlineDevices: number;
    avgCpu: number;
    avgGpu: number;
    avgTemp: number;
    avgFps: number;
    avgLatency: number;
    mqttCount: number;
    httpCount: number;
  };
  timeSeries: TelemetryRecord[];
}

function SvgSparkline({
  values,
  color,
  maxVal = 100,
  label,
  unit,
}: {
  values: number[];
  color: string;
  maxVal?: number;
  label: string;
  unit: string;
}) {
  const w = 320;
  const h = 92;
  const pts = values.length > 0 ? values : [0, 0];
  const latest = pts[pts.length - 1] ?? 0;

  const path = pts
    .map((v, i) => {
      const x = pts.length === 1 ? w : (i / (pts.length - 1)) * w;
      const y = h - (Math.min(maxVal, Math.max(0, v)) / maxVal) * (h - 14) - 6;
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="bg-white border border-[#DDE5ED] rounded-md p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
          {label}
        </span>
        <span className="font-mono text-base font-bold text-[#1E293B] tabular-nums">
          {latest.toFixed(1)} {unit}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[92px] overflow-visible">
        <line x1={0} y1={h * 0.25} x2={w} y2={h * 0.25} stroke="#EEF2F6" strokeWidth={1} />
        <line x1={0} y1={h * 0.5} x2={w} y2={h * 0.5} stroke="#EEF2F6" strokeWidth={1} />
        <line x1={0} y1={h * 0.75} x2={w} y2={h * 0.75} stroke="#EEF2F6" strokeWidth={1} />
        <path d={path} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function MultimediaAnalyticsView({
  orgId,
  token,
  devices,
  liveFrames,
  focusedDeviceId,
}: MultimediaAnalyticsViewProps) {
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [frames, setFrames] = useState<MediaFrame[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<number>(
    focusedDeviceId || devices[0]?.id || 0
  );
  const [showDetections, setShowDetections] = useState(true);

  useEffect(() => {
    if (focusedDeviceId) setSelectedDeviceId(focusedDeviceId);
  }, [focusedDeviceId]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [aRes, mRes] = await Promise.all([
          apiFetch<AnalyticsPayload>(`/api/orgs/${orgId}/analytics`, token),
          apiFetch<MediaFrame[]>(
            `/api/orgs/${orgId}/media${selectedDeviceId ? `?deviceId=${selectedDeviceId}` : ''}`,
            token
          ),
        ]);
        if (!active) return;
        setAnalytics(aRes);
        setFrames(mRes);
      } catch {
        // ignore transient refresh errors
      }
    };
    void load();
    const t = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [orgId, token, selectedDeviceId]);

  const activeLiveFrame = selectedDeviceId ? liveFrames[selectedDeviceId] : undefined;
  const latestStoredFrame = frames[0];
  const displayFrame = activeLiveFrame || latestStoredFrame;
  const selectedDevice = devices.find((d) => d.id === selectedDeviceId) || devices[0];

  const deviceSeries = (analytics?.timeSeries || []).filter((r) =>
    selectedDeviceId ? r.deviceId === selectedDeviceId : true
  );

  const cpuSeries = deviceSeries.map((r) => r.cpuPercent);
  const gpuSeries = deviceSeries.map((r) => r.gpuPercent);
  const tempSeries = deviceSeries.map((r) => r.temperatureC);
  const fpsSeries = deviceSeries.map((r) => r.inferenceFps);

  const frameImageUrl = displayFrame?.dataUrl
    ? displayFrame.dataUrl
    : displayFrame
      ? `/api/orgs/${orgId}/media/${displayFrame.id}/content`
      : null;

  const [fetchedBlobUrl, setFetchedBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (displayFrame?.dataUrl) {
      setFetchedBlobUrl(displayFrame.dataUrl);
      return;
    }
    if (!displayFrame) {
      setFetchedBlobUrl(null);
      return;
    }
    let revoked = false;
    let objUrl: string | null = null;
    fetch(`/api/orgs/${orgId}/media/${displayFrame.id}/content`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || revoked) return;
        objUrl = URL.createObjectURL(blob);
        setFetchedBlobUrl(objUrl);
      })
      .catch(() => {});
    return () => {
      revoked = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [displayFrame?.id, displayFrame?.dataUrl, orgId, token]);

  const totalPackets =
    (analytics?.summary.mqttCount || 0) + (analytics?.summary.httpCount || 0);
  const mqttPct = totalPackets
    ? Math.round(((analytics?.summary.mqttCount || 0) / totalPackets) * 100)
    : 50;

  return (
    <div className="space-y-5">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-[#DDE5ED] rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-[#00AEEF]" /> Fleet Avg CPU
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-[#1E293B] tabular-nums">
            {analytics?.summary.avgCpu ?? 0}%
          </div>
        </div>
        <div className="bg-white border border-[#DDE5ED] rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[#22C55E]" /> Fleet Avg GPU/NPU
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-[#1E293B] tabular-nums">
            {analytics?.summary.avgGpu ?? 0}%
          </div>
        </div>
        <div className="bg-white border border-[#DDE5ED] rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-[#00AEEF]" /> AI Vision FPS
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-[#1E293B] tabular-nums">
            {analytics?.summary.avgFps ?? 0} FPS
          </div>
        </div>
        <div className="bg-white border border-[#DDE5ED] rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
            <Thermometer className="w-3.5 h-3.5 text-[#D97706]" /> Avg Thermal
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-[#1E293B] tabular-nums">
            {analytics?.summary.avgTemp ?? 0}°C
          </div>
        </div>
        <div className="bg-white border border-[#DDE5ED] rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
            <Wifi className="w-3.5 h-3.5 text-[#16A34A]" /> MQTT / HTTP Split
          </div>
          <div className="mt-1 font-display text-xl font-bold text-[#1E293B] tabular-nums">
            {mqttPct}% / {100 - mqttPct}%
          </div>
        </div>
      </div>

      {/* Live Multimedia Stream Viewport + Telemetry Time-Series */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Live Multimedia Viewport */}
        <div className="xl:col-span-6 bg-white border border-[#DDE5ED] rounded-md overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#EEF2F6] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Film className="w-4 h-4 text-[#00AEEF]" />
              <h3 className="font-display text-sm font-bold text-[#1E293B]">
                Edge AI Multimedia Stream (RustFS + WebSocket)
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(Number(e.target.value))}
                className="text-xs border border-[#CBD5E1] rounded px-2.5 py-1 bg-white text-[#1E293B]"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.uuid.slice(0, 7)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowDetections((v) => !v)}
                className={`px-2.5 py-1 rounded text-xs font-medium border flex items-center gap-1 ${
                  showDetections
                    ? 'border-[#00AEEF] bg-[#E0F2FE] text-[#0369A1]'
                    : 'border-[#CBD5E1] text-[#475569]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Boxes</span>
              </button>
            </div>
          </div>

          <div className="bg-[#0F172A] relative aspect-video flex items-center justify-center overflow-hidden">
            {fetchedBlobUrl ? (
              <img
                src={fetchedBlobUrl}
                alt={`Live stream from ${selectedDevice?.name || 'edge device'}`}
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="text-center text-slate-400 text-xs px-6">
                No multimedia frames received yet for this device. Start the Device Simulator or publish a frame to{' '}
                <code className="text-[#38BDF8]">/api/telemetry/media</code>.
              </div>
            )}

            {showDetections && displayFrame?.detectionsJson && displayFrame.detectionsJson.length > 0 && (
              <div className="absolute bottom-3 left-3 right-3 flex flex-wrap gap-1.5 pointer-events-none">
                {displayFrame.detectionsJson.map((det, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded bg-black/75 border border-[#00AEEF]/60 text-[11px] font-mono text-white"
                  >
                    {det.label} {(det.confidence * 100).toFixed(0)}%
                  </span>
                ))}
              </div>
            )}
          </div>

          {displayFrame && (
            <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#EEF2F6] flex items-center justify-between text-xs text-[#475569] tabular-nums">
              <span>
                RustFS Key: <code className="font-mono text-[#1E293B]">{displayFrame.rustfsKey}</code>
              </span>
              <span className="flex items-center gap-3">
                <span>{formatBytes(displayFrame.sizeBytes)}</span>
                <span>{formatRelativeTime(displayFrame.capturedAt)}</span>
                {frameImageUrl && (
                  <a
                    href={fetchedBlobUrl || '#'}
                    download={`frame-${displayFrame.id}.svg`}
                    className="text-[#0088CC] hover:underline inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Save
                  </a>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Performance Analytics Charts */}
        <div className="xl:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SvgSparkline
            values={cpuSeries}
            color="#00AEEF"
            maxVal={100}
            label="CPU Compute Utilization"
            unit="%"
          />
          <SvgSparkline
            values={gpuSeries}
            color="#22C55E"
            maxVal={100}
            label="CUDA / NPU AI Load"
            unit="%"
          />
          <SvgSparkline
            values={tempSeries}
            color="#F59E0B"
            maxVal={95}
            label="SoC Thermal Envelope"
            unit="°C"
          />
          <SvgSparkline
            values={fpsSeries}
            color="#6366F1"
            maxVal={45}
            label="Vision Inference Rate"
            unit="FPS"
          />
        </div>
      </div>
    </div>
  );
}
