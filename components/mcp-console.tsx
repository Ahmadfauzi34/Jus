'use client';

import { useState, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CloudUpload,
  LayoutDashboard,
  Menu,
  TerminalSquare,
  Wrench,
  X,
} from 'lucide-react';
import type { ServerEnvSummary } from '@/lib/mcp-server';
import { MCP_TOOLS, type McpToolDefinition } from '@/lib/mcp-tools';
import { OverviewPanel } from './overview-panel';
import { ToolsPanel } from './tools-panel';
import { PlaygroundPanel } from './playground-panel';
import { DeployPanel } from './deploy-panel';

type ActiveView = 'ringkasan' | 'tools' | 'playground' | 'deploy';

interface McpConsoleProps {
  initialEnvSummary: ServerEnvSummary;
  initialBaseUrl: string;
}

const emptySubscribe = () => () => {};
const getClientOrigin = () =>
  typeof window !== 'undefined' ? window.location.origin : '';

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'ringkasan', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'tools', label: 'Katalog Tool', icon: Wrench },
  { id: 'playground', label: 'Playground MCP', icon: TerminalSquare },
  { id: 'deploy', label: 'Deploy Vercel', icon: CloudUpload },
];

export function McpConsole({
  initialEnvSummary,
  initialBaseUrl,
}: McpConsoleProps) {
  const [activeView, setActiveView] = useState<ActiveView>('ringkasan');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [envSummary, setEnvSummary] = useState<ServerEnvSummary>(initialEnvSummary);
  const [mcpApiKeyInput, setMcpApiKeyInput] = useState('');

  // Shared playground state so "Uji di Playground" jumps smoothly with prefilled args
  const [pgMethod, setPgMethod] = useState<
    'initialize' | 'ping' | 'tools/list' | 'tools/call'
  >('tools/list');
  const [pgToolName, setPgToolName] = useState<string>(MCP_TOOLS[0].name);
  const [pgArgsText, setPgArgsText] = useState<string>(
    JSON.stringify(MCP_TOOLS[0].sampleArgs, null, 2)
  );

  const clientOrigin = useSyncExternalStore(
    emptySubscribe,
    getClientOrigin,
    () => initialBaseUrl
  );
  const baseUrl = clientOrigin || initialBaseUrl;

  const endpointUrl = `${(baseUrl || 'https://nama-projek.vercel.app').replace(/\/+$/, '')}/api/mcp`;

  async function handleRefreshStatus() {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as ServerEnvSummary;
        setEnvSummary(data);
      }
    } catch {
      // Keep current summary if transient refresh fails.
    }
  }

  function handleSelectToolForPlayground(tool: McpToolDefinition) {
    setPgMethod('tools/call');
    setPgToolName(tool.name);
    setPgArgsText(JSON.stringify(tool.sampleArgs, null, 2));
    setActiveView('playground');
    setMobileMenuOpen(false);
  }

  function handleNavigate(view: ActiveView) {
    setActiveView(view);
    setMobileMenuOpen(false);
  }

  const activeLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Ringkasan';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 border-r border-slate-200 bg-white sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => handleNavigate('ringkasan')}
            className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            GitHub MCP Vercel
          </button>
        </div>

        <nav aria-label="Navigasi utama" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <p className="font-medium text-slate-700">Server MCP</p>
          <p className="font-mono text-[11px]">{envSummary.serverName}</p>
          <p className="tabular-nums">
            {envSummary.toolCount} tool · {envSummary.protocolVersion}
          </p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 bg-slate-950/40"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: -240 }}
              animate={{ x: 0 }}
              exit={{ x: -240 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 h-full flex flex-col z-50"
            >
              <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
                <span className="text-base font-semibold tracking-tight text-slate-900">
                  GitHub MCP Vercel
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu navigasi"
                  className="p-2 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <nav aria-label="Navigasi mobile" className="flex-1 p-3 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 sticky top-0 z-30 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap shrink-0">
                Konsol
              </span>
              <span className="text-slate-300 hidden sm:inline shrink-0" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {activeLabel}
              </span>
            </div>
          </div>

          {activeView === 'deploy' ? (
            <button
              type="button"
              onClick={() => handleNavigate('playground')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <TerminalSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Buka Playground</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNavigate('deploy')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Deploy Vercel</span>
            </button>
          )}
        </header>

        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeView === 'ringkasan' && (
                <OverviewPanel
                  envSummary={envSummary}
                  endpointUrl={endpointUrl}
                  mcpApiKeyInput={mcpApiKeyInput}
                  onMcpApiKeyChange={setMcpApiKeyInput}
                  onRefreshStatus={handleRefreshStatus}
                  onNavigate={(tab) => handleNavigate(tab)}
                />
              )}

              {activeView === 'tools' && (
                <ToolsPanel
                  onSelectToolForPlayground={handleSelectToolForPlayground}
                />
              )}

              {activeView === 'playground' && (
                <PlaygroundPanel
                  endpointUrl={endpointUrl}
                  mcpApiKeyConfigured={envSummary.mcpApiKeyConfigured}
                  mcpApiKeyInput={mcpApiKeyInput}
                  onMcpApiKeyChange={setMcpApiKeyInput}
                  method={pgMethod}
                  onMethodChange={setPgMethod}
                  selectedToolName={pgToolName}
                  onSelectedToolChange={setPgToolName}
                  argsText={pgArgsText}
                  onArgsTextChange={setPgArgsText}
                />
              )}

              {activeView === 'deploy' && (
                <DeployPanel defaultBaseUrl={baseUrl} />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4">
          <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
            <span>GitHub MCP Vercel · Endpoint JSON-RPC di /api/mcp</span>
            <span>Token dikelola lewat Environment Variables server</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
