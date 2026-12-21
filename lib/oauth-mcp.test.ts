import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  consumeAuthorizationCode,
  createMcpOAuthTx,
  isAuthorizedMcpClient,
  isValidClientRedirectUri,
  issueAuthorizationCode,
  issueDynamicClientId,
  issueTokenPair,
  sha256Base64Url,
  verifyAccessToken,
  verifyAndDecodeMcpOAuthTx,
  verifyDynamicClientId,
  verifyPkceS256,
  verifyRefreshToken,
} from './oauth-mcp';
import { buildWwwAuthenticateHeader, verifyMcpRequestAuth } from './mcp-server';

const TEST_SECRET = 'test-signing-secret-at-least-32-bytes-long-123456';

test('RFC 9728 and RFC 8414 metadata expose standard OAuth 2.1 endpoints', () => {
  const base = 'https://my-mcp.vercel.app';
  const protectedMeta = buildProtectedResourceMetadata(base);
  assert.equal(protectedMeta.resource, 'https://my-mcp.vercel.app/api/mcp');
  assert.deepEqual(protectedMeta.authorization_servers, [base]);
  assert.deepEqual(protectedMeta.bearer_methods_supported, ['header']);

  const authMeta = buildAuthorizationServerMetadata(base);
  assert.equal(authMeta.issuer, base);
  assert.equal(authMeta.authorization_endpoint, `${base}/api/oauth/authorize`);
  assert.equal(authMeta.token_endpoint, `${base}/api/oauth/token`);
  assert.equal(authMeta.registration_endpoint, `${base}/api/oauth/register`);
  assert.deepEqual(authMeta.code_challenge_methods_supported, ['S256']);
  assert.ok(authMeta.grant_types_supported.includes('authorization_code'));
  assert.ok(authMeta.grant_types_supported.includes('refresh_token'));

  const wwwAuth = buildWwwAuthenticateHeader(base);
  assert.ok(
    wwwAuth.includes('resource_metadata="https://my-mcp.vercel.app/.well-known/oauth-protected-resource"')
  );
});

test('PKCE S256 verification accepts matching verifier and rejects mismatch or weak input', () => {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = sha256Base64Url(verifier);

  assert.equal(verifyPkceS256(verifier, challenge), true);
  assert.equal(verifyPkceS256(verifier + 'x', challenge), false);
  assert.equal(verifyPkceS256('short', challenge), false);
  assert.equal(verifyPkceS256('invalid spaces '.repeat(4), challenge), false);
});

test('Redirect URI validation permits https and localhost, rejects javascript and fragments', () => {
  assert.equal(isValidClientRedirectUri('https://gemini.google.com/oauth/callback'), true);
  assert.equal(isValidClientRedirectUri('http://localhost:8080/callback'), true);
  assert.equal(isValidClientRedirectUri('http://127.0.0.1:3000/cb'), true);
  assert.equal(isValidClientRedirectUri('http://example.com/callback'), false);
  assert.equal(isValidClientRedirectUri('javascript:alert(1)'), false);
  assert.equal(isValidClientRedirectUri('https://gemini.google.com/cb#frag'), false);
});

test('Stateless DCR client_id round-trips and enforces registered redirect_uri', () => {
  const redirect = 'https://gemini.google.com/oauth/callback';
  const clientId = issueDynamicClientId('Gemini Web', [redirect], TEST_SECRET);
  assert.ok(clientId.startsWith('dcr.'));

  const decoded = verifyDynamicClientId(clientId, TEST_SECRET);
  assert.ok(decoded);
  assert.equal(decoded.client_name, 'Gemini Web');
  assert.deepEqual(decoded.redirect_uris, [redirect]);

  assert.equal(isAuthorizedMcpClient(clientId, redirect, TEST_SECRET).valid, true);
  assert.equal(
    isAuthorizedMcpClient(clientId, 'https://evil.example.com/cb', TEST_SECRET).valid,
    false
  );
  // Tampered secret fails verification
  assert.equal(verifyDynamicClientId(clientId, 'wrong-secret'), null);
});

