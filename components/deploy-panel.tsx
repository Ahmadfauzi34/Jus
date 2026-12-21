'use client';

import { useMemo, useState } from 'react';
import {
  buildClaudeDesktopConfig,
  buildCursorConfig,
  buildVercelCliCommands,
  buildVsCodeConfig,
  normalizeMcpEndpoint,
} from '@/lib/config-snippets';
import { CopyButton } from './copy-button';

type ClientTab = 'cursor' | 'vscode' | 'claude' | 'cli';

interface DeployPanelProps {
  defaultBaseUrl: string;
}

const CLIENT_TABS: Array<{ id: ClientTab; label: string; hint: string }> = [
  {
    id: 'cursor',
    label: 'Cursor',
    hint: 'Simpan di ~/.cursor/mcp.json atau .cursor/mcp.json pada projek Anda.',
  },
  {
    id: 'vscode',
    label: 'VS Code',
    hint: 'Simpan di .vscode/mcp.json. Input password menjaga kunci tetap aman.',
  },
  {
    id: 'claude',
    label: 'Claude Desktop',
    hint: 'Simpan di claude_desktop_config.json menggunakan jembatan mcp-remote.',
  },
  {
    id: 'cli',
    label: 'Vercel CLI',
    hint: 'Jalankan di terminal lokal untuk mendaftarkan secret dan deploy ke produksi.',
  },
];

