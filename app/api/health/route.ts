import { NextResponse } from 'next/server';
import { getServerEnvSummary } from '@/lib/mcp-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const summary = getServerEnvSummary();
  return NextResponse.json(
    {
      ...summary,
      mcpEndpoint: '/api/mcp',
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
