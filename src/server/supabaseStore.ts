import type { SaasDatabase } from './types';

export interface SupabaseSyncStatus {
  configured: boolean;
  connected: boolean;
  mode: 'supabase' | 'local_json';
  hydratedFromSupabase: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  host: string | null;
}

const STATE_ROW_ID = 'primary';

let hydratedFromSupabase = false;
let connected = false;
let lastSyncedAt: string | null = null;
let lastError: string | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncInFlight = false;
let pendingSnapshot: SaasDatabase | null = null;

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

function getValidatedSupabaseConfig(): { url: string; host: string; serviceRoleKey: string } | null {
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!rawUrl || !serviceRoleKey) return null;

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (isPrivateOrLoopbackHost(parsed.hostname)) return null;
    // Allow official Supabase cloud hosts (and custom HTTPS domains when explicitly set via env)
    const normalizedBase = `${parsed.protocol}//${parsed.host}`;
    return { url: normalizedBase, host: parsed.host, serviceRoleKey };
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
    host: cfg?.host || null
  };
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
  error?: string;
}> {
  const cfg = getValidatedSupabaseConfig();
  if (!cfg) return { found: false, payload: null };

  if (cfg.serviceRoleKey.startsWith('sb_publishable_')) {
    const msg = 'Você colocou a chave pública (sb_publishable_...). Troque pela chave secreta (sb_secret_... ou service_role legacy) em Project Settings > API.';
    connected = false;
    lastError = msg;
    return { found: false, payload: null, error: msg };
  }

  const endpoint = `${cfg.url}/rest/v1/aurevon_state?id=eq.${encodeURIComponent(STATE_ROW_ID)}&select=payload,updated_at&limit=1`;
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: buildHeaders(cfg.serviceRoleKey)
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status} ao consultar tabela aurevon_state no Supabase.`;
      if (res.status === 404) {
        msg = 'As tabelas ainda não foram criadas no Supabase. Copie o SQL, cole no SQL Editor do Supabase, clique em Run e depois em "Testar e Sincronizar Agora".';
      } else if (res.status === 401 || res.status === 403) {
        msg = 'Chave SUPABASE_SERVICE_ROLE_KEY inválida ou sem permissão. Confira a chave secreta (sb_secret_... ou service_role legacy) em Project Settings > API.';
      }
      connected = false;
      lastError = msg;
      return { found: false, payload: null, error: msg };
    }
    const rows = (await res.json()) as Array<{ payload?: Partial<SaasDatabase> }>;
    connected = true;
    lastError = null;
    if (!Array.isArray(rows) || rows.length === 0 || !rows[0]?.payload) {
      return { found: false, payload: null };
    }
    hydratedFromSupabase = true;
    return { found: true, payload: rows[0].payload };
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

  if (cfg.serviceRoleKey.startsWith('sb_publishable_')) {
    connected = false;
    lastError = 'Você colocou a chave pública (sb_publishable_...). Troque pela chave secreta (sb_secret_... ou service_role legacy) em Project Settings > API.';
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
    let msg = `HTTP ${stateRes.status} ao gravar aurevon_state no Supabase.`;
    if (stateRes.status === 401 || stateRes.status === 403) {
      msg = 'HTTP ' + stateRes.status + ' ao gravar no Supabase — verifique se SUPABASE_SERVICE_ROLE_KEY é a chave secreta (sb_secret_... ou service_role legacy) e não a chave anon/publishable.';
    } else if (stateRes.status === 404) {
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
      lastError = `Estado salvo, mas espelho de organizações retornou HTTP ${orgRes.status}.`;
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
      lastError = `Estado salvo, mas espelho de pagamentos retornou HTTP ${payRes.status}.`;
      connected = true;
      lastSyncedAt = now;
      return true;
    }
  }

  connected = true;
  lastError = null;
  lastSyncedAt = now;
  return true;
}

async function drainSyncQueue(): Promise<void> {
  if (syncInFlight) return;
  syncInFlight = true;
  try {
    while (pendingSnapshot) {
      const next = pendingSnapshot;
      pendingSnapshot = null;
      await flushSnapshotToSupabase(next);
    }
  } catch (err: any) {
    connected = false;
    lastError = err?.message || 'Erro ao sincronizar dados com o Supabase.';
  } finally {
    syncInFlight = false;
  }
}

export async function syncSaasDbNow(db: SaasDatabase): Promise<boolean> {
  if (!getValidatedSupabaseConfig()) return false;
  const snapshot = JSON.parse(JSON.stringify(db)) as SaasDatabase;
  pendingSnapshot = snapshot;
  await drainSyncQueue();
  return connected && !lastError;
}

export async function flushSupabaseSyncNow(): Promise<boolean> {
  if (!getValidatedSupabaseConfig()) return false;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  await drainSyncQueue();
  return connected && !lastError;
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
