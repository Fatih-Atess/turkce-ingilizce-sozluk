// Proves the token checks work, using our OWN signing keys instead of Entra's:
// we play "fake Entra" and see which tokens the API accepts.
import Fastify from 'fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { createVerifier, requireAppRole, requireRole, requireUser } from '../src/auth.js';

const tenantId = '11111111-1111-1111-1111-111111111111';
const apiClientId = '22222222-2222-2222-2222-222222222222';
const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;

let privateKey: CryptoKey;
let otherKey: CryptoKey; // an attacker's key, not published by "Entra"
let jwk: JWK;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: 'test-key', alg: 'RS256' };
  otherKey = (await generateKeyPair('RS256')).privateKey;
});

function token(claims: Record<string, unknown>, opts: { key?: CryptoKey; aud?: string; iss?: string; exp?: string } = {}) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(opts.iss ?? issuer)
    .setAudience(opts.aud ?? apiClientId)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '10m')
    .sign(opts.key ?? privateKey);
}

function buildApp() {
  const verify = createVerifier({ tenantId, audience: apiClientId, jwks: createLocalJWKSet({ keys: [jwk] }) });
  const app = Fastify();
  app.get('/private', { preHandler: requireUser(verify) }, async (req) => req.user);
  return app;
}

const userClaims = { oid: '33333333-3333-3333-3333-333333333333', name: 'Fatih', scp: 'access_as_user', roles: ['Contributor'] };

async function call(authorization?: string) {
  return buildApp().inject({ method: 'GET', url: '/private', headers: authorization ? { authorization } : {} });
}

describe('requireUser', () => {
  it('accepts a valid user token and exposes the user', async () => {
    const res = await call(`Bearer ${await token(userClaims)}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ oid: userClaims.oid, name: 'Fatih', roles: ['Contributor'] });
  });

  it('rejects a request without a token (401)', async () => {
    expect((await call()).statusCode).toBe(401);
  });

  it('rejects a token signed with someone else\'s key (401)', async () => {
    expect((await call(`Bearer ${await token(userClaims, { key: otherKey })}`)).statusCode).toBe(401);
  });

  it('rejects a token issued for another API (401)', async () => {
    expect((await call(`Bearer ${await token(userClaims, { aud: 'some-other-api' })}`)).statusCode).toBe(401);
  });

  it('rejects a token from another tenant (401)', async () => {
    const iss = 'https://login.microsoftonline.com/99999999-9999-9999-9999-999999999999/v2.0';
    expect((await call(`Bearer ${await token(userClaims, { iss })}`)).statusCode).toBe(401);
  });

  it('rejects an expired token (401)', async () => {
    expect((await call(`Bearer ${await token(userClaims, { exp: '-1m' })}`)).statusCode).toBe(401);
  });

  it('rejects a valid token without the access_as_user scope (403)', async () => {
    const { scp: _scp, ...noScope } = userClaims;
    expect((await call(`Bearer ${await token(noScope)}`)).statusCode).toBe(403);
  });
});

describe('requireAppRole (the AWS Lambda calling /internal)', () => {
  function appWithInternalRoute() {
    const verify = createVerifier({ tenantId, audience: apiClientId, jwks: createLocalJWKSet({ keys: [jwk] }) });
    const app = Fastify();
    app.post('/internal', { preHandler: requireAppRole(verify, 'Importer.Write') }, async () => ({ ok: true }));
    return app;
  }
  const post = async (t: string) =>
    appWithInternalRoute().inject({ method: 'POST', url: '/internal', headers: { authorization: `Bearer ${t}` } });

  it('accepts an application token with the Importer.Write role', async () => {
    expect((await post(await token({ roles: ['Importer.Write'] }))).statusCode).toBe(200);
  });

  it('rejects an application token without the role (403)', async () => {
    expect((await post(await token({ roles: [] }))).statusCode).toBe(403);
  });

  it('rejects USER tokens, even if they somehow have the role (403)', async () => {
    expect((await post(await token({ ...userClaims, roles: ['Importer.Write'] }))).statusCode).toBe(403);
  });
});

describe('requireRole (Contributor-only routes)', () => {
  function appWithContributorRoute() {
    const verify = createVerifier({ tenantId, audience: apiClientId, jwks: createLocalJWKSet({ keys: [jwk] }) });
    const app = Fastify();
    app.post('/imports', { preHandler: [requireUser(verify), requireRole('Contributor')] }, async () => ({ ok: true }));
    return app;
  }
  const post = async (t: string) =>
    appWithContributorRoute().inject({ method: 'POST', url: '/imports', headers: { authorization: `Bearer ${t}` } });

  it('lets a Contributor in', async () => {
    expect((await post(await token(userClaims))).statusCode).toBe(200);
  });

  it('blocks a signed-in user without the role (403)', async () => {
    expect((await post(await token({ ...userClaims, roles: [] }))).statusCode).toBe(403);
  });
});
