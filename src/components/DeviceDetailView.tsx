import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCw,
  ChevronDown,
  Copy,
  Check,
  Pencil,
  CheckCircle2,
  XCircle,
  Cpu,
  Thermometer,
  HardDrive,
  MemoryStick,
  Download,
  Trash2,
  Maximize2,
  Filter,
  Search,
  Terminal as TerminalIcon,
  Play,
  Square,
  RefreshCw,
  KeyRound,
  ArrowLeft,
  Sliders,
  Tag,
  Plus,
  X,
  Activity,
  ShieldAlert,
  AlertTriangle,
  Wifi,
  FileDown,
} from 'lucide-react';
import type {
  Device,
  DeviceProfile,
  DeviceService,
  DeviceLog,
  DeviceCommand,
  TelemetryRecord,
  EnvVariable,
  MediaFrame,
  Release,
} from '../types/edge';
import type { DeviceSection } from './Sidebar';
import { DeviceHardwareIcon, getDeviceDisplayName } from './DeviceHardwareIcon';
import { apiFetch, formatRelativeTime, formatUptime } from '../lib/api';
import { VariablesSecretsView } from './VariablesSecretsView';
import { MultimediaAnalyticsView } from './MultimediaAnalyticsView';
import { GisMapDashboard } from './GisMapDashboard';

interface DeviceDetailViewProps {
  orgId: number;
  orgName: string;
  token: string;
  device: Device;
  profile: DeviceProfile;
  section: DeviceSection;
  wsSocket: WebSocket | null;
  liveFrames: Record<number, MediaFrame>;
  trails: Record<number, Array<{ lat: number; lng: number }>>;
  onBackToProfile: () => void;
  onDeviceUpdated: (updated: Device) => void;
  onDeviceDeleted: (deviceId: number) => void;
  onNavigateSection: (sec: DeviceSection) => void;
}

