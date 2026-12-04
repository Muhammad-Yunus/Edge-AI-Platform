import React from 'react';
import {
  Briefcase,
  Cpu,
  LayoutGrid,
  ListChecks,
  Sliders,
  Settings,
  Users,
  MapPin,
  Activity,
  HardDrive,
  MoreHorizontal,
  ChevronsLeft,
  ChevronsRight,
  Layers,
  HeartPulse,
  Film,
} from 'lucide-react';
import type { Organization, DeviceProfile, Device } from '../types/edge';

export type ProfileSection =
  | 'summary'
  | 'devices'
  | 'gis'
  | 'releases'
  | 'variables'
  | 'analytics'
  | 'storage'
  | 'configuration'
  | 'actions'
  | 'members';

export type DeviceSection =
  | 'summary'
  | 'variables'
  | 'configuration'
  | 'multimedia'
  | 'actions'
  | 'diagnostics'
  | 'location';

export type RootSection = 'organizations' | 'profiles';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeOrg: Organization | null;
  activeProfile: DeviceProfile | null;
  activeDevice: Device | null;
  viewLevel: 'org' | 'profile' | 'device';
  rootSection: RootSection;
  profileSection: ProfileSection;
  deviceSection: DeviceSection;
  onNavigateRoot: (sec: RootSection) => void;
  onNavigateProfile: (sec: ProfileSection) => void;
  onNavigateDevice: (sec: DeviceSection) => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  activeOrg,
  activeProfile,
  activeDevice,
  viewLevel,
  rootSection,
  profileSection,
  deviceSection,
  onNavigateRoot,
  onNavigateProfile,
  onNavigateDevice,
}: SidebarProps) {
  const profileNavItems: Array<{ id: ProfileSection; label: string; icon: React.ReactNode }> = [
    { id: 'summary', label: 'Summary', icon: <LayoutGrid className="w-4 h-4" /> },
    { id: 'devices', label: 'Devices', icon: <Cpu className="w-4 h-4" /> },
    { id: 'gis', label: 'GIS Location', icon: <MapPin className="w-4 h-4" /> },
    { id: 'releases', label: 'Releases & OTA', icon: <ListChecks className="w-4 h-4" /> },
    {
      id: 'variables',
      label: 'Variables & Secrets',
      icon: <span className="font-mono text-xs font-bold italic w-4 text-center">Vx</span>,
    },
    { id: 'analytics', label: 'Telemetry & Media', icon: <Activity className="w-4 h-4" /> },
    { id: 'storage', label: 'RustFS Storage', icon: <HardDrive className="w-4 h-4" /> },
    { id: 'configuration', label: 'Configuration', icon: <Sliders className="w-4 h-4" /> },
    { id: 'actions', label: 'Actions', icon: <MoreHorizontal className="w-4 h-4" /> },
    { id: 'members', label: 'Members', icon: <Users className="w-4 h-4" /> },
  ];

  const deviceNavItems: Array<{ id: DeviceSection; label: string; icon: React.ReactNode }> = [
    { id: 'summary', label: 'Summary', icon: <LayoutGrid className="w-4 h-4" /> },
    {
      id: 'variables',
      label: 'Device Variables',
      icon: <span className="font-mono text-xs font-bold italic w-4 text-center">Vx</span>,
    },
    { id: 'configuration', label: 'Device Configuration', icon: <Settings className="w-4 h-4" /> },
    { id: 'multimedia', label: 'Multimedia & Stream', icon: <Film className="w-4 h-4" /> },
    { id: 'actions', label: 'Actions', icon: <MoreHorizontal className="w-4 h-4" /> },
    { id: 'diagnostics', label: 'Diagnostics', icon: <HeartPulse className="w-4 h-4" /> },
    { id: 'location', label: 'Location (GIS)', icon: <MapPin className="w-4 h-4" /> },
  ];

  return (
    <aside
      className={`${
        collapsed ? 'w-[58px]' : 'w-[228px]'
      } bg-[#2A445A] text-slate-200 flex flex-col justify-between shrink-0 transition-all duration-150 select-none border-r border-[#1F3446]`}
    >
      <div className="overflow-y-auto console-scroll flex-1 py-2">
        {/* Hierarchical Context Breadcrumb Tree */}
        {!collapsed && (
          <div className="px-3 py-1.5 space-y-1 text-[13px] border-b border-[#365570]/70 pb-3 mb-2">
            <button
              type="button"
              onClick={() => onNavigateRoot('organizations')}
              className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded text-left transition-colors ${
                viewLevel === 'org' && rootSection === 'organizations'
                  ? 'bg-white text-[#243B4E] font-semibold'
                  : 'text-slate-200 hover:bg-[#33536D]'
              }`}
            >
              <Briefcase className="w-4 h-4 shrink-0 opacity-85" />
              <span className="truncate">Organizations</span>
            </button>

            {activeOrg && (
              <button
                type="button"
                onClick={() => onNavigateRoot('profiles')}
                className="w-full flex items-center gap-2.5 pl-4 pr-2 py-1 rounded text-left text-slate-200 hover:bg-[#33536D] transition-colors"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                <Briefcase className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <span className="truncate text-xs">{activeOrg.slug}</span>
              </button>
            )}

            {activeOrg && (
              <button
                type="button"
                onClick={() => onNavigateRoot('profiles')}
                className={`w-full flex items-center gap-2.5 pl-4 pr-2 py-1.5 rounded text-left transition-colors ${
                  viewLevel === 'org' && rootSection === 'profiles'
                    ? 'bg-white text-[#243B4E] font-semibold'
                    : 'text-slate-200 hover:bg-[#33536D]'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0 opacity-80" />
                <span className="truncate text-xs">Device Profiles</span>
              </button>
            )}

            {activeProfile && (viewLevel === 'profile' || viewLevel === 'device') && (
              <button
                type="button"
                onClick={() => onNavigateProfile('summary')}
                className="w-full flex items-center gap-2.5 pl-6 pr-2 py-1 rounded text-left text-white font-medium hover:bg-[#33536D] transition-colors"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#00AEEF] shrink-0" />
                <span className="truncate text-xs">{activeProfile.name}</span>
              </button>
            )}

            {activeDevice && viewLevel === 'device' && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateProfile('devices')}
                  className="w-full flex items-center gap-2.5 pl-6 pr-2 py-1 rounded text-left text-slate-300 hover:bg-[#33536D] transition-colors"
                >
                  <Cpu className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  <span className="truncate text-xs">Devices</span>
                </button>
                <div className="w-full flex items-center gap-2.5 pl-8 pr-2 py-1 text-left text-white font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4ADE80] shrink-0" />
                  <span className="truncate text-xs">{activeDevice.name}</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Active Level Menu Items */}
        <nav className="space-y-0.5">
          {viewLevel === 'profile' &&
            activeProfile &&
            profileNavItems.map((item) => {
              const isActive = profileSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateProfile(item.id)}
                  title={item.label}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 text-[13px] transition-colors ${
                    isActive
                      ? 'bg-white text-[#243B4E] font-semibold'
                      : 'text-slate-200 hover:bg-[#33536D] font-normal'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}

          {viewLevel === 'device' &&
            activeDevice &&
            deviceNavItems.map((item) => {
              const isActive = deviceSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateDevice(item.id)}
                  title={item.label}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 text-[13px] transition-colors ${
                    isActive
                      ? 'bg-white text-[#243B4E] font-semibold'
                      : 'text-slate-200 hover:bg-[#33536D] font-normal'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
        </nav>
      </div>

      {/* Bottom Collapse & Version Strip */}
      <div className="border-t border-[#365570] flex items-center justify-between px-3 py-2.5 text-[11px] text-slate-300 bg-[#233A4E]">
        {!collapsed && (
          <div className="leading-tight">
            <div className="font-semibold text-slate-100">Edge AI Console</div>
            <div className="font-mono text-[10px] text-slate-400">v2.4.0-prod</div>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded hover:bg-[#33536D] text-slate-200 transition-colors ml-auto"
          aria-label="Toggle sidebar"
        >
          {collapsed ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
        </button>
      </div>
    </aside>
  );
}
