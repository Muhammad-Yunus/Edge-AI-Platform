import React, { useEffect, useState } from 'react';
import {
  Sliders,
  Save,
  Copy,
  Check,
  ShieldAlert,
  Radio,
  Cpu,
  Rocket,
  RefreshCw,
} from 'lucide-react';
import type { Device, DeviceProfile, Release } from '../types/edge';
import { apiFetch } from '../lib/api';
import { DeviceHardwareIcon } from './DeviceHardwareIcon';

interface ProfileConfigurationViewProps {
  orgId: number;
  token: string;
  profile: DeviceProfile;
  releases: Release[];
  devices: Device[];
  onProfileUpdated: (updated: DeviceProfile) => void;
  onProfileDeleted: (deletedProfileId: number) => void;
  onRefreshOrg: () => Promise<void>;
}

const HARDWARE_TYPES = [
  { id: 'nvidia-agx-orin', label: 'NVIDIA Jetson AGX Orin (aarch64)' },
  { id: 'jetson-orin-nano', label: 'NVIDIA Jetson Orin Nano (aarch64)' },
  { id: 'raspberry-pi-5', label: 'Raspberry Pi 5 (aarch64)' },
  { id: 'raspberry-pi-4', label: 'Raspberry Pi 4 (aarch64)' },
  { id: 'seeed-odyssey-x86', label: 'Seeed ODYSSEY-X86 (amd64)' },
  { id: 'industrial-x86-64', label: 'Industrial Edge x86_64 (amd64)' },
  { id: 'industrial-arm64', label: 'Industrial ARM64 Gateway (aarch64)' },
];

