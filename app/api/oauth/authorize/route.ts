import { NextRequest, NextResponse } from 'next/server';
import {
  OAUTH_STATE_COOKIE,
  createMcpOAuthTx,
  getGitHubCallbackUrl,
  githubScopeForMcpScope,
  isAuthorizedMcpClient,
  normalizeScopes,
} from '@/lib/oauth-mcp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const responseType = sp.get('response_type') ?? '';
  const clientId = (sp.get('client_id') ?? '').trim();
  const redirectUri = (sp.get('redirect_uri') ?? '').trim();
  const clientState = sp.get('state') ?? '';
  const codeChallenge = (sp.get('code_challenge') ?? '').trim();
  const codeChallengeMethod = (sp.get('code_challenge_method') ?? '').trim();
  const scope = normalizeScopes(sp.get('scope'));

  const githubClientId = (process.env['GITHUB_CLIENT_ID'] ?? '').trim();
  const githubClientSecret = (process.env['GITHUB_CLIENT_SECRET'] ?? '').trim();
  if (!githubClientId || !githubClientSecret) {
    return NextResponse.json(
      {
        error: 'server_error',
        error_description:
          'GITHUB_CLIENT_ID dan GITHUB_CLIENT_SECRET belum dipasang di Vercel Environment Variables.',
      },
      { status: 500 }
    );
  }

  const clientCheck = isAuthorizedMcpClient(clientId, redirectUri);
  if (!clientCheck.valid) {
    return NextResponse.json(
      { error: 'invalid_client', error_description: clientCheck.reason },
      { status: 400 }
    );
  }

  if (responseType !== 'code') {
    const errUrl = new URL(redirectUri);
    errUrl.searchParams.set('error', 'unsupported_response_type');
    if (clientState) errUrl.searchParams.set('state', clientState);
    return NextResponse.redirect(errUrl);
  }

  // OAuth 2.1 requires PKCE S256
  if (!codeChallenge || codeChallengeMethod !== 'S256') {
    const errUrl = new URL(redirectUri);
    errUrl.searchParams.set('error', 'invalid_request');
    errUrl.searchParams.set(
      'error_description',
      'PKCE dengan code_challenge_method=S256 wajib disertakan.'
    );
    if (clientState) errUrl.searchParams.set('state', clientState);
    return NextResponse.redirect(errUrl);
  }

  const { state, nonce } = createMcpOAuthTx({
    client_id: clientId,
    redirect_uri: redirectUri,
    client_state: clientState,
    code_challenge: codeChallenge,
    scope,
  });

  const ghParams = new URLSearchParams({
    client_id: githubClientId,
    redirect_uri: getGitHubCallbackUrl(),
    scope: githubScopeForMcpScope(scope),
    state,
  });

  const response = NextResponse.redirect(
    `${GITHUB_AUTHORIZE_URL}?${ghParams.toString()}`
  );
  response.cookies.set(OAUTH_STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 600,
  });
  return response;
}
