// Central API client keeping platform and organization tokens strictly separated
// in JS memory (never persisted to localStorage/sessionStorage and never cross-sent).

let inMemoryOrgToken: string | null = null;
let inMemoryPlatformToken: string | null = null;

export function setOrgAuthToken(token: string | null): void {
  inMemoryOrgToken = token ? token.trim() : null;
}

export function setPlatformAuthToken(token: string | null): void {
  inMemoryPlatformToken = token ? token.trim() : null;
}

// Backwards-compatible alias strictly scoped to the workshop (organization) token
export function setAuthToken(token: string | null): void {
  setOrgAuthToken(token);
}

export function getOrgAuthToken(): string | null {
  return inMemoryOrgToken;
}

export function getPlatformAuthToken(): string | null {
  return inMemoryPlatformToken;
}

export function getAuthToken(): string | null {
  return inMemoryOrgToken;
}

function isPlatformUrl(url: string): boolean {
  return url.startsWith('/api/platform') || url.includes('scope=platform');
}

export async function scopedApiFetch<T = any>(
  url: string,
  scope: 'platform' | 'organization' | 'public',
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'AUREVON-Auto');
  }
  if (scope === 'platform' && inMemoryPlatformToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryPlatformToken}`);
  } else if (scope === 'organization' && inMemoryOrgToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryOrgToken}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include'
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const errMsg = json?.error || json?.message || `Erro HTTP ${res.status}`;
    const err: any = new Error(errMsg);
    err.status = res.status;
    err.payload = json;
    throw err;
  }

  return json as T;
}

export async function platformApiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  return scopedApiFetch<T>(url, 'platform', options);
}

export async function orgApiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  return scopedApiFetch<T>(url, 'organization', options);
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const scope = isPlatformUrl(url) ? 'platform' : 'organization';
  return scopedApiFetch<T>(url, scope, options);
}
