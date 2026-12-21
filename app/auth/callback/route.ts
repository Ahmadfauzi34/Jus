import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  OAUTH_SESSION_COOKIE,
  OAUTH_STATE_COOKIE,
  consumeDashboardOAuthState,
  getGitHubCallbackUrl,
  issueAuthorizationCode,
  renderOAuthCallbackHtml,
  saveDashboardSession,
  verifyAndDecodeMcpOAuthTx,
} from '@/lib/oauth-mcp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';

function clearStateCookie(resp: NextResponse): NextResponse {
  resp.cookies.set(OAUTH_STATE_COOKIE, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 0,
  });
  return resp;
}

async function exchangeGitHubCode(code: string): Promise<{
  accessToken: string;
  login: string;
}> {
  const clientId = (process.env['GITHUB_CLIENT_ID'] ?? '').trim();
  const clientSecret = (process.env['GITHUB_CLIENT_SECRET'] ?? '').trim();

  const tokenResp = await fetch(GITHUB_TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: getGitHubCallbackUrl(),
    }),
    cache: 'no-store',
  });

  const tokenData = (await tokenResp.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenResp.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || 'Penukaran token GitHub gagal.'
    );
  }

  let login = 'github-user';
  try {
    const userResp = await fetch('https://api.github.com/user', {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${tokenData.access_token}`,
        'User-Agent': 'github-mcp-vercel/1.0',
      },
      cache: 'no-store',
    });
    if (userResp.ok) {
      const profile = (await userResp.json()) as { login?: string };
      if (profile.login) login = profile.login;
    }
  } catch {
    // Non-fatal; fallback to generic login label.
  }

  return { accessToken: tokenData.access_token, login };
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const error = sp.get('error') ?? undefined;
  const code = sp.get('code') ?? undefined;
  const state = sp.get('state') ?? undefined;
  const stateNonce = request.cookies.get(OAUTH_STATE_COOKIE)?.value;

  // Case 1: MCP OAuth 2.1 transaction (Gemini Web / remote MCP clients)
  if (state && state.startsWith('tx.')) {
    const tx = verifyAndDecodeMcpOAuthTx(state, stateNonce);
    if (!tx) {
      return clearStateCookie(
        new NextResponse(
          renderOAuthCallbackHtml(false, 'State OAuth tidak valid atau sudah kedaluwarsa.'),
          { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        )
      );
    }

    if (error || !code) {
      const errUrl = new URL(tx.redirect_uri);
      errUrl.searchParams.set('error', error || 'access_denied');
      if (tx.client_state) errUrl.searchParams.set('state', tx.client_state);
      return clearStateCookie(NextResponse.redirect(errUrl));
    }

    try {
      const { accessToken, login } = await exchangeGitHubCode(code);
      const authCode = issueAuthorizationCode({
        client_id: tx.client_id,
        redirect_uri: tx.redirect_uri,
        code_challenge: tx.code_challenge,
        scope: tx.scope,
        github_token: accessToken,
        login,
      });

      const redirectUrl = new URL(tx.redirect_uri);
      redirectUrl.searchParams.set('code', authCode);
      if (tx.client_state) {
        redirectUrl.searchParams.set('state', tx.client_state);
      }

      return clearStateCookie(NextResponse.redirect(redirectUrl));
    } catch (err) {
      console.error('MCP OAuth callback error:', err);
      const errUrl = new URL(tx.redirect_uri);
      errUrl.searchParams.set('error', 'server_error');
      errUrl.searchParams.set('error_description', 'Gagal menukar authorization code GitHub.');
      if (tx.client_state) errUrl.searchParams.set('state', tx.client_state);
      return clearStateCookie(NextResponse.redirect(errUrl));
    }
  }

  // Case 2: Dashboard popup OAuth test inside AI Studio iframe
  if (error || !code || !consumeDashboardOAuthState(state, stateNonce)) {
    return clearStateCookie(
      new NextResponse(
        renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'),
        { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      )
    );
  }

  try {
    const { accessToken, login } = await exchangeGitHubCode(code);
    const sessionId = crypto.randomBytes(32).toString('hex');
    saveDashboardSession(sessionId, accessToken, login);

    const response = new NextResponse(renderOAuthCallbackHtml(true), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    response.cookies.set(OAUTH_SESSION_COOKIE, sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return clearStateCookie(response);
  } catch (err) {
    console.error('Dashboard OAuth callback error:', err);
    return clearStateCookie(
      new NextResponse(renderOAuthCallbackHtml(false, 'Penukaran token GitHub gagal.'), {
        status: 500,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    );
  }
}
