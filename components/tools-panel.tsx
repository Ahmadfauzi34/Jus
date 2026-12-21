'use client';

import { useMemo, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import {
  MCP_TOOLS,
  TOOL_CATEGORIES,
  type McpToolDefinition,
  type ToolCategory,
} from '@/lib/mcp-tools';

interface ToolsPanelProps {
  onSelectToolForPlayground: (tool: McpToolDefinition) => void;
}

export function ToolsPanel({ onSelectToolForPlayground }: ToolsPanelProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'semua' | ToolCategory>('semua');
  const [selectedName, setSelectedName] = useState<string>(MCP_TOOLS[0].name);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MCP_TOOLS.filter((tool) => {
      if (category !== 'semua' && tool.category !== category) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.title.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  const activeTool = useMemo(() => {
    return (
      filteredTools.find((t) => t.name === selectedName) ??
      filteredTools[0] ??
      null
    );
  }, [filteredTools, selectedName]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Katalog Tool MCP
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Daftar {MCP_TOOLS.length} tool GitHub yang diekspos melalui method{' '}
            <code className="font-mono text-xs text-slate-900">tools/list</code>.
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Cari tool MCP"
            placeholder="Cari nama atau fungsi tool..."
            className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
          />
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Filter kategori tool"
        className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit"
      >
        {TOOL_CATEGORIES.map((cat) => {
          const isActive = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setCategory(cat.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {filteredTools.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">
            Tidak ada tool yang cocok dengan pencarian &ldquo;{query}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory('semua');
            }}
            className="inline-flex items-center px-4 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            Reset Filter
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 overflow-hidden">
            {filteredTools.map((tool) => {
              const isSelected = activeTool?.name === tool.name;
              return (
                <button
                  key={tool.name}
                  type="button"
                  onClick={() => setSelectedName(tool.name)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-900 ${
                    isSelected ? 'bg-slate-100/80' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {tool.title}
                    </span>
                    <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                      {tool.access}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs font-mono text-slate-600 truncate">
                    {tool.name}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                    {tool.description}
                  </p>
                </button>
              );
            })}
          </div>

          {activeTool && (
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    {activeTool.categoryLabel} · Akses {activeTool.access}
                  </p>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {activeTool.title}
                  </h2>
                  <code className="block text-xs font-mono text-slate-600">
                    {activeTool.name}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectToolForPlayground(activeTool)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Uji di Playground</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="p-5 space-y-5">
                <p className="text-sm text-slate-600 leading-relaxed">
                  {activeTool.description}
                </p>

                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2.5">
                    Parameter Input
                  </h3>
                  {Object.keys(activeTool.inputSchema.properties).length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 border-y border-slate-200">
                      Tool ini tidak membutuhkan parameter input.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-md">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200">
                            <th className="py-2 px-3 text-xs font-medium text-slate-600">
                              Nama
                            </th>
                            <th className="py-2 px-3 text-xs font-medium text-slate-600">
                              Tipe
                            </th>
                            <th className="py-2 px-3 text-xs font-medium text-slate-600">
                              Keterangan
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {Object.entries(activeTool.inputSchema.properties).map(
                            ([paramName, meta]) => {
                              const required =
                                activeTool.inputSchema.required?.includes(paramName);
                              return (
                                <tr key={paramName}>
                                  <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                    <code className="text-xs font-mono font-medium text-slate-900">
                                      {paramName}
                                    </code>
                                    {required && (
                                      <span className="ml-1.5 text-xs text-amber-700 font-medium">
                                        wajib
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 align-top text-xs font-mono text-slate-500 whitespace-nowrap">
                                    {meta.type}
                                  </td>
                                  <td className="py-2.5 px-3 align-top text-xs text-slate-600 leading-relaxed">
                                    {meta.description}
                                    {meta.enum && (
                                      <span className="block mt-1 font-mono text-[11px] text-slate-500">
                                        Opsi: {meta.enum.join(' | ')}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            }
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2">
                    Contoh Argumen JSON
                  </h3>
                  <pre className="rounded-md bg-slate-950 p-3.5 text-xs font-mono text-slate-100 overflow-x-auto">
                    {JSON.stringify(activeTool.sampleArgs, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
