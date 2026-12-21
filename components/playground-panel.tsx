'use client';

import { useMemo, useState } from 'react';
import { Play, AlertCircle, CheckCircle2 } from 'lucide-react';
import { MCP_TOOLS } from '@/lib/mcp-tools';
import { buildCurlSnippet } from '@/lib/config-snippets';
import { CopyButton } from './copy-button';

type PlaygroundMethod = 'initialize' | 'ping' | 'tools/list' | 'tools/call';

interface ExecutionResult {
  httpStatus: number;
  durationMs: number;
  body: unknown;
  isError: boolean;
}

interface PlaygroundPanelProps {
  endpointUrl: string;
  mcpApiKeyConfigured: boolean;
  mcpApiKeyInput: string;
  onMcpApiKeyChange: (val: string) => void;
  method: PlaygroundMethod;
  onMethodChange: (method: PlaygroundMethod) => void;
  selectedToolName: string;
  onSelectedToolChange: (name: string) => void;
  argsText: string;
  onArgsTextChange: (val: string) => void;
}

const METHOD_OPTIONS: Array<{ id: PlaygroundMethod; label: string }> = [
  { id: 'initialize', label: 'initialize' },
  { id: 'tools/list', label: 'tools/list' },
  { id: 'tools/call', label: 'tools/call' },
  { id: 'ping', label: 'ping' },
];

