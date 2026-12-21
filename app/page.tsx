import { getServerEnvSummary } from '@/lib/mcp-server';
import { McpConsole } from '@/components/mcp-console';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const initialEnvSummary = getServerEnvSummary();
  const initialBaseUrl =
    process.env.APP_URL?.trim() ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '');

  return (
    <McpConsole
      initialEnvSummary={initialEnvSummary}
      initialBaseUrl={initialBaseUrl}
    />
  );
}
