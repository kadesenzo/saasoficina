import type { SaasDatabase } from './types';

export interface SupabaseSyncStatus {
  configured: boolean;
  connected: boolean;
  mode: 'supabase' | 'local_json';
  hydratedFromSupabase: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  host: string | null;
  keyFormat: 'sb_secret' | 'service_role' | 'sb_publishable' | 'anon' | 'unknown' | null;
}

const STATE_ROW_ID = 'primary';

let hydratedFromSupabase = false;
let connected = false;
let lastSyncedAt: string | null = null;
let lastError: string | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let activeDrainPromise: Promise<void> | null = null;
let pendingSnapshot: SaasDatabase | null = null;
let lastWriteError: string | null = null;

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local')) return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  const match172 = /^172\.(\d+)\./.exec(h);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function stripQuotes(val: string): string {
  return val.trim().replace(/^["']|["']$/g, '').trim();
}

function detectKeyFormat(key: string): SupabaseSyncStatus['keyFormat'] {
  if (!key) return null;
  if (key.startsWith('sb_secret_')) return 'sb_secret';
  if (key.startsWith('sb_publishable_')) return 'sb_publishable';
  const parts = key.split('.');
  if (parts.length === 3 && key.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (payload?.role === 'service_role') return 'service_role';
      if (payload?.role === 'anon') return 'anon';
    } catch {
      // fall through
    }
  }
  return 'unknown';
}

function getValidatedSupabaseConfig(): {
  url: string;
  host: string;
  serviceRoleKey: string;
  keyFormat: NonNullable<SupabaseSyncStatus['keyFormat']>;
} | null {
  const rawUrl = stripQuotes(process.env.SUPABASE_URL || '');
  const serviceRoleKey = stripQuotes(process.env.SUPABASE_SERVICE_ROLE_KEY || '');
  if (!rawUrl || !serviceRoleKey) return null;

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (isPrivateOrLoopbackHost(parsed.hostname)) return null;
    const normalizedBase = `${parsed.protocol}//${parsed.host}`;
    const keyFormat = detectKeyFormat(serviceRoleKey) || 'unknown';
    return { url: normalizedBase, host: parsed.host, serviceRoleKey, keyFormat };
  } catch {
    return null;
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getValidatedSupabaseConfig());
}

export function getSupabaseStatus(): SupabaseSyncStatus {
  const cfg = getValidatedSupabaseConfig();
  return {
    configured: Boolean(cfg),
    connected: Boolean(cfg && connected),
    mode: cfg && connected ? 'supabase' : 'local_json',
    hydratedFromSupabase,
    lastSyncedAt,
    lastError,
    host: cfg?.host || null,
    keyFormat: cfg?.keyFormat || null
  };
}

async function extractPostgrestError(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return '';
    try {
      const j = JSON.parse(text) as { code?: string; message?: string; hint?: string };
      const parts = [j.code, j.message, j.hint].filter(Boolean).join(' — ');
      return parts.slice(0, 180);
    } catch {
      return text.replace(/\s+/g, ' ').slice(0, 140);
    }
  } catch {
    return '';
  }
}

