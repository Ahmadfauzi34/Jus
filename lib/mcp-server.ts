import crypto from 'node:crypto';
import {
  MCP_SERVER_INFO,
  MCP_TOOLS_BY_NAME,
  toProtocolToolList,
} from './mcp-tools';
import {
  executeGitHubTool,
  getConfiguredGitHubToken,
  GitHubToolError,
  parseAllowedRepos,
} from './github';
import {
  getCanonicalAppUrl,
  getOAuthConfigStatus,
  verifyAccessToken,
} from './oauth-mcp';

export type JsonRpcId = string | number | null;

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export type ToolExecutor = (
  toolName: string,
  args: Record<string, unknown>
) => Promise<unknown>;

export interface ServerEnvSummary {
  status: 'siap' | 'perlu_konfigurasi';
  githubTokenConfigured: boolean;
  mcpApiKeyConfigured: boolean;
  githubClientIdConfigured: boolean;
  githubClientSecretConfigured: boolean;
  oauthSigningSecretConfigured: boolean;
  oauthReady: boolean;
  allowedReposCount: number;
  allowedRepos: string[];
  serverName: string;
  serverVersion: string;
  protocolVersion: string;
  toolCount: number;
}

export function getServerEnvSummary(
  env: Record<string, string | undefined> = process.env
): ServerEnvSummary {
  const githubTokenConfigured = Boolean((env.GITHUB_TOKEN ?? '').trim());
  const mcpApiKeyConfigured = Boolean((env.MCP_API_KEY ?? '').trim());
  const allowedRepos = parseAllowedRepos(env.GITHUB_ALLOWED_REPOS);
  const oauth = getOAuthConfigStatus(env);

  return {
    status: githubTokenConfigured || oauth.oauthReady ? 'siap' : 'perlu_konfigurasi',
    githubTokenConfigured,
    mcpApiKeyConfigured,
    githubClientIdConfigured: oauth.githubClientIdConfigured,
    githubClientSecretConfigured: oauth.githubClientSecretConfigured,
    oauthSigningSecretConfigured: oauth.signingSecretConfigured,
    oauthReady: oauth.oauthReady,
    allowedReposCount: allowedRepos.length,
    allowedRepos,
    serverName: MCP_SERVER_INFO.name,
    serverVersion: MCP_SERVER_INFO.version,
    protocolVersion: MCP_SERVER_INFO.protocolVersion,
    toolCount: MCP_TOOLS_BY_NAME.size,
  };
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyMcpBearerAuth(
  headers: Headers,
  expectedApiKey?: string
): { authorized: boolean; required: boolean; reason?: string } {
  const secret = (expectedApiKey ?? process.env.MCP_API_KEY ?? '').trim();
  if (!secret) {
    return { authorized: true, required: false };
  }

  const authHeader = headers.get('authorization') ?? '';
  const apiKeyHeader = headers.get('x-api-key') ?? '';

  let candidate = '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    candidate = authHeader.slice(7).trim();
  } else if (apiKeyHeader.trim()) {
    candidate = apiKeyHeader.trim();
  }

  if (!candidate) {
    return {
      authorized: false,
      required: true,
      reason: 'Header Authorization: Bearer <MCP_API_KEY> wajib disertakan.',
    };
  }

  if (!safeEqualString(candidate, secret)) {
    return {
      authorized: false,
      required: true,
      reason: 'MCP_API_KEY tidak cocok.',
    };
  }

  return { authorized: true, required: true };
}

export interface McpAuthResult {
  authorized: boolean;
  authMode: 'oauth' | 'api_key' | 'open';
  githubTokenOverride?: string;
  userLogin?: string;
  scope?: string;
  reason?: string;
}

export function buildWwwAuthenticateHeader(baseUrl?: string): string {
  const base = (baseUrl ?? getCanonicalAppUrl()).replace(/\/+$/, '');
  return `Bearer realm="github-mcp-vercel", resource_metadata="${base}/.well-known/oauth-protected-resource"`;
}

export function verifyMcpRequestAuth(
  headers: Headers,
  options?: {
    expectedApiKey?: string;
    oauthSigningSecret?: string;
    oauthEnabled?: boolean;
  }
): McpAuthResult {
  const authHeader = headers.get('authorization') ?? '';
  const apiKeyHeader = headers.get('x-api-key') ?? '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const candidate = bearer || apiKeyHeader.trim();

  // 1. Check OAuth 2.1 encrypted access token (at.*)
  if (candidate.startsWith('at.')) {
    const tokenPayload = verifyAccessToken(candidate, options?.oauthSigningSecret);
    if (!tokenPayload) {
      return {
        authorized: false,
        authMode: 'oauth',
        reason: 'Access token OAuth tidak valid atau sudah kedaluwarsa.',
      };
    }
    return {
      authorized: true,
      authMode: 'oauth',
      githubTokenOverride: tokenPayload.github_token,
      userLogin: tokenPayload.sub,
      scope: tokenPayload.scope,
    };
  }

  // 2. Check static MCP_API_KEY (backward compatibility for Cursor / CLI)
  const secret = (options?.expectedApiKey ?? process.env.MCP_API_KEY ?? '').trim();
  if (secret) {
    if (!candidate) {
      return {
        authorized: false,
        authMode: 'api_key',
        reason: 'Autentikasi diperlukan (OAuth 2.1 Bearer token atau MCP_API_KEY).',
      };
    }
    if (!safeEqualString(candidate, secret)) {
      return {
        authorized: false,
        authMode: 'api_key',
        reason: 'Token Bearer tidak valid.',
      };
    }
    return { authorized: true, authMode: 'api_key' };
  }

  // 3. If OAuth is configured without static MCP_API_KEY, require OAuth token
  const oauthReady =
    options?.oauthEnabled ?? getOAuthConfigStatus().oauthReady;
  if (oauthReady) {
    return {
      authorized: false,
      authMode: 'oauth',
      reason: 'Autentikasi OAuth 2.1 diperlukan.',
    };
  }

  return { authorized: true, authMode: 'open' };
}

