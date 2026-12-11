// Token validation: the API never trusts the browser. Every protected request
// must carry an access token issued by Entra ID, and we check it ourselves.
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

export interface AuthUser {
  oid: string; // Entra object id: stable, unique user id (our users.oid)
  name: string | null;
  roles: string[]; // app roles, e.g. "Contributor"
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export interface VerifierOptions {
  tenantId: string;
  audience: string; // the API app registration's client id
  jwks?: JWTVerifyGetKey; // tests pass local keys; production downloads Entra's
}

export function createVerifier({ tenantId, audience, jwks }: VerifierOptions) {
  // Entra publishes the PUBLIC keys it signs tokens with at this address.
  // jose downloads and caches them, and refreshes when Entra rotates keys.
  const keys =
    jwks ?? createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`));
  const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;

  return async (token: string): Promise<JWTPayload> => {
    // Checks, in order: the signature (was it really signed by Entra?), the
    // issuer (by OUR tenant?), the audience (issued for THIS API, not another
    // app?), and the expiry time. Any failure throws.
    const { payload } = await jwtVerify(token, keys, { issuer, audience, algorithms: ['RS256'] });
    return payload;
  };
}

// A user token must contain our delegated scope. Without this check, a token
// that some other app obtained for our API with different rights would pass.
export function hasScope(payload: JWTPayload, scope: string): boolean {
  const scp = typeof payload.scp === 'string' ? payload.scp.split(' ') : [];
  return scp.includes(scope);
}

export function rolesOf(payload: JWTPayload): string[] {
  return Array.isArray(payload.roles) ? payload.roles.filter((r): r is string => typeof r === 'string') : [];
}

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length);
}

// Fastify "preHandler": runs before the route. Rejects with 401 (who are you?)
// or 403 (I know you, but you are not allowed), otherwise attaches request.user.
export function requireUser(verify: (token: string) => Promise<JWTPayload>) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const token = bearerToken(request);
    if (!token) return reply.code(401).send({ error: 'Sign in required' });

    let payload: JWTPayload;
    try {
      payload = await verify(token);
    } catch (err) {
      request.log.warn({ err: (err as Error).message }, 'invalid token');
      return reply.code(401).send({ error: 'Invalid or expired token' });
    }
    if (!hasScope(payload, 'access_as_user') || typeof payload.oid !== 'string') {
      return reply.code(403).send({ error: 'Token is not a user token for this API' });
    }
    request.user = {
      oid: payload.oid,
      name: typeof payload.name === 'string' ? payload.name : null,
      roles: rolesOf(payload),
    };
  };
}

// For APPLICATION tokens (client credentials, e.g. the AWS Lambda): there is
// no user and no scope; instead the token must carry the required app ROLE.
export function requireAppRole(verify: (token: string) => Promise<JWTPayload>, role: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const token = bearerToken(request);
    if (!token) return reply.code(401).send({ error: 'Token required' });

    let payload: JWTPayload;
    try {
      payload = await verify(token);
    } catch (err) {
      request.log.warn({ err: (err as Error).message }, 'invalid app token');
      return reply.code(401).send({ error: 'Invalid or expired token' });
    }
    // A user token has "scp"; an app token does not. Users must never reach
    // internal endpoints, even if someone gave them the role by mistake.
    if (payload.scp !== undefined || !rolesOf(payload).includes(role)) {
      return reply.code(403).send({ error: `Application role ${role} required` });
    }
  };
}

// For user routes that need an app role, e.g. Contributor (after requireUser)
export function requireRole(role: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.user?.roles.includes(role)) return reply.code(403).send({ error: `Role ${role} required` });
  };
}
