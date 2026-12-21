import crypto from 'node:crypto';

export const OAUTH_STATE_COOKIE = 'oauth_state_nonce';
export const OAUTH_SESSION_COOKIE = 'oauth_session';

const TX_TTL_MS = 10 * 60 * 1000; // 10 menit
const CODE_TTL_MS = 5 * 60 * 1000; // 5 menit
const ACCESS_TOKEN_TTL_SEC = 60 * 60; // 1 jam
const REFRESH_TOKEN_TTL_SEC = 30 * 24 * 60 * 60; // 30 hari
const MAX_PENDING_STATES = 1000;
const MAX_SESSIONS = 5000;
const MAX_USED_CODES = 5000;

export const SUPPORTED_SCOPES = ['github:read', 'github:write'] as const;
export type SupportedScope = (typeof SUPPORTED_SCOPES)[number];

interface PendingStateEntry {
  nonceHash: string;
  mode: 'dashboard' | 'mcp';
  expiresAt: number;
}

interface SessionEntry {
  githubToken: string;
  login: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __mcpOAuthPendingStates?: Map<string, PendingStateEntry>;
  __mcpOAuthSessions?: Map<string, SessionEntry>;
  __mcpOAuthUsedCodes?: Map<string, number>;
  __mcpOAuthEphemeralSecret?: Buffer;
};

const pendingStates = (globalStore.__mcpOAuthPendingStates ??= new Map());
const sessions = (globalStore.__mcpOAuthSessions ??= new Map());
const usedCodes = (globalStore.__mcpOAuthUsedCodes ??= new Map());

export function getCanonicalAppUrl(): string {
  const appUrl = (process.env['APP_URL'] ?? '').trim();
  if (appUrl) return appUrl.replace(/\/+$/, '');

  const vercelProd = (process.env['VERCEL_PROJECT_PRODUCTION_URL'] ?? '').trim();
  if (vercelProd) {
    const withScheme = /^https?:\/\//i.test(vercelProd)
      ? vercelProd
      : `https://${vercelProd}`;
    return withScheme.replace(/\/+$/, '');
  }

  const vercelUrl = (process.env['VERCEL_URL'] ?? '').trim();
  if (vercelUrl) {
    const withScheme = /^https?:\/\//i.test(vercelUrl)
      ? vercelUrl
      : `https://${vercelUrl}`;
    return withScheme.replace(/\/+$/, '');
  }

  return 'http://localhost:3000';
}

export function getExpectedOrigin(): string {
  return new URL(getCanonicalAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | null | undefined): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin();
}

export function getGitHubCallbackUrl(baseUrl?: string): string {
  const base = (baseUrl ?? getCanonicalAppUrl()).replace(/\/+$/, '');
  return `${base}/auth/callback`;
}

export function getOAuthConfigStatus(
  env: Record<string, string | undefined> = process.env
) {
  const githubClientIdConfigured = Boolean((env['GITHUB_CLIENT_ID'] ?? '').trim());
  const githubClientSecretConfigured = Boolean((env['GITHUB_CLIENT_SECRET'] ?? '').trim());
  const signingSecretConfigured = Boolean((env['OAUTH_SIGNING_SECRET'] ?? '').trim());

  return {
    githubClientIdConfigured,
    githubClientSecretConfigured,
    signingSecretConfigured,
    oauthReady:
      githubClientIdConfigured &&
      githubClientSecretConfigured &&
      signingSecretConfigured,
  };
}

function getMasterSecret(override?: string): Buffer {
  const configured = (override ?? process.env['OAUTH_SIGNING_SECRET'] ?? '').trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  // In-memory fallback only when OAUTH_SIGNING_SECRET is unset (preview safety);
  // never persisted to disk and never used as ready-for-production status.
  if (!globalStore.__mcpOAuthEphemeralSecret) {
    globalStore.__mcpOAuthEphemeralSecret = crypto.randomBytes(32);
  }
  return globalStore.__mcpOAuthEphemeralSecret;
}

function deriveEncryptionKey(secret: Buffer, purpose: string): Buffer {
  return Buffer.from(
    crypto.hkdfSync('sha256', secret, Buffer.from('github-mcp-vercel', 'utf8'), Buffer.from(purpose, 'utf8'), 32)
  );
}

