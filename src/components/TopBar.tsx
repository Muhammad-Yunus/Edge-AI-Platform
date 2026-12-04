import React, { useState } from 'react';
import {
  Zap,
  BookOpen,
  Bell,
  ChevronDown,
  LogOut,
  CheckCheck,
  AlertTriangle,
  CheckCircle2,
  Info,
  Radio,
} from 'lucide-react';
import { EdgePlatformCubeLogo } from './DeviceHardwareIcon';
import { formatRelativeTime } from '../lib/api';
import type { UserAccount, NotificationItem, HealthInfo } from '../types/edge';

interface TopBarProps {
  user: UserAccount;
  notifications: NotificationItem[];
  wsConnected: boolean;
  healthInfo: HealthInfo | null;
  onMarkAllRead: () => void;
  onMarkOneRead: (id: number) => void;
  onOpenDocs: (tab: 'getting-started' | 'docs' | 'status') => void;
  onLogout: () => void;
  onGoHome: () => void;
}

export function TopBar({
  user,
  notifications,
  wsConnected,
  healthInfo,
  onMarkAllRead,
  onMarkOneRead,
  onOpenDocs,
  onLogout,
  onGoHome,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [desktopAlertsEnabled, setDesktopAlertsEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const requestPushPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setDesktopAlertsEnabled(perm === 'granted');
  };

  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <header className="h-[50px] bg-[#243B4E] text-white px-4 flex items-center justify-between border-b border-[#1B2D3C] shrink-0 z-30 relative">
      {/* Left Brand Lockup */}
      <button
        type="button"
        onClick={onGoHome}
        className="flex items-center gap-2.5 whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
      >
        <EdgePlatformCubeLogo size={24} />
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-[17px] font-bold tracking-tight text-white">
            Edge AI
          </span>
          <span className="font-display text-[17px] font-bold tracking-tight text-[#F5C400]">
            Platform
          </span>
        </div>
      </button>

      {/* Right Navigation & Operational Controls */}
      <div className="flex items-center gap-5">
        <nav className="hidden md:flex items-center gap-5 text-[13px] font-medium text-slate-200">
          <button
            type="button"
            onClick={() => onOpenDocs('getting-started')}
            className="flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Zap className="w-3.5 h-3.5 text-[#F5C400]" />
            <span>Getting Started</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenDocs('docs')}
            className="flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-slate-300" />
            <span>Docs</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenDocs('status')}
            className="flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                wsConnected && healthInfo?.status === 'operational'
                  ? 'bg-[#22C55E]'
                  : 'bg-[#F59E0B]'
              }`}
            />
            <span>Status</span>
          </button>
        </nav>

        {/* Real-time Push Notifications Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setUserMenuOpen(false);
            }}
            className="relative p-1.5 rounded-md hover:bg-[#314E66] transition-colors flex items-center gap-1.5"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4 text-slate-200" />
            {unreadCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-[380px] bg-white text-[#1E293B] border border-[#DDE5ED] rounded-lg shadow-lg z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#EEF2F6] flex items-center justify-between bg-[#F8FAFC]">
                <div className="flex items-center gap-2">
                  <Radio className="w-3.5 h-3.5 text-[#00AEEF]" />
                  <span className="text-xs font-bold uppercase tracking-wider text-[#334155]">
                    Push Alerts ({unreadCount} unread)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {typeof Notification !== 'undefined' && !desktopAlertsEnabled && (
                    <button
                      type="button"
                      onClick={requestPushPermission}
                      className="text-[11px] font-semibold text-[#0088CC] hover:underline"
                    >
                      Enable Desktop Push
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748B] hover:text-[#1E293B]"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark read</span>
                  </button>
                </div>
              </div>

              <div className="max-h-[340px] overflow-y-auto divide-y divide-[#F1F5F9]">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#64748B]">
                    No telemetry or OTA alerts yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onMarkOneRead(n.id)}
                      className={`w-full text-left px-4 py-3 hover:bg-[#F8FAFC] transition-colors flex items-start gap-3 ${
                        !n.isRead ? 'bg-[#F0F9FF]/60' : 'bg-white'
                      }`}
                    >
                      {n.severity === 'critical' || n.severity === 'warning' ? (
                        <AlertTriangle
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            n.severity === 'critical' ? 'text-[#DC2626]' : 'text-[#D97706]'
                          }`}
                        />
                      ) : n.severity === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#16A34A]" />
                      ) : (
                        <Info className="w-4 h-4 mt-0.5 shrink-0 text-[#00AEEF]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#1E293B] truncate">
                            {n.title}
                          </span>
                          <span className="text-[11px] text-[#64748B] whitespace-nowrap tabular-nums">
                            {formatRelativeTime(n.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] mt-0.5 leading-snug">{n.message}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setUserMenuOpen((v) => !v);
              setNotifOpen(false);
            }}
            className="flex items-center gap-2 hover:bg-[#314E66] px-2 py-1 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <span className="hidden sm:inline text-[13px] font-medium text-slate-100">
              {user.name}
            </span>
            <span className="w-7 h-7 rounded-full bg-[#4A6B84] border border-slate-400/50 text-white text-xs font-bold flex items-center justify-center">
              {initials}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
          </button>

          {userMenuOpen && (
            <div className="absolute right-0 mt-2 w-60 bg-white text-[#1E293B] border border-[#DDE5ED] rounded-lg shadow-lg z-50 py-1.5">
              <div className="px-4 py-2 border-b border-[#EEF2F6]">
                <div className="text-xs font-bold text-[#1E293B]">{user.name}</div>
                <div className="text-[11px] text-[#64748B] truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  onOpenDocs('status');
                }}
                className="w-full text-left px-4 py-2 text-xs text-[#334155] hover:bg-[#F8FAFC]"
              >
                Platform Endpoints &amp; Health
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-full text-left px-4 py-2 text-xs text-[#DC2626] hover:bg-[#FEF2F2] flex items-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
