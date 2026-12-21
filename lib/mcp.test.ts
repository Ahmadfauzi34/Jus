import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getServerEnvSummary,
  handleMcpMessage,
  handleMcpPayload,
  verifyMcpBearerAuth,
} from './mcp-server';
import {
  clampPerPage,
  GitHubToolError,
  isRepoAllowed,
  parseAllowedRepos,
  validateOwnerAndRepo,
  validateRef,
  validateRepoPath,
} from './github';
import {
  buildClaudeDesktopConfig,
  buildCurlSnippet,
  buildCursorConfig,
  buildVsCodeConfig,
  normalizeMcpEndpoint,
} from './config-snippets';
import { MCP_TOOLS } from './mcp-tools';

test('getServerEnvSummary reports booleans without leaking secret values', () => {
  const summary = getServerEnvSummary({
    GITHUB_TOKEN: 'secret-placeholder-never-exposed',
    MCP_API_KEY: 'api-key-placeholder',
    GITHUB_ALLOWED_REPOS: 'Vercel/Next.js, invalid-entry, octocat/hello-world',
  });

  assert.equal(summary.status, 'siap');
  assert.equal(summary.githubTokenConfigured, true);
  assert.equal(summary.mcpApiKeyConfigured, true);
  assert.equal(summary.allowedReposCount, 2);
  assert.deepEqual(summary.allowedRepos, ['vercel/next.js', 'octocat/hello-world']);
  assert.equal(JSON.stringify(summary).includes('secret-placeholder'), false);
  assert.equal(JSON.stringify(summary).includes('api-key-placeholder'), false);
});

test('verifyMcpBearerAuth allows access when MCP_API_KEY is unset and enforces constant-time check when set', () => {
  const open = verifyMcpBearerAuth(new Headers(), '');
  assert.equal(open.authorized, true);
  assert.equal(open.required, false);

  const missing = verifyMcpBearerAuth(new Headers(), 'my-secret-key');
  assert.equal(missing.authorized, false);
  assert.equal(missing.required, true);

  const wrong = verifyMcpBearerAuth(
    new Headers({ authorization: 'Bearer wrong-key' }),
    'my-secret-key'
  );
  assert.equal(wrong.authorized, false);

  const validBearer = verifyMcpBearerAuth(
    new Headers({ authorization: 'Bearer my-secret-key' }),
    'my-secret-key'
  );
  assert.equal(validBearer.authorized, true);

  const validApiKeyHeader = verifyMcpBearerAuth(
    new Headers({ 'x-api-key': 'my-secret-key' }),
    'my-secret-key'
  );
  assert.equal(validApiKeyHeader.authorized, true);
});

test('handleMcpMessage supports initialize, notifications, ping, and tools/list', async () => {
  const initRes = await handleMcpMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-03-26' },
  });
  assert.ok(initRes && 'result' in initRes);
  const initResult = initRes.result as {
    protocolVersion: string;
    serverInfo: { name: string };
  };
  assert.equal(initResult.protocolVersion, '2025-03-26');
  assert.equal(initResult.serverInfo.name, 'github-mcp-vercel');

  const notifRes = await handleMcpMessage({
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  });
  assert.equal(notifRes, null);

  const listRes = await handleMcpMessage({
    jsonrpc: '2.0',
    id: 'req-2',
    method: 'tools/list',
  });
  assert.ok(listRes && 'result' in listRes);
  const listResult = listRes.result as { tools: Array<{ name: string }> };
  assert.equal(listResult.tools.length, MCP_TOOLS.length);
  assert.ok(listResult.tools.some((t) => t.name === 'get_file_contents'));
});

test('handleMcpMessage validates required arguments and delegates tools/call to executor', async () => {
  const missingArg = await handleMcpMessage({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'get_repository', arguments: { owner: 'vercel' } },
  });
  assert.ok(missingArg?.error);
  assert.equal(missingArg.error.code, -32602);

  const unknownTool = await handleMcpMessage({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'delete_everything', arguments: {} },
  });
  assert.ok(unknownTool?.error);
  assert.equal(unknownTool.error.code, -32602);

  const okCall = await handleMcpMessage(
    {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'get_repository', arguments: { owner: 'vercel', repo: 'next.js' } },
    },
    async (name, args) => ({ called: name, target: `${args.owner}/${args.repo}` })
  );
  assert.ok(okCall?.result);
  const okResult = okCall.result as { isError: boolean; content: Array<{ text: string }> };
  assert.equal(okResult.isError, false);
  assert.deepEqual(JSON.parse(okResult.content[0].text), {
    called: 'get_repository',
    target: 'vercel/next.js',
  });

  const errorCall = await handleMcpMessage(
    {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'get_authenticated_user', arguments: {} },
    },
    async () => {
      throw new GitHubToolError('GITHUB_TOKEN belum dipasang.', 503, 'MISSING_GITHUB_TOKEN');
    }
  );
  assert.ok(errorCall?.result);
  const errResult = errorCall.result as { isError: boolean; content: Array<{ text: string }> };
  assert.equal(errResult.isError, true);
  assert.equal(JSON.parse(errResult.content[0].text).code, 'MISSING_GITHUB_TOKEN');
});