export function ProfileConfigurationView({
  orgId,
  token,
  profile,
  releases,
  devices,
  onProfileUpdated,
  onProfileDeleted,
  onRefreshOrg,
}: ProfileConfigurationViewProps) {
  const [name, setName] = useState(profile.name);
  const [defaultDeviceType, setDefaultDeviceType] = useState(profile.defaultDeviceType);
  const [profileType, setProfileType] = useState<'Starter' | 'Production' | 'Microservices'>(
    (profile.profileType as 'Starter' | 'Production' | 'Microservices') || 'Production'
  );
  const [releasePolicy, setReleasePolicy] = useState<'track_latest' | 'pinned'>(
    (profile.releasePolicy as 'track_latest' | 'pinned') || 'track_latest'
  );
  const [targetReleaseVersion, setTargetReleaseVersion] = useState(
    profile.targetReleaseVersion || 'v1.0.0-edge'
  );

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [bulkFeedback, setBulkFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setName(profile.name);
    setDefaultDeviceType(profile.defaultDeviceType);
    setProfileType((profile.profileType as 'Starter' | 'Production' | 'Microservices') || 'Production');
    setReleasePolicy((profile.releasePolicy as 'track_latest' | 'pinned') || 'track_latest');
    setTargetReleaseVersion(profile.targetReleaseVersion || 'v1.0.0-edge');
    setConfirmDelete(false);
    setSaveMessage(null);
    setError(null);
  }, [profile.id]);

  const copyText = (k: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(k);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      const updated = await apiFetch<DeviceProfile>(
        `/api/orgs/${orgId}/profiles/${profile.id}`,
        token,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            defaultDeviceType,
            profileType,
            releasePolicy,
            targetReleaseVersion,
          }),
        }
      );
      onProfileUpdated(updated);
      setSaveMessage('Configuration saved to PostgreSQL.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleFleetBulkCommand = async (action: 'reboot' | 'restart_services' | 'env_sync') => {
    if (devices.length === 0) return;
    setBulkFeedback(null);
    const res = await apiFetch<{ affected: number; action: string }>(
      `/api/orgs/${orgId}/devices/bulk-action`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          deviceIds: devices.map((d) => d.id),
          action,
        }),
      }
    );
    setBulkFeedback(`Dispatched "${res.action}" to ${res.affected} device(s).`);
    await onRefreshOrg();
  };

  const handleDeleteProfile = async () => {
    setError(null);
    try {
      await apiFetch(`/api/orgs/${orgId}/profiles/${profile.id}`, token, {
        method: 'DELETE',
      });
      onProfileDeleted(profile.id);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const onlineCount = devices.filter((d) => d.status === 'online').length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-[#DDE5ED] rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <DeviceHardwareIcon deviceType={profile.defaultDeviceType} size="lg" />
          <div>
            <h2 className="font-display text-lg font-bold text-[#243B4E] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#00AEEF]" />
              <span>Device Profile Configuration — {profile.name}</span>
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Slug: <span className="font-mono text-[#9F1239] bg-[#FDF2F4] px-1.5 py-0.5 rounded">{profile.slug}</span>{' '}
              · Architecture: <span className="font-mono text-[#1E293B]">{profile.architecture}</span>{' '}
              · Devices: <span className="font-mono tabular-nums">{devices.length}</span> ({onlineCount} online)
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded bg-[#DCFCE7] text-[#15803D] text-xs font-semibold">
          {profile.profileType}
        </span>
      </div>

      {/* Editable Profile Settings + Release Policy */}
      <form onSubmit={handleSaveConfig} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#DDE5ED] rounded-md p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1E293B]">
            <Cpu className="w-4 h-4 text-[#00AEEF]" />
            <span>Fleet Identity &amp; Default Hardware</span>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
              Profile Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
              Default Device Hardware Type
            </label>
            <select
              value={defaultDeviceType}
              onChange={(e) => setDefaultDeviceType(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded bg-white focus:outline-none focus:border-[#00AEEF]"
            >
              {HARDWARE_TYPES.map((hw) => (
                <option key={hw.id} value={hw.id}>
                  {hw.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
              Profile Tier
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['Starter', 'Production', 'Microservices'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setProfileType(tier)}
                  className={`py-2 px-3 rounded text-xs font-semibold border transition-colors ${
                    profileType === tier
                      ? 'bg-[#243B4E] text-white border-[#243B4E]'
                      : 'bg-white text-[#475569] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Release & OTA Rollout Policy */}
        <div className="bg-white border border-[#DDE5ED] rounded-md p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#1E293B]">
              <Rocket className="w-4 h-4 text-[#00AEEF]" />
              <span>OTA Release &amp; Deployment Policy</span>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                Fleet Release Tracking Mode
              </label>
              <select
                value={releasePolicy}
                onChange={(e) => setReleasePolicy(e.target.value as 'track_latest' | 'pinned')}
                className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded bg-white focus:outline-none focus:border-[#00AEEF]"
              >
                <option value="track_latest">Track latest successful release automatically</option>
                <option value="pinned">Pin fleet to a specific target release</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                Target Release Version
              </label>
              <select
                value={targetReleaseVersion}
                onChange={(e) => setTargetReleaseVersion(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-[#CBD5E1] rounded bg-white focus:outline-none focus:border-[#00AEEF]"
              >
                {releases.length === 0 ? (
                  <option value={targetReleaseVersion}>{targetReleaseVersion}</option>
                ) : (
                  releases.map((r) => (
                    <option key={r.id} value={r.version}>
                      {r.version} ({r.commitHash.slice(0, 7)}) · {r.releaseType}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-[#EEF2F6] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              {error && <span className="text-[#DC2626] font-medium">{error}</span>}
              {saveMessage && <span className="text-[#16A34A] font-medium">{saveMessage}</span>}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Profile Configuration'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Real-Time MQTT & HTTP Telemetry Channels */}
      <div className="bg-white border border-[#DDE5ED] rounded-md p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#1E293B]">
          <Radio className="w-4 h-4 text-[#16A34A]" />
          <span>MQTT Broker &amp; HTTP REST Telemetry Endpoints</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded border border-[#E2E8F0] bg-[#F8FAFC] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#64748B]">MQTT TOPIC PREFIX (WS /mqtt · TCP :1883)</span>
              <button
                type="button"
                onClick={() => copyText('mqtt', profile.mqttTopicPrefix)}
                className="text-[#0088CC] inline-flex items-center gap-1 font-medium"
              >
                {copiedKey === 'mqtt' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'mqtt' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="font-mono text-[#1E293B] break-all">{profile.mqttTopicPrefix}</div>
            <div className="text-[11px] text-[#64748B] font-mono">
              Subtopics: /device/&lt;uuid&gt;/&#123;telemetry, media, logs, cmd, cmd/ack&#125;
            </div>
          </div>

          <div className="p-4 rounded border border-[#E2E8F0] bg-[#F8FAFC] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#64748B]">HTTP REST INGEST &amp; ENV SYNC</span>
              <button
                type="button"
                onClick={() => copyText('http', '/api/telemetry/ingest')}
                className="text-[#0088CC] inline-flex items-center gap-1 font-medium"
              >
                {copiedKey === 'http' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'http' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="font-mono text-[#1E293B]">POST /api/telemetry/ingest</div>
            <div className="text-[11px] text-[#64748B] font-mono">
              Auth Header: X-Device-Token: edg_dev_* · Also: /media, /logs, /env
            </div>
          </div>
        </div>
      </div>

      {/* Fleet Supervisor Sync + Danger Zone */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#DDE5ED] rounded-md p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1E293B]">Fleet-Wide Supervisor Sync</h3>
          <p className="text-xs text-[#64748B]">
            Push updated environment variables, secrets, or restart signals to all {devices.length} devices in{' '}
            <span className="font-semibold text-[#1E293B]">{profile.name}</span>.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={devices.length === 0}
              onClick={() => handleFleetBulkCommand('env_sync')}
              className="px-4 py-2 rounded-full bg-[#2C475E] hover:bg-[#203547] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync Env &amp; Secrets to Fleet</span>
            </button>
            <button
              type="button"
              disabled={devices.length === 0}
              onClick={() => handleFleetBulkCommand('restart_services')}
              className="px-4 py-2 rounded-full border border-[#CBD5E1] hover:bg-[#F8FAFC] disabled:opacity-50 text-[#334155] text-xs font-semibold"
            >
              Restart All Containers
            </button>
          </div>
          {bulkFeedback && <div className="text-xs text-[#16A34A] font-medium">{bulkFeedback}</div>}
        </div>

        <div className="bg-white border border-[#FECACA] rounded-md p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#B91C1C] flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            <span>Danger Zone</span>
          </h3>
          <p className="text-xs text-[#64748B]">
            Deleting this device profile permanently removes all {devices.length} devices, releases, and telemetry records under{' '}
            <code className="font-mono">{profile.slug}</code>.
          </p>
          {confirmDelete ? (
            <div className="flex items-center gap-2 pt-1">
              <span className="text-xs font-semibold text-[#B91C1C]">Confirm permanent delete?</span>
              <button
                type="button"
                onClick={handleDeleteProfile}
                className="px-4 py-1.5 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold"
              >
                Yes, Delete Profile
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-4 py-1.5 rounded-full border border-[#CBD5E1] text-xs text-[#334155]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="px-4 py-2 rounded-full bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold"
            >
              Delete Device Profile
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
