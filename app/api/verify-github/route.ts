import { NextRequest, NextResponse } from 'next/server';
import { GitHubToolError, verifyGitHubTokenConnection } from '@/lib/github';
import { verifyMcpBearerAuth } from '@/lib/mcp-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = verifyMcpBearerAuth(req.headers);
  if (!auth.authorized) {
    return NextResponse.json(
      {
        ok: false,
        code: 'UNAUTHORIZED',
        message: auth.reason ?? 'MCP_API_KEY wajib disertakan untuk uji koneksi.',
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const profile = await verifyGitHubTokenConnection();
    return NextResponse.json(
      {
        ok: true,
        profile,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof GitHubToolError) {
      return NextResponse.json(
        {
          ok: false,
          code: error.code,
          message: error.message,
        },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        code: 'VERIFY_ERROR',
        message: 'Gagal memverifikasi koneksi token GitHub.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
