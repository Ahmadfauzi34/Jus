import { NextRequest, NextResponse } from 'next/server';
import { executeGitHubTool } from '@/lib/github';
import {
  buildWwwAuthenticateHeader,
  getCorsHeaders,
  getServerEnvSummary,
  handleMcpPayload,
  verifyMcpRequestAuth,
} from '@/lib/mcp-server';
import { MCP_SERVER_INFO, MCP_TOOLS } from '@/lib/mcp-tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 100_000;

export async function OPTIONS(req: NextRequest) {
  const origin = req.headers.get('origin');
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(origin),
  });
}

export async function GET(req: NextRequest) {
  const origin = req.headers.get('origin');
  const summary = getServerEnvSummary();

  return NextResponse.json(
    {
      name: MCP_SERVER_INFO.name,
      version: MCP_SERVER_INFO.version,
      protocolVersion: MCP_SERVER_INFO.protocolVersion,
      transport: 'streamable-http',
      endpoint: '/api/mcp',
      oauthReady: summary.oauthReady,
      githubTokenConfigured: summary.githubTokenConfigured,
      authRequired: summary.mcpApiKeyConfigured || summary.oauthReady,
      toolCount: MCP_TOOLS.length,
      tools: MCP_TOOLS.map((tool) => tool.name),
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        ...getCorsHeaders(origin),
      },
    }
  );
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(origin);

  const auth = verifyMcpRequestAuth(req.headers);
  if (!auth.authorized) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32001,
          message: auth.reason ?? 'Unauthorized',
        },
      },
      {
        status: 401,
        headers: {
          'Cache-Control': 'no-store',
          'WWW-Authenticate': buildWwwAuthenticateHeader(),
          ...corsHeaders,
        },
      }
    );
  }

  let rawText = '';
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Gagal membaca body request.' },
      },
      { status: 400, headers: { 'Cache-Control': 'no-store', ...corsHeaders } }
    );
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32600,
          message: 'Ukuran payload melebihi batas maksimal 100 KB.',
        },
      },
      { status: 413, headers: { 'Cache-Control': 'no-store', ...corsHeaders } }
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: body bukan JSON yang valid.' },
      },
      { status: 400, headers: { 'Cache-Control': 'no-store', ...corsHeaders } }
    );
  }

  const executor = (toolName: string, args: Record<string, unknown>) =>
    executeGitHubTool(toolName, args, auth.githubTokenOverride);

  const response = await handleMcpPayload(payload, executor);
  if (response === null) {
    return new NextResponse(null, {
      status: 202,
      headers: { 'Cache-Control': 'no-store', ...corsHeaders },
    });
  }

  return NextResponse.json(response, {
    status: 200,
    headers: { 'Cache-Control': 'no-store', ...corsHeaders },
  });
}