export function DeployPanel({ defaultBaseUrl }: DeployPanelProps) {
  const [customDomain, setCustomDomain] = useState(
    defaultBaseUrl || 'https://nama-projek.vercel.app'
  );
  const [includeAuth, setIncludeAuth] = useState(true);
  const [activeClient, setActiveClient] = useState<ClientTab>('cursor');

  const endpoint = useMemo(
    () => normalizeMcpEndpoint(customDomain),
    [customDomain]
  );

  const activeSnippet = useMemo(() => {
    switch (activeClient) {
      case 'cursor':
        return buildCursorConfig(endpoint, includeAuth);
      case 'vscode':
        return buildVsCodeConfig(endpoint, includeAuth);
      case 'claude':
        return buildClaudeDesktopConfig(endpoint, includeAuth);
      case 'cli':
        return buildVercelCliCommands();
    }
  }, [activeClient, endpoint, includeAuth]);

  const activeTabMeta = CLIENT_TABS.find((t) => t.id === activeClient)!;

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Deploy ke Vercel &amp; Pasang Secret Token
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-2xl leading-relaxed">
          Simpan token GitHub di jalur Environment Variables (Secrets) Vercel agar tidak
          pernah masuk ke repositori Git maupun kode sisi klien.
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            01. Daftar Environment Variables di Vercel
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Buka Vercel Dashboard → Projek Anda → Settings → Environment Variables.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200">
                <th className="py-2.5 px-5 text-xs font-medium text-slate-600">Nama Key</th>
                <th className="py-2.5 px-4 text-xs font-medium text-slate-600">Status</th>
                <th className="py-2.5 px-5 text-xs font-medium text-slate-600">
                  Nilai &amp; Izin yang Disarankan
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              <tr>
                <td className="py-3.5 px-5 align-top whitespace-nowrap">
                  <code className="font-mono font-medium text-slate-900">GITHUB_TOKEN</code>
                </td>
                <td className="py-3.5 px-4 align-top text-slate-700 whitespace-nowrap">Wajib</td>
                <td className="py-3.5 px-5 text-slate-600 leading-relaxed">
                  Fine-grained Personal Access Token dari GitHub dengan izin minimal{' '}
                  <strong className="font-medium text-slate-900">Contents (Read)</strong>,{' '}
                  <strong className="font-medium text-slate-900">Metadata (Read)</strong>, dan{' '}
                  <strong className="font-medium text-slate-900">Issues (Read/Write)</strong> sesuai kebutuhan.
                  Aktifkan tipe <em>Sensitive / Encrypted</em> di Vercel.
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 align-top whitespace-nowrap">
                  <code className="font-mono font-medium text-slate-900">MCP_API_KEY</code>
                </td>
                <td className="py-3.5 px-4 align-top text-slate-700 whitespace-nowrap">
                  Disarankan
                </td>
                <td className="py-3.5 px-5 text-slate-600 leading-relaxed">
                  String acak panjang (minimal 32 karakter) untuk memproteksi{' '}
                  <code className="font-mono text-slate-900">/api/mcp</code> dan{' '}
                  <code className="font-mono text-slate-900">/api/verify-github</code> menggunakan
                  header <code className="font-mono text-slate-900 whitespace-nowrap">Authorization: Bearer ...</code>.
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 align-top whitespace-nowrap">
                  <code className="font-mono font-medium text-slate-900">
                    GITHUB_ALLOWED_REPOS
                  </code>
                </td>
                <td className="py-3.5 px-4 align-top text-slate-700 whitespace-nowrap">Opsional</td>
                <td className="py-3.5 px-5 text-slate-600 leading-relaxed">
                  Daftar repositori dipisah koma (contoh:{' '}
                  <code className="font-mono text-slate-900">username/repo-a,org/repo-b</code>) untuk
                  membatasi akses token hanya pada repositori tersebut.
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 align-top whitespace-nowrap">
                  <code className="font-mono font-medium text-slate-900">ALLOWED_ORIGINS</code>
                </td>
                <td className="py-3.5 px-4 align-top text-slate-700 whitespace-nowrap">Opsional</td>
                <td className="py-3.5 px-5 text-slate-600 leading-relaxed">
                  Daftar domain browser yang diizinkan mengakses CORS endpoint MCP, dipisah koma.
                  Biarkan kosong jika hanya digunakan oleh klien desktop/CLI.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              02. Generator Konfigurasi Klien MCP
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Masukkan domain Vercel produksi Anda untuk menghasilkan konfigurasi siap pakai.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeAuth}
              onChange={(e) => setIncludeAuth(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <span>Sertakan header Authorization Bearer</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-7 space-y-1.5">
            <label
              htmlFor="vercel-domain-input"
              className="block text-xs font-medium text-slate-700"
            >
              URL Domain Vercel Anda
            </label>
            <input
              id="vercel-domain-input"
              type="text"
              value={customDomain}
              onChange={(e) => setCustomDomain(e.target.value)}
              placeholder="https://nama-projek.vercel.app"
              className="w-full h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
            />
          </div>
          <div className="md:col-span-5 space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">
              Endpoint Final
            </span>
            <div className="h-10 flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 pl-3 pr-1.5">
              <code
                data-testid="resolved-mcp-endpoint"
                className="text-xs font-mono text-slate-900 truncate"
              >
                {endpoint}
              </code>
              <CopyButton value={endpoint} label="Salin" ariaLabel="Salin endpoint final" />
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Pilih klien MCP"
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {CLIENT_TABS.map((tab) => {
                const isActive = activeClient === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveClient(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <CopyButton
              value={activeSnippet}
              label="Salin Konfigurasi"
              ariaLabel={`Salin konfigurasi ${activeTabMeta.label}`}
            />
          </div>

          <p className="text-xs text-slate-600">{activeTabMeta.hint}</p>

          <pre
            data-testid="deploy-config-snippet"
            className="rounded-md bg-slate-950 p-4 text-xs font-mono text-slate-100 overflow-x-auto leading-relaxed"
          >
            {activeSnippet}
          </pre>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1.5">
          <h3 className="text-sm font-semibold text-slate-900">1. Token Hanya di Server</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Jangan gunakan awalan <code className="font-mono text-slate-900">NEXT_PUBLIC_</code>{' '}
            untuk token GitHub maupun API key MCP agar tidak pernah masuk ke bundle browser.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1.5">
          <h3 className="text-sm font-semibold text-slate-900">2. Rotasi &amp; Masa Berlaku</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Pilih masa berlaku token (30–90 hari) di GitHub. Saat mengganti token di Vercel,
            lakukan redeploy agar fungsi serverless membaca nilai terbaru.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-1.5">
          <h3 className="text-sm font-semibold text-slate-900">3. Proteksi Akses Endpoint</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Selalu pasang <code className="font-mono text-slate-900">MCP_API_KEY</code> pada
            deployment publik agar endpoint MCP Anda tidak dapat dipakai pihak luar.
          </p>
        </div>
      </section>
    </div>
  );
}
