import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { AuthContextInfo, AuthSessionPayload } from './types';

export const SESSION_COOKIE_NAME = 'aurevon_session';
const DEFAULT_SESSION_TTL_SEC = 60 * 60 * 12; // 12 hours

// Use environment secret when provided; otherwise generate a strong ephemeral key in memory.
let cachedSecret: string | null = null;
function getSessionSecret(): string {
  if (cachedSecret) return cachedSecret;
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv.length >= 16) {
    cachedSecret = fromEnv;
    return cachedSecret;
  }
  cachedSecret = crypto.randomBytes(32).toString('hex');
  console.warn(
    '[AUREVON Auth] SESSION_SECRET não definido no ambiente; usando chave temporária em memória (sessões serão invalidadas ao reiniciar o servidor).'
  );
  return cachedSecret;
}

// ============================================================
// PASSWORD HASHING (scrypt + per-user random salt)
// ============================================================
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function createUnusablePasswordHash(): string {
  return hashPassword(crypto.randomBytes(32).toString('base64url'));
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ============================================================
// SIGNED SESSION TOKENS (HMAC-SHA256)
// ============================================================
function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signData(data: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
}

export function issueSessionToken(
  params: Omit<AuthSessionPayload, 'jti' | 'iat' | 'exp'>,
  ttlSeconds = DEFAULT_SESSION_TTL_SEC
): { token: string; payload: AuthSessionPayload } {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: AuthSessionPayload = {
    ...params,
    jti: crypto.randomBytes(16).toString('hex'),
    iat: nowSec,
    exp: nowSec + ttlSeconds
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = signData(body);
  return { token: `${body}.${sig}`, payload };
}

export function verifySessionToken(
  token: string,
  isRevokedFn?: (jti: string) => boolean
): AuthSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = signData(body);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as AuthSessionPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= nowSec) return null;
    if (!parsed.jti || !parsed.userId || !parsed.scope) return null;
    if (isRevokedFn && isRevokedFn(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

// ============================================================
// COOKIE & CSRF HELPERS
// ============================================================
export function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie || '';
  const map: Record<string, string> = {};
  if (!raw) return map;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

function isSecureRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (req.secure) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  if (host.endsWith('.run.app') || host.endsWith('.vercel.app')) return true;
  return false;
}

export function setSessionCookie(req: Request, res: Response, token: string, maxAgeSec = DEFAULT_SESSION_TTL_SEC): void {
  const secure = isSecureRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`
  ];
  if (secure) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0'
  ];
  if (secure) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function extractAuthToken(req: Request): { token: string; via: 'bearer' | 'cookie' } | null {
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, via: 'bearer' };
  }
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], via: 'cookie' };
  }
  return null;
}

function isMutatingMethod(method: string): boolean {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());
}

function passesCsrfCheck(req: Request): boolean {
  const requestedWith = String(req.headers['x-requested-with'] || '').trim();
  if (requestedWith === 'AUREVON-Auto' || requestedWith === 'XMLHttpRequest') {
    return true;
  }
  const origin = String(req.headers.origin || '').trim();
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(originHost && requestHost && originHost === requestHost);
  } catch {
    return false;
  }
}

// ============================================================
// EXPRESS AUTH MIDDLEWARES
// ============================================================
export interface AuthenticatedRequest extends Request {
  auth?: AuthContextInfo;
}

export interface AuthMiddlewareDeps {
  isTokenRevoked: (jti: string) => boolean;
  isOrgSuspended: (orgId: string) => boolean;
  isOrgExists: (orgId: string) => boolean;
}

export function createAuthMiddlewares(deps: AuthMiddlewareDeps) {
  function attachAuth(req: AuthenticatedRequest, res: Response): boolean {
    const extracted = extractAuthToken(req);
    if (!extracted) {
      res.status(401).json({ error: 'Autenticação necessária. Faça login para continuar.' });
      return false;
    }
    const payload = verifySessionToken(extracted.token, deps.isTokenRevoked);
    if (!payload) {
      res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
      return false;
    }
    if (extracted.via === 'cookie' && isMutatingMethod(req.method) && !passesCsrfCheck(req)) {
      res.status(403).json({ error: 'Requisição bloqueada por proteção CSRF.' });
      return false;
    }
    req.auth = { ...payload, via: extracted.via };
    return true;
  }

  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!attachAuth(req, res)) return;
    next();
  }

  function requirePlatformAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!attachAuth(req, res)) return;
    if (req.auth?.scope !== 'platform') {
      res.status(403).json({ error: 'Acesso restrito à administração da plataforma AUREVON.' });
      return;
    }
    next();
  }

  function requireOrgContext(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!attachAuth(req, res)) return;
    if (req.auth?.scope !== 'organization' || !req.auth.organizationId) {
      res.status(403).json({ error: 'Contexto de oficina inválido para esta operação.' });
      return;
    }
    if (!deps.isOrgExists(req.auth.organizationId)) {
      res.status(404).json({ error: 'Oficina não encontrada.' });
      return;
    }
    if (deps.isOrgSuspended(req.auth.organizationId)) {
      res.status(403).json({
        error: 'Ambiente desta oficina está suspenso. Entre em contato com a AUREVON Technology.'
      });
      return;
    }
    next();
  }

  function requireOrgAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    requireOrgContext(req, res, () => {
      const role = req.auth?.role;
      if (role !== 'Dono' && role !== 'Gerente') {
        res.status(403).json({ error: 'Apenas Dono ou Gerente da oficina podem executar esta ação.' });
        return;
      }
      next();
    });
  }

  return {
    requireAuth,
    requirePlatformAdmin,
    requireOrgContext,
    requireOrgAdmin
  };
}
