import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  ChevronDown,
  Search,
  Filter,
  LayoutGrid,
  Map as MapIcon,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Rocket,
  Cpu,
  Play,
  Square,
  Briefcase,
  Layers,
  UserPlus,
  Sparkles,
} from 'lucide-react';
import type {
  UserAccount,
  Organization,
  OrgMember,
  DeviceProfile,
  Device,
  Release,
  EnvVariable,
  MediaFrame,
  NotificationItem,
  SimulatorStatus,
  HealthInfo,
} from './types/edge';
import { apiFetch, formatRelativeTime } from './lib/api';
import { AuthScreen } from './components/AuthScreen';
import { TopBar } from './components/TopBar';
import {
  Sidebar,
  type RootSection,
  type ProfileSection,
  type DeviceSection,
} from './components/Sidebar';
import { DeviceHardwareIcon, getDeviceDisplayName } from './components/DeviceHardwareIcon';
import { GisMapDashboard } from './components/GisMapDashboard';
import { MultimediaAnalyticsView } from './components/MultimediaAnalyticsView';
import { ReleasesOtaView } from './components/ReleasesOtaView';
import { VariablesSecretsView } from './components/VariablesSecretsView';
import { RustFSStorageView } from './components/RustFSStorageView';
import { DeviceDetailView } from './components/DeviceDetailView';
import { ProfileConfigurationView } from './components/ProfileConfigurationView';
import {
  CreateOrgModal,
  CreateProfileModal,
  AddDeviceModal,
  CreateReleaseModal,
  DocsStatusModal,
} from './components/Modals';

