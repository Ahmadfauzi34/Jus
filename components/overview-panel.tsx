'use client';

import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Lock,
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
      name: 'GITHUB_TOKEN',
      required: 'Wajib',
      configured: envSummary.githubTokenConfigured,
      purpose: 'Personal Access Token GitHub untuk memanggil GitHub REST API dari sisi server.',
    },
    {
      name: 'MCP_API_KEY',
      required: 'Disarankan',
      configured: envSummary.mcpApiKeyConfigured,
      purpose: 'Kunci Bearer untuk melindungi endpoint /api/mcp agar hanya klien tepercaya yang dapat mengakses.',
    },
    {
      name: 'GITHUB_ALLOWED_REPOS',
      required: 'Opsional',
      configured: envSummary.allowedReposCount > 0,
      purpose:
        envSummary.allowedReposCount > 0
          ? `Membatasi akses ke ${envSummary.allowedReposCount} repositori terdaftar.`
          : 'Kosongkan untuk mengizinkan semua repositori yang dapat diakses token.',
    },
  ];

  return (
    <div className="space-y-8">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-slate-200">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-medium text-slate-500">
            Streamable HTTP · JSON-RPC 2.0 · Vercel Serverless
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
            Server MCP GitHub siap dipasang di Vercel
          </h1>
          <p className="text-[15px] leading-relaxed text-slate-600">
            Hubungkan klien MCP seperti Cursor, Claude Desktop, dan VS Code ke GitHub API
            melalui endpoint aman tanpa pernah menaruh token di kode atau browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('playground')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Buka Playground</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('deploy')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Panduan Secret Vercel</span>
          </button>
        </div>
      </section>

      <section
        aria-label="Ringkasan server"
        className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Status Token GitHub</p>
          <div className="mt-2 h-7 flex items-center gap-2">
            {envSummary.githubTokenConfigured ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            )}
            <span className="text-base font-semibold text-slate-900">
              {envSummary.githubTokenConfigured ? 'Terpasang' : 'Belum Diisi'}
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

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Protokol MCP</p>
          <div className="mt-2 h-7 flex items-center">
            <p className="text-base font-semibold text-slate-900 font-mono tabular-nums">
              {envSummary.protocolVersion}
            </p>
          </div>
          <p className="mt-1 text-xs text-slate-500">POST /api/mcp</p>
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
                Hanya status keberadaan variabel yang ditampilkan; nilai token tidak pernah dikirim ke browser.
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
                  <th className="py-2.5 px-4 text-xs font-medium text-slate-600">Sifat</th>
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
                      {row.required}
                    </td>
                    <td className="py-3.5 px-5 align-top text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                          row.configured
                            ? 'text-emerald-700'
                            : row.required === 'Wajib'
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
                  Gunakan URL ini pada konfigurasi klien MCP Anda.
                </p>
              </div>
              <CopyButton value={endpointUrl} label="Salin URL" ariaLabel="Salin URL endpoint MCP" />
            </div>

            <div className="rounded-md bg-slate-950 px-3.5 py-2.5 overflow-x-auto">
              <code className="text-xs font-mono text-slate-100 whitespace-nowrap">
                {endpointUrl}
              </code>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Verifikasi Koneksi GitHub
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
                        {verifyResult.code === 'MISSING_GITHUB_TOKEN'
                          ? 'Token belum dipasang di server'
                          : 'Verifikasi belum berhasil'}
                      </p>
                      <p className="text-slate-700 leading-relaxed">{verifyResult.message}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Jalur Cepat ke Vercel</h3>
            <ol className="space-y-1.5 text-xs text-slate-600 leading-relaxed list-decimal list-inside">
              <li>Push projek ini ke repositori GitHub Anda.</li>
              <li>Import repositori di dashboard Vercel.</li>
              <li>
                Tambahkan <code className="font-mono text-slate-900">GITHUB_TOKEN</code> dan{' '}
                <code className="font-mono text-slate-900">MCP_API_KEY</code> di menu Environment Variables.
              </li>
              <li>Deploy, lalu salin URL <code className="font-mono text-slate-900">/api/mcp</code> ke klien AI Anda.</li>
            </ol>
            <button
              type="button"
              onClick={() => onNavigate('deploy')}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 underline underline-offset-4 hover:text-slate-700 cursor-pointer"
            >
              <span>Lihat panduan lengkap dan file konfigurasi</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
