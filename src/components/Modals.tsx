import React, { useState } from 'react';
import {
  X,
  Download,
  ChevronDown,
  AlertTriangle,
  Lightbulb,
  CheckCircle2,
  Copy,
  Check,
  Server,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  Organization,
  DeviceProfile,
  Device,
  Release,
  HealthInfo,
} from '../types/edge';
import { DeviceHardwareIcon } from './DeviceHardwareIcon';

const DEVICE_TYPES = [
  { id: 'nvidia-agx-orin', label: 'NVIDIA AGX Orin (aarch64)' },
  { id: 'jetson-orin-nano', label: 'NVIDIA Jetson Orin Nano (aarch64)' },
  { id: 'seeed-odyssey-x86', label: 'Seeed ODYSSEY-X86 (amd64)' },
  { id: 'raspberry-pi-5', label: 'Raspberry Pi 5 (aarch64)' },
  { id: 'raspberry-pi-4', label: 'Raspberry Pi 4 (aarch64)' },
  { id: 'industrial-arm64', label: 'Industrial Edge Gateway ARM64' },
];

export function CreateOrgModal({
  token,
  onClose,
  onCreated,
}: {
  token: string;
  onClose: () => void;
  onCreated: (org: Organization) => void;
}) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleNameChange = (val: string) => {
    setName(val);
    setSlug(
      val
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const org = await apiFetch<Organization>('/api/orgs', token, {
        method: 'POST',
        body: JSON.stringify({ name, slug, description }),
      });
      onCreated(org);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg border border-[#DDE5ED] w-full max-w-[480px] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#243B4E]">Create organization</h2>
          <button type="button" onClick={onClose} className="text-[#64748B] hover:text-[#1E293B]">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">
              Organization Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="e.g. Garuda Smart Manufacturing"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">
              Organization Slug
            </label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="garuda-manufacturing"
              className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Edge vision & telemetry operations"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
            />
          </div>
          {error && (
            <div className="p-2.5 rounded bg-[#FEF2F2] text-xs text-[#B91C1C]">{error}</div>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full border border-[#CBD5E1] text-xs font-semibold text-[#334155]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold"
            >
              {loading ? 'Creating...' : 'Create organization'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* Matches screenshot 9_e7477dcd.png Create fleet / Device Profile modal */
export function CreateProfileModal({
  org,
  token,
  onClose,
  onCreated,
}: {
  org: Organization;
  token: string;
  onClose: () => void;
  onCreated: (profile: DeviceProfile) => void;
}) {
  const [name, setName] = useState('');
  const [defaultDeviceType, setDefaultDeviceType] = useState('nvidia-agx-orin');
  const [profileType, setProfileType] = useState<'Starter' | 'Production' | 'Microservices'>('Starter');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const profile = await apiFetch<DeviceProfile>(`/api/orgs/${org.id}/profiles`, token, {
        method: 'POST',
        body: JSON.stringify({ name, defaultDeviceType, profileType }),
      });
      onCreated(profile);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg border border-[#DDE5ED] w-full max-w-[680px] shadow-xl overflow-hidden">
        <div className="px-7 py-5 border-b border-[#EEF2F6] flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-[#243B4E]">Create device profile</h2>
          <button type="button" onClick={onClose} className="text-[#64748B] hover:text-[#1E293B]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-7 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                Organization
              </label>
              <div className="px-3 py-2 text-sm border border-[#E2E8F0] rounded bg-[#F8FAFC] text-[#64748B] truncate">
                {org.name}
              </div>
            </div>
            <div className="hidden sm:flex sm:col-span-1 justify-center pb-2 text-[#94A3B8] text-lg">
              /
            </div>
            <div className="sm:col-span-6">
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                Device Profile Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ODYSSEY-fleet"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1.5">
              Default device type
            </label>
            <div className="flex items-center gap-3 border border-[#CBD5E1] rounded px-3 py-2">
              <DeviceHardwareIcon deviceType={defaultDeviceType} size="sm" />
              <select
                value={defaultDeviceType}
                onChange={(e) => setDefaultDeviceType(e.target.value)}
                className="flex-1 bg-transparent text-sm text-[#1E293B] focus:outline-none"
              >
                {DEVICE_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1.5">
              Profile type
            </label>
            <div className="flex items-center justify-between border border-[#CBD5E1] rounded px-3 py-2">
              <select
                value={profileType}
                onChange={(e) =>
                  setProfileType(e.target.value as 'Starter' | 'Production' | 'Microservices')
                }
                className="flex-1 bg-transparent text-sm text-[#1E293B] focus:outline-none"
              >
                <option value="Starter">Starter</option>
                <option value="Production">Production</option>
                <option value="Microservices">Microservices</option>
              </select>
              {profileType === 'Starter' && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold">
                  recommended
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded bg-[#FEF2F2] text-xs text-[#B91C1C]">{error}</div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-full border border-[#CBD5E1] text-sm font-medium text-[#243B4E] hover:bg-[#F8FAFC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-sm font-semibold"
            >
              {loading ? 'Creating...' : 'Create new profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* Matches screenshot 6_e0b204c7.png / 5_0e9d612e.png Add new device modal */
export function AddDeviceModal({
  orgId,
  profile,
  token,
  onClose,
  onCreated,
}: {
  orgId: number;
  profile: DeviceProfile;
  token: string;
  onClose: () => void;
  onCreated: (device: Device) => void;
}) {
  const [name, setName] = useState(
    `edge-${Math.random().toString(36).slice(2, 6)}`
  );
  const [deviceType, setDeviceType] = useState(profile.defaultDeviceType);
  const [osVersion, setOsVersion] = useState('EdgeOS 6.0.43 (recommended)');
  const [osVariant, setOsVariant] = useState<'Development' | 'Production'>('Production');
  const [networkMode, setNetworkMode] = useState<'ethernet' | 'wifi'>('ethernet');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [latitude, setLatitude] = useState('-6.2088');
  const [longitude, setLongitude] = useState('106.8456');
  const [locationLabel, setLocationLabel] = useState('Jakarta Edge Hub');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [provisionResult, setProvisionResult] = useState<{
    device: Device;
    provisioningConfig: {
      deviceUuid: string;
      deviceToken: string;
      mqttBrokerWs: string;
      mqttTopicPrefix: string;
      httpIngestEndpoint: string;
    };
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        device: Device;
        provisioningConfig: {
          deviceUuid: string;
          deviceToken: string;
          mqttBrokerWs: string;
          mqttTopicPrefix: string;
          httpIngestEndpoint: string;
        };
      }>(`/api/orgs/${orgId}/profiles/${profile.id}/devices`, token, {
        method: 'POST',
        body: JSON.stringify({
          name,
          deviceType,
          osVersion: osVersion.replace(' (recommended)', ''),
          osVariant,
          networkMode,
          latitude: Number(latitude) || -6.2088,
          longitude: Number(longitude) || 106.8456,
          locationLabel,
        }),
      });
      setProvisionResult(res);
      onCreated(res.device);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const downloadConfigJson = () => {
    if (!provisionResult) return;
    const blob = new Blob([JSON.stringify(provisionResult.provisioningConfig, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${provisionResult.device.name}-config.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-lg border border-[#DDE5ED] w-full max-w-[880px] shadow-xl overflow-hidden my-auto">
        <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <DeviceHardwareIcon deviceType={deviceType} size="sm" />
            <h2 className="font-display text-lg font-bold text-[#243B4E]">Add new device</h2>
          </div>
          <button type="button" onClick={onClose} className="text-[#64748B] hover:text-[#1E293B]">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!provisionResult ? (
          <form onSubmit={handleProvision} className="p-6 grid grid-cols-1 md:grid-cols-12 gap-8">
            {/* Left Form Column (Exact structure of 6_e0b204c7.png) */}
            <div className="md:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Device name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Select device type
                  </label>
                  <select
                    value={deviceType}
                    onChange={(e) => setDeviceType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded bg-white focus:outline-none focus:border-[#00AEEF]"
                  >
                    {DEVICE_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Select OS version
                </label>
                <select
                  value={osVersion}
                  onChange={(e) => setOsVersion(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded bg-white focus:outline-none focus:border-[#00AEEF]"
                >
                  <option>EdgeOS 6.0.43 (recommended)</option>
                  <option>EdgeOS 6.0.21</option>
                  <option>EdgeOS 5.3.21</option>
                </select>
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="text-xs font-semibold text-[#334155]">Select edition</div>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="edition"
                    checked={osVariant === 'Development'}
                    onChange={() => setOsVariant('Development')}
                    className="mt-1 accent-[#00AEEF]"
                  />
                  <div>
                    <div className="text-xs font-semibold text-[#1E293B] flex items-center gap-1.5">
                      <span>Development</span>
                      <span className="text-[#0088CC] font-normal inline-flex items-center gap-1">
                        <Lightbulb className="w-3 h-3" /> Recommended for first time users
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      Development images enable local SSH/terminal mode for rapid prototyping.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="edition"
                    checked={osVariant === 'Production'}
                    onChange={() => setOsVariant('Production')}
                    className="mt-1 accent-[#00AEEF]"
                  />
                  <div>
                    <div className="text-xs font-semibold text-[#1E293B]">Production</div>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      Hardened EdgeOS production builds with locked local ports and signed OTA updates.
                    </p>
                  </div>
                </label>
              </div>

              <div className="space-y-2 pt-1">
                <div className="text-xs font-semibold text-[#334155]">Network Connection</div>
                <label className="flex items-center gap-2 text-xs text-[#1E293B] cursor-pointer">
                  <input
                    type="radio"
                    name="net"
                    checked={networkMode === 'ethernet'}
                    onChange={() => setNetworkMode('ethernet')}
                    className="accent-[#00AEEF]"
                  />
                  <span>Ethernet only</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-[#1E293B] cursor-pointer">
                  <input
                    type="radio"
                    name="net"
                    checked={networkMode === 'wifi'}
                    onChange={() => setNetworkMode('wifi')}
                    className="accent-[#00AEEF]"
                  />
                  <span>Wifi + Ethernet</span>
                </label>

                {networkMode === 'wifi' && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <input
                      type="text"
                      value={wifiSsid}
                      onChange={(e) => setWifiSsid(e.target.value)}
                      placeholder="Wifi SSID (my-network)"
                      className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded"
                    />
                    <input
                      type="password"
                      value={wifiPass}
                      onChange={(e) => setWifiPass(e.target.value)}
                      placeholder="Wifi Passphrase"
                      className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded"
                    />
                  </div>
                )}
              </div>

              {/* + Advanced GIS Coordinates */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="text-xs font-semibold text-[#243B4E] hover:text-[#00AEEF]"
                >
                  {showAdvanced ? '− Advanced' : '+ Advanced (GIS Coordinates)'}
                </button>
                {showAdvanced && (
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#64748B] mb-0.5">Latitude</label>
                      <input
                        type="text"
                        value={latitude}
                        onChange={(e) => setLatitude(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#64748B] mb-0.5">Longitude</label>
                      <input
                        type="text"
                        value={longitude}
                        onChange={(e) => setLongitude(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#64748B] mb-0.5">Site Label</label>
                      <input
                        type="text"
                        value={locationLabel}
                        onChange={(e) => setLocationLabel(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded"
                      />
                    </div>
                  </div>
                )}
              </div>

              {error && (
                <div className="p-2.5 rounded bg-[#FEF2F2] text-xs text-[#B91C1C]">{error}</div>
              )}
            </div>

            {/* Right Instructions Column (Exact structure of 6_e0b204c7.png) */}
            <div className="md:col-span-5 flex flex-col justify-between bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-5">
              <div>
                <h3 className="font-display text-sm font-bold text-[#243B4E] mb-4">Instructions</h3>
                <ol className="space-y-3 text-xs text-[#475569]">
                  {[
                    'Configure the EdgeOS image and device profile parameters on the left.',
                    'Provision the device to generate its isolated Device API Token (edg_dev_*).',
                    'Download config.json and flash onto your target NVMe/SD storage.',
                    'Connect your edge hardware or run the telemetry simulator with the device token.',
                    'The device will appear live in your GIS map and telemetry dashboard within seconds.',
                  ].map((step, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#00AEEF] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        {i + 1}
                      </span>
                      <span className="leading-relaxed">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold inline-flex items-center gap-2 shadow-xs"
                >
                  <Download className="w-4 h-4" />
                  <span>{submitting ? 'Provisioning...' : 'Provision Device & Config'}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-3 rounded">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <div className="text-xs">
                <strong>{provisionResult.device.name}</strong> provisioned! Save the{' '}
                <code className="font-mono">edg_dev_*</code> token below — it will not be shown again.
              </div>
            </div>

            <div className="bg-[#0F172A] text-slate-100 rounded-md p-4 font-mono text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Device UUID:</span>
                <span>{provisionResult.provisioningConfig.deviceUuid}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Device API Token:</span>
                <div className="flex items-center gap-2">
                  <span className="text-[#4ADE80]">{provisionResult.provisioningConfig.deviceToken}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(provisionResult.provisioningConfig.deviceToken);
                      setCopiedToken(true);
                    }}
                    className="text-[#38BDF8] hover:underline"
                  >
                    {copiedToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">MQTT Topic Prefix:</span>
                <span>{provisionResult.provisioningConfig.mqttTopicPrefix}</span>
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={downloadConfigJson}
                className="px-4 py-2 rounded-full border border-[#00AEEF] text-[#0088CC] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Download config.json
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-full bg-[#00AEEF] text-white text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function CreateReleaseModal({
  orgId,
  profile,
  token,
  onClose,
  onCreated,
}: {
  orgId: number;
  profile: DeviceProfile;
  token: string;
  onClose: () => void;
  onCreated: (release: Release) => void;
}) {
  const [version, setVersion] = useState(`v${Math.floor(15 + Math.random() * 4)}.0.${Math.floor(Math.random() * 9)}`);
  const [releaseType, setReleaseType] = useState<'app_container' | 'ota_os' | 'ai_model'>('app_container');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('version', version);
      fd.append('releaseType', releaseType);
      fd.append('releaseNotes', notes);
      fd.append(
        'servicesJson',
        JSON.stringify([
          { name: 'yolov8-inference', image: `registry.edgeai.io/vision/yolov8-trt:${version}`, memoryLimitMb: 4096 },
          { name: 'rtsp-streamer', image: 'registry.edgeai.io/media/rtsp-rustfs:4.2.0', memoryLimitMb: 1024 },
          { name: 'mqtt-telemetry-agent', image: 'registry.edgeai.io/core/mqtt-agent:2.9.1', memoryLimitMb: 256 },
        ])
      );
      if (file) fd.append('artifact', file);

      const rel = await apiFetch<Release>(
        `/api/orgs/${orgId}/profiles/${profile.id}/releases`,
        token,
        { method: 'POST', body: fd }
      );
      onCreated(rel);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg border border-[#DDE5ED] w-full max-w-[500px] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#243B4E]">
            Create Release &amp; RustFS OTA Bundle
          </h2>
          <button type="button" onClick={onClose} className="text-[#64748B] hover:text-[#1E293B]">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Version Tag</label>
              <input
                type="text"
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Release Type</label>
              <select
                value={releaseType}
                onChange={(e) => setReleaseType(e.target.value as 'app_container' | 'ota_os' | 'ai_model')}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded bg-white"
              >
                <option value="app_container">App Containers</option>
                <option value="ota_os">EdgeOS OTA Image</option>
                <option value="ai_model">ONNX / TensorRT Model</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">
              OTA Firmware / Model Artifact (Optional — stored in RustFS)
            </label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-[#475569]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">Release Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optimized TensorRT batching and security patches..."
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full border border-[#CBD5E1] text-xs font-semibold text-[#334155]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold"
            >
              {loading ? 'Publishing...' : 'Publish to RustFS'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DocsStatusModal({
  tab,
  healthInfo,
  onClose,
}: {
  tab: 'getting-started' | 'docs' | 'status';
  healthInfo: HealthInfo | null;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg border border-[#DDE5ED] w-full max-w-[660px] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EEF2F6] flex items-center justify-between bg-[#243B4E] text-white">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-[#F5C400]" />
            <h2 className="font-display text-base font-bold capitalize">
              Edge AI Platform — {tab.replace('-', ' ')}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="text-slate-300 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs text-[#334155] leading-relaxed max-h-[75vh] overflow-y-auto">
          {tab === 'status' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded border border-[#DDE5ED] bg-[#F8FAFC]">
                <div className="text-[11px] font-semibold text-[#64748B]">CONTROL PLANE</div>
                <div className="text-sm font-bold text-[#16A34A] mt-1">
                  {healthInfo?.status || 'operational'}
                </div>
              </div>
              <div className="p-3 rounded border border-[#DDE5ED] bg-[#F8FAFC]">
                <div className="text-[11px] font-semibold text-[#64748B]">POSTGRESQL + DRIZZLE</div>
                <div className="text-sm font-bold text-[#1E293B] mt-1">
                  {healthInfo?.database || 'postgresql-remote'}
                </div>
              </div>
              <div className="p-3 rounded border border-[#DDE5ED] bg-[#F8FAFC]">
                <div className="text-[11px] font-semibold text-[#64748B]">RUSTFS OBJECT STORAGE</div>
                <div className="text-sm font-bold text-[#1E293B] mt-1">
                  {healthInfo?.storage || 'rustfs-s3'}
                </div>
              </div>
              <div className="p-3 rounded border border-[#DDE5ED] bg-[#F8FAFC]">
                <div className="text-[11px] font-semibold text-[#64748B]">REALTIME BROKERS</div>
                <div className="text-sm font-bold text-[#1E293B] mt-1 font-mono tabular-nums">
                  WS: {healthInfo?.wsConsoleClients ?? 0} · MQTT: {healthInfo?.mqttConnectedDevices ?? 0}
                </div>
              </div>
            </div>
          )}

          {tab !== 'status' && (
            <>
              <div>
                <h3 className="font-bold text-sm text-[#1E293B] mb-1">
                  1. Device Telemetry Auth vs Operator Auth
                </h3>
                <p>
                  Human console users sign in with Bearer session tokens. Edge devices authenticate exclusively with{' '}
                  <code className="bg-[#FDF2F4] text-[#9F1239] px-1 rounded">X-Device-Token: edg_dev_...</code>{' '}
                  (HTTP REST) or MQTT password credentials on <code className="font-mono">/mqtt</code>.
                </p>
              </div>
              <div>
                <h3 className="font-bold text-sm text-[#1E293B] mb-1">
                  2. HTTP REST Telemetry Ingestion Example
                </h3>
                <pre className="bg-[#0F172A] text-slate-100 p-3 rounded font-mono text-[11px] overflow-x-auto">
{`curl -X POST http://localhost:3000/api/telemetry/ingest \\
  -H "Content-Type: application/json" \\
  -H "X-Device-Token: edg_dev_YOUR_TOKEN" \\
  -d '{"cpuPercent":38.5,"memoryUsedMb":4096,"temperatureC":48.2,"gpuPercent":64,"inferenceFps":29.4,"networkLatencyMs":11.2,"latitude":-6.2088,"longitude":106.8456}'`}
                </pre>
              </div>
              <div>
                <h3 className="font-bold text-sm text-[#1E293B] mb-1">
                  3. Run Standalone Device Simulator Script
                </h3>
                <pre className="bg-[#0F172A] text-slate-100 p-3 rounded font-mono text-[11px] overflow-x-auto">
{`npm run simulate`}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
