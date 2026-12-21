import { NextResponse } from 'next/server';
import {
  OAUTH_STATE_COOKIE,
  createDashboardOAuthState,
  getGitHubCallbackUrl,
} from '@/lib/oauth-mcp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';

export async function GET() {
  const clientId = (process.env['GITHUB_CLIENT_ID'] ?? '').trim();
  if (!clientId) {
    return NextResponse.json(
      { error: 'GITHUB_CLIENT_ID belum dipasang di Environment Variables.' },
      { status: 500 }
    );
  }

  const { state, nonce } = createDashboardOAuthState();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getGitHubCallbackUrl(),
    scope: 'read:user repo',
    state,
  });

  const response = NextResponse.json({
    url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}`,
  });
  response.cookies.set(OAUTH_STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 600,
  });
  return response;
}
