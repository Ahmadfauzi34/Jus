import { NextRequest, NextResponse } from 'next/server';
import {
  consumeAuthorizationCode,
  issueTokenPair,
  safeEqual,
  validateOptionalStaticClientSecret,
  verifyPkceS256,
  verifyRefreshToken,
} from '@/lib/oauth-mcp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function parseTokenRequestBody(
  req: NextRequest
): Promise<Record<string, string>> {
  const contentType = (req.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    const json = (await req.json()) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(json)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  }

  const text = await req.text();
  const params = new URLSearchParams(text);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

function extractClientAuth(
  req: NextRequest,
  params: Record<string, string>
): { clientId: string; clientSecret?: string } {
  const auth = req.headers.get('authorization') ?? '';
  if (auth.toLowerCase().startsWith('basic ')) {
    try {
      const decoded = Buffer.from(auth.slice(6).trim(), 'base64').toString('utf8');
      const idx = decoded.indexOf(':');
      if (idx > -1) {
        return {
          clientId: decodeURIComponent(decoded.slice(0, idx)),
          clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
        };
      }
    } catch {
      // Fallback to body params
    }
  }
  return {
    clientId: (params['client_id'] ?? '').trim(),
    clientSecret: params['client_secret'],
  };
}

function oauthError(error: string, description: string, status = 400) {
  return NextResponse.json(
    { error, error_description: description },
    { status, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  let params: Record<string, string>;
  try {
    params = await parseTokenRequestBody(req);
  } catch {
    return oauthError('invalid_request', 'Format body token request tidak valid.');
  }

  const grantType = params['grant_type'] ?? '';
  const { clientId, clientSecret } = extractClientAuth(req, params);

  if (clientId && !clientId.startsWith('dcr.')) {
    const staticId = (process.env['OAUTH_CLIENT_ID'] ?? '').trim();
    if (!staticId || !safeEqual(clientId, staticId)) {
      return oauthError('invalid_client', 'client_id tidak dikenal.', 401);
    }
    if (!validateOptionalStaticClientSecret(clientSecret)) {
      return oauthError('invalid_client', 'client_secret tidak cocok.', 401);
    }
  }

  if (grantType === 'authorization_code') {
    const code = (params['code'] ?? '').trim();
    const redirectUri = (params['redirect_uri'] ?? '').trim();
    const codeVerifier = (params['code_verifier'] ?? '').trim();

    if (!code || !codeVerifier) {
      return oauthError(
        'invalid_request',
        'Parameter code dan code_verifier (PKCE) wajib disertakan.'
      );
    }

    const payload = consumeAuthorizationCode(code);
    if (!payload) {
      return oauthError(
        'invalid_grant',
        'Authorization code tidak valid, sudah digunakan, atau kedaluwarsa.'
      );
    }

    if (clientId && !safeEqual(clientId, payload.client_id)) {
      return oauthError('invalid_grant', 'client_id tidak cocok dengan authorization code.');
    }

    if (redirectUri && !safeEqual(redirectUri, payload.redirect_uri)) {
      return oauthError('invalid_grant', 'redirect_uri tidak cocok dengan authorization code.');
    }

    if (!verifyPkceS256(codeVerifier, payload.code_challenge)) {
      return oauthError('invalid_grant', 'Verifikasi PKCE code_verifier gagal.');
    }

    const tokenPair = issueTokenPair({
      login: payload.login,
      clientId: payload.client_id,
      scope: payload.scope,
      githubToken: payload.github_token,
    });

    return NextResponse.json(tokenPair, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
      },
    });
  }

  if (grantType === 'refresh_token') {
    const refreshToken = (params['refresh_token'] ?? '').trim();
    if (!refreshToken) {
      return oauthError('invalid_request', 'Parameter refresh_token wajib disertakan.');
    }

    const payload = verifyRefreshToken(refreshToken);
    if (!payload) {
      return oauthError('invalid_grant', 'refresh_token tidak valid atau sudah kedaluwarsa.');
    }

    if (clientId && !safeEqual(clientId, payload.client_id)) {
      return oauthError('invalid_grant', 'client_id tidak cocok dengan refresh_token.');
    }

    const tokenPair = issueTokenPair({
      login: payload.sub,
      clientId: payload.client_id,
      scope: payload.scope,
      githubToken: payload.github_token,
    });

    return NextResponse.json(tokenPair, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
      },
    });
  }

  return oauthError(
    'unsupported_grant_type',
    'Grant type hanya mendukung authorization_code dan refresh_token.'
  );
}