function encryptEnvelope<T extends object>(
  typ: string,
  payload: T,
  secretOverride?: string
): string {
  const key = deriveEncryptionKey(getMasterSecret(secretOverride), `enc:${typ}`);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify({ ...payload, typ }), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${typ}.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

function decryptEnvelope<T extends object>(
  token: string,
  expectedTyp: string,
  secretOverride?: string
): T | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 4) return null;
    const [typ, ivB64, tagB64, ctB64] = parts;
    if (typ !== expectedTyp) return null;

    const key = deriveEncryptionKey(getMasterSecret(secretOverride), `enc:${expectedTyp}`);
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(ctB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString('utf8')) as T & { typ?: string; exp?: number };
    if (parsed.typ !== expectedTyp) return null;
    if (typeof parsed.exp === 'number' && parsed.exp <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function sha256Base64Url(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  if (!codeVerifier || codeVerifier.length < 43 || codeVerifier.length > 128) {
    return false;
  }
  if (!/^[A-Za-z0-9\-._~]+$/.test(codeVerifier)) {
    return false;
  }
  if (!expectedChallenge) return false;
  const computed = sha256Base64Url(codeVerifier);
  return safeEqual(computed, expectedChallenge);
}

export function isValidClientRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.hash) return false;

    const allowlistRaw = (process.env['OAUTH_ALLOWED_REDIRECT_URIS'] ?? '').trim();
    if (allowlistRaw) {
      const allowed = allowlistRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (!allowed.includes(uri)) return false;
    }

    if (parsed.protocol === 'https:') {
      return true;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function normalizeScopes(rawScope?: string | null): string {
  if (!rawScope || !rawScope.trim()) {
    return 'github:read github:write';
  }
  const requested = rawScope
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s): s is SupportedScope =>
      (SUPPORTED_SCOPES as readonly string[]).includes(s)
    );
  return requested.length > 0 ? Array.from(new Set(requested)).join(' ') : 'github:read github:write';
}

export function githubScopeForMcpScope(mcpScope: string): string {
  if (mcpScope.includes('github:write')) {
    return 'read:user repo';
  }
  return 'read:user repo';
}

// Stateless Dynamic Client Registration (RFC 7591) signed client_id
export interface DcrClientPayload {
  client_name: string;
  redirect_uris: string[];
  iat: number;
  exp: number;
}

export function issueDynamicClientId(
  clientName: string,
  redirectUris: string[],
  secretOverride?: string
): string {
  const safeName = clientName.trim().slice(0, 120) || 'MCP Client';
  const now = Date.now();
  return encryptEnvelope(
    'dcr',
    {
      client_name: safeName,
      redirect_uris: redirectUris,
      iat: now,
      // Valid 1 year
      exp: now + 365 * 24 * 60 * 60 * 1000,
    },
    secretOverride
  );
}

export function verifyDynamicClientId(
  clientId: string,
  secretOverride?: string
): DcrClientPayload | null {
  if (!clientId.startsWith('dcr.')) return null;
  return decryptEnvelope<DcrClientPayload>(clientId, 'dcr', secretOverride);
}

// Stateless OAuth transaction envelope carried through GitHub login state
export interface McpOAuthTxPayload {
  client_id: string;
  redirect_uri: string;
  client_state: string;
  code_challenge: string;
  scope: string;
  nonce_hash: string;
  exp: number;
}

export function createMcpOAuthTx(
  params: Omit<McpOAuthTxPayload, 'nonce_hash' | 'exp'>,
  secretOverride?: string
): { state: string; nonce: string } {
  const nonce = crypto.randomBytes(32).toString('hex');
  const state = encryptEnvelope(
    'tx',
    {
      ...params,
      nonce_hash: sha256Hex(nonce),
      exp: Date.now() + TX_TTL_MS,
    },
    secretOverride
  );
  return { state, nonce };
}

export function verifyAndDecodeMcpOAuthTx(
  state: string,
  cookieNonce: string | undefined,
  secretOverride?: string
): McpOAuthTxPayload | null {
  if (!state.startsWith('tx.') || !cookieNonce) return null;
  const payload = decryptEnvelope<McpOAuthTxPayload>(state, 'tx', secretOverride);
  if (!payload) return null;
  if (!safeEqual(payload.nonce_hash, sha256Hex(cookieNonce))) return null;
  return payload;
}

// Short-lived encrypted authorization code holding per-user GitHub token
export interface AuthorizationCodePayload {
  jti: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  scope: string;
  github_token: string;
  login: string;
  exp: number;
}

export function issueAuthorizationCode(
  params: Omit<AuthorizationCodePayload, 'jti' | 'exp'>,
  secretOverride?: string
): string {
  return encryptEnvelope(
    'code',
    {
      ...params,
      jti: crypto.randomBytes(16).toString('hex'),
      exp: Date.now() + CODE_TTL_MS,
    },
    secretOverride
  );
}

export function consumeAuthorizationCode(
  code: string,
  secretOverride?: string
): AuthorizationCodePayload | null {
  const payload = decryptEnvelope<AuthorizationCodePayload>(code, 'code', secretOverride);
  if (!payload) return null;

  const now = Date.now();
  for (const [k, exp] of usedCodes.entries()) {
    if (exp <= now) usedCodes.delete(k);
  }
  if (usedCodes.has(payload.jti)) {
    return null; // Replay detected within same instance
  }
  while (usedCodes.size >= MAX_USED_CODES) {
    const oldest = usedCodes.keys().next().value;
    if (!oldest) break;
    usedCodes.delete(oldest);
  }
  usedCodes.set(payload.jti, payload.exp);
  return payload;
}

// Encrypted stateless OAuth 2.1 access & refresh tokens
export interface OAuthTokenPayload {
  sub: string;
  client_id: string;
  scope: string;
  github_token: string;
  iat: number;
  exp: number;
}

