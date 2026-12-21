const GITHUB_API_BASE = 'https://api.github.com';
const MAX_FILE_BYTES = 120_000;
const REQUEST_TIMEOUT_MS = 12_000;

const GITHUB_OWNER_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const GITHUB_REPO_REGEX = /^[a-zA-Z0-9._-]{1,100}$/;
const GITHUB_REF_REGEX = /^[a-zA-Z0-9._/-]{1,200}$/;

export class GitHubToolError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = 'GITHUB_ERROR') {
    super(message);
    this.name = 'GitHubToolError';
    this.status = status;
    this.code = code;
  }
}

export function getConfiguredGitHubToken(): string {
  return (process.env.GITHUB_TOKEN ?? '').trim();
}

export function parseAllowedRepos(raw?: string): string[] {
  const source = raw ?? process.env.GITHUB_ALLOWED_REPOS ?? '';
  return source
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => /^[^/\s]+\/[^/\s]+$/.test(entry));
}

export function isRepoAllowed(
  owner: string,
  repo: string,
  allowlist?: string[]
): boolean {
  const activeList = allowlist ?? parseAllowedRepos();
  if (activeList.length === 0) return true;
  const full = `${owner}/${repo}`.toLowerCase();
  return activeList.includes(full);
}

export function validateOwnerAndRepo(owner: unknown, repo: unknown): {
  owner: string;
  repo: string;
} {
  if (typeof owner !== 'string' || !GITHUB_OWNER_REGEX.test(owner.trim())) {
    throw new GitHubToolError(
      'Parameter "owner" tidak valid. Gunakan username atau nama organisasi GitHub yang sah.',
      400,
      'INVALID_OWNER'
    );
  }
  const cleanRepo = typeof repo === 'string' ? repo.trim() : '';
  if (
    !cleanRepo ||
    !GITHUB_REPO_REGEX.test(cleanRepo) ||
    cleanRepo === '.' ||
    cleanRepo === '..' ||
    cleanRepo.includes('..')
  ) {
    throw new GitHubToolError(
      'Parameter "repo" tidak valid.',
      400,
      'INVALID_REPO'
    );
  }
  return { owner: owner.trim(), repo: cleanRepo };
}

export function validateRepoPath(rawPath: unknown): string {
  if (rawPath === undefined || rawPath === null || rawPath === '') return '';
  if (typeof rawPath !== 'string') {
    throw new GitHubToolError('Parameter "path" harus berupa teks.', 400, 'INVALID_PATH');
  }
  const normalized = rawPath.replace(/^\/+/, '').replace(/\/+$/, '');
  if (!normalized) return '';
  const segments = normalized.split('/');
  if (
    segments.some(
      (seg) =>
        seg === '' ||
        seg === '.' ||
        seg === '..' ||
        seg.includes('\\') ||
        seg.includes('\0')
    )
  ) {
    throw new GitHubToolError(
      'Parameter "path" mengandung segmen direktori yang tidak diizinkan.',
      400,
      'INVALID_PATH'
    );
  }
  return segments.map((seg) => encodeURIComponent(seg)).join('/');
}

export function validateRef(rawRef: unknown): string | undefined {
  if (rawRef === undefined || rawRef === null || rawRef === '') return undefined;
  if (
    typeof rawRef !== 'string' ||
    !GITHUB_REF_REGEX.test(rawRef.trim()) ||
    rawRef.includes('..')
  ) {
    throw new GitHubToolError(
      'Parameter "ref" (branch/tag/SHA) tidak valid.',
      400,
      'INVALID_REF'
    );
  }
  return rawRef.trim();
}

export function clampPerPage(raw: unknown, fallback: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(1, Math.min(max, Math.floor(raw)));
}

function redactToken(text: string, token: string): string {
  if (!token) return text;
  return text.split(token).join('[REDACTED]');
}

function enforceRepoAccess(owner: string, repo: string) {
  if (!isRepoAllowed(owner, repo)) {
    throw new GitHubToolError(
      `Repositori "${owner}/${repo}" tidak termasuk dalam daftar GITHUB_ALLOWED_REPOS yang diizinkan di server.`,
      403,
      'REPO_NOT_ALLOWED'
    );
  }
}