export function DeviceDetailView({
  orgId,
  orgName,
  token,
  device,
  profile,
  section,
  wsSocket,
  liveFrames,
  trails,
  onBackToProfile,
  onDeviceUpdated,
  onDeviceDeleted,
  onNavigateSection,
}: DeviceDetailViewProps) {
  const [services, setServices] = useState<DeviceService[]>([]);
  const [logs, setLogs] = useState<DeviceLog[]>([]);
  const [commands, setCommands] = useState<DeviceCommand[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryRecord[]>([]);
  const [deviceVars, setDeviceVars] = useState<EnvVariable[]>([]);
  const [profileReleases, setProfileReleases] = useState<Release[]>([]);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(device.name);
  const [notesDraft, setNotesDraft] = useState(device.notes || '');
  const [notesSaving, setNotesSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [rotatedToken, setRotatedToken] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const [configSaving, setConfigSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Logs controls
  const [logsUtc, setLogsUtc] = useState(false);
  const [logsTimestamps, setLogsTimestamps] = useState(true);
  const [logSearch, setLogSearch] = useState('');
  const [logLevelFilter, setLogLevelFilter] = useState<'ALL' | 'INFO' | 'WARN' | 'ERROR'>('ALL');

  // Bidirectional Terminal controls
  const [terminalActive, setTerminalActive] = useState(false);
  const [terminalTarget, setTerminalTarget] = useState('Host OS');
  const [terminalInput, setTerminalInput] = useState('');
  const [terminalHistory, setTerminalHistory] = useState<Array<{ kind: 'in' | 'out'; text: string }>>([]);
  const terminalBottomRef = useRef<HTMLDivElement | null>(null);
  const logsBottomRef = useRef<HTMLDivElement | null>(null);

  const loadDetail = async () => {
    const res = await apiFetch<{
      device: Device;
      services: DeviceService[];
      logs: DeviceLog[];
      commands: DeviceCommand[];
      telemetry: TelemetryRecord[];
    }>(`/api/orgs/${orgId}/devices/${device.id}`, token);
    onDeviceUpdated(res.device);
    setServices(res.services);
    setLogs(res.logs);
    setCommands(res.commands);
    setTelemetry(res.telemetry);
  };

  const loadVars = async () => {
    const vars = await apiFetch<EnvVariable[]>(
      `/api/orgs/${orgId}/variables?deviceId=${device.id}`,
      token
    );
    setDeviceVars(vars);
  };

  const loadReleases = async () => {
    try {
      const rels = await apiFetch<Release[]>(
        `/api/orgs/${orgId}/profiles/${profile.id}/releases`,
        token
      );
      setProfileReleases(rels);
    } catch {
      setProfileReleases([]);
    }
  };

  useEffect(() => {
    setNameDraft(device.name);
    setNotesDraft(device.notes || '');
    setConfirmDelete(false);
    void loadDetail();
    void loadVars();
    void loadReleases();
  }, [device.id]);

  // Listen for live WebSocket logs, terminal outputs, and command acks
  useEffect(() => {
    if (!wsSocket) return;
    const handler = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(ev.data as string);
        if (msg.type === 'log:entry' && msg.deviceId === device.id) {
          setLogs((prev) => [...prev.slice(-120), msg.log]);
        } else if (msg.type === 'terminal:output' && msg.deviceId === device.id) {
          if (msg.command?.toLowerCase() === 'clear') {
            setTerminalHistory([]);
          } else {
            setTerminalHistory((prev) => [
              ...prev,
              { kind: 'out', text: msg.output },
            ]);
          }
        } else if (msg.type === 'command:ack' && msg.deviceId === device.id) {
          void loadDetail();
        }
      } catch {
        // ignore
      }
    };
    wsSocket.addEventListener('message', handler);
    return () => wsSocket.removeEventListener('message', handler);
  }, [wsSocket, device.id]);

  useEffect(() => {
    terminalBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [terminalHistory]);

  useEffect(() => {
    logsBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs.length]);

  const copyText = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const dispatchCommand = async (
    commandType: string,
    payload: Record<string, unknown> = {}
  ) => {
    setActionsMenuOpen(false);
    await apiFetch(`/api/orgs/${orgId}/devices/${device.id}/commands`, token, {
      method: 'POST',
      body: JSON.stringify({ commandType, payload }),
    });
    await loadDetail();
  };

  const handleSaveName = async () => {
    setEditingName(false);
    if (!nameDraft.trim() || nameDraft === device.name) return;
    const updated = await apiFetch<Device>(`/api/orgs/${orgId}/devices/${device.id}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ name: nameDraft.trim() }),
    });
    onDeviceUpdated(updated);
  };

  const handleSaveNotes = async () => {
    setNotesSaving(true);
    try {
      const updated = await apiFetch<Device>(`/api/orgs/${orgId}/devices/${device.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ notes: notesDraft }),
      });
      onDeviceUpdated(updated);
    } finally {
      setNotesSaving(false);
    }
  };

  const handleTogglePublicUrl = async () => {
    const updated = await apiFetch<Device>(`/api/orgs/${orgId}/devices/${device.id}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ publicDeviceUrlEnabled: !device.publicDeviceUrlEnabled }),
    });
    onDeviceUpdated(updated);
  };

  const handleToggleLocalMode = async () => {
    setActionsMenuOpen(false);
    const updated = await apiFetch<Device>(`/api/orgs/${orgId}/devices/${device.id}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ localModeEnabled: !device.localModeEnabled }),
    });
    onDeviceUpdated(updated);
  };

  const handleRotateToken = async () => {
    const res = await apiFetch<{ deviceToken: string }>(
      `/api/orgs/${orgId}/devices/${device.id}/rotate-token`,
      token,
      { method: 'POST' }
    );
    setRotatedToken(res.deviceToken);
    await loadDetail();
  };

  const handleDeleteDevice = async () => {
    setActionsMenuOpen(false);
    await apiFetch(`/api/orgs/${orgId}/devices/${device.id}`, token, { method: 'DELETE' });
    onDeviceDeleted(device.id);
  };

  const handleUpdateReleasePolicy = async (releasePolicy: 'DEFAULT' | 'PINNED', targetRelease?: string) => {
    setConfigSaving(true);
    try {
      const updated = await apiFetch<Device>(`/api/orgs/${orgId}/devices/${device.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          releasePolicy,
          ...(targetRelease ? { targetRelease } : {}),
        }),
      });
      onDeviceUpdated(updated);
    } finally {
      setConfigSaving(false);
    }
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tagDraft.trim();
    if (!cleaned) return;
    const nextTags = Array.from(new Set([...(device.tagsJson || []), cleaned])).slice(0, 15);
    setTagDraft('');
    const updated = await apiFetch<Device>(`/api/orgs/${orgId}/devices/${device.id}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ tagsJson: nextTags }),
    });
    onDeviceUpdated(updated);
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    const nextTags = (device.tagsJson || []).filter((t) => t !== tagToRemove);
    const updated = await apiFetch<Device>(`/api/orgs/${orgId}/devices/${device.id}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ tagsJson: nextTags }),
    });
    onDeviceUpdated(updated);
  };

  const exportDiagnosticsBundle = () => {
    const bundle = {
      generatedAt: new Date().toISOString(),
      device,
      profile,
      services,
      recentTelemetry: telemetry,
      recentCommands: commands,
      recentLogs: logs,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${device.name}-diagnostics-${device.uuid.slice(0, 7)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleStartTerminal = () => {
    setTerminalActive(true);
    setTerminalHistory([
      {
        kind: 'out',
        text: `Connected to ${device.name} (${device.uuid.slice(0, 7)}) [${terminalTarget}] via WebSocket-MQTT RPC.\nType 'help' for diagnostics commands.`,
      },
    ]);
  };

  const handleSendTerminal = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = terminalInput.trim();
    if (!cmd) return;
    setTerminalHistory((prev) => [
      ...prev,
      { kind: 'in', text: `${terminalTarget}@${device.uuid.slice(0, 7)}:~# ${cmd}` },
    ]);
    setTerminalInput('');

    if (wsSocket && wsSocket.readyState === WebSocket.OPEN) {
      wsSocket.send(
        JSON.stringify({
          type: 'terminal:exec',
          orgId,
          deviceId: device.id,
          target: terminalTarget,
          command: cmd,
        })
      );
    } else {
      setTerminalHistory((prev) => [
        ...prev,
        { kind: 'out', text: 'WebSocket disconnected — reconnecting...' },
      ]);
    }
  };

  const downloadLogs = () => {
    const text = logs
      .map((l) => `${l.timestamp} [${l.level}] [${l.serviceName}] ${l.message}`)
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${device.name}-logs.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredLogs = logs.filter((l) => {
    if (logLevelFilter !== 'ALL' && l.level !== logLevelFilter) return false;
    if (logSearch.trim()) {
      const q = logSearch.toLowerCase();
      return (
        l.message.toLowerCase().includes(q) ||
        l.serviceName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // 5-block CPU meter matching screenshot 7_d316466b.png
  const cpuSegments = Math.max(
    device.status === 'online' ? 1 : 0,
    Math.min(5, Math.round((device.cpuPercent / 100) * 5))
  );
  const memPct = Math.min(
    100,
    Math.round((device.memoryUsedMb / Math.max(1, device.memoryTotalMb)) * 100)
  );
  const storagePct = Math.min(
    100,
    Math.round((device.storageUsedMb / Math.max(1, device.storageTotalMb)) * 100)
  );
  const tempPct = Math.min(100, Math.round((device.temperatureC / 95) * 100));

  if (section === 'variables') {
    return (
      <VariablesSecretsView
        orgId={orgId}
        profileId={profile.id}
        deviceId={device.id}
        token={token}
        variables={deviceVars}
        title={`Device Variables & Secrets — ${device.name}`}
        subtitle="Device-level overrides take precedence over Device Profile variables and are synced over MQTT."
        onRefresh={() => void loadVars()}
      />
    );
  }

  if (section === 'multimedia') {
    return (
      <MultimediaAnalyticsView
        orgId={orgId}
        token={token}
        devices={[device]}
        liveFrames={liveFrames}
        focusedDeviceId={device.id}
      />
    );
  }

  if (section === 'location') {
    return (
      <GisMapDashboard
        devices={[device]}
        orgName={orgName}
        token={token}
        trails={trails}
        onSelectDevice={() => {}}
      />
    );
  }

  if (section === 'configuration') {
    return (
      <div className="space-y-4">
        <div className="bg-white border border-[#DDE5ED] rounded-md p-5 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#1E293B] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#00AEEF]" />
              <span>{device.name} · Device Configuration</span>
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              UUID: <code className="font-mono">{device.uuid}</code> · Profile:{' '}
              <code className="font-mono">{profile.slug}</code> · Arch:{' '}
              <code className="font-mono">{profile.architecture}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('summary')}
            className="px-4 py-1.5 rounded-full border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
          >
            Back to Summary
          </button>
        </div>

        {/* Connectivity & Release Pinning */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-[#DDE5ED] rounded-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#1E293B]">Connectivity &amp; Edge Mode</h3>

            <div className="flex items-center justify-between py-2 border-b border-[#EEF2F6]">
              <div>
                <div className="text-xs font-semibold text-[#1E293B]">Public Device URL</div>
                <div className="text-[11px] text-[#64748B]">
                  Expose Cloudlink HTTP tunnel for remote edge inference endpoints
                </div>
              </div>
              <button
                type="button"
                onClick={handleTogglePublicUrl}
                className={`w-10 h-5 rounded-full transition-colors p-0.5 flex items-center ${
                  device.publicDeviceUrlEnabled ? 'bg-[#00AEEF] justify-end' : 'bg-[#CBD5E1] justify-start'
                }`}
                aria-label="Toggle public device URL"
              >
                <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
              </button>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-[#EEF2F6]">
              <div>
                <div className="text-xs font-semibold text-[#1E293B]">Local Development Mode</div>
                <div className="text-[11px] text-[#64748B]">
                  Allow direct LAN container push &amp; live supervisor debugging
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleLocalMode}
                className={`w-10 h-5 rounded-full transition-colors p-0.5 flex items-center ${
                  device.localModeEnabled ? 'bg-[#00AEEF] justify-end' : 'bg-[#CBD5E1] justify-start'
                }`}
                aria-label="Toggle local mode"
              >
                <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
              </button>
            </div>

            <div className="space-y-2 pt-1 text-xs">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                MQTT Topic Prefix &amp; HTTP Ingest Endpoint
              </div>
              <div className="p-2.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] font-mono text-[11px] text-[#334155] space-y-1">
                <div className="truncate">
                  <span className="text-[#64748B]">MQTT:</span> {profile.mqttTopicPrefix}/device/{device.uuid}
                </div>
                <div>
                  <span className="text-[#64748B]">HTTP:</span> POST /api/telemetry/ingest
                </div>
              </div>
            </div>
          </div>

          {/* Release Policy & Tags */}
          <div className="bg-white border border-[#DDE5ED] rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1E293B]">Release Pinning &amp; Tags</h3>
              {configSaving && <span className="text-[11px] text-[#0088CC]">Saving...</span>}
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Release Policy
              </label>
              <div className="flex gap-2">
                {(['DEFAULT', 'PINNED'] as const).map((pol) => (
                  <button
                    key={pol}
                    type="button"
                    onClick={() => handleUpdateReleasePolicy(pol, device.targetRelease || undefined)}
                    className={`px-3 py-1.5 rounded text-xs font-semibold border transition-colors ${
                      device.releasePolicy === pol
                        ? 'bg-[#243B4E] text-white border-[#243B4E]'
                        : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {pol === 'DEFAULT' ? 'Track Fleet Latest' : 'Pin Specific Release'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                Target Release Version
              </label>
              <select
                value={device.targetRelease || ''}
                onChange={(e) => handleUpdateReleasePolicy('PINNED', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF] bg-white"
              >
                {profileReleases.length === 0 ? (
                  <option value={device.targetRelease || ''}>{device.targetRelease || 'v1.0.0-edge'}</option>
                ) : (
                  profileReleases.map((rel) => (
                    <option key={rel.id} value={rel.version}>
                      {rel.version} ({rel.commitHash.slice(0, 7)}) — {rel.status}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="pt-2 border-t border-[#EEF2F6] space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Device Tags ({device.tagsJson?.length || 0})
              </label>
              <form onSubmit={handleAddTag} className="flex gap-2">
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  placeholder="e.g. site:warehouse-a"
                  className="flex-1 px-3 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Tag</span>
                </button>
              </form>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(device.tagsJson || []).length === 0 ? (
                  <span className="text-xs text-[#64748B]">No tags configured</span>
                ) : (
                  (device.tagsJson || []).map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F1F5F9] text-[#334155] font-mono text-[11px]"
                    >
                      <Tag className="w-3 h-3 text-[#64748B]" />
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="text-[#64748B] hover:text-[#DC2626]"
                        aria-label={`Remove ${tag}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Isolated Device Telemetry Authentication */}
        <div className="bg-white border border-[#DDE5ED] rounded-md p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#1E293B]">
                Isolated Device Telemetry Authentication
              </h3>
              <p className="text-xs text-[#64748B]">
                Active Token Prefix: <code className="font-mono text-[#9F1239]">{device.apiTokenPrefix}</code> — Rotate to issue a fresh{' '}
                <code className="font-mono">edg_dev_*</code> credential for HTTP &amp; MQTT auth.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRotateToken}
              className="px-4 py-2 rounded-full bg-[#2C475E] hover:bg-[#213648] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Rotate Device Token</span>
            </button>
          </div>

          {rotatedToken && (
            <div className="p-3 rounded bg-[#F0FDF4] border border-[#BBF7D0] text-xs space-y-1">
              <div className="font-semibold text-[#15803D]">
                New Device API Token (shown once — copy now):
              </div>
              <div className="flex items-center justify-between gap-2 font-mono bg-white px-2.5 py-1.5 rounded border border-[#DCFCE7]">
                <span className="truncate">{rotatedToken}</span>
                <button
                  type="button"
                  onClick={() => copyText('rot', rotatedToken)}
                  className="text-[#0088CC] font-sans font-semibold shrink-0"
                >
                  {copiedKey === 'rot' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (section === 'actions') {
    return (
      <div className="space-y-4">
        <div className="bg-white border border-[#DDE5ED] rounded-md p-5 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#1E293B]">
              {device.name} · Remote Actions &amp; Lifecycle Control
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Dispatches authenticated commands over MQTT QoS 1 (<code className="font-mono">{profile.mqttTopicPrefix}/device/{device.uuid}/cmd</code>) and HTTP command queue.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('summary')}
            className="px-4 py-1.5 rounded-full border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
          >
            Back to Summary
          </button>
        </div>

        {/* Standard Remote Control Actions */}
        <div className="bg-white border border-[#DDE5ED] rounded-md p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#1E293B]">Supervisor &amp; OTA Lifecycle Actions</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => dispatchCommand('reboot')}
              className="p-3.5 rounded border border-[#DDE5ED] hover:border-[#00AEEF] hover:bg-[#F8FAFC] text-left transition-colors"
            >
              <div className="text-xs font-bold text-[#1E293B] flex items-center gap-1.5">
                <RotateCw className="w-3.5 h-3.5 text-[#0088CC]" />
                <span>Reboot Device</span>
              </div>
              <div className="text-[11px] text-[#64748B] mt-1">
                Gracefully reboots EdgeOS host kernel &amp; runtime
              </div>
            </button>
            <button
              type="button"
              onClick={() => dispatchCommand('restart_services')}
              className="p-3.5 rounded border border-[#DDE5ED] hover:border-[#00AEEF] hover:bg-[#F8FAFC] text-left transition-colors"
            >
              <div className="text-xs font-bold text-[#1E293B] flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-[#0088CC]" />
                <span>Restart All Services</span>
              </div>
              <div className="text-[11px] text-[#64748B] mt-1">
                Restarts AI inference &amp; telemetry containers
              </div>
            </button>
            <button
              type="button"
              onClick={() =>
                dispatchCommand('ota_deploy', {
                  version: device.targetRelease || profile.targetReleaseVersion || 'v1.0.0-edge',
                })
              }
              className="p-3.5 rounded border border-[#DDE5ED] hover:border-[#00AEEF] hover:bg-[#F8FAFC] text-left transition-colors"
            >
              <div className="text-xs font-bold text-[#1E293B] flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-[#16A34A]" />
                <span>Trigger OTA Update</span>
              </div>
              <div className="text-[11px] text-[#64748B] mt-1">
                Deploy target release <span className="font-mono">{device.targetRelease}</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => dispatchCommand('env_sync')}
              className="p-3.5 rounded border border-[#DDE5ED] hover:border-[#00AEEF] hover:bg-[#F8FAFC] text-left transition-colors"
            >
              <div className="text-xs font-bold text-[#1E293B] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#7C3AED]" />
                <span>Sync Env &amp; Secrets</span>
              </div>
              <div className="text-[11px] text-[#64748B] mt-1">
                Pushes encrypted env variables to supervisor
              </div>
            </button>
          </div>
        </div>

        {/* Destructive Danger Zone */}
        <div className="bg-white border border-[#FECACA] rounded-md p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#B91C1C] flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            <span>Danger Zone</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => dispatchCommand('purge_data')}
              className="p-3 rounded border border-[#FECACA] hover:bg-[#FEF2F2] text-left"
            >
              <div className="text-xs font-bold text-[#B91C1C]">Purge Device Data</div>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                Clears local /mnt/data inference buffer &amp; media cache
              </div>
            </button>
            <button
              type="button"
              onClick={() => dispatchCommand('shutdown')}
              className="p-3 rounded border border-[#FECACA] hover:bg-[#FEF2F2] text-left"
            >
              <div className="text-xs font-bold text-[#B91C1C]">Shutdown Hardware</div>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                Powers down edge compute node remotely
              </div>
            </button>
            {confirmDelete ? (
              <div className="p-3 rounded border border-[#EF4444] bg-[#FEF2F2] flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#B91C1C]">Confirm delete?</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleDeleteDevice}
                    className="px-2.5 py-1 rounded bg-[#DC2626] text-white text-[11px] font-semibold"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1 rounded border border-[#CBD5E1] bg-white text-[11px] text-[#334155]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="p-3 rounded border border-[#FECACA] hover:bg-[#FEF2F2] text-left"
              >
                <div className="text-xs font-bold text-[#B91C1C]">Delete Device</div>
                <div className="text-[11px] text-[#64748B] mt-0.5">
                  Permanently deregister {device.name} from PostgreSQL
                </div>
              </button>
            )}
          </div>
        </div>

        {/* Bidirectional Command Audit */}
        <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EEF2F6] text-xs font-bold uppercase tracking-wider text-[#475569]">
            Bidirectional Command Audit ({commands.length})
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[12px] font-semibold text-[#334155]">
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Command</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Result</th>
                <th className="py-2.5 px-4">Issued</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6] text-xs">
              {commands.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[#64748B]">
                    No remote commands dispatched yet. Trigger an action above to queue via MQTT &amp; HTTP.
                  </td>
                </tr>
              ) : (
                commands.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-4 font-mono">#{c.id}</td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#1E293B]">
                      {c.commandType}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          c.status === 'acked'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : c.status === 'failed'
                              ? 'bg-[#FEE2E2] text-[#B91C1C]'
                              : 'bg-[#E0F2FE] text-[#0369A1]'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-[#475569]">{c.resultMessage || 'Pending device ack...'}</td>
                    <td className="py-2.5 px-4 text-[#64748B] tabular-nums">
                      {formatRelativeTime(c.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'diagnostics') {
    const runningSvcs = services.filter((s) => s.status === 'Running').length;
    const checks = [
      {
        name: 'Supervisor Heartbeat & Cloudlink',
        ok: device.status === 'online' && device.heartbeatOk,
        warn: device.status === 'updating',
        detail:
          device.status === 'online'
            ? `Connected · RTT ${device.networkLatencyMs.toFixed(1)} ms · Last seen ${formatRelativeTime(device.lastSeenAt)}`
            : 'Device currently offline or heartbeat missed',
      },
      {
        name: 'Thermal & CPU Envelope',
        ok: device.temperatureC < 75 && device.cpuPercent < 85,
        warn: device.temperatureC >= 75 || device.cpuPercent >= 85,
        detail: `CPU ${device.cpuPercent.toFixed(1)}% · GPU ${device.gpuPercent.toFixed(1)}% · Temp ${device.temperatureC.toFixed(1)}°C`,
      },
      {
        name: 'Memory & NVMe Storage Headroom',
        ok: memPct < 88 && storagePct < 88,
        warn: memPct >= 88 || storagePct >= 88,
        detail: `RAM ${device.memoryUsedMb}/${device.memoryTotalMb} MB (${memPct}%) · Disk ${storagePct}%`,
      },
      {
        name: 'Edge AI Containers & Inference',
        ok: services.length > 0 && runningSvcs === services.length,
        warn: runningSvcs > 0 && runningSvcs < services.length,
        detail: `${runningSvcs}/${services.length} containers running · ${device.inferenceFps.toFixed(1)} FPS`,
      },
    ];

    return (
      <div className="space-y-4">
        <div className="bg-white border border-[#DDE5ED] rounded-md p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#1E293B] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#00AEEF]" />
              <span>{device.name} · Hardware &amp; Telemetry Diagnostics</span>
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Live health checks computed from PostgreSQL telemetry ({telemetry.length} samples) &amp; container states.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportDiagnosticsBundle}
              className="px-3.5 py-1.5 rounded-full bg-[#243B4E] hover:bg-[#1B2D3D] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Export Diagnostics JSON</span>
            </button>
            <button
              type="button"
              onClick={() => void loadDetail()}
              className="px-3.5 py-1.5 rounded-full border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
            >
              Refresh Checks
            </button>
          </div>
        </div>

        {/* Live Health Checks Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {checks.map((chk) => (
            <div key={chk.name} className="bg-white border border-[#DDE5ED] rounded-md p-4 flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#1E293B] flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>{chk.name}</span>
                </div>
                <div className="text-xs text-[#64748B] mt-1 font-mono tabular-nums">{chk.detail}</div>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${
                  chk.ok
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : chk.warn
                      ? 'bg-[#FEF3C7] text-[#B45309]'
                      : 'bg-[#FEE2E2] text-[#B91C1C]'
                }`}
              >
                {chk.ok ? 'PASS' : chk.warn ? 'WARN' : 'FAIL'}
              </span>
            </div>
          ))}
        </div>

        {/* Recent Telemetry Samples Table */}
        <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EEF2F6] flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#475569]">
              Recent PostgreSQL Telemetry Samples ({telemetry.length})
            </span>
            {telemetry.length === 0 && (
              <span className="text-[11px] text-[#B45309] flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                No telemetry ingested yet
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#334155]">
                  <th className="py-2.5 px-4">Protocol</th>
                  <th className="py-2.5 px-4">CPU</th>
                  <th className="py-2.5 px-4">GPU</th>
                  <th className="py-2.5 px-4">RAM</th>
                  <th className="py-2.5 px-4">Temp</th>
                  <th className="py-2.5 px-4">AI FPS</th>
                  <th className="py-2.5 px-4">RTT</th>
                  <th className="py-2.5 px-4">Recorded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-xs font-mono tabular-nums">
                {telemetry
                  .slice(-15)
                  .reverse()
                  .map((rec) => (
                    <tr key={rec.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2 px-4 uppercase font-bold text-[#0369A1]">{rec.protocol}</td>
                      <td className="py-2 px-4">{rec.cpuPercent.toFixed(1)}%</td>
                      <td className="py-2 px-4">{rec.gpuPercent.toFixed(1)}%</td>
                      <td className="py-2 px-4">{rec.memoryUsedMb} MB</td>
                      <td className="py-2 px-4">{rec.temperatureC.toFixed(1)}°C</td>
                      <td className="py-2 px-4">{rec.inferenceFps.toFixed(1)}</td>
                      <td className="py-2 px-4">{rec.networkLatencyMs.toFixed(1)} ms</td>
                      <td className="py-2 px-4 font-sans text-[#64748B]">
                        {formatRelativeTime(rec.recordedAt)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // DEFAULT: Exact balenaCloud-faithful Device Summary Split View
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBackToProfile}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#1E293B]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to {profile.name} Devices</span>
        </button>
        <span className="text-xs text-[#64748B] font-mono tabular-nums">
          Telemetry samples: {telemetry.length} · Last sync: {formatRelativeTime(device.lastSeenAt)}
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (6 cols): Device Info Card + Services Card */}
        <div className="xl:col-span-6 space-y-5">
          {/* Device Info Card (Matches screenshot 7_d316466b.png & 13_6ac55a18.png) */}
          <div className="bg-white border border-[#DDE5ED] rounded-md p-5">
            {/* Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EEF2F6]">
              <div className="flex items-center gap-2">
                {editingName ? (
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={handleSaveName}
                    onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
                    autoFocus
                    className="font-display text-xl font-bold text-[#1E293B] border-b border-[#00AEEF] focus:outline-none"
                  />
                ) : (
                  <>
                    <h1 className="font-display text-xl font-bold text-[#243B4E]">{device.name}</h1>
                    <button
                      type="button"
                      onClick={() => setEditingName(true)}
                      className="text-[#64748B] hover:text-[#243B4E] p-1"
                      aria-label="Rename device"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 relative">
                <button
                  type="button"
                  onClick={() => dispatchCommand('reboot')}
                  className="px-3.5 py-1.5 rounded-full bg-[#4A7294] hover:bg-[#3A5D7B] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Reboot</span>
                </button>
                <button
                  type="button"
                  onClick={() => dispatchCommand('restart_services')}
                  className="px-3.5 py-1.5 rounded-full bg-[#4A7294] hover:bg-[#3A5D7B] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Restart services</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActionsMenuOpen((v) => !v)}
                  className="w-8 h-8 rounded-full bg-[#2C475E] hover:bg-[#203547] text-white flex items-center justify-center transition-colors"
                  aria-label="Device actions menu"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>

                {actionsMenuOpen && (
                  <div className="absolute right-0 top-10 w-52 bg-white border border-[#DDE5ED] rounded-md shadow-lg z-30 py-1 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        dispatchCommand('ota_deploy', { version: profile.targetReleaseVersion })
                      }
                      className="w-full text-left px-4 py-2 text-[#243B4E] hover:bg-[#F8FAFC]"
                    >
                      Trigger OTA Update
                    </button>
                    <button
                      type="button"
                      onClick={() => dispatchCommand('env_sync')}
                      className="w-full text-left px-4 py-2 text-[#243B4E] hover:bg-[#F8FAFC]"
                    >
                      Sync Env &amp; Secrets
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleLocalMode}
                      className="w-full text-left px-4 py-2 text-[#243B4E] hover:bg-[#F8FAFC]"
                    >
                      {device.localModeEnabled ? 'Disable local mode' : 'Enable local mode'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        onNavigateSection('configuration');
                      }}
                      className="w-full text-left px-4 py-2 text-[#243B4E] hover:bg-[#F8FAFC]"
                    >
                      Rotate Device API Token
                    </button>
                    <div className="my-1 border-t border-[#EEF2F6]" />
                    <button
                      type="button"
                      onClick={() => dispatchCommand('purge_data')}
                      className="w-full text-left px-4 py-2 text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      Purge data
                    </button>
                    <button
                      type="button"
                      onClick={() => dispatchCommand('shutdown')}
                      className="w-full text-left px-4 py-2 text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      Shutdown
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteDevice}
                      className="w-full text-left px-4 py-2 text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      Delete device
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Metadata 3-Column Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-5 gap-x-4 pt-4 text-xs">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  STATUS
                </div>
                <div className="flex items-center gap-1.5 font-medium text-[#1E293B]">
                  {device.status === 'online' ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                      <span>Online</span>
                    </>
                  ) : device.status === 'updating' ? (
                    <>
                      <RefreshCw className="w-4 h-4 text-[#00AEEF] animate-spin" />
                      <span>Updating</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 text-[#EF4444]" />
                      <span>Offline</span>
                    </>
                  )}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  UUID
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="bg-[#FDF2F4] text-[#9F1239] font-mono px-1.5 py-0.5 rounded">
                    {device.uuid.slice(0, 7)}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('uuid', device.uuid)}
                    className="text-[#64748B] hover:text-[#1E293B]"
                  >
                    {copiedKey === 'uuid' ? (
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  TYPE
                </div>
                <div className="flex items-center gap-2 text-[#1E293B] font-medium">
                  <DeviceHardwareIcon deviceType={device.deviceType} size="sm" />
                  <span className="truncate">{getDeviceDisplayName(device.deviceType)}</span>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  ONLINE FOR
                </div>
                <div className="text-[#1E293B] font-medium tabular-nums">
                  {formatUptime(device.uptimeSeconds)}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  HOST OS VERSION
                </div>
                <div className="space-y-1">
                  <div className="text-[#0088CC] font-medium">{device.osVersion}</div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold lowercase ${
                      device.osVariant === 'Production'
                        ? 'bg-[#E0F2FE] text-[#0369A1]'
                        : 'bg-[#F3E8FF] text-[#7E22CE]'
                    }`}
                  >
                    {device.osVariant}
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  SUPERVISOR VERSION
                </div>
                <div className="text-[#0088CC] font-medium font-mono tabular-nums">
                  {device.supervisorVersion}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  CURRENT RELEASE
                </div>
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] font-mono text-[11px] font-semibold">
                  {device.currentRelease}
                </span>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  TARGET RELEASE
                </div>
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] font-mono text-[11px] font-semibold">
                  {device.targetRelease}
                </span>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  PUBLIC DEVICE URL
                </div>
                <button
                  type="button"
                  onClick={handleTogglePublicUrl}
                  className={`w-10 h-5 rounded-full transition-colors p-0.5 flex items-center ${
                    device.publicDeviceUrlEnabled ? 'bg-[#00AEEF] justify-end' : 'bg-[#CBD5E1] justify-start'
                  }`}
                  aria-label="Toggle public device URL"
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                </button>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  LOCAL IP ADDRESS
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="bg-[#FDF2F4] text-[#9F1239] font-mono px-1.5 py-0.5 rounded tabular-nums">
                    {device.localIp}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('lip', device.localIp)}
                    className="text-[#64748B] hover:text-[#1E293B]"
                  >
                    {copiedKey === 'lip' ? (
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  PUBLIC IP ADDRESS
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="bg-[#FDF2F4] text-[#9F1239] font-mono px-1.5 py-0.5 rounded tabular-nums">
                    {device.publicIp}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('pip', device.publicIp)}
                    className="text-[#64748B] hover:text-[#1E293B]"
                  >
                    {copiedKey === 'pip' ? (
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  MAC ADDRESS
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="bg-[#FDF2F4] text-[#9F1239] font-mono px-1.5 py-0.5 rounded tabular-nums">
                    {device.macAddress}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('mac', device.macAddress)}
                    className="text-[#64748B] hover:text-[#1E293B]"
                  >
                    {copiedKey === 'mac' ? (
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Tags & Notes */}
            <div className="mt-5 pt-4 border-t border-[#EEF2F6] space-y-4">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                  TAGS ({device.tagsJson?.length || 0})
                </div>
                {device.tagsJson && device.tagsJson.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {device.tagsJson.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#334155] font-mono text-[11px]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-xs text-[#64748B]">No tags configured yet</span>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    NOTES
                  </span>
                  {notesSaving && (
                    <span className="text-[10px] text-[#0088CC]">Saving...</span>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  onBlur={handleSaveNotes}
                  placeholder="Add device notes..."
                  className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF] resize-y"
                />
              </div>
            </div>
          </div>

          {/* Services Card (Matches screenshot 15_c10c5735.jpg) */}
          <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
            <div className="px-5 py-3 border-b border-[#EEF2F6] flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                SERVICES
              </span>
              <span className="text-xs text-[#64748B]">{services.length} containers</span>
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                  <th className="py-2.5 px-4">Service</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Release</th>
                  <th className="py-2.5 px-4 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6] text-xs">
                {services.map((svc, idx) => {
                  const badgeColors = [
                    'bg-[#84CC16] text-white',
                    'bg-[#0F172A] text-white',
                    'bg-[#0284C7] text-white',
                    'bg-[#991B1B] text-white',
                  ];
                  return (
                    <tr key={svc.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-mono text-[11px] font-semibold ${
                            badgeColors[idx % badgeColors.length]
                          }`}
                        >
                          {svc.serviceName}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#1E293B]">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              svc.status === 'Running' ? 'bg-[#22C55E]' : 'bg-[#94A3B8]'
                            }`}
                          />
                          <span>{svc.status}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#475569]">
                        {svc.releaseVersion}
                      </td>
                      <td className="py-2.5 px-4 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            dispatchCommand('service_action', {
                              serviceName: svc.serviceName,
                              action: 'start',
                            })
                          }
                          title="Start service"
                          className="p-1 rounded hover:bg-[#E2E8F0] text-[#16A34A]"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            dispatchCommand('service_action', {
                              serviceName: svc.serviceName,
                              action: 'stop',
                            })
                          }
                          title="Stop service"
                          className="p-1 rounded hover:bg-[#E2E8F0] text-[#DC2626]"
                        >
                          <Square className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            dispatchCommand('service_action', {
                              serviceName: svc.serviceName,
                              action: 'restart',
                            })
                          }
                          title="Restart service"
                          className="p-1 rounded hover:bg-[#E2E8F0] text-[#0088CC]"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* RIGHT COLUMN (6 cols): Hardware Telemetry Card + Logs Card + Terminal Card */}
        <div className="xl:col-span-6 space-y-5">
          {/* Hardware Telemetry Card (Exact match to screenshot 7_d316466b.png) */}
          <div className="bg-white border border-[#DDE5ED] rounded-md p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
              {/* CPU 5-Segment Bar */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="flex items-center gap-1.5 font-medium text-[#475569]">
                    <Cpu className="w-3.5 h-3.5 text-[#64748B]" /> CPU
                  </span>
                  <span className="font-mono font-semibold text-[#1E293B] tabular-nums">
                    ~{Math.round(device.cpuPercent)}%
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5 h-3">
                  {[1, 2, 3, 4, 5].map((seg) => (
                    <div
                      key={seg}
                      className={`rounded-xs ${
                        seg <= cpuSegments
                          ? device.cpuPercent >= 85
                            ? 'bg-[#EF4444]'
                            : 'bg-[#16A34A]'
                          : 'bg-[#E2E8F0]'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Temperature */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="flex items-center gap-1.5 font-medium text-[#475569]">
                    <Thermometer className="w-3.5 h-3.5 text-[#64748B]" /> Temperature
                  </span>
                  <span className="font-mono font-semibold text-[#1E293B] tabular-nums">
                    ~{Math.round(device.temperatureC)}C
                  </span>
                </div>
                <div className="h-3 w-full bg-[#E2E8F0] rounded-xs overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      device.temperatureC >= 75
                        ? 'bg-[#EF4444]'
                        : device.temperatureC >= 60
                          ? 'bg-[#F59E0B]'
                          : 'bg-[#16A34A]'
                    }`}
                    style={{ width: `${tempPct}%` }}
                  />
                </div>
              </div>

              {/* Memory */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="flex items-center gap-1.5 font-medium text-[#475569]">
                    <MemoryStick className="w-3.5 h-3.5 text-[#64748B]" /> Memory
                  </span>
                  <span className="font-mono text-[#1E293B] tabular-nums">
                    {device.memoryUsedMb} MB / {(device.memoryTotalMb / 1024).toFixed(1)} GB
                  </span>
                </div>
                <div className="h-3 w-full bg-[#E2E8F0] rounded-xs overflow-hidden">
                  <div
                    className="h-full bg-[#16A34A] transition-all"
                    style={{ width: `${memPct}%` }}
                  />
                </div>
              </div>

              {/* Storage */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="flex items-center gap-1.5 font-medium text-[#475569]">
                    <HardDrive className="w-3.5 h-3.5 text-[#64748B]" /> Storage
                  </span>
                  <span className="font-mono text-[#1E293B] tabular-nums">
                    {device.storageUsedMb} MB / {(device.storageTotalMb / 1024).toFixed(1)} GB
                  </span>
                </div>
                <div className="h-3 w-full bg-[#E2E8F0] rounded-xs overflow-hidden">
                  <div
                    className="h-full bg-[#16A34A] transition-all"
                    style={{ width: `${storagePct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#EEF2F6] flex flex-wrap items-center justify-between gap-3 text-xs text-[#475569] tabular-nums">
              <span>
                GPU Load: <strong className="font-mono text-[#1E293B]">{device.gpuPercent.toFixed(1)}%</strong>
              </span>
              <span>
                AI Vision: <strong className="font-mono text-[#1E293B]">{device.inferenceFps.toFixed(1)} FPS</strong>
              </span>
              <span>
                Network RTT: <strong className="font-mono text-[#1E293B]">{device.networkLatencyMs.toFixed(1)} ms</strong>
              </span>
            </div>
          </div>

          {/* Logs Card (Exact match to screenshots 7_d316466b.png & 10_8d3ebc1f.jpg) */}
          <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#EEF2F6] flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#243B4E]">Logs</h3>
              <div className="flex items-center gap-3 text-xs text-[#475569]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logsUtc}
                    onChange={(e) => setLogsUtc(e.target.checked)}
                    className="rounded border-[#CBD5E1]"
                  />
                  <span>UTC</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logsTimestamps}
                    onChange={(e) => setLogsTimestamps(e.target.checked)}
                    className="rounded border-[#CBD5E1]"
                  />
                  <span>Timestamps</span>
                </label>
                <button
                  type="button"
                  onClick={downloadLogs}
                  className="p-1.5 rounded-full border border-[#CBD5E1] hover:bg-[#F8FAFC]"
                  title="Download logs"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setLogs([])}
                  className="p-1.5 rounded-full border border-[#CBD5E1] hover:bg-[#F8FAFC]"
                  title="Clear logs view"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="bg-[#222629] p-3">
              {/* Filter Bar inside Dark Console */}
              <div className="flex flex-wrap items-center gap-2.5 pb-2.5 border-b border-[#373D43]">
                <button
                  type="button"
                  onClick={() =>
                    setLogLevelFilter((cur) =>
                      cur === 'ALL' ? 'INFO' : cur === 'INFO' ? 'WARN' : cur === 'WARN' ? 'ERROR' : 'ALL'
                    )
                  }
                  className="px-3 py-1 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Filter className="w-3 h-3" />
                  <span>{logLevelFilter === 'ALL' ? 'Add filter' : `Level: ${logLevelFilter}`}</span>
                </button>
                <div className="flex-1 min-w-[140px] flex items-center gap-1.5 border-b border-[#4B5563] pb-1">
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Search entries..."
                    className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Monospace Log Stream */}
              <div className="h-[190px] overflow-y-auto console-scroll pt-2 font-mono text-[11.5px] leading-relaxed space-y-1">
                {filteredLogs.length === 0 ? (
                  <div className="text-[#EAB308]">No logs matching current filter</div>
                ) : (
                  filteredLogs.map((l) => {
                    const ts = new Date(l.timestamp);
                    const formattedTs = logsUtc
                      ? ts.toISOString().slice(11, 19)
                      : ts.toTimeString().slice(0, 8);
                    return (
                      <div key={l.id} className="break-all">
                        {logsTimestamps && (
                          <span className="text-[#94A3B8] mr-2">{formattedTs}</span>
                        )}
                        <span className="bg-[#365314] text-[#BEF264] px-1 rounded mr-2">
                          {l.serviceName}
                        </span>
                        <span
                          className={
                            l.level === 'ERROR'
                              ? 'text-[#F87171]'
                              : l.level === 'WARN'
                                ? 'text-[#FBBF24]'
                                : 'text-[#EAB308]'
                          }
                        >
                          {l.message}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={logsBottomRef} />
              </div>
            </div>
          </div>

          {/* Bidirectional Terminal Card (Exact match to screenshots 7_d316466b.png & 10_8d3ebc1f.jpg) */}
          <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#EEF2F6] flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#243B4E]">Terminal</h3>
              <button
                type="button"
                onClick={() => !terminalActive && handleStartTerminal()}
                className="p-1.5 rounded-full border border-[#CBD5E1] hover:bg-[#F8FAFC] text-[#475569]"
                title="Expand / Start terminal"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="bg-[#2D3136] min-h-[210px] flex flex-col justify-between">
              {!terminalActive ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
                  <select
                    value={terminalTarget}
                    onChange={(e) => setTerminalTarget(e.target.value)}
                    className="px-4 py-1.5 rounded-full bg-white text-[#243B4E] text-xs font-semibold focus:outline-none min-w-[160px]"
                  >
                    <option value="Host OS">Host OS</option>
                    {services.map((s) => (
                      <option key={s.id} value={s.serviceName}>
                        {s.serviceName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleStartTerminal}
                    className="px-5 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <TerminalIcon className="w-3.5 h-3.5" />
                    <span>Start terminal session</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col h-[220px]">
                  <div className="px-3 py-1.5 bg-[#222629] border-b border-[#373D43] flex items-center justify-between text-[11px] font-mono text-slate-300">
                    <span>
                      SSH-WS: {terminalTarget}@{device.name} ({device.uuid.slice(0, 7)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setTerminalActive(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      Disconnect
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto console-scroll p-3 font-mono text-xs space-y-1.5">
                    {terminalHistory.map((item, idx) => (
                      <pre
                        key={idx}
                        className={`whitespace-pre-wrap break-words font-mono ${
                          item.kind === 'in' ? 'text-[#38BDF8]' : 'text-[#E2E8F0]'
                        }`}
                      >
                        {item.text}
                      </pre>
                    ))}
                    <div ref={terminalBottomRef} />
                  </div>
                  <form
                    onSubmit={handleSendTerminal}
                    className="px-3 py-2 bg-[#222629] border-t border-[#373D43] flex items-center gap-2"
                  >
                    <span className="font-mono text-xs text-[#4ADE80]">#</span>
                    <input
                      type="text"
                      value={terminalInput}
                      onChange={(e) => setTerminalInput(e.target.value)}
                      placeholder="Type command (help, uname -a, docker ps, mqtt status, ota status)..."
                      className="flex-1 bg-transparent text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none"
                    />
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
