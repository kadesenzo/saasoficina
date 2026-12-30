import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  ALL_MODULES,
  CORE_MODULES,
  type AuditLog,
  type BillingPayment,
  type BillingPaymentStatus,
  type CommercialConfig,
  type ImplementationFee,
  type ImplementationFeeStatus,
  type ModuleKey,
  type OnboardingChecklist,
  type OnboardingStatus,
  type Organization,
  type OrganizationSettings,
  type OrgRole,
  type OrgStatus,
  type PaymentKind,
  type Plan,
  type PlanCode,
  type PlatformAdminAccount,
  type PublicOrgBranding,
  type PublicSaasUser,
  type SaasDatabase,
  type SaasUser,
  type Subscription,
  type SubscriptionStatus,
  type SupportAccessGrant
} from './types';
import { createUnusablePasswordHash, hashPassword, verifyPassword } from './auth';
import {
  fetchSupabaseState,
  flushSupabaseSyncNow,
  getSupabaseStatus,
  hasPendingSupabaseWrite,
  isSupabaseConfigured,
  scheduleSupabaseSync,
  syncSaasDbNow,
  type SupabaseSyncStatus
} from './supabaseStore';

const IS_VERCEL = Boolean(process.env.VERCEL);
const SAAS_DB_FILE = IS_VERCEL
  ? '/tmp/aurevon_saas_db.json'
  : path.resolve(process.cwd(), 'aurevon_saas_db.json');

const LEGACY_KAEN_BACKUP_FILE = path.resolve(process.cwd(), 'kaen_db.json');

const DEFAULT_PLANS: Plan[] = [
  {
    code: 'founders',
    name: 'Programa Fundadores',
    description: 'Edição exclusiva para as 3 primeiras oficinas parceiras com 12 meses de gratuidade integral.',
    monthlyPrice: 0,
    regularMonthlyPrice: 139,
    maxUsers: 15,
    freeMonths: 12,
    limitOrganizations: 3,
    includedModules: [...ALL_MODULES],
    isFoundersProgram: true
  },
  {
    code: 'start',
    name: 'Start',
    description: 'Núcleo operacional essencial para oficinas em estruturação.',
    monthlyPrice: 99,
    regularMonthlyPrice: 99,
    maxUsers: 4,
    freeMonths: 0,
    limitOrganizations: null,
    includedModules: [...CORE_MODULES],
    isFoundersProgram: false
  },
  {
    code: 'pro',
    name: 'Pro',
    description: 'Gestão completa com relacionamento, pós-venda, WhatsApp e módulos fiscais.',
    monthlyPrice: 139,
    regularMonthlyPrice: 139,
    maxUsers: 12,
    freeMonths: 0,
    limitOrganizations: null,
    includedModules: [
      ...CORE_MODULES,
      'fiscal',
      'marketing',
      'reviews',
      'after_sales',
      'whatsapp'
    ],
    isFoundersProgram: false
  },
  {
    code: 'business',
    name: 'Business',
    description: 'Estrutura completa multi-equipe com todos os módulos e recursos avançados.',
    monthlyPrice: 199,
    regularMonthlyPrice: 199,
    maxUsers: 50,
    freeMonths: 0,
    limitOrganizations: null,
    includedModules: [...ALL_MODULES],
    isFoundersProgram: false
  }
];

const DEFAULT_CAKTO_CHECKOUT_URL = 'https://pay.cakto.com.br/3bry3kc_1573752?sck=site';

const DEFAULT_COMMERCIAL_CONFIG: CommercialConfig = {
  implementationFeeMin: 250,
  implementationFeeMax: 400,
  defaultImplementationFee: 300,
  foundersLimit: 3,
  foundersFreeMonths: 12,
  gatewayStatus: 'CHECKOUT_READY_WEBHOOK_PENDING',
  caktoSubscriptionCheckoutUrl: DEFAULT_CAKTO_CHECKOUT_URL,
  caktoImplementationCheckoutUrl: '',
  gatewayNote: 'Link oficial de checkout Cakto configurado. Para confirmação automática via webhook, configure a URL /api/webhooks/cakto na Cakto e defina CAKTO_WEBHOOK_SECRET no servidor.',
  updatedAt: new Date().toISOString()
};

function sanitizeHttpsUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:') return fallback;
    return u.toString();
  } catch {
    return fallback;
  }
}

export function isCaktoWebhookSecretConfigured(): boolean {
  return Boolean((process.env.CAKTO_WEBHOOK_SECRET || '').trim().length >= 8);
}

export function buildCaktoCheckoutUrl(
  baseUrl: string,
  org: Organization,
  settings?: OrganizationSettings | null,
  tag?: 'SUBSCRIPTION' | 'IMPLEMENTATION_FEE'
): string {
  if (!baseUrl) return '';
  try {
    const u = new URL(baseUrl);
    if (u.protocol !== 'https:') return '';
    // Keep sck traceable to the exact organization without losing site origin tag
    const kindTag = tag === 'IMPLEMENTATION_FEE' ? 'impl' : 'sub';
    u.searchParams.set('sck', `org_${org.slug}_${kindTag}`);
    if (settings?.responsibleName || org.displayName) {
      u.searchParams.set('name', settings?.responsibleName || org.displayName);
    }
    if (settings?.email) {
      u.searchParams.set('email', settings.email);
    }
    const digitsPhone = (settings?.whatsapp || settings?.phone || '').replace(/\D/g, '');
    if (digitsPhone.length >= 10) {
      u.searchParams.set('phone', digitsPhone.startsWith('55') ? digitsPhone : `55${digitsPhone}`);
    }
    const digitsDoc = (settings?.cnpj || org.cnpj || '').replace(/\D/g, '');
    if (digitsDoc.length === 11 || digitsDoc.length === 14) {
      u.searchParams.set('document', digitsDoc);
    }
    return u.toString();
  } catch {
    return '';
  }
}

const DEFAULT_ONBOARDING_STEPS: OnboardingChecklist['steps'] = {
  orgCreated: true,
  companyDataComplete: false,
  brandingConfigured: false,
  documentsConfigured: false,
  ownerAccountActive: false,
  teamInvited: false,
  servicesAndInventorySeeded: false,
  implementationFeeRecorded: false,
  subscriptionLinked: false,
  trainingCompleted: false,
  goLiveApproved: false
};

const VALID_ONBOARDING_STATUSES: OnboardingStatus[] = [
  'AWAITING_REGISTRATION',
  'CONFIGURING',
  'AWAITING_INFO',
  'TESTING',
  'COMPLETED',
  'ACTIVE'
];

