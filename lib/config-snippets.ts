export function normalizeMcpEndpoint(rawBaseUrl: string): string {
  const trimmed = rawBaseUrl.trim();
  if (!trimmed) return 'https://nama-projek.vercel.app/api/mcp';

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'https://nama-projek.vercel.app/api/mcp';
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const finalPath = cleanPath.endsWith('/api/mcp')
      ? cleanPath
      : `${cleanPath}/api/mcp`;
    return `${parsed.origin}${finalPath}`;
  } catch {
    return 'https://nama-projek.vercel.app/api/mcp';
  }
}

export function buildCursorConfig(endpoint: string, includeAuth: boolean): string {
  const server: Record<string, unknown> = {
    url: endpoint,
  };
  if (includeAuth) {
    server.headers = {
      Authorization: 'Bearer GANTI_DENGAN_MCP_API_KEY_ANDA',
    };
  }
  return JSON.stringify(
    {
      mcpServers: {
        'github-vercel': server,
      },
    },
    null,
    2
  );
}

export function buildVsCodeConfig(endpoint: string, includeAuth: boolean): string {
  const server: Record<string, unknown> = {
    type: 'http',
    url: endpoint,
  };
  if (includeAuth) {
    server.headers = {
      Authorization: 'Bearer ${input:mcp_api_key}',
    };
  }

  const config: Record<string, unknown> = {
    servers: {
      'github-vercel': server,
    },
  };

  if (includeAuth) {
    config.inputs = [
      {
        type: 'promptString',
        id: 'mcp_api_key',
        description: 'MCP_API_KEY dari Vercel Environment Variables',
        password: true,
      },
    ];
  }

  return JSON.stringify(config, null, 2);
}

export function buildClaudeDesktopConfig(endpoint: string, includeAuth: boolean): string {
  const args = ['-y', 'mcp-remote', endpoint];
  if (includeAuth) {
    args.push('--header', 'Authorization: Bearer ${MCP_API_KEY}');
  }

  const entry: Record<string, unknown> = {
    command: 'npx',
    args,
  };

  if (includeAuth) {
    entry.env = {
      MCP_API_KEY: 'GANTI_DENGAN_MCP_API_KEY_ANDA',
    };
  }

  return JSON.stringify(
    {
      mcpServers: {
        'github-vercel': entry,
      },
    },
    null,
    2
  );
}

export function buildCurlSnippet(
  endpoint: string,
  payload: unknown,
  includeAuth: boolean
): string {
  const lines = [`curl -X POST "${endpoint}"`, `  -H "Content-Type: application/json"`];
  if (includeAuth) {
    lines.push(`  -H "Authorization: Bearer $MCP_API_KEY"`);
  }
  lines.push(`  -d '${JSON.stringify(payload)}'`);
  return lines.join(' \\\n');
}

export function buildVercelCliCommands(): string {
  return [
    '# 1. Login & hubungkan projek ke Vercel',
    'npx vercel login',
    'npx vercel link',
    '',
    '# 2. Simpan kredensial OAuth 2.1 (untuk Gemini Web Custom MCP)',
    'npx vercel env add GITHUB_CLIENT_ID production',
    'npx vercel env add GITHUB_CLIENT_SECRET production',
    'npx vercel env add OAUTH_SIGNING_SECRET production',
    '',
    '# 3. Opsional: mode kunci statis untuk Cursor / CLI',
    'npx vercel env add GITHUB_TOKEN production',
    'npx vercel env add MCP_API_KEY production',
    '',
    '# 4. Deploy ke produksi',
    'npx vercel --prod',
  ].join('\n');
}
