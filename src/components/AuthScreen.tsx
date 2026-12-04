import React, { useEffect, useState } from 'react';
import { EdgePlatformCubeLogo } from './DeviceHardwareIcon';
import { apiFetch } from '../lib/api';
import type { UserAccount } from '../types/edge';
import { ShieldCheck, Lock, UserPlus, ArrowRight, Database } from 'lucide-react';

interface AuthScreenProps {
  onAuthenticated: (token: string, user: UserAccount) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('operator@edgeai.io');
  const [password, setPassword] = useState('edgeai-demo');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [dbBanner, setDbBanner] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((data) => {
        if (data?.status === 'awaiting_db_config') {
          setDbBanner(
            'Remote PostgreSQL belum dikonfigurasi. Atur DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD pada environment secrets.'
          );
        } else if (data?.status === 'degraded' && data?.error) {
          setDbBanner(`Remote PostgreSQL connection issue: ${data.error}`);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { email, password, name };
      const res = await apiFetch<{ token: string; user: UserAccount }>(endpoint, null, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserAccount }>('/api/auth/login', null, {
        method: 'POST',
        body: JSON.stringify({ email: 'operator@edgeai.io', password: 'edgeai-demo' }),
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex flex-col">
      <header className="h-[52px] bg-[#243B4E] px-6 flex items-center justify-between border-b border-[#1A2D3D]">
        <div className="flex items-center gap-2.5">
          <EdgePlatformCubeLogo size={26} />
          <span className="font-display text-[17px] font-bold tracking-tight text-white">
            Edge AI <span className="text-[#F5C400]">Platform</span>
          </span>
        </div>
        <span className="text-xs text-slate-300">Cloud Fleet &amp; Telemetry Management Console</span>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-[440px] bg-white border border-[#DDE5ED] rounded-lg shadow-xs overflow-hidden">
          <div className="px-7 pt-7 pb-5 border-b border-[#EEF2F6]">
            <div className="flex items-center gap-2 text-[#243B4E] mb-1">
              <Lock className="w-4 h-4 text-[#00AEEF]" />
              <h1 className="font-display text-xl font-bold text-[#1E293B]">
                {mode === 'login' ? 'Operator Console Sign In' : 'Create Operator Account'}
              </h1>
            </div>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Human operator sessions are strictly isolated from edge device telemetry tokens (
              <code className="text-[#9F1239] bg-[#FDF2F4] px-1 rounded">edg_dev_*</code>).
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-7 space-y-4">
            {dbBanner && (
              <div className="px-3 py-2.5 rounded bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex items-start gap-2">
                <Database className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                <span>{dbBanner}</span>
              </div>
            )}
            <div className="flex rounded-md bg-[#F1F5F9] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                  mode === 'login' ? 'bg-white text-[#243B4E] shadow-xs' : 'text-[#64748B] hover:text-[#243B4E]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                  mode === 'register' ? 'bg-white text-[#243B4E] shadow-xs' : 'text-[#64748B] hover:text-[#243B4E]'
                }`}
              >
                Register Account
              </button>
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Operator Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#00AEEF]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                Work Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@edgeai.io"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#00AEEF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:border-[#00AEEF]"
              />
            </div>

            {error && (
              <div className="px-3 py-2 rounded bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {mode === 'login' ? (
                <>
                  <span>{loading ? 'Signing in...' : 'Sign in to Console'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>{loading ? 'Creating...' : 'Create Account & Workspace'}</span>
                </>
              )}
            </button>

            {mode === 'login' && (
              <div className="pt-3 border-t border-[#EEF2F6]">
                <button
                  type="button"
                  onClick={handleDemoSignIn}
                  disabled={loading}
                  className="w-full py-2 px-4 rounded-full bg-[#2C475E] hover:bg-[#22384B] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-[#4ADE80]" />
                  <span>Quick Enter Demo Fleet (operator@edgeai.io)</span>
                </button>
              </div>
            )}
          </form>
        </div>
      </main>
    </div>
  );
}