export function getCorsHeaders(requestOrigin: string | null): Record<string, string> {
  const allowedRaw = (process.env.ALLOWED_ORIGINS ?? '').trim();
  const base: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key, Mcp-Session-Id',
    'Vary': 'Origin',
  };

  if (!requestOrigin || !allowedRaw) {
    return base;
  }

  const allowlist = allowedRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (allowlist.includes(requestOrigin)) {
    base['Access-Control-Allow-Origin'] = requestOrigin;
  }
  return base;
}

function makeError(
  id: JsonRpcId,
  code: number,
  message: string,
  data?: unknown
): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: {
      code,
      message,
      ...(data !== undefined ? { data } : {}),
    },
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function handleMcpMessage(
  raw: unknown,
  executor: ToolExecutor = executeGitHubTool
): Promise<JsonRpcResponse | null> {
  if (!isPlainObject(raw)) {
    return makeError(null, -32600, 'Invalid Request: payload harus berupa objek JSON-RPC 2.0.');
  }

  const id: JsonRpcId =
    typeof raw.id === 'string' || typeof raw.id === 'number' ? raw.id : null;
  const hasId = 'id' in raw && raw.id !== undefined;

  if (raw.jsonrpc !== '2.0' || typeof raw.method !== 'string' || !raw.method.trim()) {
    return makeError(id, -32600, 'Invalid Request: properti jsonrpc "2.0" dan method wajib ada.');
  }

  const method = raw.method.trim();
  const params = isPlainObject(raw.params) ? raw.params : {};

  if (method.startsWith('notifications/')) {
    return hasId ? { jsonrpc: '2.0', id, result: {} } : null;
  }

  switch (method) {
    case 'initialize': {
      const clientProtocol =
        typeof params.protocolVersion === 'string' && params.protocolVersion.trim()
          ? params.protocolVersion.trim()
          : MCP_SERVER_INFO.protocolVersion;

      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion:
            clientProtocol === '2024-11-05' || clientProtocol === '2025-03-26'
              ? clientProtocol
              : MCP_SERVER_INFO.protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: MCP_SERVER_INFO.name,
            version: MCP_SERVER_INFO.version,
          },
          instructions:
            'Server MCP GitHub berbasis Next.js di Vercel. Token GitHub dibaca dari environment variable GITHUB_TOKEN di sisi server.',
        },
      };
    }

    case 'ping': {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          ok: true,
          githubTokenConfigured: Boolean(getConfiguredGitHubToken()),
        },
      };
    }

    case 'tools/list': {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: toProtocolToolList(),
        },
      };
    }

    case 'tools/call': {
      const toolName = typeof params.name === 'string' ? params.name.trim() : '';
      if (!toolName || !MCP_TOOLS_BY_NAME.has(toolName)) {
        return makeError(id, -32602, `Tool "${toolName || '(kosong)'}" tidak ditemukan.`);
      }

      const rawArgs = params.arguments;
      if (rawArgs !== undefined && !isPlainObject(rawArgs)) {
        return makeError(id, -32602, 'Parameter "arguments" harus berupa objek JSON.');
      }
      const toolArgs = rawArgs ?? {};
      const definition = MCP_TOOLS_BY_NAME.get(toolName)!;
      const requiredFields = definition.inputSchema.required ?? [];
      for (const field of requiredFields) {
        if (
          toolArgs[field] === undefined ||
          toolArgs[field] === null ||
          (typeof toolArgs[field] === 'string' && !toolArgs[field].trim())
        ) {
          return makeError(
            id,
            -32602,
            `Parameter wajib "${field}" belum diisi untuk tool "${toolName}".`
          );
        }
      }

      try {
        const output = await executor(toolName, toolArgs);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(output, null, 2),
              },
            ],
            isError: false,
          },
        };
      } catch (error) {
        const message =
          error instanceof GitHubToolError
            ? error.message
            : error instanceof Error
              ? error.message
              : 'Terjadi kesalahan saat mengeksekusi tool GitHub.';
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    error: message,
                    code: error instanceof GitHubToolError ? error.code : 'TOOL_ERROR',
                  },
                  null,
                  2
                ),
              },
            ],
            isError: true,
          },
        };
      }
    }

    default:
      return makeError(id, -32601, `Method "${method}" tidak didukung oleh server MCP ini.`);
  }
}

export async function handleMcpPayload(
  payload: unknown,
  executor: ToolExecutor = executeGitHubTool
): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return makeError(null, -32600, 'Batch JSON-RPC tidak boleh kosong.');
    }
    if (payload.length > 20) {
      return makeError(null, -32600, 'Maksimal 20 pesan JSON-RPC per batch.');
    }
    const responses: JsonRpcResponse[] = [];
    for (const item of payload) {
      const res = await handleMcpMessage(item, executor);
      if (res !== null) responses.push(res);
    }
    return responses.length > 0 ? responses : null;
  }

  return await handleMcpMessage(payload, executor);
}