test('OAuth transaction state binds to browser nonce cookie and rejects tampering', () => {
  const { state, nonce } = createMcpOAuthTx(
    {
      client_id: 'dcr.test',
      redirect_uri: 'https://gemini.google.com/oauth/callback',
      client_state: 'xyz-state',
      code_challenge: 'abc-challenge',
      scope: 'github:read github:write',
    },
    TEST_SECRET
  );

  const ok = verifyAndDecodeMcpOAuthTx(state, nonce, TEST_SECRET);
  assert.ok(ok);
  assert.equal(ok.client_state, 'xyz-state');
  assert.equal(verifyAndDecodeMcpOAuthTx(state, 'wrong-nonce', TEST_SECRET), null);
  assert.equal(verifyAndDecodeMcpOAuthTx(state, undefined, TEST_SECRET), null);
});

test('Encrypted authorization code is single-use and cannot be confused with access/refresh tokens', () => {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = sha256Base64Url(verifier);
  const rawGhToken = 'gho_example_user_token_value';

  const code = issueAuthorizationCode(
    {
      client_id: 'dcr.test',
      redirect_uri: 'https://gemini.google.com/oauth/callback',
      code_challenge: challenge,
      scope: 'github:read github:write',
      github_token: rawGhToken,
      login: 'octocat',
    },
    TEST_SECRET
  );

  // Encrypted: plaintext GitHub token must never appear inside envelope string
  assert.equal(code.includes(rawGhToken), false);
  assert.equal(verifyAccessToken(code, TEST_SECRET), null);
  assert.equal(verifyRefreshToken(code, TEST_SECRET), null);

  const consumed = consumeAuthorizationCode(code, TEST_SECRET);
  assert.ok(consumed);
  assert.equal(consumed.github_token, rawGhToken);
  assert.equal(consumed.login, 'octocat');

  // Replay attempt fails
  assert.equal(consumeAuthorizationCode(code, TEST_SECRET), null);
});

test('Token pair separates access/refresh envelopes and verifies cleanly in verifyMcpRequestAuth', () => {
  const rawGhToken = 'gho_per_user_token_secret';
  const pair = issueTokenPair(
    {
      login: 'ahmad',
      clientId: 'dcr.test',
      scope: 'github:read github:write',
      githubToken: rawGhToken,
    },
    TEST_SECRET
  );

  assert.equal(pair.token_type, 'Bearer');
  assert.equal(pair.access_token.includes(rawGhToken), false);
  assert.equal(pair.refresh_token.includes(rawGhToken), false);

  // Cross-type rejection
  assert.equal(verifyAccessToken(pair.refresh_token, TEST_SECRET), null);
  assert.equal(verifyRefreshToken(pair.access_token, TEST_SECRET), null);

  const authOk = verifyMcpRequestAuth(
    new Headers({ authorization: `Bearer ${pair.access_token}` }),
    { oauthSigningSecret: TEST_SECRET, expectedApiKey: 'static-key', oauthEnabled: true }
  );
  assert.equal(authOk.authorized, true);
  assert.equal(authOk.authMode, 'oauth');
  assert.equal(authOk.userLogin, 'ahmad');
  assert.equal(authOk.githubTokenOverride, rawGhToken);

  const authBadOAuth = verifyMcpRequestAuth(
    new Headers({ authorization: `Bearer at.invalid.sig.data` }),
    { oauthSigningSecret: TEST_SECRET, expectedApiKey: 'static-key', oauthEnabled: true }
  );
  assert.equal(authBadOAuth.authorized, false);
  assert.equal(authBadOAuth.authMode, 'oauth');

  const authNoHeader = verifyMcpRequestAuth(new Headers(), {
    oauthSigningSecret: TEST_SECRET,
    expectedApiKey: '',
    oauthEnabled: true,
  });
  assert.equal(authNoHeader.authorized, false);
  assert.equal(authNoHeader.authMode, 'oauth');

  const authStatic = verifyMcpRequestAuth(
    new Headers({ authorization: 'Bearer static-key' }),
    { oauthSigningSecret: TEST_SECRET, expectedApiKey: 'static-key', oauthEnabled: true }
  );
  assert.equal(authStatic.authorized, true);
  assert.equal(authStatic.authMode, 'api_key');
  assert.equal(authStatic.githubTokenOverride, undefined);
});
