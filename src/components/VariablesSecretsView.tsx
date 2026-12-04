import React, { useState } from 'react';
import { Lock, Plus, Eye, Trash2, Copy, Check } from 'lucide-react';
import type { EnvVariable } from '../types/edge';
import { apiFetch } from '../lib/api';

interface VariablesSecretsViewProps {
  orgId: number;
  profileId: number;
  deviceId?: number;
  token: string;
  variables: EnvVariable[];
  title: string;
  subtitle: string;
  onRefresh: () => void;
}

export function VariablesSecretsView({
  orgId,
  profileId,
  deviceId,
  token,
  variables,
  title,
  subtitle,
  onRefresh,
}: VariablesSecretsViewProps) {
  const [keyInput, setKeyInput] = useState('');
  const [valInput, setValInput] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [isSecret, setIsSecret] = useState(false);
  const [revealedMap, setRevealedMap] = useState<Record<number, string>>({});
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/orgs/${orgId}/variables`, token, {
        method: 'POST',
        body: JSON.stringify({
          profileId,
          deviceId: deviceId ?? null,
          serviceName: serviceName.trim() || null,
          key: keyInput.trim(),
          value: valInput,
          isSecret,
        }),
      });
      setKeyInput('');
      setValInput('');
      setServiceName('');
      setIsSecret(false);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleReveal = async (id: number) => {
    try {
      const res = await apiFetch<{ value: string }>(
        `/api/orgs/${orgId}/variables/${id}/reveal`,
        token,
        { method: 'POST' }
      );
      setRevealedMap((prev) => ({ ...prev, [id]: res.value }));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/orgs/${orgId}/variables/${id}`, token, { method: 'DELETE' });
    onRefresh();
  };

  const copyValue = (id: number, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#DDE5ED] rounded-md p-5">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#1E293B]">{title}</h2>
            <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0369A1] bg-[#E0F2FE] px-2.5 py-1 rounded">
            <Lock className="w-3.5 h-3.5" />
            AES-256-GCM Secret Vault
          </span>
        </div>

        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
              Variable Name
            </label>
            <input
              type="text"
              required
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="MODEL_API_KEY"
              className="w-full px-3 py-2 text-xs font-mono border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
              Value
            </label>
            <input
              type={isSecret ? 'password' : 'text'}
              required
              value={valInput}
              onChange={(e) => setValInput(e.target.value)}
              placeholder="Enter value..."
              className="w-full px-3 py-2 text-xs font-mono border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
              Service (Optional)
            </label>
            <input
              type="text"
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              placeholder="All services"
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded focus:outline-none focus:border-[#00AEEF]"
            />
          </div>
          <div className="md:col-span-3 flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={isSecret}
                onChange={(e) => setIsSecret(e.target.checked)}
                className="rounded border-[#CBD5E1]"
              />
              <span>Encrypt Secret</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 rounded">
            {error}
          </div>
        )}
      </div>

      <div className="bg-white border border-[#DDE5ED] rounded-md overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[12px] font-semibold text-[#334155]">
              <th className="py-3 px-4">Name</th>
              <th className="py-3 px-4">Value</th>
              <th className="py-3 px-4">Target Service</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F6] text-[13px]">
            {variables.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-xs text-[#64748B]">
                  No variables configured yet.
                </td>
              </tr>
            ) : (
              variables.map((v) => {
                const displayVal = revealedMap[v.id] ?? v.value;
                return (
                  <tr key={v.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#1E293B]">
                      {v.key}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#475569]">
                      {displayVal}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#64748B]">
                      {v.serviceName || 'All services'}
                    </td>
                    <td className="py-3 px-4">
                      {v.isSecret ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FDF2F4] text-[#9F1239] text-[11px] font-semibold">
                          <Lock className="w-3 h-3" /> Secret
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569] text-[11px] font-semibold">
                          Env Var
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {v.isSecret && !revealedMap[v.id] && (
                        <button
                          type="button"
                          onClick={() => handleReveal(v.id)}
                          className="inline-flex items-center gap-1 text-xs text-[#0088CC] hover:underline"
                        >
                          <Eye className="w-3.5 h-3.5" /> Reveal
                        </button>
                      )}
                      {(!v.isSecret || revealedMap[v.id]) && (
                        <button
                          type="button"
                          onClick={() => copyValue(v.id, displayVal)}
                          className="inline-flex items-center gap-1 text-xs text-[#475569] hover:text-[#1E293B]"
                        >
                          {copiedId === v.id ? (
                            <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(v.id)}
                        className="inline-flex items-center text-xs text-[#DC2626] hover:text-[#991B1B]"
                        aria-label="Delete variable"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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
