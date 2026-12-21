import { NextRequest, NextResponse } from 'next/server';
import { OAUTH_SESSION_COOKIE, getDashboardSession } from '@/lib/oauth-mcp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const sid = request.cookies.get(OAUTH_SESSION_COOKIE)?.value;
  const session = getDashboardSession(sid);
  return NextResponse.json(
    {
      connected: Boolean(session),
      login: session?.login ?? null,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
