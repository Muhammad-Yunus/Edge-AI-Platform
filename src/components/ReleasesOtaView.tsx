import React, { useState } from 'react';
import { Rocket, Plus, PackageCheck, UploadCloud, CheckCircle2 } from 'lucide-react';
import type { Release, DeviceProfile } from '../types/edge';
import { formatBytes, formatRelativeTime } from '../lib/api';

interface ReleasesOtaViewProps {
  profile: DeviceProfile;
  releases: Release[];
  onCreateRelease: () => void;
  onDeployOta: (releaseId: number) => Promise<void>;
}

export function ReleasesOtaView({
  profile,
  releases,
  onCreateRelease,
  onDeployOta,
}: ReleasesOtaViewProps) {
  const [deployingId, setDeployingId] = useState<number | null>(null);

  const handleDeploy = async (id: number) => {
    setDeployingId(id);
    try {
      await onDeployOta(id);
    } finally {
      setDeployingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#DDE5ED] rounded-md px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#1E293B]">
            Application Releases &amp; OTA Firmware — {profile.name}
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Active target release:{' '}
            <code className="font-mono bg-[#FDF2F4] text-[#9F1239] px-1.5 py-0.5 rounded">
              {profile.targetReleaseVersion || 'None'}
            </code>{' '}
            · Policy: <span className="font-semibold text-[#334155]">{profile.releasePolicy}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateRelease}
          className="px-4 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Create Release / Upload OTA</span>
        </button>
      </div>

      <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[12px] font-semibold text-[#334155]">
              <th className="py-3 px-4">Version</th>
              <th className="py-3 px-4">Commit</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Container Services</th>
              <th className="py-3 px-4">RustFS Artifact</th>
              <th className="py-3 px-4">Created</th>
              <th className="py-3 px-4 text-right">OTA Rollout</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
            {releases.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-xs text-[#64748B]">
                  No releases published yet for this Device Profile.
                </td>
              </tr>
            ) : (
              releases.map((rel) => {
                const isTarget = rel.version === profile.targetReleaseVersion;
                return (
                  <tr key={rel.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3 px-4 font-semibold text-[#1E293B]">
                      <div className="flex items-center gap-2">
                        <span>{rel.version}</span>
                        {isTarget && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Target
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="bg-[#FDF2F4] text-[#9F1239] font-mono text-xs px-1.5 py-0.5 rounded">
                        {rel.commitHash}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569]">{rel.releaseType}</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {(rel.servicesJson || []).map((s, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1] font-mono text-[11px]"
                          >
                            {s.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569] tabular-nums">
                      {rel.artifactKey ? (
                        <div className="flex items-center gap-1.5">
                          <PackageCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                          <span className="font-mono truncate max-w-[160px]" title={rel.artifactKey}>
                            {rel.artifactKey.split('/').pop()}
                          </span>
                          <span className="text-[#94A3B8]">
                            ({formatBytes(rel.artifactSizeBytes || 0)})
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#94A3B8]">Manifest only</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#64748B] tabular-nums">
                      {formatRelativeTime(rel.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={deployingId === rel.id}
                        onClick={() => handleDeploy(rel.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#00AEEF] text-[#0088CC] hover:bg-[#00AEEF] hover:text-white text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        {deployingId === rel.id ? (
                          <UploadCloud className="w-3.5 h-3.5 animate-bounce" />
                        ) : (
                          <Rocket className="w-3.5 h-3.5" />
                        )}
                        <span>{deployingId === rel.id ? 'Deploying...' : 'Deploy OTA'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