function buildHeaders(serviceRoleKey: string, prefer?: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: serviceRoleKey,
    'Content-Type': 'application/json'
  };
  // Legacy service_role keys are JWTs and accept Authorization: Bearer;
  // modern sb_secret_ keys are NOT JWTs and must only be sent in apikey.
  if (!serviceRoleKey.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${serviceRoleKey}`;
  }
  if (prefer) headers.Prefer = prefer;
  return headers;
}

function safeIsoOrNull(val: unknown): string | null {
  if (typeof val !== 'string' || !val.trim()) return null;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export async function fetchSupabaseState(): Promise<{
  found: boolean;
  payload: Partial<SaasDatabase> | null;
  updatedAt?: string | null;
  error?: string;
}> {
  const cfg = getValidatedSupabaseConfig();
  if (!cfg) return { found: false, payload: null };

  if (cfg.keyFormat === 'sb_publishable' || cfg.keyFormat === 'anon') {
    const msg =
      cfg.keyFormat === 'anon'
        ? 'Você colocou a chave pública (anon). Troque pela chave secreta (service_role ou sb_secret_...) em Project Settings > API.'
        : 'Você colocou a chave pública (sb_publishable_...). Troque pela chave secreta (sb_secret_... ou service_role legacy) em Project Settings > API.';
    connected = false;
    lastError = msg;
    return { found: false, payload: null, error: msg };
  }

  const endpoint = `${cfg.url}/rest/v1/aurevon_state?id=eq.${encodeURIComponent(STATE_ROW_ID)}&select=payload,updated_at&limit=1`;
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: buildHeaders(cfg.serviceRoleKey),
      cache: 'no-store'
    });
    if (!res.ok) {
      const detail = await extractPostgrestError(res);
      let msg = `HTTP ${res.status} ao consultar tabela aurevon_state no Supabase.${detail ? ` (${detail})` : ''}`;
      if (res.status === 404 || detail.includes('42P01') || detail.includes('PGRST205')) {
        msg = 'As tabelas ainda não foram criadas no Supabase. Copie o SQL, cole no SQL Editor do Supabase, clique em Run e depois em "Testar e Sincronizar Agora".';
      } else if (res.status === 401 || res.status === 403) {
        msg = `Chave SUPABASE_SERVICE_ROLE_KEY inválida ou sem permissão (formato: ${cfg.keyFormat}).${detail ? ` Detalhe: ${detail}` : ' Confira a chave secreta (sb_secret_... ou service_role legacy) em Project Settings > API.'}`;
      }
      connected = false;
      lastError = msg;
      return { found: false, payload: null, error: msg };
    }
    const rows = (await res.json()) as Array<{ payload?: Partial<SaasDatabase>; updated_at?: string }>;
    connected = true;
    lastError = null;
    if (!Array.isArray(rows) || rows.length === 0 || !rows[0]?.payload) {
      return { found: false, payload: null, updatedAt: null };
    }
    hydratedFromSupabase = true;
    return { found: true, payload: rows[0].payload, updatedAt: rows[0].updated_at || null };
  } catch (err: any) {
    const msg = err?.message || 'Falha de conexão com o Supabase.';
    connected = false;
    lastError = msg;
    return { found: false, payload: null, error: msg };
  }
}

async function flushSnapshotToSupabase(snapshot: SaasDatabase): Promise<boolean> {
  const cfg = getValidatedSupabaseConfig();
  if (!cfg) return false;

  if (cfg.keyFormat === 'sb_publishable' || cfg.keyFormat === 'anon') {
    connected = false;
    lastError =
      cfg.keyFormat === 'anon'
        ? 'Você colocou a chave pública (anon). Troque pela chave secreta (service_role ou sb_secret_...) em Project Settings > API.'
        : 'Você colocou a chave pública (sb_publishable_...). Troque pela chave secreta (sb_secret_... ou service_role legacy) em Project Settings > API.';
    return false;
  }

  const now = new Date().toISOString();
  const stateRes = await fetch(`${cfg.url}/rest/v1/aurevon_state?on_conflict=id`, {
    method: 'POST',
    headers: buildHeaders(cfg.serviceRoleKey, 'resolution=merge-duplicates,return=minimal'),
    body: JSON.stringify([
      {
        id: STATE_ROW_ID,
        payload: snapshot,
        schema_version: snapshot.schemaVersion || 2,
        updated_at: now
      }
    ])
  });

  if (!stateRes.ok) {
    const detail = await extractPostgrestError(stateRes);
    let msg = `HTTP ${stateRes.status} ao gravar aurevon_state no Supabase.${detail ? ` (${detail})` : ''}`;
    if (stateRes.status === 401 || stateRes.status === 403) {
      msg = `HTTP ${stateRes.status} ao gravar no Supabase (formato da chave: ${cfg.keyFormat}).${detail ? ` Detalhe: ${detail}` : ' Verifique se SUPABASE_SERVICE_ROLE_KEY é a chave secreta (sb_secret_... ou service_role legacy).'}`;
    } else if (stateRes.status === 404 || detail.includes('42P01') || detail.includes('PGRST205')) {
      msg = 'As tabelas ainda não foram criadas no Supabase. Copie o SQL, cole no SQL Editor do Supabase e clique em Run.';
    }
    connected = false;
    lastError = msg;
    return false;
  }

  // Mirror organizations and payments into relational tables for inspection & reporting
  const orgRows = Object.values(snapshot.organizations || {}).map((org) => ({
    id: org.id,
    slug: org.slug,
    display_name: org.displayName,
    legal_name: org.legalName || null,
    cnpj: org.cnpj || null,
    status: org.status,
    plan_code: org.planCode,
    is_founder: Boolean(org.isFounder),
    updated_at: safeIsoOrNull(org.updatedAt) || now
  }));

  if (orgRows.length > 0) {
    const orgRes = await fetch(`${cfg.url}/rest/v1/aurevon_organizations?on_conflict=id`, {
      method: 'POST',
      headers: buildHeaders(cfg.serviceRoleKey, 'resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify(orgRows)
    });
    if (!orgRes.ok) {
      const detail = await extractPostgrestError(orgRes);
      lastError = `Estado salvo, mas espelho de organizações retornou HTTP ${orgRes.status}.${detail ? ` (${detail})` : ''}`;
      lastWriteError = null;
      connected = true;
      lastSyncedAt = now;
      return true;
    }
  }

  const validOrgIds = new Set(orgRows.map((o) => o.id));
  const payRows = (snapshot.payments || [])
    .filter((p) => validOrgIds.has(p.organizationId))
    .map((p) => ({
      id: p.id,
      organization_id: p.organizationId,
      kind: p.kind,
      status: p.status,
      amount: Number(p.amount || 0),
      provider: p.provider || null,
      payment_method: p.paymentMethod || null,
      description: p.description || null,
      due_date: safeIsoOrNull(p.dueDate),
      paid_at: safeIsoOrNull(p.paidAt),
      updated_at: safeIsoOrNull(p.updatedAt) || now
    }));

  if (payRows.length > 0) {
    const payRes = await fetch(`${cfg.url}/rest/v1/aurevon_payments?on_conflict=id`, {
      method: 'POST',
      headers: buildHeaders(cfg.serviceRoleKey, 'resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify(payRows)
    });
    if (!payRes.ok) {
      const detail = await extractPostgrestError(payRes);
      lastError = `Estado salvo, mas espelho de pagamentos retornou HTTP ${payRes.status}.${detail ? ` (${detail})` : ''}`;
      lastWriteError = null;
      connected = true;
      lastSyncedAt = now;
      return true;
    }
  }

  connected = true;
  lastError = null;
  lastWriteError = null;
  lastSyncedAt = now;
  return true;
}

async function drainSyncQueue(): Promise<boolean> {
  if (activeDrainPromise) {
    await activeDrainPromise;
    if (!pendingSnapshot) {
      return connected && !lastWriteError;
    }
    return drainSyncQueue();
  }

  let allOk = true;
  const run = (async () => {
    try {
      while (pendingSnapshot) {
        const next = pendingSnapshot;
        pendingSnapshot = null;
        const ok = await flushSnapshotToSupabase(next);
        if (!ok) {
          allOk = false;
          lastWriteError = lastError || 'Falha ao gravar no Supabase.';
        } else {
          lastWriteError = null;
        }
      }
    } catch (err: any) {
      allOk = false;
      connected = false;
      const msg = err?.message || 'Erro ao sincronizar dados com o Supabase.';
      lastError = msg;
      lastWriteError = msg;
    } finally {
      activeDrainPromise = null;
    }
  })();

  activeDrainPromise = run;
  await run;
  if (pendingSnapshot) {
    return drainSyncQueue();
  }
  return allOk && connected && !lastWriteError;
}

export async function syncSaasDbNow(db: SaasDatabase): Promise<boolean> {
  if (!getValidatedSupabaseConfig()) return false;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  pendingSnapshot = JSON.parse(JSON.stringify(db)) as SaasDatabase;
  return drainSyncQueue();
}

export async function flushSupabaseSyncNow(): Promise<boolean> {
  if (!getValidatedSupabaseConfig()) return false;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (!pendingSnapshot && !activeDrainPromise) {
    return connected && !lastWriteError;
  }
  return drainSyncQueue();
}

export function hasPendingSupabaseWrite(): boolean {
  return Boolean(pendingSnapshot || activeDrainPromise || syncTimer);
}

export function scheduleSupabaseSync(db: SaasDatabase): void {
  if (!getValidatedSupabaseConfig()) return;
  pendingSnapshot = JSON.parse(JSON.stringify(db)) as SaasDatabase;
  if (process.env.VERCEL) {
    void drainSyncQueue();
    return;
  }
  if (syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void drainSyncQueue();
  }, 400);
}