export function PlaygroundPanel({
  endpointUrl,
  mcpApiKeyConfigured,
  mcpApiKeyInput,
  onMcpApiKeyChange,
  method,
  onMethodChange,
  selectedToolName,
  onSelectedToolChange,
  argsText,
  onArgsTextChange,
}: PlaygroundPanelProps) {
  const [sending, setSending] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [result, setResult] = useState<ExecutionResult | null>(null);

  const requestPayload = useMemo(() => {
    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: {
            name: 'github-mcp-console',
            version: '1.0.0',
          },
        },
      };
    }
    if (method === 'ping') {
      return { jsonrpc: '2.0', id: 1, method: 'ping' };
    }
    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    }
    let parsedArgs: Record<string, unknown> = {};
    try {
      const candidate = JSON.parse(argsText || '{}');
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsedArgs = candidate as Record<string, unknown>;
      }
    } catch {
      parsedArgs = {};
    }
    return {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: selectedToolName,
        arguments: parsedArgs,
      },
    };
  }, [method, selectedToolName, argsText]);

  const curlSnippet = useMemo(
    () =>
      buildCurlSnippet(
        endpointUrl,
        requestPayload,
        mcpApiKeyConfigured || Boolean(mcpApiKeyInput.trim())
      ),
    [endpointUrl, requestPayload, mcpApiKeyConfigured, mcpApiKeyInput]
  );

  function handleToolChange(nextToolName: string) {
    onSelectedToolChange(nextToolName);
    const tool = MCP_TOOLS.find((t) => t.name === nextToolName);
    if (tool) {
      onArgsTextChange(JSON.stringify(tool.sampleArgs, null, 2));
    }
    setValidationError(null);
  }

  async function handleRunRequest() {
    setValidationError(null);

    let payloadToSend: Record<string, unknown> = requestPayload;
    if (method === 'tools/call') {
      try {
        const parsed = JSON.parse(argsText.trim() || '{}');
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setValidationError('Argumen harus berupa objek JSON (contoh: {"owner": "vercel"}).');
          return;
        }
        payloadToSend = {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: selectedToolName,
            arguments: parsed,
          },
        };
      } catch {
        setValidationError('Format JSON tidak valid. Periksa tanda kutip dan koma.');
        return;
      }
    }

    setSending(true);
    const start = performance.now();
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (mcpApiKeyInput.trim()) {
        headers['Authorization'] = `Bearer ${mcpApiKeyInput.trim()}`;
      }

      const res = await fetch('/api/mcp', {
        method: 'POST',
        headers,
        body: JSON.stringify(payloadToSend),
      });
      const durationMs = Math.round(performance.now() - start);
      const body = await res.json();
      const toolError =
        typeof body === 'object' &&
        body !== null &&
        ('error' in body ||
          (body.result &&
            typeof body.result === 'object' &&
            body.result.isError === true));

      setResult({
        httpStatus: res.status,
        durationMs,
        body,
        isError: !res.ok || Boolean(toolError),
      });
    } catch {
      setResult({
        httpStatus: 0,
        durationMs: Math.round(performance.now() - start),
        body: { error: 'Gagal menghubungi endpoint /api/mcp.' },
        isError: true,
      });
    } finally {
      setSending(false);
    }
  }

  const formattedResponse = result ? JSON.stringify(result.body, null, 2) : '';

  return (
    <div className="space-y-6">
      <div className="pb-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Playground MCP
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Kirim request JSON-RPC 2.0 langsung ke{' '}
            <code className="font-mono text-xs text-slate-900">POST /api/mcp</code> untuk menguji
            respons server.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunRequest}
          disabled={sending}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-4 h-4" aria-hidden="true" />
          <span>{sending ? 'Mengirim...' : 'Kirim Request'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-900">
              Method JSON-RPC
            </span>
            <div
              role="tablist"
              aria-label="Pilih method MCP"
              className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {METHOD_OPTIONS.map((opt) => {
                const active = method === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      onMethodChange(opt.id);
                      setValidationError(null);
                    }}
                    className={`px-2 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {method === 'tools/call' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="playground-tool-select"
                  className="block text-xs font-semibold text-slate-900"
                >
                  Pilih Tool GitHub
                </label>
                <select
                  id="playground-tool-select"
                  value={selectedToolName}
                  onChange={(e) => handleToolChange(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                >
                  {MCP_TOOLS.map((tool) => (
                    <option key={tool.name} value={tool.name}>
                      {tool.name} — {tool.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="playground-args"
                  className="block text-xs font-semibold text-slate-900"
                >
                  Argumen JSON
                </label>
                <textarea
                  id="playground-args"
                  rows={8}
                  value={argsText}
                  onChange={(e) => {
                    onArgsTextChange(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  spellCheck={false}
                  className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-mono text-slate-900 focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
                {validationError && (
                  <p role="alert" className="text-xs text-red-700 font-medium">
                    {validationError}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            <label
              htmlFor="playground-api-key"
              className="block text-xs font-semibold text-slate-900"
            >
              Bearer Token (Opsional — MCP_API_KEY)
            </label>
            <input
              id="playground-api-key"
              type="password"
              value={mcpApiKeyInput}
              onChange={(e) => onMcpApiKeyChange(e.target.value)}
              placeholder={
                mcpApiKeyConfigured
                  ? 'Wajib diisi karena MCP_API_KEY aktif di server'
                  : 'Kosongkan jika MCP_API_KEY belum dipasang'
              }
              autoComplete="off"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
            />
            <p className="text-[11px] text-slate-500">
              Nilai ini hanya tersimpan sementara di memori tab browser dan tidak pernah disimpan ke disk.
            </p>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">Perintah cURL</span>
              <CopyButton value={curlSnippet} label="Salin cURL" ariaLabel="Salin perintah cURL" />
            </div>
            <pre className="rounded-md bg-slate-950 p-3 text-[11px] font-mono text-slate-100 whitespace-pre-wrap break-all leading-relaxed">
              {curlSnippet}
            </pre>
          </div>
        </section>

        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-slate-900">Respons Server</span>
              {result && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span
                    className={`inline-flex items-center gap-1 font-medium font-mono tabular-nums ${
                      result.isError ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {result.isError ? (
                      <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    HTTP {result.httpStatus || 'ERR'}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-600">
                    {result.durationMs} ms
                  </span>
                </>
              )}
            </div>
            {result && (
              <CopyButton
                value={formattedResponse}
                label="Salin JSON"
                ariaLabel="Salin respons JSON"
              />
            )}
          </div>

          <div className="p-5">
            {result ? (
              <pre
                data-testid="playground-response"
                className="rounded-md bg-slate-950 p-4 text-xs font-mono text-slate-100 whitespace-pre-wrap break-words overflow-y-auto max-h-[540px] leading-relaxed"
              >
                {formattedResponse}
              </pre>
            ) : (
              <div className="py-16 text-center space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  Belum ada request dikirim
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                  Pilih method atau tool di sebelah kiri lalu tekan{' '}
                  <strong className="font-medium text-slate-700">Kirim Request</strong> untuk
                  melihat output JSON-RPC asli dari server.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