interface GitHubFetchResult<T> {
  data: T;
  scopes: string[];
  rateLimit: {
    limit: number | null;
    remaining: number | null;
    resetAt: string | null;
  };
}

async function githubRequest<T>(
  pathname: string,
  options: {
    method?: 'GET' | 'POST';
    body?: Record<string, unknown>;
    searchParams?: Record<string, string | number | undefined>;
    tokenOverride?: string;
  } = {}
): Promise<GitHubFetchResult<T>> {
  const token = (options.tokenOverride ?? '').trim() || getConfiguredGitHubToken();
  if (!token) {
    throw new GitHubToolError(
      'Token GitHub belum tersedia. Hubungkan lewat OAuth atau pasang GITHUB_TOKEN di Vercel Environment Variables lalu lakukan redeploy.',
      503,
      'MISSING_GITHUB_TOKEN'
    );
  }

  const url = new URL(`${GITHUB_API_BASE}${pathname}`);
  if (options.searchParams) {
    for (const [key, value] of Object.entries(options.searchParams)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url.toString(), {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'github-mcp-vercel/1.0',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
      signal: controller.signal,
    });

    const scopeHeader = response.headers.get('x-oauth-scopes') ?? '';
    const scopes = scopeHeader
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const limitRaw = response.headers.get('x-ratelimit-limit');
    const remainingRaw = response.headers.get('x-ratelimit-remaining');
    const resetRaw = response.headers.get('x-ratelimit-reset');

    const rateLimit = {
      limit: limitRaw ? Number(limitRaw) : null,
      remaining: remainingRaw ? Number(remainingRaw) : null,
      resetAt: resetRaw ? new Date(Number(resetRaw) * 1000).toISOString() : null,
    };

    if (!response.ok) {
      let detail = `GitHub API mengembalikan status HTTP ${response.status}.`;
      try {
        const errJson = (await response.json()) as { message?: string };
        if (errJson?.message) {
          detail = redactToken(errJson.message, token);
        }
      } catch {
        // Ignore JSON parsing failure for non-JSON upstream errors.
      }

      if (response.status === 401) {
        throw new GitHubToolError(
          'GITHUB_TOKEN ditolak oleh GitHub (401 Unauthorized). Periksa kembali token Anda di Vercel Environment Variables atau pastikan belum kedaluwarsa.',
          401,
          'INVALID_GITHUB_TOKEN'
        );
      }
      if (response.status === 403) {
        throw new GitHubToolError(
          `Akses GitHub ditolak (403 Forbidden): ${detail}`,
          403,
          'GITHUB_FORBIDDEN'
        );
      }
      if (response.status === 404) {
        throw new GitHubToolError(
          `Resource GitHub tidak ditemukan (404): ${detail}`,
          404,
          'GITHUB_NOT_FOUND'
        );
      }
      throw new GitHubToolError(detail, response.status, 'GITHUB_UPSTREAM_ERROR');
    }

    const data = (await response.json()) as T;
    return { data, scopes, rateLimit };
  } catch (error) {
    if (error instanceof GitHubToolError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new GitHubToolError(
        'Koneksi ke GitHub API melebihi batas waktu (12 detik).',
        504,
        'GITHUB_TIMEOUT'
      );
    }
    throw new GitHubToolError(
      'Gagal menghubungi GitHub API dari server.',
      502,
      'GITHUB_NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function verifyGitHubTokenConnection(tokenOverride?: string) {
  const result = await githubRequest<{
    login: string;
    name: string | null;
    html_url: string;
    public_repos: number;
    total_private_repos?: number;
    plan?: { name?: string };
  }>('/user', { tokenOverride });

  return {
    login: result.data.login,
    name: result.data.name,
    profileUrl: result.data.html_url,
    publicRepos: result.data.public_repos,
    privateRepos: result.data.total_private_repos ?? null,
    plan: result.data.plan?.name ?? null,
    scopes: result.scopes,
    rateLimit: result.rateLimit,
  };
}

export async function executeGitHubTool(
  toolName: string,
  args: Record<string, unknown>,
  tokenOverride?: string
): Promise<unknown> {
  switch (toolName) {
    case 'get_authenticated_user': {
      return await verifyGitHubTokenConnection(tokenOverride);
    }

    case 'list_repositories': {
      const visibility =
        args.visibility === 'public' || args.visibility === 'private'
          ? args.visibility
          : 'all';
      const sort =
        args.sort === 'created' ||
        args.sort === 'pushed' ||
        args.sort === 'full_name'
          ? args.sort
          : 'updated';
      const perPage = clampPerPage(args.per_page, 20, 50);

      const { data } = await githubRequest<
        Array<{
          id: number;
          full_name: string;
          private: boolean;
          description: string | null;
          html_url: string;
          language: string | null;
          stargazers_count: number;
          default_branch: string;
          updated_at: string;
        }>
      >('/user/repos', {
        searchParams: { visibility, sort, per_page: perPage },
        tokenOverride,
      });

      const allowlist = parseAllowedRepos();
      const filtered =
        allowlist.length === 0
          ? data
          : data.filter((repo) =>
              allowlist.includes(repo.full_name.toLowerCase())
            );

      return {
        total: filtered.length,
        repositories: filtered.map((r) => ({
          id: r.id,
          full_name: r.full_name,
          private: r.private,
          description: r.description,
          url: r.html_url,
          language: r.language,
          stars: r.stargazers_count,
          default_branch: r.default_branch,
          updated_at: r.updated_at,
        })),
      };
    }

    case 'get_repository': {
      const { owner, repo } = validateOwnerAndRepo(args.owner, args.repo);
      enforceRepoAccess(owner, repo);

      const { data } = await githubRequest<{
        id: number;
        full_name: string;
        private: boolean;
        description: string | null;
        html_url: string;
        language: string | null;
        stargazers_count: number;
        forks_count: number;
        open_issues_count: number;
        default_branch: string;
        topics?: string[];
        updated_at: string;
      }>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
        tokenOverride,
      });

      return {
        id: data.id,
        full_name: data.full_name,
        private: data.private,
        description: data.description,
        url: data.html_url,
        language: data.language,
        stars: data.stargazers_count,
        forks: data.forks_count,
        open_issues: data.open_issues_count,
        default_branch: data.default_branch,
        topics: data.topics ?? [],
        updated_at: data.updated_at,
      };
    }

    case 'search_repositories': {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query || query.length > 256) {
        throw new GitHubToolError(
          'Parameter "query" wajib diisi (maksimal 256 karakter).',
          400,
          'INVALID_QUERY'
        );
      }
      const perPage = clampPerPage(args.per_page, 10, 30);

      const { data } = await githubRequest<{
        total_count: number;
        items: Array<{
          full_name: string;
          private: boolean;
          description: string | null;
          html_url: string;
          language: string | null;
          stargazers_count: number;
        }>;
      }>('/search/repositories', {
        searchParams: { q: query, per_page: perPage },
        tokenOverride,
      });

      return {
        total_count: data.total_count,
        items: data.items.map((item) => ({
          full_name: item.full_name,
          private: item.private,
          description: item.description,
          url: item.html_url,
          language: item.language,
          stars: item.stargazers_count,
        })),
      };
    }

    case 'get_file_contents': {
      const { owner, repo } = validateOwnerAndRepo(args.owner, args.repo);
      enforceRepoAccess(owner, repo);
      const safePath = validateRepoPath(args.path);
      const ref = validateRef(args.ref);

      const endpoint = safePath
        ? `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${safePath}`
        : `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents`;

      const { data } = await githubRequest<
        | Array<{
            name: string;
            path: string;
            type: string;
            size: number;
            html_url: string;
          }>
        | {
            name: string;
            path: string;
            type: string;
            size: number;
            encoding?: string;
            content?: string;
            sha: string;
            html_url: string;
          }
      >(endpoint, {
        searchParams: ref ? { ref } : undefined,
        tokenOverride,
      });

      if (Array.isArray(data)) {
        return {
          kind: 'directory',
          path: safePath || '/',
          entries: data.map((entry) => ({
            name: entry.name,
            path: entry.path,
            type: entry.type,
            size: entry.size,
            url: entry.html_url,
          })),
        };
      }

      if (data.size > MAX_FILE_BYTES) {
        return {
          kind: 'file',
          name: data.name,
          path: data.path,
          size: data.size,
          sha: data.sha,
          url: data.html_url,
          truncated: true,
          note: `Ukuran file melebihi batas pratinjau (${MAX_FILE_BYTES} bytes).`,
        };
      }

      const decoded =
        data.encoding === 'base64' && typeof data.content === 'string'
          ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8')
          : data.content ?? '';

      return {
        kind: 'file',
        name: data.name,
        path: data.path,
        size: data.size,
        sha: data.sha,
        url: data.html_url,
        content: decoded,
      };
    }

    case 'list_issues': {
      const { owner, repo } = validateOwnerAndRepo(args.owner, args.repo);
      enforceRepoAccess(owner, repo);
      const state =
        args.state === 'closed' || args.state === 'all' ? args.state : 'open';
      const perPage = clampPerPage(args.per_page, 20, 50);

      const { data } = await githubRequest<
        Array<{
          number: number;
          title: string;
          state: string;
          html_url: string;
          user: { login: string } | null;
          labels: Array<{ name: string }>;
          comments: number;
          updated_at: string;
          pull_request?: unknown;
        }>
      >(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues`, {
        searchParams: { state, per_page: perPage },
        tokenOverride,
      });

      const issuesOnly = data.filter((item) => !item.pull_request);
      return {
        total: issuesOnly.length,
        issues: issuesOnly.map((issue) => ({
          number: issue.number,
          title: issue.title,
          state: issue.state,
          author: issue.user?.login ?? null,
          labels: issue.labels.map((l) => l.name),
          comments: issue.comments,
          url: issue.html_url,
          updated_at: issue.updated_at,
        })),
      };
    }

    case 'create_issue': {
      const { owner, repo } = validateOwnerAndRepo(args.owner, args.repo);
      enforceRepoAccess(owner, repo);
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      if (!title || title.length > 256) {
        throw new GitHubToolError(
          'Parameter "title" wajib diisi (maksimal 256 karakter).',
          400,
          'INVALID_TITLE'
        );
      }
      const body = typeof args.body === 'string' ? args.body : undefined;
      const labels = Array.isArray(args.labels)
        ? args.labels
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean)
            .slice(0, 10)
        : undefined;

      const { data } = await githubRequest<{
        number: number;
        title: string;
        state: string;
        html_url: string;
        created_at: string;
      }>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues`, {
        method: 'POST',
        body: {
          title,
          ...(body !== undefined ? { body } : {}),
          ...(labels && labels.length > 0 ? { labels } : {}),
        },
        tokenOverride,
      });

      return {
        number: data.number,
        title: data.title,
        state: data.state,
        url: data.html_url,
        created_at: data.created_at,
      };
    }

    case 'list_pull_requests': {
      const { owner, repo } = validateOwnerAndRepo(args.owner, args.repo);
      enforceRepoAccess(owner, repo);
      const state =
        args.state === 'closed' || args.state === 'all' ? args.state : 'open';
      const perPage = clampPerPage(args.per_page, 20, 50);

      const { data } = await githubRequest<
        Array<{
          number: number;
          title: string;
          state: string;
          draft: boolean;
          html_url: string;
          user: { login: string } | null;
          head: { ref: string };
          base: { ref: string };
          updated_at: string;
        }>
      >(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`, {
        searchParams: { state, per_page: perPage },
        tokenOverride,
      });

      return {
        total: data.length,
        pull_requests: data.map((pr) => ({
          number: pr.number,
          title: pr.title,
          state: pr.state,
          draft: pr.draft,
          author: pr.user?.login ?? null,
          head: pr.head.ref,
          base: pr.base.ref,
          url: pr.html_url,
          updated_at: pr.updated_at,
        })),
      };
    }

    default:
      throw new GitHubToolError(`Tool "${toolName}" tidak dikenal.`, 404, 'UNKNOWN_TOOL');
  }
}