test('handleMcpPayload supports JSON-RPC batching and rejects empty batches', async () => {
  const emptyBatch = await handleMcpPayload([]);
  assert.ok(emptyBatch && !Array.isArray(emptyBatch) && emptyBatch.error);
  assert.equal(emptyBatch.error.code, -32600);

  const batch = await handleMcpPayload([
    { jsonrpc: '2.0', id: 1, method: 'ping' },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'unknown/method' },
  ]);
  assert.ok(Array.isArray(batch));
  assert.equal(batch.length, 2);
  assert.equal(batch[0].id, 1);
  assert.equal(batch[1].error?.code, -32601);
});

test('GitHub validators reject traversal, invalid refs, and enforce allowlist', () => {
  assert.deepEqual(validateOwnerAndRepo('vercel', 'next.js'), {
    owner: 'vercel',
    repo: 'next.js',
  });
  assert.throws(() => validateOwnerAndRepo('bad/owner', 'repo'), GitHubToolError);
  assert.throws(() => validateOwnerAndRepo('vercel', '..'), GitHubToolError);

  assert.equal(validateRepoPath('/src/app/page.tsx/'), 'src/app/page.tsx');
  assert.equal(validateRepoPath(''), '');
  assert.throws(() => validateRepoPath('../../etc/passwd'), GitHubToolError);
  assert.throws(() => validateRepoPath('src\\secret'), GitHubToolError);

  assert.equal(validateRef('main'), 'main');
  assert.equal(validateRef('feat/mcp-server'), 'feat/mcp-server');
  assert.throws(() => validateRef('main..dev'), GitHubToolError);

  assert.equal(clampPerPage(999, 10, 30), 30);
  assert.equal(clampPerPage(-5, 10, 30), 1);
  assert.equal(clampPerPage(undefined, 10, 30), 10);

  const list = parseAllowedRepos('Vercel/Next.js, octocat/Hello-World');
  assert.equal(isRepoAllowed('vercel', 'next.js', list), true);
  assert.equal(isRepoAllowed('someone', 'other-repo', list), false);
  assert.equal(isRepoAllowed('any', 'repo', []), true);
});

test('normalizeMcpEndpoint and client config snippets format valid URLs and JSON', () => {
  assert.equal(
    normalizeMcpEndpoint('my-mcp.vercel.app'),
    'https://my-mcp.vercel.app/api/mcp'
  );
  assert.equal(
    normalizeMcpEndpoint('https://my-mcp.vercel.app/api/mcp/'),
    'https://my-mcp.vercel.app/api/mcp'
  );
  assert.equal(
    normalizeMcpEndpoint('javascript:alert(1)'),
    'https://nama-projek.vercel.app/api/mcp'
  );

  const cursor = JSON.parse(buildCursorConfig('https://my-mcp.vercel.app/api/mcp', true));
  assert.equal(cursor.mcpServers['github-vercel'].url, 'https://my-mcp.vercel.app/api/mcp');
  assert.ok(cursor.mcpServers['github-vercel'].headers.Authorization.startsWith('Bearer '));

  const vscode = JSON.parse(buildVsCodeConfig('https://my-mcp.vercel.app/api/mcp', true));
  assert.equal(vscode.servers['github-vercel'].type, 'http');
  assert.equal(vscode.inputs[0].password, true);

  const claude = JSON.parse(buildClaudeDesktopConfig('https://my-mcp.vercel.app/api/mcp', false));
  assert.equal(claude.mcpServers['github-vercel'].command, 'npx');
  assert.equal(claude.mcpServers['github-vercel'].env, undefined);

  const curl = buildCurlSnippet(
    'https://my-mcp.vercel.app/api/mcp',
    { jsonrpc: '2.0', id: 1, method: 'ping' },
    true
  );
  assert.ok(curl.includes('Authorization: Bearer $MCP_API_KEY'));
});
