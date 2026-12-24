import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  ALL_MODULES,
  CORE_MODULES,
  type AuditLog,
  type ModuleKey,
  type OnboardingChecklist,
  type Organization,
  type OrganizationSettings,
  type OrgRole,
  type OrgStatus,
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
      'whatsapp',
      'ai_assistant'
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

const DEFAULT_ONBOARDING_STEPS = {
  companyDataComplete: false,
  brandingConfigured: false,
  ownerAccountActive: true,
  teamInvited: false,
  servicesAndInventorySeeded: false,
  trainingCompleted: false,
  goLiveApproved: false
};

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
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    platformAdmins: [],
    plans: DEFAULT_PLANS,
    organizations: {},
    orgSettings: {},
    subscriptions: {},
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
}

export function loadSaasDb(): SaasDatabase {
  if (dbCache) return dbCache;
  try {
    if (fs.existsSync(SAAS_DB_FILE)) {
      const raw = fs.readFileSync(SAAS_DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SaasDatabase>;
      dbCache = {
        ...createEmptyDb(),
        ...parsed,
        plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : [...DEFAULT_PLANS],
        platformAdmins: Array.isArray(parsed.platformAdmins) ? parsed.platformAdmins : [],
        organizations: parsed.organizations || {},
        orgSettings: parsed.orgSettings || {},
        subscriptions: parsed.subscriptions || {},
        onboarding: parsed.onboarding || {},
        users: parsed.users || {},
        orgData: parsed.orgData || {},
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        supportGrants: Array.isArray(parsed.supportGrants) ? parsed.supportGrants : [],
        revokedTokens: parsed.revokedTokens || {}
      };
      ensurePlans(dbCache);
      return dbCache;
    }
  } catch (err) {
    console.error('[AUREVON Store] Erro ao carregar aurevon_saas_db.json; iniciando base limpa:', err);
  }
  dbCache = createEmptyDb();
  persistSaasDb();
  return dbCache;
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
  const tmpFile = `${SAAS_DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, SAAS_DB_FILE);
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
export function hasPlatformAdminSetup(): boolean {
  const db = loadSaasDb();
  return db.platformAdmins.length > 0 || Boolean((process.env.AUREVON_ADMIN_PASSCODE || '').trim().length >= 8);
}

export function hasPlatformAdminAccountInDb(): boolean {
  const db = loadSaasDb();
  return db.platformAdmins.length > 0;
}

export function setupFirstPlatformAdmin(params: {
  email: string;
  name: string;
  password: string;
}): PlatformAdminAccount {
  const db = loadSaasDb();
  if (db.platformAdmins.length > 0) {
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
  db.platformAdmins.push(admin);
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

  const safeColor = (val: unknown, fallback: string) => {
    const s = String(val || '').trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
  };

  const next: OrganizationSettings = {
    ...current,
    displayName: typeof patch.displayName === 'string' ? patch.displayName.trim().slice(0, 120) : current.displayName,
    legalName: typeof patch.legalName === 'string' ? patch.legalName.trim().slice(0, 160) : current.legalName,
    tradeName: typeof patch.tradeName === 'string' ? patch.tradeName.trim().slice(0, 120) : current.tradeName,
    cnpj: typeof patch.cnpj === 'string' ? patch.cnpj.trim().slice(0, 32) : current.cnpj,
    ie: typeof patch.ie === 'string' ? patch.ie.trim().slice(0, 32) : current.ie,
    im: typeof patch.im === 'string' ? patch.im.trim().slice(0, 32) : current.im,
    address: typeof patch.address === 'string' ? patch.address.trim().slice(0, 240) : current.address,
    cityState: typeof patch.cityState === 'string' ? patch.cityState.trim().slice(0, 80) : current.cityState,
    phone: typeof patch.phone === 'string' ? patch.phone.trim().slice(0, 40) : current.phone,
    email: typeof patch.email === 'string' ? patch.email.trim().slice(0, 120) : current.email,
    responsibleName: typeof patch.responsibleName === 'string' ? patch.responsibleName.trim().slice(0, 120) : current.responsibleName,
    logoUrl: typeof patch.logoUrl === 'string' ? patch.logoUrl.trim().slice(0, 500000) : current.logoUrl,
    primaryColor: patch.primaryColor ? safeColor(patch.primaryColor, current.primaryColor) : current.primaryColor,
    secondaryColor: patch.secondaryColor ? safeColor(patch.secondaryColor, current.secondaryColor) : current.secondaryColor,
    documentHeader: typeof patch.documentHeader === 'string' ? patch.documentHeader.trim().slice(0, 300) : current.documentHeader,
    documentFooter: typeof patch.documentFooter === 'string' ? patch.documentFooter.trim().slice(0, 300) : current.documentFooter,
    osPrefix: typeof patch.osPrefix === 'string' ? patch.osPrefix.trim().toUpperCase().slice(0, 10) : current.osPrefix,
    nextOsNumber: typeof patch.nextOsNumber === 'number' && patch.nextOsNumber >= 1 ? Math.floor(patch.nextOsNumber) : current.nextOsNumber,
    defaultVehicleTypes: Array.isArray(patch.defaultVehicleTypes) ? patch.defaultVehicleTypes.slice(0, 30) : current.defaultVehicleTypes,
    defaultServices: Array.isArray(patch.defaultServices) ? patch.defaultServices.slice(0, 60) : current.defaultServices,
    updatedAt: new Date().toISOString()
  };

  db.orgSettings[orgId] = next;
  // Keep org display metadata aligned
  org.displayName = next.displayName || org.displayName;
  org.legalName = next.legalName || org.legalName;
  org.cnpj = next.cnpj || org.cnpj;
  org.updatedAt = next.updatedAt;
  persistSaasDb();
  return next;
}

export interface CreateOrganizationInput {
  displayName: string;
  slug?: string;
  legalName?: string;
  cnpj?: string;
  ie?: string;
  im?: string;
  address?: string;
  cityState?: string;
  phone?: string;
  email?: string;
  responsibleName?: string;
  logoUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  osPrefix?: string;
  planCode: PlanCode;
  isFounder?: boolean;
  status?: OrgStatus;
  enabledModules?: ModuleKey[];
  ownerName: string;
  ownerUsername: string;
  ownerEmail: string;
  ownerPassword: string;
}

export function createOrganization(
  input: CreateOrganizationInput,
  actor: { id: string; name: string }
): {
  organization: Organization;
  settings: OrganizationSettings;
  subscription: Subscription;
  onboarding: OnboardingChecklist;
  owner: PublicSaasUser;
} {
  const db = loadSaasDb();
  const displayName = (input.displayName || '').trim();
  if (!displayName) throw new Error('Nome de exibição da oficina é obrigatório.');

  const slug = normalizeSlug(input.slug || displayName);
  if (!slug || slug.length < 2) throw new Error('Código/slug da oficina inválido.');
  if (Object.values(db.organizations).some((o) => o.slug === slug)) {
    throw new Error(`Já existe uma oficina com o código "${slug}".`);
  }

  const ownerUsername = (input.ownerUsername || '').trim().toLowerCase().replace(/[^a-z0-9._\-]/g, '');
  if (!ownerUsername || ownerUsername.length < 3) {
    throw new Error('Usuário do proprietário inválido (mínimo 3 caracteres alfanuméricos).');
  }
  if (!input.ownerPassword || input.ownerPassword.length < 8) {
    throw new Error('A senha inicial do proprietário deve ter pelo menos 8 caracteres.');
  }

  const plan = getPlan(input.planCode);
  const isFounder = Boolean(input.isFounder || plan.code === 'founders');
  const currentFounders = Object.values(db.organizations).filter((o) => o.isFounder);
  if (isFounder && currentFounders.length >= 3) {
    throw new Error('Limite do Programa Fundadores atingido (máximo de 3 oficinas).');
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
    status: input.status || (isFounder ? 'ACTIVE' : 'TRIAL'),
    planCode: isFounder ? 'founders' : plan.code,
    isFounder,
    founderSlot: isFounder ? currentFounders.length + 1 : null,
    enabledModules,
    createdAt: now,
    updatedAt: now
  };

  const settings: OrganizationSettings = {
    organizationId: orgId,
    displayName,
    legalName: organization.legalName,
    tradeName: displayName,
    cnpj: organization.cnpj,
    ie: (input.ie || '').trim(),
    im: (input.im || '').trim(),
    address: (input.address || '').trim(),
    cityState: (input.cityState || '').trim(),
    phone: (input.phone || '').trim(),
    email: (input.email || input.ownerEmail || '').trim(),
    responsibleName: (input.responsibleName || input.ownerName || '').trim(),
    logoUrl: (input.logoUrl || '').trim(),
    primaryColor: /^#[0-9a-fA-F]{3,8}$/.test(input.primaryColor || '') ? input.primaryColor! : '#4f46e5',
    secondaryColor: /^#[0-9a-fA-F]{3,8}$/.test(input.secondaryColor || '') ? input.secondaryColor! : '#0f172a',
    documentHeader: `${displayName} — Ordem de Serviço & Laudo Técnico`,
    documentFooter: `Obrigado pela preferência! • ${displayName}`,
    osPrefix: (input.osPrefix || 'OS').trim().toUpperCase().slice(0, 8),
    nextOsNumber: 1,
    defaultVehicleTypes: ['Passeio', 'SUV', 'Picape', 'Utilitário', 'Moto'],
    defaultServices: [
      'Revisão preventiva',
      'Troca de óleo e filtros',
      'Diagnóstico eletrônico (Scanner)',
      'Sistema de freios',
      'Suspensão e alinhamento'
    ],
    updatedAt: now
  };

  const subscription: Subscription = {
    organizationId: orgId,
    planCode: organization.planCode,
    status: isFounder ? 'ACTIVE' : organization.status === 'ACTIVE' ? 'ACTIVE' : 'TRIAL',
    monthlyAmount: isFounder ? 0 : plan.monthlyPrice,
    isFounder,
    freeMonths: isFounder ? 12 : 0,
    trialEndsAt: isFounder ? null : addMonthsIso(nowDate, 1),
    currentPeriodStart: now,
    currentPeriodEnd: isFounder ? addMonthsIso(nowDate, 12) : addMonthsIso(nowDate, 1),
    notes: isFounder
      ? `Programa Fundadores (#${organization.founderSlot}/3) — 12 meses de gratuidade.`
      : `Plano ${plan.name} criado durante o onboarding.`,
    updatedAt: now
  };

  const steps = {
    ...DEFAULT_ONBOARDING_STEPS,
    companyDataComplete: Boolean(organization.legalName && organization.cnpj && settings.address && settings.phone),
    brandingConfigured: Boolean(settings.logoUrl || settings.primaryColor !== '#4f46e5'),
    ownerAccountActive: true
  };

  const onboarding: OnboardingChecklist = {
    organizationId: orgId,
    steps,
    progressPercent: calcProgress(steps),
    notes: '',
    updatedAt: now
  };

  const owner: SaasUser = {
    id: `usr-${crypto.randomBytes(6).toString('hex')}`,
    organizationId: orgId,
    username: ownerUsername,
    name: (input.ownerName || 'Proprietário').trim(),
    email: (input.ownerEmail || settings.email || '').trim().toLowerCase(),
    role: 'Dono',
    phone: settings.phone,
    active: true,
    passwordHash: hashPassword(input.ownerPassword),
    mustResetPassword: false,
    createdAt: now,
    updatedAt: now
  };

  db.organizations[orgId] = organization;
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
        email: owner.email,
        phone: owner.phone || '',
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

  recordAuditLog({
    scope: 'platform',
    organizationId: orgId,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'PLATFORM_ADMIN',
    action: 'ORGANIZATION_CREATED',
    target: `${organization.displayName} (${organization.slug})`,
    details: `Plano: ${organization.planCode}${isFounder ? ' [Fundadora #' + organization.founderSlot + ']' : ''}, status: ${organization.status}.`
  });

  return {
    organization,
    settings,
    subscription,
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
  if (patch.status && ['TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED'].includes(patch.status)) {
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
      sub.currentPeriodEnd = addMonthsIso(new Date(), 12);
    } else if (!wantsFounder && org.isFounder) {
      org.isFounder = false;
      org.founderSlot = null;
      sub.freeMonths = 0;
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
  notes?: string
): OnboardingChecklist {
  const db = loadSaasDb();
  const ob = db.onboarding[orgId];
  if (!ob) throw new Error('Checklist de implantação não encontrado.');
  ob.steps = {
    ...ob.steps,
    ...stepsPatch
  };
  ob.progressPercent = calcProgress(ob.steps);
  if (typeof notes === 'string') ob.notes = notes.trim().slice(0, 500);
  ob.updatedAt = new Date().toISOString();
  persistSaasDb();
  return ob;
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

  const totalOrgs = orgs.length;
  const activeOrgs = orgs.filter((o) => o.status === 'ACTIVE').length;
  const trialOrgs = orgs.filter((o) => o.status === 'TRIAL').length;
  const suspendedOrgs = orgs.filter((o) => o.status === 'SUSPENDED').length;
  const pastDueOrgs = orgs.filter((o) => o.status === 'PAST_DUE').length;
  const founderOrgs = orgs.filter((o) => o.isFounder).length;
  const payingOrgs = subs.filter((s) => s.status === 'ACTIVE' && s.monthlyAmount > 0).length;
  const mrr = subs
    .filter((s) => s.status === 'ACTIVE' && !s.isFounder)
    .reduce((sum, s) => sum + (Number(s.monthlyAmount) || 0), 0);

  const detailedOrgs = orgs.map((o) => {
    const settings = db.orgSettings[o.id];
    const subscription = db.subscriptions[o.id];
    const onboarding = db.onboarding[o.id];
    const usersCount = Object.values(db.users).filter((u) => u.organizationId === o.id).length;
    const bucket = db.orgData[o.id] || {};
    const counts = {
      clients: Array.isArray(bucket.clients) ? bucket.clients.length : 0,
      vehicles: Array.isArray(bucket.vehicles) ? bucket.vehicles.length : 0,
      orders: Array.isArray(bucket.orders) ? bucket.orders.length : 0,
      parts: Array.isArray(bucket.parts) ? bucket.parts.length : 0
    };
    return {
      organization: o,
      settings: settings
        ? {
            displayName: settings.displayName,
            legalName: settings.legalName,
            cnpj: settings.cnpj,
            cityState: settings.cityState,
            phone: settings.phone,
            email: settings.email,
            responsibleName: settings.responsibleName,
            primaryColor: settings.primaryColor,
            secondaryColor: settings.secondaryColor,
            logoUrl: settings.logoUrl,
            address: settings.address,
            osPrefix: settings.osPrefix
          }
        : null,
      subscription,
      onboarding,
      usersCount,
      counts
    };
  });

  return {
    kpis: {
      totalOrgs,
      activeOrgs,
      trialOrgs,
      pastDueOrgs,
      suspendedOrgs,
      founderOrgs,
      founderSlotsAvailable: Math.max(0, 3 - founderOrgs),
      payingOrgs,
      mrr
    },
    organizations: detailedOrgs.sort(
      (a, b) => new Date(b.organization.createdAt).getTime() - new Date(a.organization.createdAt).getTime()
    ),
    plans: db.plans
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