export function issueTokenPair(
  params: { login: string; clientId: string; scope: string; githubToken: string },
  secretOverride?: string
) {
  const now = Date.now();
  const accessToken = encryptEnvelope(
    'at',
    {
      sub: params.login,
      client_id: params.clientId,
      scope: params.scope,
      github_token: params.githubToken,
      iat: now,
      exp: now + ACCESS_TOKEN_TTL_SEC * 1000,
    },
    secretOverride
  );

  const refreshToken = encryptEnvelope(
    'rt',
    {
      sub: params.login,
      client_id: params.clientId,
      scope: params.scope,
      github_token: params.githubToken,
      iat: now,
      exp: now + REFRESH_TOKEN_TTL_SEC * 1000,
    },
    secretOverride
  );

  return {
    access_token: accessToken,
    token_type: 'Bearer' as const,
    expires_in: ACCESS_TOKEN_TTL_SEC,
    refresh_token: refreshToken,
    scope: params.scope,
  };
}

export function verifyAccessToken(
  token: string,
  secretOverride?: string
): OAuthTokenPayload | null {
  if (!token.startsWith('at.')) return null;
  return decryptEnvelope<OAuthTokenPayload>(token, 'at', secretOverride);
}

export function verifyRefreshToken(
  token: string,
  secretOverride?: string
): OAuthTokenPayload | null {
  if (!token.startsWith('rt.')) return null;
  return decryptEnvelope<OAuthTokenPayload>(token, 'rt', secretOverride);
}

// Dashboard popup OAuth state & session helpers (for testing inside AI Studio iframe)
export function createDashboardOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    mode: 'dashboard',
    expiresAt: now + TX_TTL_MS,
  });
  return { state, nonce };
}

export function consumeDashboardOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return false;
  return safeEqual(entry.nonceHash, sha256Hex(cookieNonce));
}

export function saveDashboardSession(
  sessionId: string,
  githubToken: string,
  login: string
): void {
  const now = Date.now();
  for (const [k, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(k);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
  sessions.set(sessionId, {
    githubToken,
    login,
    expiresAt: now + 7 * 24 * 60 * 60 * 1000,
  });
}

export function getDashboardSession(
  sessionId: string | undefined
): { githubToken: string; login: string } | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return { githubToken: entry.githubToken, login: entry.login };
}

export function deleteDashboardSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function buildProtectedResourceMetadata(baseUrl?: string) {
  const base = (baseUrl ?? getCanonicalAppUrl()).replace(/\/+$/, '');
  return {
    resource: `${base}/api/mcp`,
    authorization_servers: [base],
    scopes_supported: [...SUPPORTED_SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'GitHub MCP Vercel',
  };
}

export function buildAuthorizationServerMetadata(baseUrl?: string) {
  const base = (baseUrl ?? getCanonicalAppUrl()).replace(/\/+$/, '');
  return {
    issuer: base,
    authorization_endpoint: `${base}/api/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: [
      'none',
      'client_secret_post',
      'client_secret_basic',
    ],
    scopes_supported: [...SUPPORTED_SCOPES],
  };
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Autentikasi gagal' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Autentikasi GitHub berhasil. Jendela ini akan tertutup otomatis.'
    : 'Autentikasi GitHub gagal. Silakan tutup jendela ini dan coba lagi.';

  return `<!doctype html>
<html lang="id">
  <head><meta charset="utf-8" /><title>OAuth Callback</title></head>
  <body style="font-family:system-ui,sans-serif;padding:2rem;color:#0f172a;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

export function validateOptionalStaticClientSecret(
  clientSecret: string | undefined
): boolean {
  const configuredSecret = (process.env['OAUTH_CLIENT_SECRET'] ?? '').trim();
  if (!configuredSecret) return true;
  if (!clientSecret) return false;
  return safeEqual(clientSecret, configuredSecret);
}

export function isAuthorizedMcpClient(
  clientId: string,
  redirectUri: string,
  secretOverride?: string
): { valid: boolean; reason?: string } {
  if (!clientId || !redirectUri) {
    return { valid: false, reason: 'client_id dan redirect_uri wajib disertakan.' };
  }
  if (!isValidClientRedirectUri(redirectUri)) {
    return { valid: false, reason: 'redirect_uri tidak valid atau tidak diizinkan.' };
  }

  // Case 1: Signed Dynamic Client Registration (RFC 7591)
  if (clientId.startsWith('dcr.')) {
    const dcr = verifyDynamicClientId(clientId, secretOverride);
    if (!dcr) {
      return { valid: false, reason: 'client_id dinamis tidak valid atau sudah kedaluwarsa.' };
    }
    if (!dcr.redirect_uris.includes(redirectUri)) {
      return { valid: false, reason: 'redirect_uri tidak terdaftar pada client_id ini.' };
    }
    return { valid: true };
  }

  // Case 2: Optional manually pre-configured client_id for clients without DCR
  const staticClientId = (process.env['OAUTH_CLIENT_ID'] ?? '').trim();
  if (staticClientId && safeEqual(clientId, staticClientId)) {
    return { valid: true };
  }

  return { valid: false, reason: 'client_id tidak dikenal. Gunakan /api/oauth/register atau atur OAUTH_CLIENT_ID.' };
}