export default function App() {
  // In-memory auth session (never persisted in localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserAccount | null>(null);

  // Domain state
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<number | null>(null);
  const [profiles, setProfiles] = useState<DeviceProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<number | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<number | null>(null);
  const [releases, setReleases] = useState<Release[]>([]);
  const [profileVars, setProfileVars] = useState<EnvVariable[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [simStatus, setSimStatus] = useState<SimulatorStatus>({
    running: false,
    deviceCount: 0,
    packetsSent: 0,
    startedAt: null,
  });
  const [healthInfo, setHealthInfo] = useState<HealthInfo | null>(null);

  // Real-time WebSocket & GIS / Multimedia caches
  const [wsConnected, setWsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const [trails, setTrails] = useState<Record<number, Array<{ lat: number; lng: number }>>>({});
  const [liveFrames, setLiveFrames] = useState<Record<number, MediaFrame>>({});
  const [toastAlert, setToastAlert] = useState<NotificationItem | null>(null);

  // Navigation & UI state
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [viewLevel, setViewLevel] = useState<'org' | 'profile' | 'device'>('profile');
  const [rootSection, setRootSection] = useState<RootSection>('profiles');
  const [profileSection, setProfileSection] = useState<ProfileSection>('summary');
  const [deviceSection, setDeviceSection] = useState<DeviceSection>('summary');
  const [summaryMode, setSummaryMode] = useState<'table' | 'map'>('table');

  // Table search / selection / filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline' | 'updating'>('all');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [modifyOpen, setModifyOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modals
  const [showCreateOrg, setShowCreateOrg] = useState(false);
  const [showCreateProfile, setShowCreateProfile] = useState(false);
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [showCreateRelease, setShowCreateRelease] = useState(false);
  const [docsModalTab, setDocsModalTab] = useState<'getting-started' | 'docs' | 'status' | null>(null);

  // Member invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'developer' | 'viewer'>('developer');
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);

  const activeOrg = useMemo(
    () => orgs.find((o) => o.id === activeOrgId) || orgs[0] || null,
    [orgs, activeOrgId]
  );

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0] || null,
    [profiles, activeProfileId]
  );

  const activeDevice = useMemo(
    () => devices.find((d) => d.id === activeDeviceId) || null,
    [devices, activeDeviceId]
  );

  const loadHealth = useCallback(async () => {
    try {
      const h = await apiFetch<HealthInfo>('/api/health', null);
      setHealthInfo(h);
    } catch {
      // ignore
    }
  }, []);

  const loadOrgs = useCallback(async () => {
    if (!token) return;
    const list = await apiFetch<Organization[]>('/api/orgs', token);
    setOrgs(list);
    if (list.length > 0 && !list.some((o) => o.id === activeOrgId)) {
      setActiveOrgId(list[0].id);
    }
  }, [token, activeOrgId]);

  const loadOrgResources = useCallback(
    async (orgId: number) => {
      if (!token) return;
      const [pList, dList, nList, mList, sStat] = await Promise.all([
        apiFetch<DeviceProfile[]>(`/api/orgs/${orgId}/profiles`, token),
        apiFetch<Device[]>(`/api/orgs/${orgId}/devices`, token),
        apiFetch<NotificationItem[]>(`/api/orgs/${orgId}/notifications`, token),
        apiFetch<OrgMember[]>(`/api/orgs/${orgId}/members`, token),
        apiFetch<SimulatorStatus>(`/api/orgs/${orgId}/simulator/status`, token),
      ]);
      setProfiles(pList);
      setDevices(dList);
      setNotifications(nList);
      setMembers(mList);
      setSimStatus(sStat);

      if (pList.length > 0) {
        setActiveProfileId((prev) =>
          prev && pList.some((p) => p.id === prev) ? prev : pList[0].id
        );
      } else {
        setActiveProfileId(null);
        setViewLevel('org');
        setRootSection('profiles');
      }
    },
    [token]
  );

  const loadProfileResources = useCallback(
    async (orgId: number, profileId: number) => {
      if (!token) return;
      const [rList, vList] = await Promise.all([
        apiFetch<Release[]>(`/api/orgs/${orgId}/profiles/${profileId}/releases`, token),
        apiFetch<EnvVariable[]>(`/api/orgs/${orgId}/variables?profileId=${profileId}`, token),
      ]);
      setReleases(rList);
      setProfileVars(vList);
    },
    [token]
  );

  useEffect(() => {
    void loadHealth();
    const t = setInterval(loadHealth, 15000);
    return () => clearInterval(t);
  }, [loadHealth]);

  useEffect(() => {
    if (token) {
      void loadOrgs();
    }
  }, [token, loadOrgs]);

  useEffect(() => {
    if (token && activeOrg) {
      void loadOrgResources(activeOrg.id);
    }
  }, [token, activeOrg?.id, loadOrgResources]);

  useEffect(() => {
    if (token && activeOrg && activeProfile) {
      void loadProfileResources(activeOrg.id, activeProfile.id);
    }
  }, [token, activeOrg?.id, activeProfile?.id, loadProfileResources]);

  // Real-time WebSocket Connection
  useEffect(() => {
    if (!token || !activeOrg) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      ws.send(JSON.stringify({ type: 'auth', token, orgId: activeOrg.id }));
    };

    ws.onclose = () => {
      setWsConnected(false);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string);
        if (msg.type === 'telemetry:update' && msg.device) {
          setDevices((prev) => {
            const idx = prev.findIndex((d) => d.id === msg.deviceId);
            if (idx === -1) return prev;
            const copy = [...prev];
            copy[idx] = { ...copy[idx], ...msg.device };
            return copy;
          });
          if (
            typeof msg.device.latitude === 'number' &&
            typeof msg.device.longitude === 'number'
          ) {
            setTrails((prev) => {
              const cur = prev[msg.deviceId] || [];
              const next = [...cur, { lat: msg.device.latitude, lng: msg.device.longitude }];
              return { ...prev, [msg.deviceId]: next.slice(-25) };
            });
          }
        } else if (msg.type === 'media:frame' && msg.frame) {
          setLiveFrames((prev) => ({
            ...prev,
            [msg.deviceId]: msg.frame,
          }));
        } else if (msg.type === 'notification:new' && msg.notification) {
          const notif = msg.notification as NotificationItem;
          setNotifications((prev) => [notif, ...prev].slice(0, 50));
          setToastAlert(notif);
          setTimeout(() => setToastAlert((cur) => (cur?.id === notif.id ? null : cur)), 5000);
          if (
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            new Notification(notif.title, { body: notif.message });
          }
        }
      } catch {
        // ignore parse error
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [token, activeOrg?.id]);

  // Poll simulator packet counter while running
  useEffect(() => {
    if (!token || !activeOrg || !simStatus.running) return;
    const t = setInterval(async () => {
      try {
        const st = await apiFetch<SimulatorStatus>(
          `/api/orgs/${activeOrg.id}/simulator/status`,
          token
        );
        setSimStatus(st);
      } catch {
        // ignore
      }
    }, 3000);
    return () => clearInterval(t);
  }, [token, activeOrg?.id, simStatus.running]);

  if (!token || !user) {
    return (
      <AuthScreen
        onAuthenticated={(newToken, newUser) => {
          setToken(newToken);
          setUser(newUser);
        }}
      />
    );
  }

  const profileDevices = devices.filter((d) =>
    activeProfile ? d.profileId === activeProfile.id : true
  );

  const filteredDevices = profileDevices.filter((d) => {
    if (statusFilter !== 'all' && d.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        d.name.toLowerCase().includes(q) ||
        d.uuid.toLowerCase().includes(q) ||
        (d.locationLabel || '').toLowerCase().includes(q) ||
        (d.localIp || '').includes(q)
      );
    }
    return true;
  });

  // Status breakdown counts
  const onlineCount = profileDevices.filter((d) => d.status === 'online').length;
  const updatingCount = profileDevices.filter((d) => d.status === 'updating').length;
  const offlineCount = profileDevices.filter((d) => d.status === 'offline').length;
  const inactiveCount = profileDevices.filter((d) => d.status === 'inactive').length;
  const totalCount = Math.max(1, profileDevices.length);

  const copySlug = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const toggleSelectDevice = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkAction = async (action: 'reboot' | 'restart_services' | 'delete') => {
    if (!activeOrg || selectedIds.length === 0) return;
    setModifyOpen(false);
    await apiFetch(`/api/orgs/${activeOrg.id}/devices/bulk-action`, token, {
      method: 'POST',
      body: JSON.stringify({ deviceIds: selectedIds, action }),
    });
    setSelectedIds([]);
    await loadOrgResources(activeOrg.id);
  };

  const handleToggleSimulator = async () => {
    if (!activeOrg) return;
    if (simStatus.running) {
      const st = await apiFetch<SimulatorStatus>(
        `/api/orgs/${activeOrg.id}/simulator/stop`,
        token,
        { method: 'POST' }
      );
      setSimStatus(st);
    } else {
      const st = await apiFetch<SimulatorStatus>(
        `/api/orgs/${activeOrg.id}/simulator/start`,
        token,
        { method: 'POST' }
      );
      setSimStatus(st);
    }
  };

  const handleDeployOta = async (releaseId: number) => {
    if (!activeOrg || !activeProfile) return;
    await apiFetch(
      `/api/orgs/${activeOrg.id}/profiles/${activeProfile.id}/deploy-ota`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ releaseId }),
      }
    );
    await loadOrgResources(activeOrg.id);
    await loadProfileResources(activeOrg.id, activeProfile.id);
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setInviteMsg(null);
    try {
      await apiFetch(`/api/orgs/${activeOrg.id}/members`, token, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      setInviteEmail('');
      setInviteMsg('Member role updated');
      await loadOrgResources(activeOrg.id);
    } catch (err) {
      setInviteMsg((err as Error).message);
    }
  };

  const handleMarkAllRead = async () => {
    if (!activeOrg) return;
    await apiFetch(`/api/orgs/${activeOrg.id}/notifications/read-all`, token, {
      method: 'POST',
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleMarkOneRead = async (id: number) => {
    if (!activeOrg) return;
    await apiFetch(`/api/orgs/${activeOrg.id}/notifications/${id}/read`, token, {
      method: 'PATCH',
    });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const renderDeviceTable = () => (
    <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[920px]">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[12px] font-semibold text-[#334155]">
              <th className="py-3 px-4 w-10">
                <input
                  type="checkbox"
                  checked={
                    filteredDevices.length > 0 &&
                    selectedIds.length === filteredDevices.length
                  }
                  onChange={(e) =>
                    setSelectedIds(
                      e.target.checked ? filteredDevices.map((d) => d.id) : []
                    )
                  }
                  className="rounded border-[#CBD5E1]"
                />
              </th>
              <th className="py-3 px-3">Name</th>
              <th className="py-3 px-3">UUID</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-3">Heartbeat</th>
              <th className="py-3 px-3">Cloudlink</th>
              <th className="py-3 px-3">Last seen</th>
              <th className="py-3 px-3">Current release</th>
              <th className="py-3 px-3">Release policy</th>
              <th className="py-3 px-3">OS version</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
            {filteredDevices.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-xs text-[#64748B]">
                  No devices match the current filter. Click{' '}
                  <button
                    type="button"
                    onClick={() => setShowAddDevice(true)}
                    className="text-[#0088CC] font-semibold hover:underline"
                  >
                    + Add device
                  </button>{' '}
                  to provision an edge node.
                </td>
              </tr>
            ) : (
              filteredDevices.map((dev) => (
                <tr key={dev.id} className="hover:bg-[#F8FAFC] transition-colors">
                  <td className="py-3 px-4">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(dev.id)}
                      onChange={() => toggleSelectDevice(dev.id)}
                      className="rounded border-[#CBD5E1]"
                    />
                  </td>
                  <td className="py-3 px-3 font-medium">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDeviceId(dev.id);
                        setViewLevel('device');
                        setDeviceSection('summary');
                      }}
                      className="text-[#0088CC] hover:underline font-medium text-left"
                    >
                      {dev.name}
                    </button>
                  </td>
                  <td className="py-3 px-3">
                    <div className="inline-flex items-center gap-1.5">
                      <span className="bg-[#FDF2F4] text-[#9F1239] font-mono text-xs px-1.5 py-0.5 rounded">
                        {dev.uuid.slice(0, 7)}
                      </span>
                      <button
                        type="button"
                        onClick={() => copySlug(`u-${dev.id}`, dev.uuid)}
                        className="text-[#94A3B8] hover:text-[#334155]"
                        aria-label="Copy UUID"
                      >
                        {copiedId === `u-${dev.id}` ? (
                          <Check className="w-3 h-3 text-[#16A34A]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E293B]">
                      {dev.status === 'online' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
                          <span>Operational</span>
                        </>
                      ) : dev.status === 'updating' ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 text-[#00AEEF] animate-spin" />
                          <span>Updating</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-3.5 h-3.5 text-[#EF4444]" />
                          <span>Disconnected</span>
                        </>
                      )}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    {dev.heartbeatOk ? (
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#EF4444]" />
                    )}
                  </td>
                  <td className="py-3 px-3">
                    {dev.cloudlinkOk ? (
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#EF4444]" />
                    )}
                  </td>
                  <td className="py-3 px-3 text-xs text-[#475569] tabular-nums">
                    {dev.status === 'online'
                      ? `Connected (${formatRelativeTime(dev.lastSeenAt)})`
                      : formatRelativeTime(dev.lastSeenAt)}
                  </td>
                  <td className="py-3 px-3">
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-mono text-xs text-[#334155]">
                        {dev.currentRelease}
                      </span>
                      {dev.currentRelease === activeProfile?.targetReleaseVersion && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase ${
                        dev.releasePolicy === 'PINNED'
                          ? 'bg-[#EDE9FE] text-[#6D28D9]'
                          : 'bg-[#E2E8F0] text-[#475569]'
                      }`}
                    >
                      {dev.releasePolicy}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-xs text-[#475569] font-mono">
                    {dev.osVersion}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#EEF2F6] flex items-center justify-between text-xs text-[#64748B] tabular-nums">
        <span>
          Showing 1 - {filteredDevices.length} of {profileDevices.length} devices
        </span>
        <span className="font-mono text-[11px]">
          MQTT Broker: {wsConnected ? 'CONNECTED' : 'CONNECTING'} · Telemetry Sim:{' '}
          {simStatus.running ? `ACTIVE (${simStatus.packetsSent} pkts)` : 'IDLE'}
        </span>
      </div>
    </div>
  );

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#F4F7FA]">
      <TopBar
        user={user}
        notifications={notifications}
        wsConnected={wsConnected}
        healthInfo={healthInfo}
        onMarkAllRead={handleMarkAllRead}
        onMarkOneRead={handleMarkOneRead}
        onOpenDocs={(tab) => setDocsModalTab(tab)}
        onLogout={() => {
          setToken(null);
          setUser(null);
        }}
        onGoHome={() => {
          setViewLevel('org');
          setRootSection('profiles');
        }}
      />

      <div className="flex-1 flex overflow-hidden">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          activeOrg={activeOrg}
          activeProfile={activeProfile}
          activeDevice={activeDevice}
          viewLevel={viewLevel}
          rootSection={rootSection}
          profileSection={profileSection}
          deviceSection={deviceSection}
          onNavigateRoot={(sec) => {
            setViewLevel('org');
            setRootSection(sec);
          }}
          onNavigateProfile={(sec) => {
            setViewLevel('profile');
            setProfileSection(sec);
          }}
          onNavigateDevice={(sec) => {
            setViewLevel('device');
            setDeviceSection(sec);
          }}
        />

        <main className="flex-1 overflow-y-auto p-5 lg:p-6 space-y-5">
          {/* LEVEL 1: ORGANIZATIONS & PROFILES LIST */}
          {viewLevel === 'org' && (
            <div className="space-y-5">
              {rootSection === 'organizations' ? (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <h1 className="font-display text-xl font-bold text-[#243B4E]">
                        Organizations
                      </h1>
                      <p className="text-xs text-[#64748B]">
                        Switch or create isolated tenant organizations for your Edge AI fleets
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCreateOrg(true)}
                      className="px-4 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create organization</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {orgs.map((o) => {
                      const isCurrent = o.id === activeOrg?.id;
                      return (
                        <div
                          key={o.id}
                          className={`bg-white border rounded-md p-5 flex flex-col justify-between transition-colors ${
                            isCurrent ? 'border-[#00AEEF]' : 'border-[#DDE5ED]'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Briefcase className="w-4 h-4 text-[#243B4E]" />
                                <h3 className="font-display text-base font-bold text-[#1E293B]">
                                  {o.name}
                                </h3>
                              </div>
                              <span className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569] text-[11px] font-semibold uppercase">
                                {o.memberRole}
                              </span>
                            </div>
                            <div className="mt-1">
                              <span className="bg-[#FDF2F4] text-[#9F1239] font-mono text-xs px-1.5 py-0.5 rounded">
                                {o.slug}
                              </span>
                            </div>
                            <p className="mt-3 text-xs text-[#64748B]">{o.description}</p>
                          </div>

                          <div className="mt-5 pt-3 border-t border-[#EEF2F6] flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveOrgId(o.id);
                                setRootSection('profiles');
                              }}
                              className={`px-4 py-1.5 rounded-full text-xs font-semibold ${
                                isCurrent
                                  ? 'bg-[#243B4E] text-white'
                                  : 'border border-[#00AEEF] text-[#0088CC] hover:bg-[#00AEEF] hover:text-white'
                              }`}
                            >
                              {isCurrent ? 'Open Profiles' : 'Switch Organization'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="font-display text-xl font-bold text-[#243B4E]">
                        Device Profiles — {activeOrg?.name}
                      </h1>
                      <p className="text-xs text-[#64748B]">
                        Manage hardware fleets, target OS releases, and telemetry channels
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleToggleSimulator}
                        className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          simStatus.running
                            ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                            : 'bg-[#2C475E] hover:bg-[#203547] text-white'
                        }`}
                      >
                        {simStatus.running ? (
                          <Square className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-[#4ADE80]" />
                        )}
                        <span>
                          {simStatus.running
                            ? `Stop Device Simulator (${simStatus.packetsSent} pkts)`
                            : 'Start Live Device Simulator'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowCreateProfile(true)}
                        className="px-4 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Create device profile</span>
                      </button>
                    </div>
                  </div>

                  {profiles.length === 0 ? (
                    <div className="bg-white border border-[#DDE5ED] rounded-md p-12 text-center space-y-4">
                      <button
                        type="button"
                        onClick={() => setShowCreateProfile(true)}
                        className="px-6 py-2.5 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-sm font-semibold inline-flex items-center gap-2"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Create device profile</span>
                      </button>
                      <p className="text-xs text-[#64748B]">
                        You don&apos;t have any device profiles yet in {activeOrg?.name}. How about adding one?
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {profiles.map((p) => {
                        const count = devices.filter((d) => d.profileId === p.id).length;
                        const onl = devices.filter(
                          (d) => d.profileId === p.id && d.status === 'online'
                        ).length;
                        return (
                          <div
                            key={p.id}
                            onClick={() => {
                              setActiveProfileId(p.id);
                              setViewLevel('profile');
                              setProfileSection('summary');
                            }}
                            className="bg-white border border-[#DDE5ED] hover:border-[#00AEEF] rounded-md p-5 cursor-pointer transition-colors"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <DeviceHardwareIcon deviceType={p.defaultDeviceType} size="lg" />
                                <div>
                                  <h3 className="font-display text-base font-bold text-[#1E293B]">
                                    {p.name}
                                  </h3>
                                  <div className="text-xs text-[#64748B]">
                                    {getDeviceDisplayName(p.defaultDeviceType)}
                                  </div>
                                  <span className="inline-block mt-1 bg-[#FDF2F4] text-[#9F1239] font-mono text-[11px] px-1.5 py-0.5 rounded">
                                    {p.slug}
                                  </span>
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold">
                                {p.profileType}
                              </span>
                            </div>

                            <div className="mt-4 pt-3 border-t border-[#EEF2F6] flex items-center justify-between text-xs text-[#475569] tabular-nums">
                              <span>
                                <strong>{count}</strong> devices ({onl} online)
                              </span>
                              <span className="font-mono">{p.architecture}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* LEVEL 2: DEVICE PROFILE VIEW */}
          {viewLevel === 'profile' && activeOrg && activeProfile && (
            <>
              {(profileSection === 'summary' || profileSection === 'devices') && (
                <div className="space-y-5">
                  {/* Top 3-Column Summary Cards (Exact match to 68f0bec87242892ca5c00c20_fleet-summary_1acd293a.webp) */}
                  {profileSection === 'summary' && (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
                      {/* Card 1: Profile Info */}
                      <div className="bg-white border border-[#DDE5ED] rounded-md p-5 flex flex-col justify-between">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <h1 className="font-display text-xl font-bold text-[#243B4E]">
                              {activeProfile.name}
                            </h1>
                            <button
                              type="button"
                              onClick={() => copySlug('pslug', activeProfile.slug)}
                              className="text-[#64748B] hover:text-[#1E293B]"
                              title="Copy profile slug"
                            >
                              {copiedId === 'pslug' ? (
                                <Check className="w-4 h-4 text-[#16A34A]" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold">
                            {activeProfile.profileType}
                          </span>
                        </div>

                        <div className="flex items-center gap-5">
                          <DeviceHardwareIcon
                            deviceType={activeProfile.defaultDeviceType}
                            size="lg"
                          />
                          <div className="space-y-2 text-xs min-w-0">
                            <div>
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                                ARCHITECTURE
                              </div>
                              <div className="font-mono font-medium text-[#1E293B]">
                                {activeProfile.architecture}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                                SLUG
                              </div>
                              <div className="inline-block bg-[#FDF2F4] text-[#9F1239] font-mono px-1.5 py-0.5 rounded truncate max-w-full">
                                {activeProfile.slug}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                                CREATED
                              </div>
                              <div className="text-[#1E293B]">
                                {new Date(activeProfile.createdAt).toLocaleDateString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Card 2: Devices Count & Status Bar */}
                      <div className="bg-white border border-[#DDE5ED] rounded-md p-5 flex flex-col justify-between">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-[#475569]">
                            <Cpu className="w-4 h-4 text-[#94A3B8]" />
                            <span className="font-display text-lg font-medium text-[#243B4E]">
                              Devices
                            </span>
                          </div>
                          <span className="font-display text-3xl font-bold text-[#243B4E] tabular-nums">
                            {profileDevices.length}
                          </span>
                        </div>

                        <div className="my-4">
                          <div className="h-4 w-full rounded bg-[#E2E8F0] overflow-hidden flex gap-0.5">
                            {onlineCount > 0 && (
                              <div
                                className="h-full bg-[#38B249]"
                                style={{ width: `${(onlineCount / totalCount) * 100}%` }}
                              />
                            )}
                            {updatingCount > 0 && (
                              <div
                                className="h-full bg-[#00AEEF]"
                                style={{ width: `${(updatingCount / totalCount) * 100}%` }}
                              />
                            )}
                            {offlineCount > 0 && (
                              <div
                                className="h-full bg-[#EF4444]"
                                style={{ width: `${(offlineCount / totalCount) * 100}%` }}
                              />
                            )}
                            {inactiveCount > 0 && (
                              <div
                                className="h-full bg-[#CBD5E1]"
                                style={{ width: `${(inactiveCount / totalCount) * 100}%` }}
                              />
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#475569] tabular-nums">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#38B249]" />
                            Operational ({onlineCount})
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#00AEEF]" />
                            Updating ({updatingCount})
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]" />
                            Disconnected ({offlineCount})
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#CBD5E1]" />
                            Inactive ({inactiveCount})
                          </span>
                        </div>
                      </div>

                      {/* Card 3: Releases & Policy */}
                      <div className="bg-white border border-[#DDE5ED] rounded-md p-5 flex flex-col justify-between">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-[#475569]">
                            <Rocket className="w-4 h-4 text-[#94A3B8]" />
                            <span className="font-display text-lg font-medium text-[#243B4E]">
                              Releases
                            </span>
                          </div>
                          <span className="font-display text-3xl font-bold text-[#243B4E] tabular-nums">
                            {releases.length}
                          </span>
                        </div>

                        <div className="my-3">
                          <select
                            value={activeProfile.releasePolicy}
                            onChange={async (e) => {
                              await apiFetch(
                                `/api/orgs/${activeOrg.id}/profiles/${activeProfile.id}`,
                                token,
                                {
                                  method: 'PATCH',
                                  body: JSON.stringify({ releasePolicy: e.target.value }),
                                }
                              );
                              await loadOrgResources(activeOrg.id);
                            }}
                            className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded bg-white text-[#1E293B]"
                          >
                            <option value="track_latest">Track latest</option>
                            <option value="pinned">Pinned to {activeProfile.targetReleaseVersion}</option>
                          </select>
                        </div>

                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => setShowCreateRelease(true)}
                            className="px-5 py-1.5 rounded-full border border-[#00AEEF] text-[#0088CC] hover:bg-[#00AEEF] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Create release</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Fleet Action Toolbar (Exact match to 68f0bec87242892ca5c00c20_fleet-summary_1acd293a.webp) */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowAddDevice(true)}
                        className="px-5 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add device</span>
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          disabled={selectedIds.length === 0}
                          onClick={() => setModifyOpen((v) => !v)}
                          className="px-4 py-2 rounded-full bg-[#2C475E] hover:bg-[#203547] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span>Modify{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}</span>
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>

                        {modifyOpen && selectedIds.length > 0 && (
                          <div className="absolute left-0 mt-1.5 w-48 bg-white border border-[#DDE5ED] rounded-md shadow-lg z-20 py-1 text-xs">
                            <button
                              type="button"
                              onClick={() => handleBulkAction('reboot')}
                              className="w-full text-left px-4 py-2 text-[#1E293B] hover:bg-[#F8FAFC]"
                            >
                              Reboot selected
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBulkAction('restart_services')}
                              className="w-full text-left px-4 py-2 text-[#1E293B] hover:bg-[#F8FAFC]"
                            >
                              Restart services
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBulkAction('delete')}
                              className="w-full text-left px-4 py-2 text-[#DC2626] hover:bg-[#FEF2F2]"
                            >
                              Delete selected
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Real HTTP/MQTT Simulator Control */}
                      <button
                        type="button"
                        onClick={handleToggleSimulator}
                        className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                          simStatus.running
                            ? 'border-[#EF4444] bg-[#FEF2F2] text-[#DC2626]'
                            : 'border-[#CBD5E1] bg-white text-[#243B4E] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {simStatus.running ? (
                          <Square className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-[#16A34A]" />
                        )}
                        <span>
                          {simStatus.running
                            ? `Stop Telemetry Sim (${simStatus.packetsSent})`
                            : 'Run Telemetry Sim'}
                        </span>
                      </button>
                    </div>

                    {/* Search, Filter & View Switcher */}
                    <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-end">
                      <div className="flex items-center gap-2 border-b border-[#CBD5E1] focus-within:border-[#00AEEF] px-2 py-1 min-w-[200px] max-w-[300px] flex-1">
                        <Search className="w-3.5 h-3.5 text-[#94A3B8]" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search entries..."
                          className="w-full bg-transparent text-xs text-[#1E293B] placeholder:text-[#94A3B8] focus:outline-none"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setStatusFilter((s) =>
                            s === 'all'
                              ? 'online'
                              : s === 'online'
                                ? 'offline'
                                : s === 'offline'
                                  ? 'updating'
                                  : 'all'
                          )
                        }
                        className="px-3.5 py-1.5 rounded-full border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] inline-flex items-center gap-1.5"
                      >
                        <Filter className="w-3.5 h-3.5" />
                        <span>
                          {statusFilter === 'all' ? 'Add filter' : `Status: ${statusFilter}`}
                        </span>
                      </button>

                      {/* Table / GIS Map Toggle */}
                      <div className="inline-flex rounded-full border border-[#CBD5E1] bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => setSummaryMode('table')}
                          className={`p-1.5 rounded-full transition-colors ${
                            summaryMode === 'table'
                              ? 'bg-[#243B4E] text-white'
                              : 'text-[#64748B] hover:text-[#1E293B]'
                          }`}
                          title="Device table view"
                        >
                          <LayoutGrid className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSummaryMode('map')}
                          className={`p-1.5 rounded-full transition-colors ${
                            summaryMode === 'map'
                              ? 'bg-[#243B4E] text-white'
                              : 'text-[#64748B] hover:text-[#1E293B]'
                          }`}
                          title="GIS location map view"
                        >
                          <MapIcon className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {summaryMode === 'table' ? (
                    renderDeviceTable()
                  ) : (
                    <GisMapDashboard
                      devices={filteredDevices}
                      orgName={activeOrg.name}
                      token={token}
                      trails={trails}
                      onSelectDevice={(dev) => {
                        setActiveDeviceId(dev.id);
                        setViewLevel('device');
                        setDeviceSection('summary');
                      }}
                    />
                  )}
                </div>
              )}

              {profileSection === 'gis' && (
                <GisMapDashboard
                  devices={devices}
                  orgName={activeOrg.name}
                  token={token}
                  trails={trails}
                  onSelectDevice={(dev) => {
                    setActiveDeviceId(dev.id);
                    setViewLevel('device');
                    setDeviceSection('summary');
                  }}
                />
              )}

              {profileSection === 'releases' && (
                <ReleasesOtaView
                  profile={activeProfile}
                  releases={releases}
                  onCreateRelease={() => setShowCreateRelease(true)}
                  onDeployOta={handleDeployOta}
                />
              )}

              {profileSection === 'variables' && (
                <VariablesSecretsView
                  orgId={activeOrg.id}
                  profileId={activeProfile.id}
                  token={token}
                  variables={profileVars}
                  title={`Profile Environment Variables & Secrets — ${activeProfile.name}`}
                  subtitle="Variables defined here apply to all devices in this profile unless overridden at the device level."
                  onRefresh={() => void loadProfileResources(activeOrg.id, activeProfile.id)}
                />
              )}

              {profileSection === 'analytics' && (
                <MultimediaAnalyticsView
                  orgId={activeOrg.id}
                  token={token}
                  devices={profileDevices.length > 0 ? profileDevices : devices}
                  liveFrames={liveFrames}
                />
              )}

              {profileSection === 'storage' && (
                <RustFSStorageView orgId={activeOrg.id} token={token} />
              )}

              {profileSection === 'configuration' && (
                <ProfileConfigurationView
                  orgId={activeOrg.id}
                  token={token}
                  profile={activeProfile}
                  releases={releases}
                  devices={profileDevices}
                  onProfileUpdated={(updated) => {
                    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                  }}
                  onProfileDeleted={(deletedId) => {
                    setProfiles((prev) => prev.filter((p) => p.id !== deletedId));
                    setActiveProfileId(null);
                    setViewLevel('org');
                    setRootSection('profiles');
                  }}
                  onRefreshOrg={() => loadOrgResources(activeOrg.id)}
                />
              )}

              {profileSection === 'actions' && (
                <div className="bg-white border border-[#DDE5ED] rounded-md p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#243B4E]">
                      Fleet Actions — {activeProfile.name}
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Execute bulk supervisor commands across all {profileDevices.length} devices in this profile via MQTT &amp; HTTP command queue.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleToggleSimulator}
                      className="px-5 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold"
                    >
                      {simStatus.running ? 'Stop Live Device Simulator' : 'Start Live Device Simulator'}
                    </button>
                    <button
                      type="button"
                      disabled={profileDevices.length === 0}
                      onClick={async () => {
                        const ids = profileDevices.map((d) => d.id);
                        if (ids.length === 0) return;
                        await apiFetch(`/api/orgs/${activeOrg.id}/devices/bulk-action`, token, {
                          method: 'POST',
                          body: JSON.stringify({ deviceIds: ids, action: 'restart_services' }),
                        });
                        await loadOrgResources(activeOrg.id);
                      }}
                      className="px-5 py-2 rounded-full bg-[#2C475E] hover:bg-[#203547] disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      Restart Services Across Profile
                    </button>
                    <button
                      type="button"
                      disabled={profileDevices.length === 0}
                      onClick={async () => {
                        const ids = profileDevices.map((d) => d.id);
                        if (ids.length === 0) return;
                        await apiFetch(`/api/orgs/${activeOrg.id}/devices/bulk-action`, token, {
                          method: 'POST',
                          body: JSON.stringify({ deviceIds: ids, action: 'env_sync' }),
                        });
                        await loadOrgResources(activeOrg.id);
                      }}
                      className="px-5 py-2 rounded-full border border-[#CBD5E1] hover:bg-[#F8FAFC] disabled:opacity-50 text-[#334155] text-xs font-semibold"
                    >
                      Sync Env &amp; Secrets Across Profile
                    </button>
                    <button
                      type="button"
                      disabled={profileDevices.length === 0}
                      onClick={async () => {
                        const ids = profileDevices.map((d) => d.id);
                        if (ids.length === 0) return;
                        await apiFetch(`/api/orgs/${activeOrg.id}/devices/bulk-action`, token, {
                          method: 'POST',
                          body: JSON.stringify({ deviceIds: ids, action: 'reboot' }),
                        });
                        await loadOrgResources(activeOrg.id);
                      }}
                      className="px-5 py-2 rounded-full border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] disabled:opacity-50 text-[#B91C1C] text-xs font-semibold"
                    >
                      Reboot All Devices
                    </button>
                  </div>
                </div>
              )}

              {profileSection === 'members' && (
                <div className="space-y-4">
                  <div className="bg-white border border-[#DDE5ED] rounded-md p-5">
                    <h2 className="font-display text-base font-bold text-[#243B4E] mb-3">
                      Organization Members — {activeOrg.name}
                    </h2>
                    <form onSubmit={handleInviteMember} className="flex flex-wrap gap-3 items-end">
                      <div className="flex-1 min-w-[220px]">
                        <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                          Registered User Email
                        </label>
                        <input
                          type="email"
                          required
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="engineer@company.com"
                          className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                          Role
                        </label>
                        <select
                          value={inviteRole}
                          onChange={(e) =>
                            setInviteRole(e.target.value as 'admin' | 'developer' | 'viewer')
                          }
                          className="px-3 py-2 text-xs border border-[#CBD5E1] rounded bg-white"
                        >
                          <option value="admin">Admin</option>
                          <option value="developer">Developer</option>
                          <option value="viewer">Viewer</option>
                        </select>
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-full bg-[#00AEEF] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <UserPlus className="w-3.5 h-3.5" /> Add / Update Member
                      </button>
                    </form>
                    {inviteMsg && (
                      <div className="mt-2 text-xs text-[#0369A1]">{inviteMsg}</div>
                    )}
                  </div>

                  <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#334155]">
                          <th className="py-3 px-4">Operator</th>
                          <th className="py-3 px-4">Email</th>
                          <th className="py-3 px-4">Role</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEF2F6] text-xs">
                        {members.map((m) => (
                          <tr key={m.id}>
                            <td className="py-3 px-4 font-semibold text-[#1E293B]">{m.name}</td>
                            <td className="py-3 px-4 text-[#475569]">{m.email}</td>
                            <td className="py-3 px-4 uppercase font-mono text-[11px] font-semibold text-[#0088CC]">
                              {m.role}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* LEVEL 3: DEVICE DETAIL VIEW */}
          {viewLevel === 'device' && activeOrg && activeProfile && activeDevice && (
            <DeviceDetailView
              orgId={activeOrg.id}
              orgName={activeOrg.name}
              token={token}
              device={activeDevice}
              profile={activeProfile}
              section={deviceSection}
              wsSocket={wsRef.current}
              liveFrames={liveFrames}
              trails={trails}
              onBackToProfile={() => {
                setViewLevel('profile');
                setProfileSection('summary');
              }}
              onDeviceUpdated={(upd) => {
                setDevices((prev) => prev.map((d) => (d.id === upd.id ? upd : d)));
              }}
              onDeviceDeleted={(delId) => {
                setDevices((prev) => prev.filter((d) => d.id !== delId));
                setActiveDeviceId(null);
                setViewLevel('profile');
              }}
              onNavigateSection={(sec) => setDeviceSection(sec)}
            />
          )}
        </main>
      </div>

      {/* Responsive Real-Time Push Notification Toast */}
      {toastAlert && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm bg-[#243B4E] text-white border border-[#365570] rounded-lg shadow-xl px-4 py-3 flex items-start gap-3">
          <span
            className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
              toastAlert.severity === 'critical'
                ? 'bg-[#EF4444]'
                : toastAlert.severity === 'warning'
                  ? 'bg-[#F59E0B]'
                  : 'bg-[#22C55E]'
            }`}
          />
          <div className="text-xs min-w-0 flex-1">
            <div className="font-bold">{toastAlert.title}</div>
            <div className="text-slate-300 mt-0.5">{toastAlert.message}</div>
          </div>
          <button
            type="button"
            onClick={() => setToastAlert(null)}
            className="text-slate-400 hover:text-white text-xs"
          >
            ✕
          </button>
        </div>
      )}

      {/* Modals */}
      {showCreateOrg && (
        <CreateOrgModal
          token={token}
          onClose={() => setShowCreateOrg(false)}
          onCreated={(org) => {
            setOrgs((prev) => [...prev, org]);
            setActiveOrgId(org.id);
            setShowCreateOrg(false);
            setViewLevel('org');
            setRootSection('profiles');
          }}
        />
      )}

      {showCreateProfile && activeOrg && (
        <CreateProfileModal
          org={activeOrg}
          token={token}
          onClose={() => setShowCreateProfile(false)}
          onCreated={(prof) => {
            setProfiles((prev) => [...prev, prof]);
            setActiveProfileId(prof.id);
            setShowCreateProfile(false);
            setViewLevel('profile');
            setProfileSection('summary');
          }}
        />
      )}

      {showAddDevice && activeOrg && activeProfile && (
        <AddDeviceModal
          orgId={activeOrg.id}
          profile={activeProfile}
          token={token}
          onClose={() => setShowAddDevice(false)}
          onCreated={(dev) => {
            setDevices((prev) => [dev, ...prev]);
          }}
        />
      )}

      {showCreateRelease && activeOrg && activeProfile && (
        <CreateReleaseModal
          orgId={activeOrg.id}
          profile={activeProfile}
          token={token}
          onClose={() => setShowCreateRelease(false)}
          onCreated={(rel) => {
            setReleases((prev) => [rel, ...prev]);
            setShowCreateRelease(false);
          }}
        />
      )}

      {docsModalTab && (
        <DocsStatusModal
          tab={docsModalTab}
          healthInfo={healthInfo}
          onClose={() => setDocsModalTab(null)}
        />
      )}
    </div>
  );
}
