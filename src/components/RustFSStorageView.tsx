import React, { useEffect, useState } from 'react';
import { HardDrive, Upload, Download, Trash2, FileCode2 } from 'lucide-react';
import type { StorageObjectItem } from '../types/edge';
import { apiFetch, formatBytes, formatRelativeTime } from '../lib/api';

interface RustFSStorageViewProps {
  orgId: number;
  token: string;
}

export function RustFSStorageView({ orgId, token }: RustFSStorageViewProps) {
  const [buckets, setBuckets] = useState<string[]>([]);
  const [activeBucket, setActiveBucket] = useState<string>('ota-releases');
  const [objects, setObjects] = useState<StorageObjectItem[]>([]);
  const [uploading, setUploading] = useState(false);

  const loadStorage = async () => {
    const res = await apiFetch<{ buckets: string[]; objects: StorageObjectItem[] }>(
      `/api/orgs/${orgId}/storage`,
      token
    );
    setBuckets(res.buckets);
    setObjects(res.objects);
  };

  useEffect(() => {
    void loadStorage();
  }, [orgId]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('bucket', activeBucket);
      fd.append('objectKey', `${Date.now()}-${file.name}`);
      fd.append('file', file);
      await apiFetch(`/api/orgs/${orgId}/storage/upload`, token, {
        method: 'POST',
        body: fd,
      });
      await loadStorage();
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDownload = async (obj: StorageObjectItem) => {
    const res = await fetch(
      `/api/orgs/${orgId}/storage/download?bucket=${encodeURIComponent(obj.bucket)}&key=${encodeURIComponent(obj.objectKey)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = obj.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (obj: StorageObjectItem) => {
    await apiFetch(
      `/api/orgs/${orgId}/storage/object?bucket=${encodeURIComponent(obj.bucket)}&key=${encodeURIComponent(obj.objectKey)}`,
      token,
      { method: 'DELETE' }
    );
    await loadStorage();
  };

  const filtered = objects.filter((o) => o.bucket === activeBucket);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#DDE5ED] rounded-md px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <HardDrive className="w-5 h-5 text-[#00AEEF]" />
          <div>
            <h2 className="font-display text-base font-bold text-[#1E293B]">
              RustFS Object Storage Buckets
            </h2>
            <p className="text-xs text-[#64748B]">
              S3-compatible binary artifact store for OTA firmware images, ONNX models, and multimedia streams
            </p>
          </div>
        </div>

        <label className="px-4 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors">
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Uploading...' : `Upload to ${activeBucket}`}</span>
          <input type="file" onChange={handleUpload} className="hidden" />
        </label>
      </div>

      {/* Bucket Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {buckets.map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => setActiveBucket(b)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
              activeBucket === b
                ? 'bg-[#243B4E] text-white border-[#243B4E]'
                : 'bg-white text-[#475569] border-[#DDE5ED] hover:bg-[#F8FAFC]'
            }`}
          >
            s3://{b} ({objects.filter((o) => o.bucket === b).length})
          </button>
        ))}
      </div>

      <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[12px] font-semibold text-[#334155]">
              <th className="py-3 px-4">Object Key</th>
              <th className="py-3 px-4">Content Type</th>
              <th className="py-3 px-4">Size</th>
              <th className="py-3 px-4">SHA-256 ETag</th>
              <th className="py-3 px-4">Uploaded</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-xs text-[#64748B]">
                  Bucket <code className="font-mono">{activeBucket}</code> has no objects yet.
                </td>
              </tr>
            ) : (
              filtered.map((obj) => (
                <tr key={obj.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-4 font-mono text-xs text-[#1E293B] flex items-center gap-2">
                    <FileCode2 className="w-4 h-4 text-[#00AEEF] shrink-0" />
                    <span className="truncate max-w-[260px]" title={obj.objectKey}>
                      {obj.objectKey}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#64748B]">{obj.contentType}</td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#334155]">
                    {formatBytes(obj.sizeBytes)}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-[#64748B]">
                    {obj.etagSha256.slice(0, 16)}...
                  </td>
                  <td className="py-3 px-4 text-xs text-[#64748B] tabular-nums">
                    {formatRelativeTime(obj.createdAt)}
                  </td>
                  <td className="py-3 px-4 text-right space-x-3">
                    <button
                      type="button"
                      onClick={() => handleDownload(obj)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0088CC] hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" /> Download
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(obj)}
                      className="inline-flex items-center text-xs text-[#DC2626] hover:text-[#991B1B]"
                      aria-label="Delete object"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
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
