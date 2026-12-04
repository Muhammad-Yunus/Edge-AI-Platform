import React from 'react';

export function EdgePlatformCubeLogo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <polygon points="16,2 28,9 28,23 16,30 4,23 4,9" fill="#F5C400" />
      <polygon points="16,2 28,9 16,16 4,9" fill="#FFE047" />
      <polygon points="16,16 28,9 28,23 16,30" fill="#D9A700" />
      <polygon points="16,16 4,9 4,23 16,30" fill="#2A445A" fillOpacity="0.22" />
      <path d="M16 9V16M16 16L22 19.5M16 16L10 19.5" stroke="#243B4E" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function DeviceHardwareIcon({
  deviceType,
  size = 'sm',
}: {
  deviceType: string;
  size?: 'sm' | 'lg';
}) {
  const dim = size === 'lg' ? 68 : 20;

  if (deviceType.includes('nvidia') || deviceType.includes('jetson')) {
    return (
      <div className="inline-flex flex-col items-center shrink-0">
        <svg width={dim} height={size === 'lg' ? 54 : 18} viewBox="0 0 64 50" fill="none">
          <rect width="64" height="50" rx="4" fill="#76B900" />
          <path
            d="M12 28C18 17 29 14 40 17C35 20 31 24 31 29C31 33 35 36 40 36C45 36 49 32 51 27C48 37 39 42 29 42C19 42 13 36 12 28Z"
            fill="#FFFFFF"
          />
          <circle cx="38" cy="27" r="4.5" fill="#FFFFFF" />
        </svg>
        {size === 'lg' && (
          <span className="mt-1 text-[10px] font-bold tracking-wider text-[#334155]">
            {deviceType === 'nvidia-agx-orin' ? 'AGX ORIN' : 'ORIN NANO'}
          </span>
        )}
      </div>
    );
  }

  if (deviceType.includes('seeed') || deviceType.includes('odyssey')) {
    return (
      <div className="inline-flex flex-col items-center shrink-0">
        <svg width={dim} height={dim} viewBox="0 0 48 48" fill="none">
          <path d="M24 8C20 14 20 22 24 28C28 22 28 14 24 8Z" fill="#65A30D" />
          <path d="M13 13C14 21 18 26 23 29C19 23 16 17 13 13Z" fill="#84CC16" />
          <path d="M35 13C34 21 30 26 25 29C29 23 32 17 35 13Z" fill="#84CC16" />
          {size === 'lg' && (
            <text x="24" y="42" textAnchor="middle" fill="#1E293B" fontSize="11" fontWeight="bold" fontFamily="sans-serif">
              seeed
            </text>
          )}
        </svg>
      </div>
    );
  }

  if (deviceType.includes('raspberry')) {
    return (
      <svg width={dim} height={dim} viewBox="0 0 32 32" fill="none" className="shrink-0">
        <circle cx="16" cy="18" r="9" fill="#C51A4A" />
        <circle cx="13" cy="15" r="2.2" fill="#E11D48" stroke="#FFFFFF" strokeWidth="0.8" />
        <circle cx="19" cy="15" r="2.2" fill="#E11D48" stroke="#FFFFFF" strokeWidth="0.8" />
        <circle cx="16" cy="20" r="2.2" fill="#E11D48" stroke="#FFFFFF" strokeWidth="0.8" />
        <path d="M11 8C13 6 15 7 16 9C17 7 19 6 21 8C19 10 17 10 16 9C15 10 13 10 11 8Z" fill="#16A34A" />
      </svg>
    );
  }

  return (
    <svg width={dim} height={dim} viewBox="0 0 32 32" fill="none" className="shrink-0">
      <rect x="6" y="6" width="20" height="20" rx="3" fill="#2A445A" />
      <rect x="11" y="11" width="10" height="10" rx="1.5" fill="#00AEEF" />
      <path d="M11 3V6M16 3V6M21 3V6M11 26V29M16 26V29M21 26V29" stroke="#64748B" strokeWidth="2" />
    </svg>
  );
}

export function getDeviceDisplayName(deviceType: string): string {
  const map: Record<string, string> = {
    'nvidia-agx-orin': 'NVIDIA AGX Orin',
    'jetson-orin-nano': 'NVIDIA Jetson Orin Nano',
    'seeed-odyssey-x86': 'Seeed ODYSSEY-X86',
    'raspberry-pi-5': 'Raspberry Pi 5',
    'raspberry-pi-4': 'Raspberry Pi 4',
    'industrial-arm64': 'Industrial Edge ARM64',
    'industrial-x86-64': 'Industrial Gateway x86_64',
  };
  return map[deviceType] || deviceType;
}
