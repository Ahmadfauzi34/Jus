import { NextRequest, NextResponse } from 'next/server';
import {
  OAUTH_SESSION_COOKIE,
  deleteDashboardSession,
  isAllowedRequestOrigin,
} from '@/lib/oauth-mcp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const sid = request.cookies.get(OAUTH_SESSION_COOKIE)?.value;
  deleteDashboardSession(sid);

  const response = NextResponse.json({ ok: true });
  response.cookies.set(OAUTH_SESSION_COOKIE, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 0,
  });
  return response;
}
