'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Lock,
  LogOut,
  ExternalLink,
} from 'lucide-react';
import type { ServerEnvSummary } from '@/lib/mcp-server';
import { CopyButton } from './copy-button';

interface VerifyResult {
  ok: boolean;
  code?: string;
  message?: string;
  profile?: {
    login: string;
    name: string | null;
    profileUrl: string;
    publicRepos: number;
    privateRepos: number | null;
    scopes: string[];
    rateLimit: {
      limit: number | null;
      remaining: number | null;
      resetAt: string | null;
    };
  };
}

interface OverviewPanelProps {
  envSummary: ServerEnvSummary;
  endpointUrl: string;
  mcpApiKeyInput: string;
  onMcpApiKeyChange: (val: string) => void;
  onRefreshStatus: () => Promise<void>;
  onNavigate: (tab: 'tools' | 'playground' | 'deploy') => void;
}

export function OverviewPanel({
  envSummary,
  endpointUrl,
  mcpApiKeyInput,
  onMcpApiKeyChange,
  onRefreshStatus,
  onNavigate,
}: OverviewPanelProps) {
  const [testing, setTesting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);

  const [oauthConnecting, setOauthConnecting] = useState(false);
  const [oauthConnected, setOauthConnected] = useState(false);
  const [oauthLogin, setOauthLogin] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const checkOAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as { connected: boolean; login: string | null };
        setOauthConnected(data.connected);
        setOauthLogin(data.login);
      }
    } catch {
      // Ignore transient status fetch failures
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { connected: boolean; login: string | null } | null) => {
        if (active && data) {
          setOauthConnected(data.connected);
          setOauthLogin(data.login);
        }
      })
      .catch(() => {
        // Ignore transient initial status check failures
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setOauthConnecting(false);
        setOauthError(null);
        void checkOAuthStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setOauthConnecting(false);
        setOauthError(
          typeof event.data?.error === 'string'
            ? event.data.error
            : 'Autentikasi GitHub OAuth gagal.'
        );
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [checkOAuthStatus, stopPolling]);

  async function handleConnectOAuth() {
    setOauthError(null);
    setOauthConnecting(true);
    try {
      const res = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setOauthConnecting(false);
        setOauthError(data.error || 'GITHUB_CLIENT_ID belum dikonfigurasi.');
        return;
      }

      const popup = window.open(data.url, 'github_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setOauthConnecting(false);
        setOauthError('Izinkan popup browser untuk melanjutkan login GitHub OAuth.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setOauthConnecting(false);
        void checkOAuthStatus();
      }, 500);
    } catch {
      setOauthConnecting(false);
      setOauthError('Gagal memulai alur GitHub OAuth.');
    }
  }

  async function handleDisconnectOAuth() {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      setOauthConnected(false);
      setOauthLogin(null);
    } catch {
      setOauthError('Gagal memutus sesi OAuth.');
    }
  }

  async function handleVerifyGitHub() {
    setTesting(true);
    setVerifyResult(null);
    try {
      const headers: Record<string, string> = {};
      if (mcpApiKeyInput.trim()) {
        headers['Authorization'] = `Bearer ${mcpApiKeyInput.trim()}`;
      }
      const res = await fetch('/api/verify-github', {
        method: 'POST',
        headers,
      });
      const data = (await res.json()) as VerifyResult;
      setVerifyResult(data);
    } catch {
      setVerifyResult({
        ok: false,
        code: 'NETWORK_ERROR',
        message: 'Tidak dapat menghubungi endpoint /api/verify-github.',
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshing(false);
    }
  }

  const secretRows = [
    {
      name: 'GITHUB_CLIENT_ID',
      mode: 'OAuth 2.1',
      configured: envSummary.githubClientIdConfigured,
      purpose: 'Client ID dari GitHub OAuth App untuk login pengguna Gemini Web.',
    },
    {
      name: 'GITHUB_CLIENT_SECRET',
      mode: 'OAuth 2.1',
      configured: envSummary.githubClientSecretConfigured,
      purpose: 'Client Secret GitHub OAuth App (hanya disimpan di server Vercel).',
    },
    {
      name: 'OAUTH_SIGNING_SECRET',
      mode: 'OAuth 2.1',
      configured: envSummary.oauthSigningSecretConfigured,
      purpose: 'Kunci enkripsi AES-256-GCM untuk kode dan token OAuth 2.1 tanpa database.',
    },
    {
      name: 'GITHUB_TOKEN',
      mode: 'Statis',
      configured: envSummary.githubTokenConfigured,
      purpose: 'Opsional: Personal Access Token untuk akses mode kunci statis (Cursor / CLI).',
    },
    {
      name: 'MCP_API_KEY',
      mode: 'Statis',
      configured: envSummary.mcpApiKeyConfigured,
      purpose: 'Opsional: Kunci Bearer statis untuk melindungi /api/mcp dan /api/verify-github.',
    },
  ];

  return (
    <div className="space-y-8">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-slate-200">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-medium text-slate-500">
            OAuth 2.1 + PKCE · RFC 9728 / 8414 / 7591 · Vercel Serverless
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
            Server MCP GitHub siap untuk Gemini Web &amp; Vercel
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-600">
            Mendukung login <strong>OAuth 2.1 standar</strong> (otomatis terdeteksi oleh Gemini Web
            Custom MCP) sekaligus mode kunci statis <strong>MCP_API_KEY</strong> untuk Cursor dan CLI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('deploy')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Setup Gemini Web (OAuth)</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('playground')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Buka Playground</span>
          </button>
        </div>
      </section>

      <section
        aria-label="Ringkasan server"
        className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">OAuth 2.1 (Gemini Web)</p>
          <div className="mt-2 h-7 flex items-center gap-2">
            {envSummary.oauthReady ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            )}
            <span className="text-base font-semibold text-slate-900">
              {envSummary.oauthReady ? 'Siap' : 'Perlu Setup'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">PKCE S256 &amp; DCR</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Token Statis GitHub</p>
          <div className="mt-2 h-7 flex items-center gap-2">
            {envSummary.githubTokenConfigured ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            ) : (
              <KeyRound className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
            <span className="text-base font-semibold text-slate-900">
              {envSummary.githubTokenConfigured ? 'Terpasang' : 'Opsional'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">GITHUB_TOKEN di server</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Proteksi Bearer Key</p>
          <div className="mt-2 h-7 flex items-center gap-2">
            {envSummary.mcpApiKeyConfigured ? (
              <Lock className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            ) : (
              <KeyRound className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            )}
            <span className="text-base font-semibold text-slate-900">
              {envSummary.mcpApiKeyConfigured ? 'Aktif' : 'Opsional'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">MCP_API_KEY di server</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Tool GitHub Tersedia</p>
          <div className="mt-2 h-7 flex items-center">
            <p className="text-base font-semibold text-slate-900 font-mono tabular-nums">
              {envSummary.toolCount} tool
            </p>
          </div>
          <p className="mt-1 text-xs text-slate-500">7 baca · 1 tulis</p>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Kesiapan Secret Environment Variables
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hanya status keberadaan variabel yang ditampilkan; nilai secret tidak pernah dikirim ke browser.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Muat Ulang</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70">
                  <th className="py-2.5 px-5 text-xs font-medium text-slate-600">Variabel</th>
                  <th className="py-2.5 px-4 text-xs font-medium text-slate-600">Mode</th>
                  <th className="py-2.5 px-5 text-xs font-medium text-slate-600 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {secretRows.map((row) => (
                  <tr key={row.name} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 px-5 align-top">
                      <code className="text-xs font-mono font-medium text-slate-900">
                        {row.name}
                      </code>
                      <p className="text-xs text-slate-500 mt-1 max-w-md leading-relaxed">
                        {row.purpose}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 align-top text-xs text-slate-600 whitespace-nowrap">
                      {row.mode}
                    </td>
                    <td className="py-3.5 px-5 align-top text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                          row.configured
                            ? 'text-emerald-700'
                            : row.mode === 'OAuth 2.1'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {row.configured ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        {row.configured ? 'Terdeteksi' : 'Kosong'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Endpoint MCP Aktif</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tempel URL ini ke Gemini Web Custom MCP atau klien lain.
                </p>
              </div>
              <CopyButton value={endpointUrl} label="Salin URL" ariaLabel="Salin URL endpoint MCP" />
            </div>

            <div className="rounded-md bg-slate-950 px-3.5 py-2.5 overflow-x-auto">
              <code className="text-xs font-mono text-slate-100 whitespace-nowrap">
                {endpointUrl}
              </code>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Uji Login GitHub OAuth
                </h3>
                <span className="text-xs text-slate-500">Popup Flow</span>
              </div>

              {oauthConnected ? (
                <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-emerald-950 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                    Sesi OAuth aktif: @{oauthLogin}
                  </span>
                  <button
                    type="button"
                    onClick={handleDisconnectOAuth}
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Putuskan
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleConnectOAuth}
                  disabled={oauthConnecting || !envSummary.githubClientIdConfigured}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {oauthConnecting
                      ? 'Menunggu login GitHub...'
                      : envSummary.githubClientIdConfigured
                        ? 'Hubungkan GitHub (OAuth)'
                        : 'Pasang GITHUB_CLIENT_ID untuk Uji OAuth'}
                  </span>
                </button>
              )}

              {oauthError && (
                <p role="alert" className="text-xs text-amber-800 leading-relaxed">
                  {oauthError}
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Verifikasi Token Statis
                </h3>
                <span className="text-xs text-slate-500">POST /api/verify-github</span>
              </div>

              {envSummary.mcpApiKeyConfigured && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="overview-api-key"
                    className="block text-xs font-medium text-slate-700"
                  >
                    MCP_API_KEY (hanya disimpan di memori tab ini)
                  </label>
                  <input
                    id="overview-api-key"
                    type="password"
                    value={mcpApiKeyInput}
                    onChange={(e) => onMcpApiKeyChange(e.target.value)}
                    placeholder="Masukkan MCP_API_KEY untuk uji koneksi"
                    autoComplete="off"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={handleVerifyGitHub}
                disabled={testing}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>{testing ? 'Memeriksa token di server...' : 'Uji Koneksi Token GitHub'}</span>
              </button>

              {verifyResult && (
                <div
                  role="status"
                  className={`rounded-md p-3.5 text-xs border ${
                    verifyResult.ok
                      ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50/60 border-amber-200 text-amber-950'
                  }`}
                >
                  {verifyResult.ok && verifyResult.profile ? (
                    <div className="space-y-2">
                      <p className="font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                        Terhubung ke @{verifyResult.profile.login}
                      </p>
                      <div className="grid grid-cols-2 gap-2 text-slate-700 pt-1">
                        <div>
                          <span className="text-slate-500">Repo publik:</span>{' '}
                          <span className="font-mono tabular-nums font-medium">
                            {verifyResult.profile.publicRepos}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">Sisa kuota:</span>{' '}
                          <span className="font-mono tabular-nums font-medium">
                            {verifyResult.profile.rateLimit.remaining ?? '-'} /{' '}
                            {verifyResult.profile.rateLimit.limit ?? '-'}
                          </span>
                        </div>
                      </div>
                      {verifyResult.profile.scopes.length > 0 && (
                        <p className="text-slate-600">
                          Scope: {verifyResult.profile.scopes.join(' · ')}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="font-semibold flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                        Verifikasi belum berhasil
                      </p>
                      <p className="text-slate-700 leading-relaxed">{verifyResult.message}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
