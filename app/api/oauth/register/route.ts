import { NextRequest, NextResponse } from 'next/server';
import {
  isValidClientRedirectUri,
  issueDynamicClientId,
} from '@/lib/oauth-mcp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'invalid_client_metadata', error_description: 'Body harus berupa JSON valid.' },
      { status: 400 }
    );
  }

  const rawRedirectUris = body.redirect_uris;
  if (!Array.isArray(rawRedirectUris) || rawRedirectUris.length === 0) {
    return NextResponse.json(
      {
        error: 'invalid_redirect_uri',
        error_description: 'redirect_uris wajib berisi minimal 1 URL HTTPS.',
      },
      { status: 400 }
    );
  }

  const redirectUris = rawRedirectUris
    .filter((u): u is string => typeof u === 'string')
    .map((u) => u.trim())
    .slice(0, 10);

  if (
    redirectUris.length === 0 ||
    redirectUris.some((uri) => !isValidClientRedirectUri(uri))
  ) {
    return NextResponse.json(
      {
        error: 'invalid_redirect_uri',
        error_description:
          'Semua redirect_uris harus berupa URL https:// yang valid (atau http://localhost untuk pengembangan).',
      },
      { status: 400 }
    );
  }

  const clientName =
    typeof body.client_name === 'string' && body.client_name.trim()
      ? body.client_name.trim()
      : 'MCP Client';

  const clientId = issueDynamicClientId(clientName, redirectUris);
  const issuedAt = Math.floor(Date.now() / 1000);

  return NextResponse.json(
    {
      client_id: clientId,
      client_id_issued_at: issuedAt,
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    {
      status: 201,
      headers: {
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
}