function safeColor(val: unknown, fallback: string): string {
  const s = String(val || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
}

function safeImageUrl(val: unknown, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const s = val.trim();
  if (!s) return '';
  if (s.length > 700000) return fallback;
  if (
    s.startsWith('https://') ||
    s.startsWith('http://') ||
    s.startsWith('data:image/png;base64,') ||
    s.startsWith('data:image/jpeg;base64,') ||
    s.startsWith('data:image/jpg;base64,') ||
    s.startsWith('data:image/webp;base64,') ||
    s.startsWith('/')
  ) {
    return s;
  }
  return fallback;
}

function buildCombinedAddress(s: Partial<OrganizationSettings>): string {
  const parts: string[] = [];
  if (s.street) {
    parts.push(`${s.street}${s.streetNumber ? ', ' + s.streetNumber : ''}${s.complement ? ' - ' + s.complement : ''}`);
  }
  if (s.neighborhood) parts.push(s.neighborhood);
  if (s.city && s.state) parts.push(`${s.city}/${s.state}`);
  else if (s.city) parts.push(s.city);
  if (s.zipCode) parts.push(`CEP ${s.zipCode}`);
  return parts.join(' • ') || s.address || '';
}

function normalizeSettingsRecord(raw: Partial<OrganizationSettings> | undefined, org: Organization): OrganizationSettings {
  const displayName = raw?.displayName || org.displayName || 'Oficina';
  const city = raw?.city || '';
  const state = raw?.state || '';
  const cityState = raw?.cityState || (city && state ? `${city}/${state}` : city);
  const merged: OrganizationSettings = {
    organizationId: org.id,
    displayName,
    legalName: raw?.legalName || org.legalName || displayName,
    tradeName: raw?.tradeName || displayName,
    cnpj: raw?.cnpj || org.cnpj || '',
    ie: raw?.ie || '',
    im: raw?.im || '',
    zipCode: raw?.zipCode || '',
    street: raw?.street || '',
    streetNumber: raw?.streetNumber || '',
    complement: raw?.complement || '',
    neighborhood: raw?.neighborhood || '',
    city,
    state,
    address: raw?.address || '',
    cityState,
    phone: raw?.phone || '',
    whatsapp: raw?.whatsapp || '',
    email: raw?.email || '',
    website: raw?.website || '',
    businessHours: raw?.businessHours || 'Seg a Sex: 08:00 às 18:00 | Sáb: 08:00 às 12:00',
    responsibleName: raw?.responsibleName || '',
    documentContact: raw?.documentContact || '',
    logoUrl: raw?.logoUrl || '',
    coverImageUrl: raw?.coverImageUrl || '',
    primaryColor: safeColor(raw?.primaryColor, '#4f46e5'),
    secondaryColor: safeColor(raw?.secondaryColor, '#0f172a'),
    documentHeader: raw?.documentHeader || `${displayName} — Ordem de Serviço & Laudo Técnico`,
    documentFooter: raw?.documentFooter || `Obrigado pela preferência! • ${displayName}`,
    osPrefix: (raw?.osPrefix || 'OS').trim().toUpperCase().slice(0, 10) || 'OS',
    nextOsNumber: typeof raw?.nextOsNumber === 'number' && raw.nextOsNumber >= 1 ? Math.floor(raw.nextOsNumber) : 1,
    budgetPrefix: (raw?.budgetPrefix || 'ORC').trim().toUpperCase().slice(0, 10) || 'ORC',
    nextBudgetNumber: typeof raw?.nextBudgetNumber === 'number' && raw.nextBudgetNumber >= 1 ? Math.floor(raw.nextBudgetNumber) : 1,
    receiptPrefix: (raw?.receiptPrefix || 'REC').trim().toUpperCase().slice(0, 10) || 'REC',
    nextReceiptNumber: typeof raw?.nextReceiptNumber === 'number' && raw.nextReceiptNumber >= 1 ? Math.floor(raw.nextReceiptNumber) : 1,
    checklistPrefix: (raw?.checklistPrefix || 'CHK').trim().toUpperCase().slice(0, 10) || 'CHK',
    nextChecklistNumber: typeof raw?.nextChecklistNumber === 'number' && raw.nextChecklistNumber >= 1 ? Math.floor(raw.nextChecklistNumber) : 1,
    defaultVehicleTypes: Array.isArray(raw?.defaultVehicleTypes) && raw!.defaultVehicleTypes.length > 0
      ? raw!.defaultVehicleTypes
      : ['Passeio', 'SUV', 'Picape', 'Utilitário', 'Moto'],
    defaultServices: Array.isArray(raw?.defaultServices) && raw!.defaultServices.length > 0
      ? raw!.defaultServices
      : [
          'Revisão preventiva',
          'Troca de óleo e filtros',
          'Diagnóstico eletrônico (Scanner)',
          'Sistema de freios',
          'Suspensão e alinhamento'
        ],
    updatedAt: raw?.updatedAt || org.updatedAt || new Date().toISOString()
  };
  if (!merged.address && (merged.street || merged.neighborhood || merged.zipCode)) {
    merged.address = buildCombinedAddress(merged);
  }
  return merged;
}

function normalizeOnboardingRecord(raw: Partial<OnboardingChecklist> | undefined, org: Organization): OnboardingChecklist {
  const steps: OnboardingChecklist['steps'] = {
    ...DEFAULT_ONBOARDING_STEPS,
    ...(raw?.steps || {}),
    orgCreated: true
  };
  const status: OnboardingStatus =
    raw?.status && VALID_ONBOARDING_STATUSES.includes(raw.status)
      ? raw.status
      : org.status === 'ACTIVE'
      ? 'ACTIVE'
      : org.status === 'DRAFT'
      ? 'AWAITING_INFO'
      : 'CONFIGURING';
  return {
    organizationId: org.id,
    status,
    steps,
    progressPercent: calcProgress(steps),
    notes: raw?.notes || '',
    updatedAt: raw?.updatedAt || org.updatedAt || new Date().toISOString()
  };
}

function normalizeSubscriptionRecord(raw: Partial<Subscription> | undefined, org: Organization): Subscription {
  const now = new Date().toISOString();
  return {
    organizationId: org.id,
    planCode: raw?.planCode || org.planCode || 'start',
    status: raw?.status || (org.status === 'ACTIVE' ? 'ACTIVE' : 'TRIAL'),
    monthlyAmount: typeof raw?.monthlyAmount === 'number' ? raw.monthlyAmount : 0,
    isFounder: Boolean(raw?.isFounder ?? org.isFounder),
    freeMonths: typeof raw?.freeMonths === 'number' ? raw.freeMonths : org.isFounder ? 12 : 0,
    founderStartedAt: raw?.founderStartedAt ?? (org.isFounder ? (raw?.currentPeriodStart || org.createdAt) : null),
    founderEndsAt: raw?.founderEndsAt ?? (org.isFounder ? (raw?.currentPeriodEnd || addMonthsIso(new Date(org.createdAt), 12)) : null),
    trialEndsAt: raw?.trialEndsAt ?? null,
    currentPeriodStart: raw?.currentPeriodStart || org.createdAt || now,
    currentPeriodEnd: raw?.currentPeriodEnd || addMonthsIso(new Date(), 1),
    provider: raw?.provider || 'manual',
    externalSubscriptionId: raw?.externalSubscriptionId,
    notes: raw?.notes || '',
    updatedAt: raw?.updatedAt || now
  };
}

function ensureImplementationFeeRecord(db: SaasDatabase, org: Organization): ImplementationFee {
  if (!db.implementationFees[org.id]) {
    db.implementationFees[org.id] = {
      organizationId: org.id,
      amount: org.isFounder ? 0 : 300,
      status: org.isFounder ? 'WAIVED' : 'PENDING',
      paymentMethod: org.isFounder ? 'Isento (Fundador)' : 'PIX',
      paidAt: null,
      notes: org.isFounder ? 'Isenção do Programa Fundadores.' : 'Taxa de implementação comercial (R$ 250 a R$ 400).',
      updatedAt: new Date().toISOString()
    };
  }
  return db.implementationFees[org.id];
}

export function normalizeSlug(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function sanitizeCollectionKey(raw: string): string | null {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_');
  if (!clean || clean.length > 80) return null;
  // Block reserved internal or legacy keys from ever being overwritten via generic org data API
  const blocked = new Set([
    '__proto__',
    'constructor',
    'prototype',
    '_aurevon_push_keys',
    'trusted_device',
    'admin_users'
  ]);
  if (blocked.has(clean.toLowerCase())) return null;
  return clean;
}

export function sanitizeUser(user: SaasUser): PublicSaasUser {
  return {
    id: user.id,
    organizationId: user.organizationId,
    username: user.username,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    active: user.active,
    mustResetPassword: user.mustResetPassword,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt
  };
}

function calcProgress(steps: OnboardingChecklist['steps']): number {
  const vals = Object.values(steps);
  if (vals.length === 0) return 0;
  const done = vals.filter(Boolean).length;
  return Math.round((done / vals.length) * 100);
}

function addMonthsIso(baseDate: Date, months: number): string {
  const d = new Date(baseDate.getTime());
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}

function createEmptyDb(): SaasDatabase {
  const now = new Date().toISOString();
  return {
    schemaVersion: 2,
    createdAt: now,
    updatedAt: now,
    platformAdmins: [],
    plans: DEFAULT_PLANS,
    commercialConfig: { ...DEFAULT_COMMERCIAL_CONFIG, updatedAt: now },
    organizations: {},
    orgSettings: {},
    subscriptions: {},
    implementationFees: {},
    payments: [],
    processedWebhookEvents: {},
    onboarding: {},
    users: {},
    orgData: {},
    auditLogs: [],
    supportGrants: [],
    revokedTokens: {}
  };
}

let dbCache: SaasDatabase | null = null;

function ensurePlans(db: SaasDatabase): void {
  const existingCodes = new Set(db.plans.map((p) => p.code));
  for (const plan of DEFAULT_PLANS) {
    if (!existingCodes.has(plan.code)) {
      db.plans.push(plan);
    }
  }
  // Keep plans aligned without removing custom pricing if changed later
  db.plans = db.plans.map((p) => ({
    ...p,
    includedModules: p.includedModules.filter((m) => m !== 'aurevon_ai' && m !== 'ai_assistant')
  }));
}

function hydrateNormalizedDb(parsed: Partial<SaasDatabase>): SaasDatabase {
  const next: SaasDatabase = {
    ...createEmptyDb(),
    ...parsed,
    plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : [...DEFAULT_PLANS],
    commercialConfig: parsed.commercialConfig
      ? { ...DEFAULT_COMMERCIAL_CONFIG, ...parsed.commercialConfig }
      : { ...DEFAULT_COMMERCIAL_CONFIG },
    platformAdmins: Array.isArray(parsed.platformAdmins) ? parsed.platformAdmins : [],
    organizations: parsed.organizations || {},
    orgSettings: parsed.orgSettings || {},
    subscriptions: parsed.subscriptions || {},
    implementationFees: parsed.implementationFees || {},
    payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    processedWebhookEvents: parsed.processedWebhookEvents || {},
    onboarding: parsed.onboarding || {},
    users: parsed.users || {},
    orgData: parsed.orgData || {},
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    supportGrants: Array.isArray(parsed.supportGrants) ? parsed.supportGrants : [],
    revokedTokens: parsed.revokedTokens || {}
  };
  ensurePlans(next);
  for (const org of Object.values(next.organizations)) {
    next.orgSettings[org.id] = normalizeSettingsRecord(next.orgSettings[org.id], org);
    next.subscriptions[org.id] = normalizeSubscriptionRecord(next.subscriptions[org.id], org);
    next.onboarding[org.id] = normalizeOnboardingRecord(next.onboarding[org.id], org);
    ensureImplementationFeeRecord(next, org);
  }
  return next;
}

let lastHydrateSuccessMs = 0;
let lastHydrateAttemptMs = 0;
let hasDirtyLocalWrite = false;
let hydrateInFlight: Promise<SupabaseSyncStatus> | null = null;

function hasMeaningfulData(db: Partial<SaasDatabase> | null | undefined): boolean {
  if (!db) return false;
  const orgCount = Object.keys(db.organizations || {}).length;
  const realAdminCount = (Array.isArray(db.platformAdmins) ? db.platformAdmins : []).filter(
    (a) => a && !String(a.id || '').startsWith('plat-direct-')
  ).length;
  const paymentsCount = Array.isArray(db.payments) ? db.payments.length : 0;
  return orgCount > 0 || realAdminCount > 0 || paymentsCount > 0;
}

function writeLocalMirror(db: SaasDatabase): void {
  try {
    const tmpFile = `${SAAS_DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, SAAS_DB_FILE);
  } catch (err) {
    console.warn('[AUREVON Store] Aviso ao atualizar cache local:', err);
  }
}

function readBundledSeedFile(): SaasDatabase | null {
  if (!IS_VERCEL) return null;
  const bundledSeedFile = path.resolve(process.cwd(), 'aurevon_saas_db.json');
  try {
    if (fs.existsSync(bundledSeedFile)) {
      const raw = fs.readFileSync(bundledSeedFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SaasDatabase>;
      const hydrated = hydrateNormalizedDb(parsed);
      return hasMeaningfulData(hydrated) ? hydrated : null;
    }
  } catch (err) {
    console.error('[AUREVON Store] Erro ao carregar a semente incluída no deploy:', err);
  }
  return null;
}

export function loadSaasDb(): SaasDatabase {
  if (dbCache) return dbCache;
  try {
    if (fs.existsSync(SAAS_DB_FILE)) {
      const raw = fs.readFileSync(SAAS_DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SaasDatabase>;
      dbCache = hydrateNormalizedDb(parsed);
      return dbCache;
    }
  } catch (err) {
    console.error('[AUREVON Store] Erro ao carregar aurevon_saas_db.json; iniciando base vazia em memória:', err);
  }

  // CRITICAL: Never call persistSaasDb() or scheduleSupabaseSync() on cold start!
  // On Vercel, /tmp starts empty on every new function instance. Syncing before
  // reading Supabase would overwrite real production data.
  const bundledSeed = readBundledSeedFile();
  if (bundledSeed) {
    dbCache = bundledSeed;
    return dbCache;
  }

  dbCache = createEmptyDb();
  if (!IS_VERCEL && !isSupabaseConfigured()) {
    writeLocalMirror(dbCache);
  }
  return dbCache;
}

export async function hydrateSaasDbFromSupabase(): Promise<SupabaseSyncStatus> {
  if (hydrateInFlight) {
    return hydrateInFlight;
  }
  const run = (async () => {
    lastHydrateAttemptMs = Date.now();
    // Load local/bundled cache in memory WITHOUT triggering any write to Supabase.
    const localDb = loadSaasDb();
    if (!isSupabaseConfigured()) {
      return getSupabaseStatus();
    }
    const remote = await fetchSupabaseState();
    if (remote.error) {
      console.warn('[AUREVON Store] Supabase configurado mas indisponível na hidratação:', remote.error);
      return getSupabaseStatus();
    }
    const remoteHasData = remote.found && hasMeaningfulData(remote.payload);
    const localHasData = hasMeaningfulData(localDb);

    if (remote.found && remote.payload && remoteHasData) {
      dbCache = hydrateNormalizedDb(remote.payload);
      writeLocalMirror(dbCache);
      lastHydrateSuccessMs = Date.now();
      hasDirtyLocalWrite = false;
      console.log('[AUREVON Store] Dados hidratados do Supabase com sucesso.');
    } else if (!remoteHasData && localHasData) {
      // Seed an empty Supabase row ONLY when Supabase has no real orgs/admin/payments.
      // Never overwrite a populated production database with a cold-start cache.
      const ok = await syncSaasDbNow(localDb);
      if (ok) {
        lastHydrateSuccessMs = Date.now();
        hasDirtyLocalWrite = false;
        console.log('[AUREVON Store] Banco Supabase inicializado com a semente atual.');
      }
    } else {
      lastHydrateSuccessMs = Date.now();
    }
    return getSupabaseStatus();
  })().finally(() => {
    hydrateInFlight = null;
  });

  hydrateInFlight = run;
  return run;
}

export async function ensureSaasDbReady(options?: { forceRefresh?: boolean }): Promise<SupabaseSyncStatus> {
  loadSaasDb();
  if (!isSupabaseConfigured()) {
    return getSupabaseStatus();
  }
  if (hydrateInFlight) {
    return hydrateInFlight;
  }
  const now = Date.now();
  const status = getSupabaseStatus();
  const needsInitialHydrate = lastHydrateSuccessMs === 0;
  const retryAfterError = Boolean(status.lastError) && now - lastHydrateAttemptMs > 2000;
  // On serverless (Vercel), refresh from Supabase periodically so warm instances stay in sync.
  const staleServerlessCache =
    IS_VERCEL &&
    !hasDirtyLocalWrite &&
    !hasPendingSupabaseWrite() &&
    (Boolean(options?.forceRefresh) || now - lastHydrateSuccessMs > 1500);

  if (needsInitialHydrate || retryAfterError || staleServerlessCache) {
    return hydrateSaasDbFromSupabase();
  }
  return status;
}

export async function flushPendingDatabaseWrites(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  const ok = await flushSupabaseSyncNow();
  if (ok) {
    hasDirtyLocalWrite = false;
    lastHydrateSuccessMs = Date.now();
  }
  return ok;
}

export async function flushCriticalDatabaseWrite(): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured()) {
    return { ok: true, error: null };
  }
  const ok = await flushPendingDatabaseWrites();
  if (ok) {
    return { ok: true, error: null };
  }
  const status = getSupabaseStatus();
  return {
    ok: false,
    error: status.lastError || 'Falha ao persistir alterações no Supabase.'
  };
}

export function getDatabaseStatus(): SupabaseSyncStatus {
  return getSupabaseStatus();
}

export async function testAndSyncSupabase(): Promise<SupabaseSyncStatus> {
  const localDb = loadSaasDb();
  if (!isSupabaseConfigured()) {
    return getSupabaseStatus();
  }
  const remote = await fetchSupabaseState();
  if (remote.error) {
    return getSupabaseStatus();
  }
  const localHasData = hasMeaningfulData(localDb);
  const remoteHasData = remote.found && hasMeaningfulData(remote.payload);
  const remoteOrgCount = Object.keys(remote.payload?.organizations || {}).length;
  const localOrgCount = Object.keys(localDb.organizations || {}).length;

  // Never overwrite a populated Supabase DB with an empty or poorer local cache.
  if (remoteHasData && (!localHasData || (!hasDirtyLocalWrite && remoteOrgCount > localOrgCount))) {
    dbCache = hydrateNormalizedDb(remote.payload!);
    writeLocalMirror(dbCache);
    lastHydrateSuccessMs = Date.now();
    hasDirtyLocalWrite = false;
  } else if (localHasData) {
    const ok = await syncSaasDbNow(localDb);
    if (ok) {
      lastHydrateSuccessMs = Date.now();
      hasDirtyLocalWrite = false;
    }
  } else if (!remote.found) {
    const ok = await syncSaasDbNow(localDb);
    if (ok) {
      lastHydrateSuccessMs = Date.now();
      hasDirtyLocalWrite = false;
    }
  }
  return getSupabaseStatus();
}

export function persistSaasDb(): void {
  const db = dbCache || createEmptyDb();
  db.updatedAt = new Date().toISOString();
  // Prune expired revoked tokens
  const nowSec = Math.floor(Date.now() / 1000);
  for (const [jti, exp] of Object.entries(db.revokedTokens)) {
    if (exp <= nowSec) {
      delete db.revokedTokens[jti];
    }
  }
  writeLocalMirror(db);
  hasDirtyLocalWrite = true;
  scheduleSupabaseSync(db);
}

// ============================================================
// REVOCATION & AUDIT
// ============================================================
export function revokeTokenJti(jti: string, expSec: number): void {
  const db = loadSaasDb();
  db.revokedTokens[jti] = expSec;
  persistSaasDb();
}

export function isTokenRevoked(jti: string): boolean {
  const db = loadSaasDb();
  const exp = db.revokedTokens[jti];
  if (!exp) return false;
  return exp > Math.floor(Date.now() / 1000);
}

export function recordAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'>): AuditLog {
  const db = loadSaasDb();
  const full: AuditLog = {
    id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry
  };
  db.auditLogs.unshift(full);
  if (db.auditLogs.length > 1000) {
    db.auditLogs = db.auditLogs.slice(0, 1000);
  }
  persistSaasDb();
  return full;
}

export function listAuditLogs(filter?: { organizationId?: string | null; scope?: 'platform' | 'organization'; limit?: number }): AuditLog[] {
  const db = loadSaasDb();
  let logs = db.auditLogs;
  if (filter?.scope) {
    logs = logs.filter((l) => l.scope === filter.scope);
  }
  if (typeof filter?.organizationId === 'string') {
    logs = logs.filter((l) => l.organizationId === filter.organizationId);
  }
  return logs.slice(0, filter?.limit || 200);
}

// ============================================================
// PLATFORM ADMIN ACCOUNTS (Zero hardcoded passwords)
// ============================================================
function isPlaceholderPlatformAdmin(admin: PlatformAdminAccount): boolean {
  return String(admin.id || '').startsWith('plat-direct-');
}

export function hasRealPlatformAdminAccount(): boolean {
  const db = loadSaasDb();
  return db.platformAdmins.some((a) => !isPlaceholderPlatformAdmin(a));
}

export function getPlatformAdminAccountInfo(): {
  hasRealPassword: boolean;
  email: string;
  name: string;
  updatedAt: string | null;
} {
  const db = loadSaasDb();
  const real = db.platformAdmins.find((a) => !isPlaceholderPlatformAdmin(a));
  const current = real || db.platformAdmins[0] || null;
  return {
    hasRealPassword: Boolean(real),
    email: current?.email || '',
    name: current?.name || 'Administrador AUREVON',
    updatedAt: current?.updatedAt || null
  };
}

export function hasPlatformAdminSetup(): boolean {
  return hasRealPlatformAdminAccount() || Boolean((process.env.AUREVON_ADMIN_PASSCODE || '').trim().length >= 8);
}

export function hasPlatformAdminAccountInDb(): boolean {
  return hasRealPlatformAdminAccount();
}

export function setupFirstPlatformAdmin(params: {
  email: string;
  name: string;
  password: string;
}): PlatformAdminAccount {
  const db = loadSaasDb();
  if (db.platformAdmins.some((a) => !isPlaceholderPlatformAdmin(a))) {
    throw new Error('A conta de administrador da plataforma já foi configurada.');
  }
  const email = params.email.trim().toLowerCase();
  if (!email || !email.includes('@')) throw new Error('Informe um e-mail válido.');
  if (!params.password || params.password.length < 10) {
    throw new Error('A senha master deve ter pelo menos 10 caracteres.');
  }
  const now = new Date().toISOString();
  const admin: PlatformAdminAccount = {
    id: `plat-${crypto.randomBytes(6).toString('hex')}`,
    email,
    name: params.name.trim() || 'Administrador AUREVON',
    passwordHash: hashPassword(params.password),
    createdAt: now,
    updatedAt: now
  };
  // Replace any temporary passwordless placeholder account cleanly
  db.platformAdmins = [admin];
  recordAuditLog({
    scope: 'platform',
    organizationId: null,
    actorId: admin.id,
    actorName: admin.email,
    actorRole: 'PLATFORM_ADMIN',
    action: 'PLATFORM_ADMIN_SETUP',
    target: admin.email,
    details: 'Configuração inicial da conta master da plataforma AUREVON Auto.'
  });
  return admin;
}

export function upsertPlatformAdminAccount(
  params: {
    email: string;
    name: string;
    password: string;
  },
  actor: { id: string; name: string }
): PlatformAdminAccount {
  const db = loadSaasDb();
  const email = String(params.email || '').trim().toLowerCase();
  const name = String(params.name || '').trim() || 'Administrador AUREVON';
  const password = String(params.password || '');
  if (!email || !email.includes('@')) throw new Error('Informe um e-mail válido.');
  if (!password || password.length < 10) {
    throw new Error('A senha master deve ter pelo menos 10 caracteres.');
  }
  const now = new Date().toISOString();
  const existingReal = db.platformAdmins.find((a) => !isPlaceholderPlatformAdmin(a));
  if (existingReal) {
    existingReal.email = email;
    existingReal.name = name;
    existingReal.passwordHash = hashPassword(password);
    existingReal.updatedAt = now;
    persistSaasDb();
    recordAuditLog({
      scope: 'platform',
      organizationId: null,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: 'PLATFORM_ADMIN',
      action: 'PLATFORM_ADMIN_PASSWORD_UPDATED',
      target: email,
      details: 'Credenciais master do painel AUREVON CONTROL atualizadas.'
    });
    return existingReal;
  }

  const admin: PlatformAdminAccount = {
    id: `plat-${crypto.randomBytes(6).toString('hex')}`,
    email,
    name,
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now
  };
  db.platformAdmins = [admin];
  persistSaasDb();
  recordAuditLog({
    scope: 'platform',
    organizationId: null,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'PLATFORM_ADMIN_PASSWORD_CONFIGURED',
    target: email,
    details: 'Conta master com senha configurada no painel AUREVON CONTROL.'
  });
  return admin;
}

export function authenticatePlatformAdmin(email: string, password: string): PlatformAdminAccount | null {
  const db = loadSaasDb();
  const normalizedEmail = (email || '').trim().toLowerCase();
  const envPasscode = (process.env.AUREVON_ADMIN_PASSCODE || '').trim();

  // Check database-stored platform admins first
  const existing = db.platformAdmins.find((a) => a.email.toLowerCase() === normalizedEmail);
  if (existing && verifyPassword(password, existing.passwordHash)) {
    existing.lastLoginAt = new Date().toISOString();
    persistSaasDb();
    return existing;
  }

  // Optional environment override for emergency/headless admin login
  if (envPasscode.length >= 8 && password && envPasscode.length === password.length) {
    const a = crypto.createHash('sha256').update(password).digest();
    const b = crypto.createHash('sha256').update(envPasscode).digest();
    if (crypto.timingSafeEqual(a, b)) {
      const now = new Date().toISOString();
      return {
        id: 'plat-env-admin',
        email: normalizedEmail || 'admin@aurevon.tech',
        name: 'AUREVON Platform Admin',
        passwordHash: '',
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now
      };
    }
  }

  return null;
}

// ============================================================
// PLANS & ORGANIZATIONS
// ============================================================
export function listPlans(): Plan[] {
  const db = loadSaasDb();
  return db.plans;
}

export function getPlan(code: PlanCode): Plan {
  const db = loadSaasDb();
  return db.plans.find((p) => p.code === code) || db.plans[1] || DEFAULT_PLANS[1];
}

export function getCommercialConfig(): CommercialConfig {
  const db = loadSaasDb();
  if (!db.commercialConfig) {
    db.commercialConfig = { ...DEFAULT_COMMERCIAL_CONFIG };
  }
  const hasSecret = isCaktoWebhookSecretConfigured();
  const hasCheckout = Boolean(db.commercialConfig.caktoSubscriptionCheckoutUrl);
  db.commercialConfig.gatewayStatus =
    hasSecret && hasCheckout
      ? 'ACTIVE'
      : hasCheckout
      ? 'CHECKOUT_READY_WEBHOOK_PENDING'
      : 'AWAITING_CAKTO_CONFIG';
  return db.commercialConfig;
}

export function updateCommercialConfig(
  patch: Partial<
    Pick<
      CommercialConfig,
      | 'implementationFeeMin'
      | 'implementationFeeMax'
      | 'defaultImplementationFee'
      | 'foundersLimit'
      | 'foundersFreeMonths'
      | 'caktoSubscriptionCheckoutUrl'
      | 'caktoImplementationCheckoutUrl'
      | 'gatewayNote'
    >
  >,
  actor: { id: string; name: string }
): CommercialConfig {
  const db = loadSaasDb();
  const current = getCommercialConfig();
  const minFee = typeof patch.implementationFeeMin === 'number' && Number.isFinite(patch.implementationFeeMin) && patch.implementationFeeMin >= 0
    ? Math.round(patch.implementationFeeMin * 100) / 100
    : current.implementationFeeMin;
  const maxFee = typeof patch.implementationFeeMax === 'number' && Number.isFinite(patch.implementationFeeMax) && patch.implementationFeeMax >= minFee
    ? Math.round(patch.implementationFeeMax * 100) / 100
    : Math.max(minFee, current.implementationFeeMax);
  const defFee = typeof patch.defaultImplementationFee === 'number' && Number.isFinite(patch.defaultImplementationFee) && patch.defaultImplementationFee >= 0
    ? Math.round(patch.defaultImplementationFee * 100) / 100
    : current.defaultImplementationFee;
  const foundersLimit = typeof patch.foundersLimit === 'number' && Number.isFinite(patch.foundersLimit) && patch.foundersLimit >= 0
    ? Math.min(50, Math.floor(patch.foundersLimit))
    : current.foundersLimit;
  const foundersFreeMonths = typeof patch.foundersFreeMonths === 'number' && Number.isFinite(patch.foundersFreeMonths) && patch.foundersFreeMonths >= 0
    ? Math.min(36, Math.floor(patch.foundersFreeMonths))
    : current.foundersFreeMonths;

  const subUrl =
    patch.caktoSubscriptionCheckoutUrl !== undefined
      ? sanitizeHttpsUrl(patch.caktoSubscriptionCheckoutUrl, current.caktoSubscriptionCheckoutUrl)
      : current.caktoSubscriptionCheckoutUrl;
  const implUrl =
    patch.caktoImplementationCheckoutUrl !== undefined
      ? sanitizeHttpsUrl(patch.caktoImplementationCheckoutUrl, current.caktoImplementationCheckoutUrl)
      : current.caktoImplementationCheckoutUrl;

  const hasSecret = isCaktoWebhookSecretConfigured();
  const updated: CommercialConfig = {
    ...current,
    implementationFeeMin: minFee,
    implementationFeeMax: maxFee,
    defaultImplementationFee: defFee,
    foundersLimit,
    foundersFreeMonths,
    caktoSubscriptionCheckoutUrl: subUrl,
    caktoImplementationCheckoutUrl: implUrl,
    gatewayStatus: hasSecret && subUrl ? 'ACTIVE' : subUrl ? 'CHECKOUT_READY_WEBHOOK_PENDING' : 'AWAITING_CAKTO_CONFIG',
    gatewayNote: typeof patch.gatewayNote === 'string' ? patch.gatewayNote.trim().slice(0, 400) : current.gatewayNote,
    updatedAt: new Date().toISOString()
  };

  db.commercialConfig = updated;

  const foundersPlan = db.plans.find((p) => p.code === 'founders');
  if (foundersPlan) {
    foundersPlan.limitOrganizations = foundersLimit;
    foundersPlan.freeMonths = foundersFreeMonths;
  }

  recordAuditLog({
    scope: 'platform',
    organizationId: null,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'COMMERCIAL_CONFIG_UPDATED',
    target: 'Parâmetros Comerciais',
    details: `Impl.: R$ ${minFee}–${maxFee} (padrão R$ ${defFee}) | Founders: ${foundersLimit} vagas / ${foundersFreeMonths}m grátis`
  });
  return updated;
}

export function updatePlan(
  code: PlanCode,
  patch: Partial<Pick<Plan, 'name' | 'description' | 'monthlyPrice' | 'regularMonthlyPrice' | 'maxUsers' | 'freeMonths' | 'limitOrganizations' | 'includedModules'>>,
  actor: { id: string; name: string }
): Plan {
  const db = loadSaasDb();
  const idx = db.plans.findIndex((p) => p.code === code);
  if (idx === -1) throw new Error('Plano não encontrado.');
  const current = db.plans[idx];

  const monthlyPrice =
    typeof patch.monthlyPrice === 'number' && Number.isFinite(patch.monthlyPrice) && patch.monthlyPrice >= 0
      ? Math.round(patch.monthlyPrice * 100) / 100
      : current.monthlyPrice;
  const regularMonthlyPrice =
    typeof patch.regularMonthlyPrice === 'number' && Number.isFinite(patch.regularMonthlyPrice) && patch.regularMonthlyPrice >= 0
      ? Math.round(patch.regularMonthlyPrice * 100) / 100
      : current.regularMonthlyPrice;
  const maxUsers =
    typeof patch.maxUsers === 'number' && Number.isFinite(patch.maxUsers) && patch.maxUsers >= 1
      ? Math.min(500, Math.floor(patch.maxUsers))
      : current.maxUsers;
  const freeMonths =
    typeof patch.freeMonths === 'number' && Number.isFinite(patch.freeMonths) && patch.freeMonths >= 0
      ? Math.min(36, Math.floor(patch.freeMonths))
      : current.freeMonths;

  const updated: Plan = {
    ...current,
    name: typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 80) : current.name,
    description: typeof patch.description === 'string' ? patch.description.trim().slice(0, 300) : current.description,
    monthlyPrice,
    regularMonthlyPrice,
    maxUsers,
    freeMonths,
    limitOrganizations:
      patch.limitOrganizations === null
        ? null
        : typeof patch.limitOrganizations === 'number' && Number.isFinite(patch.limitOrganizations) && patch.limitOrganizations >= 0
        ? Math.floor(patch.limitOrganizations)
        : current.limitOrganizations,
    includedModules: Array.isArray(patch.includedModules)
      ? patch.includedModules.filter((m): m is ModuleKey => ALL_MODULES.includes(m))
      : current.includedModules
  };

  db.plans[idx] = updated;
  recordAuditLog({
    scope: 'platform',
    organizationId: null,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'PLAN_UPDATED',
    target: `${updated.name} (${updated.code})`,
    details: `Mensal: R$ ${updated.monthlyPrice} | Regular: R$ ${updated.regularMonthlyPrice} | Máx usuários: ${updated.maxUsers}`
  });
  return updated;
}

export function getOrganizationById(orgId: string): Organization | null {
  const db = loadSaasDb();
  return db.organizations[orgId] || null;
}

export function getOrganizationBySlug(slug: string): Organization | null {
  const normalized = normalizeSlug(slug);
  if (!normalized) return null;
  const db = loadSaasDb();
  return Object.values(db.organizations).find((o) => o.slug === normalized) || null;
}

export function isOrgExists(orgId: string): boolean {
  const db = loadSaasDb();
  return Boolean(db.organizations[orgId]);
}

export function isOrgSuspended(orgId: string): boolean {
  const org = getOrganizationById(orgId);
  return !org || org.status === 'SUSPENDED';
}

export function getActiveOrganizationIds(): string[] {
  const db = loadSaasDb();
  return Object.values(db.organizations)
    .filter((o) => o.status !== 'SUSPENDED')
    .map((o) => o.id);
}

export function listPublicOrganizationsSummary(): PublicOrgBranding[] {
  const db = loadSaasDb();
  return Object.values(db.organizations)
    .filter((o) => o.status !== 'SUSPENDED')
    .map((o) => {
      const settings = db.orgSettings[o.id];
      return {
        id: o.id,
        slug: o.slug,
        displayName: settings?.displayName || o.displayName,
        logoUrl: settings?.logoUrl || '',
        coverImageUrl: settings?.coverImageUrl || '',
        primaryColor: settings?.primaryColor || '#4f46e5',
        secondaryColor: settings?.secondaryColor || '#0f172a',
        status: o.status,
        cityState: settings?.cityState || ''
      };
    });
}

export function findPublicOrgBrandingBySlug(slug: string): PublicOrgBranding | null {
  const org = getOrganizationBySlug(slug);
  if (!org) return null;
  const db = loadSaasDb();
  const settings = db.orgSettings[org.id];
  return {
    id: org.id,
    slug: org.slug,
    displayName: settings?.displayName || org.displayName,
    logoUrl: settings?.logoUrl || '',
    coverImageUrl: settings?.coverImageUrl || '',
    primaryColor: settings?.primaryColor || '#4f46e5',
    secondaryColor: settings?.secondaryColor || '#0f172a',
    status: org.status,
    cityState: settings?.cityState || ''
  };
}

export function getOrganizationSettings(orgId: string): OrganizationSettings | null {
  const db = loadSaasDb();
  return db.orgSettings[orgId] || null;
}

export function updateOrganizationSettings(
  orgId: string,
  patch: Partial<Omit<OrganizationSettings, 'organizationId' | 'updatedAt'>>
): OrganizationSettings {
  const db = loadSaasDb();
  const current = db.orgSettings[orgId];
  const org = db.organizations[orgId];
  if (!current || !org) throw new Error('Oficina não encontrada.');

  const str = (val: unknown, fallback: string, max = 200) =>
    typeof val === 'string' ? val.trim().slice(0, max) : fallback;

  const nextCity = str(patch.city, current.city, 80);
  const nextState = str(patch.state, current.state, 4).toUpperCase();
  const nextCityState =
    typeof patch.cityState === 'string' && patch.cityState.trim()
      ? patch.cityState.trim().slice(0, 80)
      : nextCity && nextState
      ? `${nextCity}/${nextState}`
      : nextCity || current.cityState;

  const draft: OrganizationSettings = {
    ...current,
    displayName: str(patch.displayName, current.displayName, 120),
    legalName: str(patch.legalName, current.legalName, 160),
    tradeName: str(patch.tradeName, current.tradeName, 120),
    cnpj: str(patch.cnpj, current.cnpj, 32),
    ie: str(patch.ie, current.ie, 32),
    im: str(patch.im, current.im, 32),
    zipCode: str(patch.zipCode, current.zipCode, 16),
    street: str(patch.street, current.street, 160),
    streetNumber: str(patch.streetNumber, current.streetNumber, 24),
    complement: str(patch.complement, current.complement, 100),
    neighborhood: str(patch.neighborhood, current.neighborhood, 100),
    city: nextCity,
    state: nextState,
    address: str(patch.address, current.address, 260),
    cityState: nextCityState,
    phone: str(patch.phone, current.phone, 40),
    whatsapp: str(patch.whatsapp, current.whatsapp, 40),
    email: str(patch.email, current.email, 120),
    website: str(patch.website, current.website, 180),
    businessHours: str(patch.businessHours, current.businessHours, 200),
    responsibleName: str(patch.responsibleName, current.responsibleName, 120),
    documentContact: str(patch.documentContact, current.documentContact, 200),
    logoUrl: typeof patch.logoUrl === 'string' ? safeImageUrl(patch.logoUrl, current.logoUrl) : current.logoUrl,
    coverImageUrl: typeof patch.coverImageUrl === 'string' ? safeImageUrl(patch.coverImageUrl, current.coverImageUrl) : current.coverImageUrl,
    primaryColor: patch.primaryColor ? safeColor(patch.primaryColor, current.primaryColor) : current.primaryColor,
    secondaryColor: patch.secondaryColor ? safeColor(patch.secondaryColor, current.secondaryColor) : current.secondaryColor,
    documentHeader: str(patch.documentHeader, current.documentHeader, 300),
    documentFooter: str(patch.documentFooter, current.documentFooter, 300),
    osPrefix: typeof patch.osPrefix === 'string' && patch.osPrefix.trim() ? patch.osPrefix.trim().toUpperCase().slice(0, 10) : current.osPrefix,
    nextOsNumber: typeof patch.nextOsNumber === 'number' && patch.nextOsNumber >= 1 ? Math.floor(patch.nextOsNumber) : current.nextOsNumber,
    budgetPrefix: typeof patch.budgetPrefix === 'string' && patch.budgetPrefix.trim() ? patch.budgetPrefix.trim().toUpperCase().slice(0, 10) : current.budgetPrefix,
    nextBudgetNumber: typeof patch.nextBudgetNumber === 'number' && patch.nextBudgetNumber >= 1 ? Math.floor(patch.nextBudgetNumber) : current.nextBudgetNumber,
    receiptPrefix: typeof patch.receiptPrefix === 'string' && patch.receiptPrefix.trim() ? patch.receiptPrefix.trim().toUpperCase().slice(0, 10) : current.receiptPrefix,
    nextReceiptNumber: typeof patch.nextReceiptNumber === 'number' && patch.nextReceiptNumber >= 1 ? Math.floor(patch.nextReceiptNumber) : current.nextReceiptNumber,
    checklistPrefix: typeof patch.checklistPrefix === 'string' && patch.checklistPrefix.trim() ? patch.checklistPrefix.trim().toUpperCase().slice(0, 10) : current.checklistPrefix,
    nextChecklistNumber: typeof patch.nextChecklistNumber === 'number' && patch.nextChecklistNumber >= 1 ? Math.floor(patch.nextChecklistNumber) : current.nextChecklistNumber,
    defaultVehicleTypes: Array.isArray(patch.defaultVehicleTypes) ? patch.defaultVehicleTypes.slice(0, 30).map((x) => String(x).trim()).filter(Boolean) : current.defaultVehicleTypes,
    defaultServices: Array.isArray(patch.defaultServices) ? patch.defaultServices.slice(0, 60).map((x) => String(x).trim()).filter(Boolean) : current.defaultServices,
    updatedAt: new Date().toISOString()
  };

  if (patch.street || patch.streetNumber || patch.neighborhood || patch.zipCode || patch.city || patch.state) {
    draft.address = buildCombinedAddress(draft);
  }

  db.orgSettings[orgId] = draft;
  org.displayName = draft.displayName || org.displayName;
  org.legalName = draft.legalName || org.legalName;
  org.cnpj = draft.cnpj || org.cnpj;
  org.updatedAt = draft.updatedAt;

  // Auto-update onboarding completion flags safely
  const ob = db.onboarding[orgId];
  if (ob) {
    if (draft.legalName && draft.cnpj && (draft.street || draft.address) && (draft.phone || draft.whatsapp)) {
      ob.steps.companyDataComplete = true;
    }
    if (draft.logoUrl || draft.primaryColor !== '#4f46e5') {
      ob.steps.brandingConfigured = true;
    }
    if (draft.documentHeader || draft.documentFooter || draft.osPrefix) {
      ob.steps.documentsConfigured = true;
    }
    ob.progressPercent = calcProgress(ob.steps);
    ob.updatedAt = draft.updatedAt;
  }

  persistSaasDb();
  return draft;
}

export function allocateNextDocumentNumber(
  orgId: string,
  docType: 'os' | 'budget' | 'receipt' | 'checklist'
): { number: number; prefix: string; formatted: string } {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  if (!org) throw new Error('Oficina não encontrada.');
  const settings = normalizeSettingsRecord(db.orgSettings[orgId], org);
  let num = 1;
  let prefix = 'OS';
  if (docType === 'os') {
    num = settings.nextOsNumber || 1;
    prefix = settings.osPrefix || 'OS';
    settings.nextOsNumber = num + 1;
  } else if (docType === 'budget') {
    num = settings.nextBudgetNumber || 1;
    prefix = settings.budgetPrefix || 'ORC';
    settings.nextBudgetNumber = num + 1;
  } else if (docType === 'receipt') {
    num = settings.nextReceiptNumber || 1;
    prefix = settings.receiptPrefix || 'REC';
    settings.nextReceiptNumber = num + 1;
  } else {
    num = settings.nextChecklistNumber || 1;
    prefix = settings.checklistPrefix || 'CHK';
    settings.nextChecklistNumber = num + 1;
  }
  settings.updatedAt = new Date().toISOString();
  db.orgSettings[orgId] = settings;
  persistSaasDb();
  const padded = String(num).padStart(4, '0');
  return { number: num, prefix, formatted: `${prefix}-${padded}` };
}

export interface CreateOrganizationInput {
  displayName: string;
  tradeName?: string;
  slug?: string;
  legalName?: string;
  cnpj?: string;
  ie?: string;
  im?: string;
  zipCode?: string;
  street?: string;
  streetNumber?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  address?: string;
  cityState?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  businessHours?: string;
  responsibleName?: string;
  documentContact?: string;
  logoUrl?: string;
  coverImageUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  osPrefix?: string;
  budgetPrefix?: string;
  receiptPrefix?: string;
  checklistPrefix?: string;
  documentHeader?: string;
  documentFooter?: string;
  defaultServices?: string[];
  initialEmployees?: { name: string; role: OrgRole; email?: string; phone?: string }[];
  planCode: PlanCode;
  isFounder?: boolean;
  status?: OrgStatus;
  onboardingStatus?: OnboardingStatus;
  saveAsDraft?: boolean;
  implementationFeeAmount?: number;
  implementationFeeStatus?: ImplementationFeeStatus;
  enabledModules?: ModuleKey[];
  ownerName?: string;
  ownerUsername?: string;
  ownerEmail?: string;
  ownerPassword?: string;
}

export function createOrganization(
  input: CreateOrganizationInput,
  actor: { id: string; name: string }
): {
  organization: Organization;
  settings: OrganizationSettings;
  subscription: Subscription;
  implementationFee: ImplementationFee;
  onboarding: OnboardingChecklist;
  owner: PublicSaasUser;
} {
  const db = loadSaasDb();
  const displayName = (input.displayName || input.tradeName || '').trim();
  if (!displayName) throw new Error('Nome de exibição ou nome fantasia da oficina é obrigatório.');

  const slug = normalizeSlug(input.slug || displayName);
  if (!slug || slug.length < 2) throw new Error('Código/slug da oficina inválido.');
  if (Object.values(db.organizations).some((o) => o.slug === slug)) {
    throw new Error(`Já existe uma oficina com o código "${slug}".`);
  }

  const isDraft = Boolean(input.saveAsDraft || input.status === 'DRAFT');
  const rawUsername = (input.ownerUsername || `admin.${slug.replace(/-/g, '')}`).trim().toLowerCase().replace(/[^a-z0-9._\-]/g, '');
  const ownerUsername = rawUsername.length >= 3 ? rawUsername : `owner.${crypto.randomBytes(2).toString('hex')}`;

  if (!isDraft && (!input.ownerPassword || input.ownerPassword.length < 8)) {
    throw new Error('A senha inicial do proprietário deve ter pelo menos 8 caracteres (ou salve como rascunho parcial).');
  }

  const commercialCfg = getCommercialConfig();
  const plan = getPlan(input.planCode || 'start');
  const isFounder = Boolean(input.isFounder || plan.code === 'founders');
  const currentFounders = Object.values(db.organizations).filter((o) => o.isFounder);
  const foundersLimit = commercialCfg.foundersLimit ?? 3;
  if (isFounder && currentFounders.length >= foundersLimit) {
    throw new Error(`Limite do Programa Fundadores atingido (máximo de ${foundersLimit} oficinas).`);
  }

  const nowDate = new Date();
  const now = nowDate.toISOString();
  const orgId = `org-${slug}-${crypto.randomBytes(3).toString('hex')}`;

  const enabledModules: ModuleKey[] =
    Array.isArray(input.enabledModules) && input.enabledModules.length > 0
      ? input.enabledModules.filter((m): m is ModuleKey => ALL_MODULES.includes(m))
      : [...plan.includedModules];

  if (!enabledModules.includes('dashboard')) enabledModules.unshift('dashboard');
  if (!enabledModules.includes('admin')) enabledModules.push('admin');

  const organization: Organization = {
    id: orgId,
    slug,
    displayName,
    legalName: (input.legalName || displayName).trim(),
    cnpj: (input.cnpj || '').trim(),
    status: input.status || (isDraft ? 'DRAFT' : isFounder ? 'ACTIVE' : 'TRIAL'),
    planCode: isFounder ? 'founders' : plan.code,
    isFounder,
    founderSlot: isFounder ? currentFounders.length + 1 : null,
    enabledModules,
    createdAt: now,
    updatedAt: now
  };

  const settings = normalizeSettingsRecord(
    {
      displayName,
      tradeName: input.tradeName || displayName,
      legalName: organization.legalName,
      cnpj: organization.cnpj,
      ie: input.ie || '',
      im: input.im || '',
      zipCode: input.zipCode || '',
      street: input.street || '',
      streetNumber: input.streetNumber || '',
      complement: input.complement || '',
      neighborhood: input.neighborhood || '',
      city: input.city || '',
      state: (input.state || '').toUpperCase().slice(0, 2),
      address: input.address || '',
      cityState: input.cityState || '',
      phone: input.phone || '',
      whatsapp: input.whatsapp || '',
      email: input.email || input.ownerEmail || '',
      website: input.website || '',
      businessHours: input.businessHours || '',
      responsibleName: input.responsibleName || input.ownerName || '',
      documentContact: input.documentContact || '',
      logoUrl: safeImageUrl(input.logoUrl, ''),
      coverImageUrl: safeImageUrl(input.coverImageUrl, ''),
      primaryColor: input.primaryColor,
      secondaryColor: input.secondaryColor,
      documentHeader: input.documentHeader || `${displayName} — Ordem de Serviço & Laudo Técnico`,
      documentFooter: input.documentFooter || `Obrigado pela preferência! • ${displayName}`,
      osPrefix: input.osPrefix || 'OS',
      budgetPrefix: input.budgetPrefix || 'ORC',
      receiptPrefix: input.receiptPrefix || 'REC',
      checklistPrefix: input.checklistPrefix || 'CHK',
      defaultServices: Array.isArray(input.defaultServices) && input.defaultServices.length > 0 ? input.defaultServices : undefined
    },
    organization
  );

  const founderMonths = commercialCfg.foundersFreeMonths ?? 12;
  const subscription: Subscription = {
    organizationId: orgId,
    planCode: organization.planCode,
    status: isFounder ? 'ACTIVE' : organization.status === 'ACTIVE' ? 'ACTIVE' : 'TRIAL',
    monthlyAmount: isFounder ? 0 : plan.monthlyPrice,
    isFounder,
    freeMonths: isFounder ? founderMonths : 0,
    founderStartedAt: isFounder ? now : null,
    founderEndsAt: isFounder ? addMonthsIso(nowDate, founderMonths) : null,
    trialEndsAt: isFounder ? null : addMonthsIso(nowDate, 1),
    currentPeriodStart: now,
    currentPeriodEnd: isFounder ? addMonthsIso(nowDate, founderMonths) : addMonthsIso(nowDate, 1),
    provider: 'manual',
    notes: isFounder
      ? `Programa Fundadores (#${organization.founderSlot}/${foundersLimit}) — ${founderMonths} meses de gratuidade.`
      : `Plano ${plan.name} criado durante o cadastro${isDraft ? ' (rascunho)' : ''}.`,
    updatedAt: now
  };

  const feeAmount =
    typeof input.implementationFeeAmount === 'number' && input.implementationFeeAmount >= 0
      ? input.implementationFeeAmount
      : isFounder
      ? 0
      : commercialCfg.defaultImplementationFee;
  const feeStatus: ImplementationFeeStatus =
    input.implementationFeeStatus || (isFounder || feeAmount === 0 ? 'WAIVED' : 'PENDING');

  const implementationFee: ImplementationFee = {
    organizationId: orgId,
    amount: feeAmount,
    status: feeStatus,
    paymentMethod: isFounder ? 'Isento (Fundador)' : 'PIX',
    paidAt: feeStatus === 'PAID' ? now : null,
    notes: isFounder ? 'Isenção do Programa Fundadores.' : 'Taxa de implementação separada da mensalidade.',
    updatedAt: now
  };

  const owner: SaasUser = {
    id: `usr-${crypto.randomBytes(6).toString('hex')}`,
    organizationId: orgId,
    username: ownerUsername,
    name: (input.ownerName || input.responsibleName || 'Proprietário').trim(),
    email: (input.ownerEmail || settings.email || '').trim().toLowerCase(),
    role: 'Dono',
    phone: settings.whatsapp || settings.phone,
    active: true,
    passwordHash: input.ownerPassword && input.ownerPassword.length >= 8
      ? hashPassword(input.ownerPassword)
      : createUnusablePasswordHash(),
    mustResetPassword: !(input.ownerPassword && input.ownerPassword.length >= 8),
    createdAt: now,
    updatedAt: now
  };

  const initialEmployeesList: Record<string, unknown>[] = [
    {
      id: owner.id,
      name: owner.name,
      role: owner.role,
      email: owner.email,
      phone: owner.phone || '',
      status: 'Ativo'
    }
  ];
  if (Array.isArray(input.initialEmployees)) {
    for (const emp of input.initialEmployees.slice(0, 20)) {
      if (!emp?.name?.trim()) continue;
      initialEmployeesList.push({
        id: `emp-${crypto.randomBytes(4).toString('hex')}`,
        name: emp.name.trim(),
        role: emp.role || 'Mecânico',
        email: (emp.email || '').trim(),
        phone: (emp.phone || '').trim(),
        status: 'Ativo'
      });
    }
  }

  const steps: OnboardingChecklist['steps'] = {
    ...DEFAULT_ONBOARDING_STEPS,
    orgCreated: true,
    companyDataComplete: Boolean(organization.legalName && organization.cnpj && (settings.street || settings.address) && (settings.phone || settings.whatsapp)),
    brandingConfigured: Boolean(settings.logoUrl || settings.primaryColor !== '#4f46e5'),
    documentsConfigured: Boolean(settings.osPrefix && settings.documentHeader),
    ownerAccountActive: Boolean(input.ownerPassword && input.ownerPassword.length >= 8),
    teamInvited: initialEmployeesList.length > 1,
    servicesAndInventorySeeded: Array.isArray(input.defaultServices) && input.defaultServices.length > 0,
    implementationFeeRecorded: true,
    subscriptionLinked: true
  };

  const onboarding: OnboardingChecklist = {
    organizationId: orgId,
    status: input.onboardingStatus || (isDraft ? 'AWAITING_INFO' : isFounder ? 'ACTIVE' : 'CONFIGURING'),
    steps,
    progressPercent: calcProgress(steps),
    notes: '',
    updatedAt: now
  };

  db.organizations[orgId] = organization;
  db.orgSettings[orgId] = settings;
  db.subscriptions[orgId] = subscription;
  db.implementationFees[orgId] = implementationFee;
  db.onboarding[orgId] = onboarding;
  db.users[owner.id] = owner;
  db.orgData[orgId] = {
    clients: [],
    vehicles: [],
    orders: [],
    parts: [],
    suppliers: [],
    employees: initialEmployeesList,
    budgets: [],
    checklists: [],
    appointments: [],
    boxes: [],
    notifications: [],
    admin_logs: [],
    admin_accesses: [],
    financial_records: [],
    fiscal_invoices: []
  };

  // If fee > 0, also create initial billing payment record in ledger
  if (feeAmount > 0 && feeStatus !== 'WAIVED') {
    db.payments.unshift({
      id: `pay-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      organizationId: orgId,
      kind: 'IMPLEMENTATION_FEE',
      description: `Taxa de implementação — ${organization.displayName}`,
      amount: feeAmount,
      status: feeStatus === 'PAID' ? 'APPROVED' : 'PENDING',
      provider: 'manual',
      paymentMethod: implementationFee.paymentMethod,
      dueDate: addMonthsIso(nowDate, 0),
      paidAt: feeStatus === 'PAID' ? now : null,
      notes: 'Gerada automaticamente no cadastro da oficina.',
      createdAt: now,
      updatedAt: now
    });
  }

  recordAuditLog({
    scope: 'platform',
    organizationId: orgId,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: isDraft ? 'ORGANIZATION_DRAFT_CREATED' : 'ORGANIZATION_CREATED',
    target: `${organization.displayName} (${organization.slug})`,
    details: `Plano: ${organization.planCode}${isFounder ? ' [Fundadora #' + organization.founderSlot + ']' : ''}, status: ${organization.status}, implementação: R$ ${feeAmount.toFixed(2)}.`
  });

  return {
    organization,
    settings,
    subscription,
    implementationFee,
    onboarding,
    owner: sanitizeUser(owner)
  };
}

export function updateOrganization(
  orgId: string,
  patch: {
    displayName?: string;
    legalName?: string;
    cnpj?: string;
    status?: OrgStatus;
    suspensionReason?: string;
    enabledModules?: ModuleKey[];
  },
  actor: { id: string; name: string }
): Organization {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  if (!org) throw new Error('Oficina não encontrada.');

  if (typeof patch.displayName === 'string' && patch.displayName.trim()) {
    org.displayName = patch.displayName.trim().slice(0, 120);
    if (db.orgSettings[orgId]) db.orgSettings[orgId].displayName = org.displayName;
  }
  if (typeof patch.legalName === 'string') {
    org.legalName = patch.legalName.trim().slice(0, 160);
    if (db.orgSettings[orgId]) db.orgSettings[orgId].legalName = org.legalName;
  }
  if (typeof patch.cnpj === 'string') {
    org.cnpj = patch.cnpj.trim().slice(0, 32);
    if (db.orgSettings[orgId]) db.orgSettings[orgId].cnpj = org.cnpj;
  }
  if (patch.status && ['DRAFT', 'TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED'].includes(patch.status)) {
    org.status = patch.status;
  }
  if (typeof patch.suspensionReason === 'string') {
    org.suspensionReason = patch.suspensionReason.trim().slice(0, 300);
  }
  if (Array.isArray(patch.enabledModules)) {
    const clean = patch.enabledModules.filter((m): m is ModuleKey => ALL_MODULES.includes(m));
    if (!clean.includes('dashboard')) clean.unshift('dashboard');
    if (!clean.includes('admin')) clean.push('admin');
    org.enabledModules = Array.from(new Set(clean));
  }
  org.updatedAt = new Date().toISOString();

  recordAuditLog({
    scope: 'platform',
    organizationId: orgId,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: patch.status === 'SUSPENDED' ? 'ORGANIZATION_SUSPENDED' : 'ORGANIZATION_UPDATED',
    target: `${org.displayName} (${org.slug})`,
    details: `Status: ${org.status}${patch.suspensionReason ? ' | Motivo: ' + patch.suspensionReason : ''}`
  });

  return org;
}

export function updateSubscription(
  orgId: string,
  patch: {
    planCode?: PlanCode;
    status?: SubscriptionStatus;
    monthlyAmount?: number;
    notes?: string;
    isFounder?: boolean;
    founderStartedAt?: string | null;
    founderEndsAt?: string | null;
  },
  actor: { id: string; name: string }
): Subscription {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  const sub = db.subscriptions[orgId];
  if (!org || !sub) throw new Error('Oficina ou assinatura não encontrada.');

  if (patch.planCode) {
    const plan = getPlan(patch.planCode);
    const wantsFounder = patch.isFounder ?? plan.code === 'founders';
    if (wantsFounder && !org.isFounder) {
      const foundersCount = Object.values(db.organizations).filter((o) => o.isFounder).length;
      if (foundersCount >= 3) {
        throw new Error('Limite do Programa Fundadores atingido (máximo de 3 oficinas).');
      }
      org.isFounder = true;
      org.founderSlot = foundersCount + 1;
      sub.freeMonths = 12;
      sub.founderStartedAt = new Date().toISOString();
      sub.founderEndsAt = addMonthsIso(new Date(), 12);
      sub.currentPeriodEnd = sub.founderEndsAt;
    } else if (!wantsFounder && org.isFounder) {
      org.isFounder = false;
      org.founderSlot = null;
      sub.freeMonths = 0;
      sub.founderStartedAt = null;
      sub.founderEndsAt = null;
    }
    sub.planCode = wantsFounder ? 'founders' : plan.code;
    org.planCode = sub.planCode;
    sub.isFounder = org.isFounder;
    sub.monthlyAmount = typeof patch.monthlyAmount === 'number' ? Math.max(0, patch.monthlyAmount) : plan.monthlyPrice;
  } else if (typeof patch.monthlyAmount === 'number') {
    sub.monthlyAmount = Math.max(0, patch.monthlyAmount);
  }

  if (patch.status) {
    sub.status = patch.status;
  }
  if (typeof patch.notes === 'string') {
    sub.notes = patch.notes.trim().slice(0, 500);
  }
  if (patch.founderStartedAt !== undefined) {
    sub.founderStartedAt = patch.founderStartedAt;
  }
  if (patch.founderEndsAt !== undefined) {
    sub.founderEndsAt = patch.founderEndsAt;
    if (patch.founderEndsAt && sub.isFounder) {
      sub.currentPeriodEnd = patch.founderEndsAt;
    }
  }
  sub.updatedAt = new Date().toISOString();
  org.updatedAt = sub.updatedAt;

  recordAuditLog({
    scope: 'platform',
    organizationId: orgId,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'SUBSCRIPTION_UPDATED',
    target: `${org.displayName} (${org.slug})`,
    details: `Plano: ${sub.planCode}, Status: ${sub.status}, Valor: R$ ${sub.monthlyAmount.toFixed(2)}`
  });

  return sub;
}

export function updateOnboarding(
  orgId: string,
  stepsPatch: Partial<OnboardingChecklist['steps']>,
  notes?: string,
  status?: OnboardingStatus
): OnboardingChecklist {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  if (!org) throw new Error('Oficina não encontrada.');
  const ob = normalizeOnboardingRecord(db.onboarding[orgId], org);
  ob.steps = {
    ...ob.steps,
    ...stepsPatch,
    orgCreated: true
  };
  if (status && VALID_ONBOARDING_STATUSES.includes(status)) {
    ob.status = status;
  }
  ob.progressPercent = calcProgress(ob.steps);
  if (typeof notes === 'string') ob.notes = notes.trim().slice(0, 500);
  ob.updatedAt = new Date().toISOString();
  db.onboarding[orgId] = ob;
  persistSaasDb();
  return ob;
}

// ============================================================
// IMPLEMENTATION FEE & PAYMENT LEDGER (Strictly isolated by orgId)
// Separate from monthly subscription; ready for future Cakto webhook
// ============================================================
export function updateImplementationFee(
  orgId: string,
  patch: {
    amount?: number;
    status?: ImplementationFeeStatus;
    paymentMethod?: string;
    paidAt?: string | null;
    externalReference?: string;
    notes?: string;
  },
  actor: { id: string; name: string }
): ImplementationFee {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  if (!org) throw new Error('Oficina não encontrada.');
  const fee = ensureImplementationFeeRecord(db, org);
  if (typeof patch.amount === 'number' && patch.amount >= 0) fee.amount = Math.round(patch.amount * 100) / 100;
  if (patch.status && ['PENDING', 'PAID', 'WAIVED'].includes(patch.status)) {
    fee.status = patch.status;
    if (patch.status === 'PAID' && !fee.paidAt) fee.paidAt = patch.paidAt || new Date().toISOString();
    if (patch.status !== 'PAID') fee.paidAt = null;
  }
  if (typeof patch.paymentMethod === 'string') fee.paymentMethod = patch.paymentMethod.trim().slice(0, 60);
  if (typeof patch.externalReference === 'string') fee.externalReference = patch.externalReference.trim().slice(0, 120);
  if (typeof patch.notes === 'string') fee.notes = patch.notes.trim().slice(0, 400);
  if (typeof patch.paidAt === 'string' && patch.paidAt) fee.paidAt = patch.paidAt;
  fee.updatedAt = new Date().toISOString();
  db.implementationFees[orgId] = fee;

  if (db.onboarding[orgId]) {
    db.onboarding[orgId].steps.implementationFeeRecorded = true;
    db.onboarding[orgId].progressPercent = calcProgress(db.onboarding[orgId].steps);
  }

  recordAuditLog({
    scope: 'platform',
    organizationId: orgId,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'IMPLEMENTATION_FEE_UPDATED',
    target: `${org.displayName} (${org.slug})`,
    details: `Taxa: R$ ${fee.amount.toFixed(2)} | Status: ${fee.status}`
  });
  return fee;
}

export function listOrgPayments(orgId: string): BillingPayment[] {
  const db = loadSaasDb();
  return db.payments
    .filter((p) => p.organizationId === orgId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function createBillingPayment(
  orgId: string,
  input: {
    kind: PaymentKind;
    description: string;
    amount: number;
    status?: BillingPaymentStatus;
    paymentMethod?: string;
    dueDate?: string | null;
    paidAt?: string | null;
    externalId?: string;
    notes?: string;
  },
  actor: { id: string; name: string }
): BillingPayment {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  if (!org) throw new Error('Oficina não encontrada.');
  const amount = Math.round(Math.max(0, Number(input.amount) || 0) * 100) / 100;
  if (amount <= 0) throw new Error('Informe um valor de pagamento maior que zero.');

  const now = new Date().toISOString();
  const status: BillingPaymentStatus =
    input.status && ['PENDING', 'APPROVED', 'REFUSED', 'CANCELLED', 'OVERDUE'].includes(input.status)
      ? input.status
      : 'PENDING';

  const payment: BillingPayment = {
    id: `pay-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    organizationId: orgId,
    kind: input.kind === 'IMPLEMENTATION_FEE' ? 'IMPLEMENTATION_FEE' : 'SUBSCRIPTION',
    description: (input.description || (input.kind === 'IMPLEMENTATION_FEE' ? 'Taxa de implementação' : 'Mensalidade AUREVON Auto')).trim().slice(0, 180),
    amount,
    status,
    provider: 'manual',
    paymentMethod: (input.paymentMethod || 'PIX').trim().slice(0, 60),
    externalId: input.externalId ? String(input.externalId).trim().slice(0, 120) : undefined,
    dueDate: input.dueDate || null,
    paidAt: status === 'APPROVED' ? input.paidAt || now : null,
    notes: (input.notes || '').trim().slice(0, 400),
    createdAt: now,
    updatedAt: now
  };
  db.payments.unshift(payment);

  // Sync implementation fee status automatically when payment is approved
  if (payment.kind === 'IMPLEMENTATION_FEE' && status === 'APPROVED') {
    const fee = ensureImplementationFeeRecord(db, org);
    fee.status = 'PAID';
    fee.amount = amount;
    fee.paidAt = payment.paidAt;
    fee.paymentMethod = payment.paymentMethod;
    fee.updatedAt = now;
  }

  recordAuditLog({
    scope: 'platform',
    organizationId: orgId,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'BILLING_PAYMENT_RECORDED',
    target: `${org.displayName} (${payment.kind})`,
    details: `R$ ${payment.amount.toFixed(2)} | Status: ${payment.status} | Método: ${payment.paymentMethod}`
  });
  return payment;
}

export function updateBillingPaymentStatus(
  orgId: string,
  paymentId: string,
  status: BillingPaymentStatus,
  actor: { id: string; name: string },
  notes?: string
): BillingPayment {
  const db = loadSaasDb();
  const payment = db.payments.find((p) => p.id === paymentId && p.organizationId === orgId);
  if (!payment) throw new Error('Pagamento não encontrado para esta oficina.');
  if (!['PENDING', 'APPROVED', 'REFUSED', 'CANCELLED', 'OVERDUE'].includes(status)) {
    throw new Error('Status de pagamento inválido.');
  }
  const now = new Date().toISOString();
  payment.status = status;
  if (status === 'APPROVED') payment.paidAt = payment.paidAt || now;
  if (status !== 'APPROVED') payment.paidAt = null;
  if (typeof notes === 'string') payment.notes = notes.trim().slice(0, 400);
  payment.updatedAt = now;

  if (payment.kind === 'IMPLEMENTATION_FEE' && status === 'APPROVED') {
    const org = db.organizations[orgId];
    if (org) {
      const fee = ensureImplementationFeeRecord(db, org);
      fee.status = 'PAID';
      fee.paidAt = payment.paidAt;
      fee.updatedAt = now;
    }
  }

  recordAuditLog({
    scope: 'platform',
    organizationId: orgId,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'BILLING_PAYMENT_STATUS_UPDATED',
    target: payment.id,
    details: `Novo status: ${status} | R$ ${payment.amount.toFixed(2)}`
  });
  return payment;
}

export function getOrgBillingSummary(orgId: string) {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  if (!org) throw new Error('Oficina não encontrada.');
  const settings = db.orgSettings[orgId];
  const subscription = normalizeSubscriptionRecord(db.subscriptions[orgId], org);
  const implementationFee = ensureImplementationFeeRecord(db, org);
  const payments = listOrgPayments(orgId);
  const plan = getPlan(subscription.planCode);
  const cfg = getCommercialConfig();
  return {
    organizationId: orgId,
    plan,
    subscription,
    implementationFee,
    payments,
    gatewayStatus: cfg.gatewayStatus,
    caktoCheckoutUrl: buildCaktoCheckoutUrl(cfg.caktoSubscriptionCheckoutUrl, org, settings, 'SUBSCRIPTION'),
    caktoImplementationCheckoutUrl: buildCaktoCheckoutUrl(cfg.caktoImplementationCheckoutUrl, org, settings, 'IMPLEMENTATION_FEE')
  };
}

export interface CaktoWebhookResult {
  handled: boolean;
  duplicate?: boolean;
  unmatched?: boolean;
  organizationId?: string;
  event: string;
  paymentId?: string;
  detail: string;
}

function findOrgFromCaktoPayload(db: SaasDatabase, data: Record<string, any>): { org: Organization | null; kind: PaymentKind } {
  const rawSck = String(data.sck || data.src || data.tracking?.sck || data.metadata?.sck || '').trim();
  const rawExt = String(data.external_id || data.externalId || data.metadata?.organizationId || '').trim();
  let kind: PaymentKind = 'SUBSCRIPTION';

  if (rawSck) {
    if (rawSck.endsWith('_impl')) kind = 'IMPLEMENTATION_FEE';
    const match = rawSck.match(/^org_([a-z0-9-]+?)(?:_(sub|impl))?$/i);
    if (match) {
      const slug = match[1].toLowerCase();
      const found = Object.values(db.organizations).find((o) => o.slug === slug);
      if (found) return { org: found, kind };
    }
    const directById = db.organizations[rawSck];
    if (directById) return { org: directById, kind };
  }

  if (rawExt && db.organizations[rawExt]) {
    return { org: db.organizations[rawExt], kind };
  }

  const productName = String(data.product?.name || data.offer?.name || '').toLowerCase();
  if (productName.includes('implementa') || productName.includes('implanta')) {
    kind = 'IMPLEMENTATION_FEE';
  }

  const customerEmail = String(data.customer?.email || '').trim().toLowerCase();
  if (customerEmail) {
    const bySettingsEmail = Object.values(db.orgSettings).find((s) => (s.email || '').trim().toLowerCase() === customerEmail);
    if (bySettingsEmail && db.organizations[bySettingsEmail.organizationId]) {
      return { org: db.organizations[bySettingsEmail.organizationId], kind };
    }
    const byOwnerEmail = Object.values(db.users).find(
      (u) => u.role === 'Dono' && (u.email || '').trim().toLowerCase() === customerEmail
    );
    if (byOwnerEmail && db.organizations[byOwnerEmail.organizationId]) {
      return { org: db.organizations[byOwnerEmail.organizationId], kind };
    }
  }

  const docDigits = String(data.customer?.docNumber || data.customer?.document || '').replace(/\D/g, '');
  if (docDigits.length === 14) {
    const byCnpj = Object.values(db.organizations).find((o) => (o.cnpj || '').replace(/\D/g, '') === docDigits);
    if (byCnpj) return { org: byCnpj, kind };
  }

  return { org: null, kind };
}

export function processCaktoWebhookEvent(eventRaw: string, dataRaw: unknown): CaktoWebhookResult {
  const db = loadSaasDb();
  const event = String(eventRaw || '').trim().toLowerCase();
  const data = dataRaw && typeof dataRaw === 'object' ? (dataRaw as Record<string, any>) : {};
  const externalId = String(data.id || data.refId || data.subscription_id || '').trim();
  const dedupeKey = externalId ? `cakto:${event}:${externalId}` : '';

  if (dedupeKey && db.processedWebhookEvents[dedupeKey]) {
    return { handled: true, duplicate: true, event, detail: 'Evento já processado anteriormente (idempotência).' };
  }

  const { org, kind } = findOrgFromCaktoPayload(db, data);
  const amount = Number(data.amount ?? data.offer?.price ?? 0) || 0;
  const paymentMethod = String(data.paymentMethodName || data.paymentMethod || 'Cakto').slice(0, 60);
  const nowDate = new Date();
  const now = nowDate.toISOString();

  if (!org) {
    if (dedupeKey) db.processedWebhookEvents[dedupeKey] = now;
    recordAuditLog({
      scope: 'platform',
      organizationId: null,
      actorId: 'cakto-webhook',
      actorName: 'Cakto Webhook',
      actorRole: 'GATEWAY',
      action: 'CAKTO_WEBHOOK_UNMATCHED',
      target: externalId || event,
      details: `Evento ${event} (R$ ${amount.toFixed(2)}) sem oficina correspondente (email=${data.customer?.email || '-'}, sck=${data.sck || data.src || '-'}).`
    });
    return { handled: false, unmatched: true, event, detail: 'Oficina não localizada para este evento; registrado para auditoria.' };
  }

  const sub = normalizeSubscriptionRecord(db.subscriptions[org.id], org);
  const existingPay = externalId
    ? db.payments.find((p) => p.organizationId === org.id && p.externalId === externalId)
    : undefined;

  const upsertPayment = (status: BillingPaymentStatus, description: string): BillingPayment => {
    if (existingPay) {
      existingPay.status = status;
      existingPay.amount = amount > 0 ? amount : existingPay.amount;
      existingPay.provider = 'cakto';
      existingPay.paymentMethod = paymentMethod;
      if (status === 'APPROVED') existingPay.paidAt = data.paidAt || now;
      existingPay.updatedAt = now;
      return existingPay;
    }
    const created: BillingPayment = {
      id: `pay-ck-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      organizationId: org.id,
      kind,
      description,
      amount: amount > 0 ? amount : kind === 'IMPLEMENTATION_FEE' ? ensureImplementationFeeRecord(db, org).amount : sub.monthlyAmount,
      status,
      provider: 'cakto',
      paymentMethod,
      externalId: externalId || undefined,
      dueDate: data.dueDate || null,
      paidAt: status === 'APPROVED' ? data.paidAt || now : null,
      notes: `Cakto evento: ${event}${data.product?.name ? ` • ${data.product.name}` : ''}`.slice(0, 400),
      createdAt: now,
      updatedAt: now
    };
    db.payments.unshift(created);
    return created;
  };

  let paymentId: string | undefined;
  let detail = `Evento ${event} aplicado à oficina ${org.displayName}.`;

  switch (event) {
    case 'purchase_approved':
    case 'subscription_renewed': {
      const p = upsertPayment(
        'APPROVED',
        kind === 'IMPLEMENTATION_FEE'
          ? 'Taxa de implementação (Cakto)'
          : event === 'subscription_renewed'
          ? 'Renovação mensal AUREVON Auto (Cakto)'
          : 'Assinatura AUREVON Auto (Cakto)'
      );
      paymentId = p.id;
      if (kind === 'IMPLEMENTATION_FEE') {
        const fee = ensureImplementationFeeRecord(db, org);
        fee.status = 'PAID';
        fee.amount = p.amount;
        fee.paidAt = p.paidAt;
        fee.paymentMethod = paymentMethod;
        fee.externalReference = externalId || fee.externalReference;
        fee.updatedAt = now;
        const ob = db.onboarding[org.id];
        if (ob) {
          ob.steps.implementationFeeRecorded = true;
          ob.progressPercent = calcProgress(ob.steps);
          ob.updatedAt = now;
        }
      } else {
        sub.status = 'ACTIVE';
        sub.provider = 'cakto';
        if (externalId) sub.externalSubscriptionId = sub.externalSubscriptionId || externalId;
        if (amount > 0 && !sub.isFounder) sub.monthlyAmount = amount;
        const base = sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) > nowDate ? new Date(sub.currentPeriodEnd) : nowDate;
        sub.currentPeriodStart = now;
        sub.currentPeriodEnd = addMonthsIso(base, 1);
        sub.updatedAt = now;
        db.subscriptions[org.id] = sub;
        if (org.status === 'TRIAL' || org.status === 'PAST_DUE' || org.status === 'DRAFT') {
          org.status = 'ACTIVE';
          org.updatedAt = now;
        }
      }
      break;
    }
    case 'subscription_created': {
      sub.provider = 'cakto';
      if (externalId) sub.externalSubscriptionId = externalId;
      sub.updatedAt = now;
      db.subscriptions[org.id] = sub;
      break;
    }
    case 'pix_gerado':
    case 'boleto_gerado':
    case 'picpay_gerado':
    case 'openfinance_nubank_gerado': {
      const p = upsertPayment('PENDING', `Aguardando pagamento (${event.replace('_gerado', '').toUpperCase()}) — Cakto`);
      paymentId = p.id;
      break;
    }
    case 'purchase_refused': {
      const p = upsertPayment('REFUSED', 'Pagamento recusado (Cakto)');
      paymentId = p.id;
      break;
    }
    case 'subscription_late': {
      sub.status = 'PAST_DUE';
      sub.provider = 'cakto';
      sub.updatedAt = now;
      db.subscriptions[org.id] = sub;
      if (org.status === 'ACTIVE') {
        org.status = 'PAST_DUE';
        org.updatedAt = now;
      }
      const p = upsertPayment('OVERDUE', 'Assinatura em atraso (Cakto)');
      paymentId = p.id;
      break;
    }
    case 'subscription_canceled':
    case 'refund':
    case 'chargeback': {
      if (kind !== 'IMPLEMENTATION_FEE') {
        sub.status = 'CANCELLED';
        sub.provider = 'cakto';
        sub.updatedAt = now;
        db.subscriptions[org.id] = sub;
      }
      const p = upsertPayment('CANCELLED', `Cakto: ${event}`);
      paymentId = p.id;
      break;
    }
    default: {
      detail = `Evento ${event} registrado sem alteração de status.`;
    }
  }

  if (dedupeKey) db.processedWebhookEvents[dedupeKey] = now;
  recordAuditLog({
    scope: 'platform',
    organizationId: org.id,
    actorId: 'cakto-webhook',
    actorName: 'Cakto Webhook',
    actorRole: 'GATEWAY',
    action: `CAKTO_${event.toUpperCase()}`,
    target: `${org.displayName} (${externalId || '-'})`,
    details: `R$ ${amount.toFixed(2)} | ${paymentMethod} | ${detail}`
  });
  return { handled: true, organizationId: org.id, event, paymentId, detail };
}

// ============================================================
// USERS (Strictly scoped by organizationId)
// ============================================================
export function listOrgUsers(orgId: string): PublicSaasUser[] {
  const db = loadSaasDb();
  return Object.values(db.users)
    .filter((u) => u.organizationId === orgId)
    .map(sanitizeUser);
}

export function getOrgUserById(orgId: string, userId: string): SaasUser | null {
  const db = loadSaasDb();
  const user = db.users[userId];
  if (!user || user.organizationId !== orgId) return null;
  return user;
}

export function authenticateOrgUser(
  orgSlug: string,
  identifier: string,
  password: string
): { user: SaasUser; organization: Organization } | null {
  const org = getOrganizationBySlug(orgSlug);
  if (!org) return null;
  const db = loadSaasDb();
  const norm = (identifier || '').trim().toLowerCase();
  const user = Object.values(db.users).find(
    (u) =>
      u.organizationId === org.id &&
      u.active &&
      (u.username.toLowerCase() === norm || (u.email && u.email.toLowerCase() === norm))
  );
  if (!user) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  user.lastLoginAt = new Date().toISOString();
  persistSaasDb();
  return { user, organization: org };
}

export function createOrgUser(
  orgId: string,
  input: { username: string; name: string; email?: string; phone?: string; role: OrgRole; password: string }
): PublicSaasUser {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  if (!org) throw new Error('Oficina não encontrada.');

  const username = (input.username || '').trim().toLowerCase().replace(/[^a-z0-9._\-]/g, '');
  if (!username || username.length < 3) throw new Error('Login inválido (mínimo 3 caracteres).');
  if (!input.password || input.password.length < 8) throw new Error('A senha deve ter pelo menos 8 caracteres.');

  const duplicate = Object.values(db.users).some(
    (u) => u.organizationId === orgId && u.username.toLowerCase() === username
  );
  if (duplicate) throw new Error(`Já existe um usuário com login "${username}" nesta oficina.`);

  const plan = getPlan(org.planCode);
  const currentUsers = Object.values(db.users).filter((u) => u.organizationId === orgId && u.active).length;
  if (currentUsers >= plan.maxUsers) {
    throw new Error(`Limite de ${plan.maxUsers} usuários ativos atingido no plano ${plan.name}.`);
  }

  const now = new Date().toISOString();
  const user: SaasUser = {
    id: `usr-${crypto.randomBytes(6).toString('hex')}`,
    organizationId: orgId,
    username,
    name: (input.name || username).trim(),
    email: (input.email || '').trim().toLowerCase(),
    phone: (input.phone || '').trim(),
    role: input.role,
    active: true,
    passwordHash: hashPassword(input.password),
    mustResetPassword: false,
    createdAt: now,
    updatedAt: now
  };
  db.users[user.id] = user;
  persistSaasDb();
  return sanitizeUser(user);
}

export function updateOrgUser(
  orgId: string,
  userId: string,
  patch: { name?: string; email?: string; phone?: string; role?: OrgRole; active?: boolean; newPassword?: string; mustResetPassword?: boolean }
): PublicSaasUser {
  const user = getOrgUserById(orgId, userId);
  if (!user) throw new Error('Usuário não encontrado nesta oficina.');
  if (typeof patch.name === 'string' && patch.name.trim()) user.name = patch.name.trim();
  if (typeof patch.email === 'string') user.email = patch.email.trim().toLowerCase();
  if (typeof patch.phone === 'string') user.phone = patch.phone.trim();
  if (patch.role) user.role = patch.role;
  if (typeof patch.active === 'boolean') user.active = patch.active;
  if (typeof patch.newPassword === 'string' && patch.newPassword.length > 0) {
    if (patch.newPassword.length < 8) throw new Error('Nova senha deve ter pelo menos 8 caracteres.');
    user.passwordHash = hashPassword(patch.newPassword);
    user.mustResetPassword = patch.mustResetPassword ?? false;
  }
  user.updatedAt = new Date().toISOString();
  persistSaasDb();
  return sanitizeUser(user);
}

export function deleteOrgUser(orgId: string, userId: string): void {
  const db = loadSaasDb();
  const user = getOrgUserById(orgId, userId);
  if (!user) throw new Error('Usuário não encontrado nesta oficina.');
  if (user.role === 'Dono') {
    const owners = Object.values(db.users).filter((u) => u.organizationId === orgId && u.role === 'Dono' && u.active);
    if (owners.length <= 1) {
      throw new Error('Não é possível remover o único Dono ativo da oficina.');
    }
  }
  delete db.users[userId];
  persistSaasDb();
}

export function resetOwnerPassword(
  orgId: string,
  newPassword: string,
  actor: { id: string; name: string },
  targetUsername?: string
): PublicSaasUser {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  if (!org) throw new Error('Oficina não encontrada.');
  if (!newPassword || newPassword.length < 8) {
    throw new Error('A nova senha temporária deve ter pelo menos 8 caracteres.');
  }

  let target: SaasUser | undefined;
  if (targetUsername) {
    target = Object.values(db.users).find(
      (u) => u.organizationId === orgId && u.username.toLowerCase() === targetUsername.toLowerCase()
    );
  }
  if (!target) {
    target = Object.values(db.users).find((u) => u.organizationId === orgId && u.role === 'Dono');
  }
  if (!target) throw new Error('Nenhum usuário proprietário encontrado nesta oficina.');

  target.passwordHash = hashPassword(newPassword);
  target.mustResetPassword = true;
  target.updatedAt = new Date().toISOString();

  recordAuditLog({
    scope: 'platform',
    organizationId: orgId,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'USER_PASSWORD_RESET',
    target: `${org.slug}/${target.username}`,
    details: 'Senha temporária definida; troca obrigatória no próximo acesso.'
  });

  return sanitizeUser(target);
}

// ============================================================
// LGPD SUPPORT ACCESS GRANTS
// ============================================================
export function grantSupportAccess(
  orgId: string,
  reason: string,
  durationMinutes: number,
  admin: { id: string; email: string }
): SupportAccessGrant {
  const db = loadSaasDb();
  const org = db.organizations[orgId];
  if (!org) throw new Error('Oficina não encontrada.');
  const cleanReason = (reason || '').trim();
  if (cleanReason.length < 10) {
    throw new Error('Descreva o motivo do suporte técnico (mínimo 10 caracteres).');
  }
  const minutes = Math.min(Math.max(Number(durationMinutes) || 60, 15), 240);
  const now = new Date();
  const expires = new Date(now.getTime() + minutes * 60 * 1000);
  const grant: SupportAccessGrant = {
    id: `sup-${crypto.randomBytes(5).toString('hex')}`,
    organizationId: orgId,
    requestedByAdminId: admin.id,
    requestedByAdminEmail: admin.email,
    reason: cleanReason,
    grantedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
    active: true
  };
  db.supportGrants.unshift(grant);
  recordAuditLog({
    scope: 'platform',
    organizationId: orgId,
    actorId: admin.id,
    actorName: admin.email,
    actorRole: 'PLATFORM_ADMIN',
    action: 'SUPPORT_ACCESS_GRANTED',
    target: `${org.displayName} (${org.slug})`,
    details: `Duração: ${minutes}min | Motivo: ${cleanReason}`
  });
  return grant;
}

// ============================================================
// TENANT-SCOPED DATA OPERATIONS (Zero fallback to other orgs)
// ============================================================
export function getAllOrgData(orgId: string): Record<string, unknown> {
  const db = loadSaasDb();
  if (!db.organizations[orgId]) {
    throw new Error('Oficina não encontrada.');
  }
  return db.orgData[orgId] || {};
}

export function getOrgCollection<T = unknown>(orgId: string, key: string, fallback: T): T {
  const cleanKey = sanitizeCollectionKey(key);
  if (!cleanKey) return fallback;
  const db = loadSaasDb();
  const bucket = db.orgData[orgId];
  if (!bucket || typeof bucket[cleanKey] === 'undefined') return fallback;
  return bucket[cleanKey] as T;
}

export function setOrgCollection(orgId: string, key: string, value: unknown): string {
  const cleanKey = sanitizeCollectionKey(key);
  if (!cleanKey) {
    throw new Error('Chave de coleção inválida ou reservada.');
  }
  const db = loadSaasDb();
  if (!db.organizations[orgId]) {
    throw new Error('Oficina não encontrada.');
  }
  if (!db.orgData[orgId]) {
    db.orgData[orgId] = {};
  }
  db.orgData[orgId][cleanKey] = value;
  persistSaasDb();
  return cleanKey;
}

export function getPublicOrgAppointmentsBucket(orgSlug: string, appointment: Record<string, unknown>): {
  orgId: string;
  key: string;
  saved: Record<string, unknown>;
} {
  const org = getOrganizationBySlug(orgSlug);
  if (!org) throw new Error('Oficina não encontrada.');
  if (org.status === 'SUSPENDED') throw new Error('Esta oficina não está aceitando agendamentos no momento.');
  const existing = getOrgCollection<Record<string, unknown>[]>(org.id, 'appointments', []);
  const list = Array.isArray(existing) ? existing : [];
  const next = [appointment, ...list].slice(0, 500);
  setOrgCollection(org.id, 'appointments', next);
  return { orgId: org.id, key: 'appointments', saved: appointment };
}

// ============================================================
// PLATFORM OVERVIEW (Metadata-only KPIs — LGPD safe!)
// ============================================================
export function getPlatformOverview() {
  const db = loadSaasDb();
  const orgs = Object.values(db.organizations);
  const subs = Object.values(db.subscriptions);
  const fees = Object.values(db.implementationFees);
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

  const totalOrgs = orgs.length;
  const draftOrgs = orgs.filter((o) => o.status === 'DRAFT').length;
  const activeOrgs = orgs.filter((o) => o.status === 'ACTIVE').length;
  const trialOrgs = orgs.filter((o) => o.status === 'TRIAL').length;
  const suspendedOrgs = orgs.filter((o) => o.status === 'SUSPENDED').length;
  const pastDueOrgs = orgs.filter((o) => o.status === 'PAST_DUE').length;
  const founderOrgs = orgs.filter((o) => o.isFounder).length;
  const activeSubscriptions = subs.filter((s) => s.status === 'ACTIVE').length;
  const payingOrgs = subs.filter((s) => s.status === 'ACTIVE' && s.monthlyAmount > 0).length;
  const mrr = subs
    .filter((s) => s.status === 'ACTIVE' && !s.isFounder)
    .reduce((sum, s) => sum + (Number(s.monthlyAmount) || 0), 0);

  const implementationRevenuePaid = fees
    .filter((f) => f.status === 'PAID')
    .reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
  const implementationRevenuePending = fees
    .filter((f) => f.status === 'PENDING')
    .reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
  const newOrgsLast30Days = orgs.filter((o) => new Date(o.createdAt).getTime() >= thirtyDaysAgo).length;

  const detailedOrgs = orgs.map((o) => {
    const settings = normalizeSettingsRecord(db.orgSettings[o.id], o);
    const subscription = normalizeSubscriptionRecord(db.subscriptions[o.id], o);
    const implementationFee = ensureImplementationFeeRecord(db, o);
    const onboarding = normalizeOnboardingRecord(db.onboarding[o.id], o);
    const usersCount = Object.values(db.users).filter((u) => u.organizationId === o.id).length;
    const payments = listOrgPayments(o.id);
    const bucket = db.orgData[o.id] || {};
    const counts = {
      clients: Array.isArray(bucket.clients) ? bucket.clients.length : 0,
      vehicles: Array.isArray(bucket.vehicles) ? bucket.vehicles.length : 0,
      orders: Array.isArray(bucket.orders) ? bucket.orders.length : 0,
      parts: Array.isArray(bucket.parts) ? bucket.parts.length : 0
    };
    return {
      organization: o,
      settings,
      subscription,
      implementationFee,
      paymentsCount: payments.length,
      onboarding,
      usersCount,
      counts
    };
  });

  const commercialConfig = getCommercialConfig();
  return {
    kpis: {
      totalOrgs,
      draftOrgs,
      activeOrgs,
      trialOrgs,
      pastDueOrgs,
      suspendedOrgs,
      activeSubscriptions,
      founderOrgs,
      founderSlotsAvailable: Math.max(0, (commercialConfig.foundersLimit ?? 3) - founderOrgs),
      payingOrgs,
      mrr,
      implementationRevenuePaid,
      implementationRevenuePending,
      newOrgsLast30Days
    },
    organizations: detailedOrgs.sort(
      (a, b) => new Date(b.organization.createdAt).getTime() - new Date(a.organization.createdAt).getTime()
    ),
    plans: db.plans,
    commercialConfig,
    gatewayStatus: commercialConfig.gatewayStatus
  };
}

// ============================================================
// EXPLICIT, IDEMPOTENT, READ-ONLY LEGACY KAEN BACKUP IMPORT
// Never mutates kaen_db.json. Never copies plaintext passwords,
// securityAnswer, or _aurevon_push_keys.privateKey!
// ============================================================
export function importLegacyKaenBackup(
  targetOrgId: string,
  actor: { id: string; name: string }
): {
  organizationId: string;
  importedCounts: Record<string, number>;
  importedUsers: number;
  skippedSecurityFields: string[];
  warnings: string[];
} {
  const db = loadSaasDb();
  const org = db.organizations[targetOrgId];
  if (!org) throw new Error('Oficina de destino não encontrada.');
  if (!fs.existsSync(LEGACY_KAEN_BACKUP_FILE)) {
    throw new Error('Arquivo de backup legado kaen_db.json não encontrado no servidor.');
  }

  // Read-only access to kaen_db.json
  const rawContent = fs.readFileSync(LEGACY_KAEN_BACKUP_FILE, 'utf8');
  const legacy = JSON.parse(rawContent) as Record<string, unknown>;

  if (!db.orgData[targetOrgId]) {
    db.orgData[targetOrgId] = {};
  }
  const bucket = db.orgData[targetOrgId];
  const importedCounts: Record<string, number> = {};
  const warnings: string[] = [];

  const arrayKeys = [
    'clients',
    'vehicles',
    'orders',
    'parts',
    'suppliers',
    'employees',
    'budgets',
    'checklists',
    'admin_logs',
    'admin_accesses',
    'aurevon_conversations'
  ];

  // Idempotent merge by `id` (or append once if no id)
  for (const key of arrayKeys) {
    const legacyKey = `kaenpro_rafael_${key}`;
    const incoming = legacy[legacyKey];
    if (!Array.isArray(incoming)) continue;

    const existing = Array.isArray(bucket[key]) ? (bucket[key] as Record<string, unknown>[]) : [];
    const seenIds = new Set(existing.map((item) => (item && typeof item === 'object' ? String(item.id || '') : '')).filter(Boolean));
    let added = 0;

    for (const item of incoming) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = rec.id ? String(rec.id) : '';
      if (id && seenIds.has(id)) continue;
      existing.push(rec);
      if (id) seenIds.add(id);
      added++;
    }
    bucket[key] = existing;
    importedCounts[key] = added;
  }

  if (legacy.kaenpro_rafael_aurevon_usage && typeof legacy.kaenpro_rafael_aurevon_usage === 'object') {
    if (!bucket.aurevon_usage) {
      bucket.aurevon_usage = legacy.kaenpro_rafael_aurevon_usage;
      importedCounts.aurevon_usage = 1;
    } else {
      importedCounts.aurevon_usage = 0;
    }
  }

  // Import legacy users WITHOUT plaintext passwords or security answers!
  let importedUsers = 0;
  const legacyUsers = legacy.kaenpro_rafael_admin_users;
  if (Array.isArray(legacyUsers)) {
    for (const rawUser of legacyUsers) {
      if (!rawUser || typeof rawUser !== 'object') continue;
      const u = rawUser as Record<string, unknown>;
      const username = String(u.username || '').trim().toLowerCase().replace(/[^a-z0-9._\-]/g, '');
      if (!username) continue;
      const exists = Object.values(db.users).some(
        (existing) => existing.organizationId === targetOrgId && existing.username.toLowerCase() === username
      );
      if (exists) continue;
      const now = new Date().toISOString();
      const rawRole = String(u.role || 'Funcionário');
      const allowedRoles: OrgRole[] = ['Dono', 'Gerente', 'Recepção', 'Mecânico', 'Estoque', 'Funcionário'];
      const role: OrgRole = allowedRoles.includes(rawRole as OrgRole) ? (rawRole as OrgRole) : 'Funcionário';
      const newUser: SaasUser = {
        id: `usr-leg-${crypto.randomBytes(5).toString('hex')}`,
        organizationId: targetOrgId,
        username,
        name: String(u.name || username),
        email: String(u.email || '').toLowerCase(),
        phone: String(u.phone || ''),
        role,
        active: u.active !== false,
        passwordHash: createUnusablePasswordHash(),
        mustResetPassword: true,
        createdAt: now,
        updatedAt: now,
        legacySourceUserId: String(u.id || username)
      };
      db.users[newUser.id] = newUser;
      importedUsers++;
    }
    if (importedUsers > 0) {
      warnings.push(
        `${importedUsers} usuário(s) legado(s) foram importados sem senha em texto puro. Defina senhas temporárias no painel antes do primeiro acesso.`
      );
    }
  }

  const skippedSecurityFields = [
    'kaenpro_rafael_admin_users[].password',
    'kaenpro_rafael_admin_users[].securityAnswer',
    '_aurevon_push_keys.privateKey',
    'kaenpro_rafael_trusted_device'
  ];

  org.legacyImport = {
    importedAt: new Date().toISOString(),
    sourceFile: 'kaen_db.json (somente leitura)',
    counts: { ...importedCounts, users: importedUsers },
    warnings
  };
  org.updatedAt = new Date().toISOString();

  recordAuditLog({
    scope: 'platform',
    organizationId: targetOrgId,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'LEGACY_KAEN_BACKUP_IMPORTED',
    target: `${org.displayName} (${org.slug})`,
    details: `Importados: clientes=${importedCounts.clients || 0}, veiculos=${importedCounts.vehicles || 0}, os=${importedCounts.orders || 0}, usuarios=${importedUsers}. Credenciais legadas e chaves privadas descartadas.`
  });

  return {
    organizationId: targetOrgId,
    importedCounts,
    importedUsers,
    skippedSecurityFields,
    warnings
  };
}

// ============================================================
// AUTOMATED MULTI-TENANT ISOLATION SELF-TEST
// ============================================================
export function runIsolationSelfTest(actor: { id: string; name: string }): {
  passed: boolean;
  executedAt: string;
  checks: { name: string; passed: boolean; detail: string }[];
} {
  const db = loadSaasDb();
  const stamp = Date.now();
  const idA = `__iso_test_a_${stamp}`;
  const idB = `__iso_test_b_${stamp}`;
  const sentinelA = `SENTINEL_A_${crypto.randomBytes(6).toString('hex')}`;
  const sentinelB = `SENTINEL_B_${crypto.randomBytes(6).toString('hex')}`;
  const checks: { name: string; passed: boolean; detail: string }[] = [];

  try {
    const now = new Date().toISOString();
    db.organizations[idA] = {
      id: idA,
      slug: idA,
      displayName: 'Iso Test A',
      legalName: 'Iso Test A LTDA',
      cnpj: '',
      status: 'ACTIVE',
      planCode: 'start',
      isFounder: false,
      enabledModules: [...CORE_MODULES],
      createdAt: now,
      updatedAt: now
    };
    db.organizations[idB] = {
      id: idB,
      slug: idB,
      displayName: 'Iso Test B',
      legalName: 'Iso Test B LTDA',
      cnpj: '',
      status: 'SUSPENDED',
      planCode: 'start',
      isFounder: false,
      enabledModules: [...CORE_MODULES],
      createdAt: now,
      updatedAt: now
    };
    db.orgData[idA] = { clients: [{ id: sentinelA, name: 'Cliente Exclusivo A' }], orders: [] };
    db.orgData[idB] = { clients: [{ id: sentinelB, name: 'Cliente Exclusivo B' }], orders: [] };

    const aClients = getOrgCollection<{ id: string }[]>(idA, 'clients', []);
    const bClients = getOrgCollection<{ id: string }[]>(idB, 'clients', []);

    checks.push({
      name: 'Separação de clientes A vs B',
      passed:
        aClients.some((c) => c.id === sentinelA) &&
        !aClients.some((c) => c.id === sentinelB) &&
        bClients.some((c) => c.id === sentinelB) &&
        !bClients.some((c) => c.id === sentinelA),
      detail: 'Cada oficina lê apenas os próprios registros, sem vazamento cruzado.'
    });

    checks.push({
      name: 'Bloqueio de organização suspensa',
      passed: isOrgSuspended(idB) && !isOrgSuspended(idA),
      detail: 'Organização marcada como SUSPENDED é corretamente bloqueada pela camada de contexto.'
    });

    checks.push({
      name: 'Bloqueio de chaves reservadas/inseguras',
      passed:
        sanitizeCollectionKey('__proto__') === null &&
        sanitizeCollectionKey('_aurevon_push_keys') === null &&
        sanitizeCollectionKey('admin_users') === null,
      detail: 'Chaves internas e reservadas são rejeitadas pelo endpoint genérico de coleções.'
    });

    const missingData = getOrgCollection<{ id: string }[]>('org-inexistente-xyz', 'clients', []);
    checks.push({
      name: 'Ausência de fallback para organização padrão',
      passed: Array.isArray(missingData) && missingData.length === 0,
      detail: 'ID inexistente retorna vazio — zero fallback para dados de outra oficina ou legado.'
    });
  } finally {
    delete db.organizations[idA];
    delete db.organizations[idB];
    delete db.orgData[idA];
    delete db.orgData[idB];
    persistSaasDb();
  }

  const passed = checks.every((c) => c.passed);
  recordAuditLog({
    scope: 'platform',
    organizationId: null,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'ISOLATION_SELF_TEST',
    target: 'MULTI_TENANT_CORE',
    details: `${checks.filter((c) => c.passed).length}/${checks.length} verificações aprovadas.`
  });

  return {
    passed,
    executedAt: new Date().toISOString(),
    checks
  };
}

/**
 * Ensures an active organization and owner account exist for temporary
 * passwordless direct access mode (when DISABLE_PASSWORDLESS_MODE !== 'true').
 * Never stores plaintext passwords and keeps kaen_db.json strictly read-only.
 */
export function ensureDefaultOpenAccessOrg(requestedSlug?: string): {
  organization: Organization;
  settings: OrganizationSettings;
  user: SaasUser;
} {
  const db = loadSaasDb();

  let org: Organization | null = null;
  if (requestedSlug) {
    const norm = normalizeSlug(requestedSlug);
    const matched = Object.values(db.organizations).find((o) => o.slug === norm);
    if (matched) {
      if (matched.status === 'SUSPENDED') {
        throw new Error('Esta oficina está temporariamente suspensa pela AUREVON Technology.');
      }
      org = matched;
    }
  }
  if (!org) {
    org = Object.values(db.organizations).find((o) => o.status !== 'SUSPENDED') || null;
  }
  let newlyCreated = false;

  if (!org) {
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const orgId = 'org-oficina-principal';
    const slug = 'oficina-principal';
    const displayName = 'AUREVON Auto';

    org = {
      id: orgId,
      slug,
      displayName,
      legalName: displayName,
      cnpj: '',
      status: 'ACTIVE',
      planCode: 'founders',
      isFounder: true,
      founderSlot: 1,
      enabledModules: [...ALL_MODULES],
      createdAt: now,
      updatedAt: now
    };

    const settings = normalizeSettingsRecord(
      {
        displayName,
        legalName: displayName,
        tradeName: displayName,
        responsibleName: 'Administrador'
      },
      org
    );

    const subscription = normalizeSubscriptionRecord(
      {
        planCode: 'founders',
        status: 'ACTIVE',
        monthlyAmount: 0,
        isFounder: true,
        freeMonths: 12,
        founderStartedAt: now,
        founderEndsAt: addMonthsIso(nowDate, 12),
        currentPeriodStart: now,
        currentPeriodEnd: addMonthsIso(nowDate, 12),
        notes: 'Ambiente inicial configurado para acesso direto temporário.'
      },
      org
    );

    const onboarding = normalizeOnboardingRecord(
      {
        status: 'ACTIVE',
        steps: {
          ...DEFAULT_ONBOARDING_STEPS,
          ownerAccountActive: true
        }
      },
      org
    );

    const owner: SaasUser = {
      id: `usr-direct-${crypto.randomBytes(5).toString('hex')}`,
      organizationId: orgId,
      username: 'admin',
      name: 'Administrador',
      email: '',
      role: 'Dono',
      active: true,
      passwordHash: createUnusablePasswordHash(),
      mustResetPassword: false,
      createdAt: now,
      updatedAt: now
    };

    db.organizations[orgId] = org;
    db.orgSettings[orgId] = settings;
    db.subscriptions[orgId] = subscription;
    db.onboarding[orgId] = onboarding;
    db.users[owner.id] = owner;
    db.orgData[orgId] = {
      clients: [],
      vehicles: [],
      orders: [],
      parts: [],
      suppliers: [],
      employees: [
        {
          id: owner.id,
          name: owner.name,
          role: owner.role,
          email: '',
          phone: '',
          status: 'Ativo'
        }
      ],
      budgets: [],
      checklists: [],
      appointments: [],
      boxes: [],
      notifications: [],
      admin_logs: [],
      admin_accesses: [],
      financial_records: [],
      fiscal_invoices: []
    };

    newlyCreated = true;
    persistSaasDb();

    // Perform one-time read-only import from kaen_db.json if present (never mutates kaen_db.json)
    if (fs.existsSync(LEGACY_KAEN_BACKUP_FILE)) {
      try {
        importLegacyKaenBackup(orgId, {
          id: 'system-bootstrap',
          name: 'Importação Inicial Somente Leitura'
        });
      } catch (err) {
        console.warn('[AUREVON Store] Aviso ao importar backup legado inicial:', err);
      }
    }
  }

  let user =
    Object.values(db.users).find(
      (u) => u.organizationId === org!.id && u.active && u.role === 'Dono' && !u.mustResetPassword
    ) ||
    Object.values(db.users).find(
      (u) => u.organizationId === org!.id && u.active && u.role === 'Dono'
    ) ||
    Object.values(db.users).find(
      (u) => u.organizationId === org!.id && u.active && u.role === 'Gerente'
    ) ||
    Object.values(db.users).find((u) => u.organizationId === org!.id && u.active) ||
    null;

  if (!user) {
    const now = new Date().toISOString();
    user = {
      id: `usr-direct-${crypto.randomBytes(5).toString('hex')}`,
      organizationId: org.id,
      username: 'admin',
      name: 'Administrador',
      email: '',
      role: 'Dono',
      active: true,
      passwordHash: createUnusablePasswordHash(),
      mustResetPassword: false,
      createdAt: now,
      updatedAt: now
    };
    db.users[user.id] = user;
    persistSaasDb();
  }

  if (newlyCreated) {
    recordAuditLog({
      scope: 'platform',
      organizationId: org.id,
      actorId: 'system-bootstrap',
      actorName: 'Sistema',
      actorRole: 'SYSTEM',
      action: 'DIRECT_ACCESS_ORG_CREATED',
      target: org.displayName,
      details: 'Oficina padrão criada para acesso temporário sem senha.'
    });
  }

  let settings = getOrganizationSettings(org.id);
  if (!settings) {
    settings = normalizeSettingsRecord({ responsibleName: user.name }, org);
    db.orgSettings[org.id] = settings;
    persistSaasDb();
  }
  return { organization: org, settings, user };
}

/**
 * Returns or creates the AUREVON Technology platform admin profile metadata
 * for temporary passwordless access (no plaintext password is ever stored).
 */
export function ensureDefaultPlatformAdmin(): PlatformAdminAccount {
  const db = loadSaasDb();
  if (db.platformAdmins.length > 0) {
    return db.platformAdmins[0];
  }
  const now = new Date().toISOString();
  const admin: PlatformAdminAccount = {
    id: `plat-direct-${crypto.randomBytes(5).toString('hex')}`,
    email: 'admin@aurevon.tech',
    name: 'AUREVON Technology',
    passwordHash: createUnusablePasswordHash(),
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now
  };
  db.platformAdmins.push(admin);
  recordAuditLog({
    scope: 'platform',
    organizationId: null,
    actorId: 'system-bootstrap',
    actorName: 'Sistema',
    actorRole: 'SYSTEM',
    action: 'PLATFORM_DIRECT_ADMIN_CREATED',
    target: admin.email,
    details: 'Perfil administrativo AUREVON criado para acesso temporário sem senha.'
  });
  return admin;
}

