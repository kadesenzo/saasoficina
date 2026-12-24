export type OrgStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED';

export type PlanCode = 'founders' | 'start' | 'pro' | 'business';

export type SubscriptionStatus = 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';

export type UserScope = 'platform' | 'organization';

export type OrgRole = 'Dono' | 'Gerente' | 'Recepção' | 'Mecânico' | 'Estoque' | 'Funcionário';

export type ModuleKey =
  | 'dashboard'
  | 'clients'
  | 'vehicles'
  | 'orders'
  | 'budgets'
  | 'checklists'
  | 'photos'
  | 'inventory'
  | 'suppliers'
  | 'financial'
  | 'employees'
  | 'calendar'
  | 'warranties'
  | 'reports'
  | 'patio'
  | 'quality'
  | 'fiscal'
  | 'marketing'
  | 'reviews'
  | 'after_sales'
  | 'whatsapp'
  | 'aurevon_ai'
  | 'aurevon_motors'
  | 'aurevon_hub'
  | 'ai_assistant'
  | 'admin';

export const CORE_MODULES: ModuleKey[] = [
  'dashboard',
  'clients',
  'vehicles',
  'orders',
  'budgets',
  'checklists',
  'photos',
  'inventory',
  'suppliers',
  'financial',
  'employees',
  'calendar',
  'warranties',
  'reports',
  'patio',
  'quality',
  'admin'
];

export const ALL_MODULES: ModuleKey[] = [
  ...CORE_MODULES,
  'fiscal',
  'marketing',
  'reviews',
  'after_sales',
  'whatsapp',
  'aurevon_ai',
  'aurevon_motors',
  'aurevon_hub',
  'ai_assistant'
];

export interface Plan {
  code: PlanCode;
  name: string;
  description: string;
  monthlyPrice: number;
  regularMonthlyPrice: number;
  maxUsers: number;
  freeMonths: number;
  limitOrganizations: number | null;
  includedModules: ModuleKey[];
  isFoundersProgram: boolean;
}

export interface Organization {
  id: string;
  slug: string;
  displayName: string;
  legalName: string;
  cnpj: string;
  status: OrgStatus;
  planCode: PlanCode;
  isFounder: boolean;
  founderSlot?: number | null;
  enabledModules: ModuleKey[];
  suspensionReason?: string;
  createdAt: string;
  updatedAt: string;
  legacyImport?: {
    importedAt: string;
    sourceFile: string;
    counts: Record<string, number>;
    warnings: string[];
  };
}

export interface OrganizationSettings {
  organizationId: string;
  displayName: string;
  legalName: string;
  tradeName: string;
  cnpj: string;
  ie: string;
  im: string;
  address: string;
  cityState: string;
  phone: string;
  email: string;
  responsibleName: string;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  documentHeader: string;
  documentFooter: string;
  osPrefix: string;
  nextOsNumber: number;
  defaultVehicleTypes: string[];
  defaultServices: string[];
  updatedAt: string;
}

export interface Subscription {
  organizationId: string;
  planCode: PlanCode;
  status: SubscriptionStatus;
  monthlyAmount: number;
  isFounder: boolean;
  freeMonths: number;
  trialEndsAt: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  notes: string;
  updatedAt: string;
}

export interface OnboardingChecklist {
  organizationId: string;
  steps: {
    companyDataComplete: boolean;
    brandingConfigured: boolean;
    ownerAccountActive: boolean;
    teamInvited: boolean;
    servicesAndInventorySeeded: boolean;
    trainingCompleted: boolean;
    goLiveApproved: boolean;
  };
  progressPercent: number;
  notes: string;
  updatedAt: string;
}

export interface SaasUser {
  id: string;
  organizationId: string;
  username: string;
  name: string;
  email: string;
  role: OrgRole;
  phone?: string;
  active: boolean;
  passwordHash: string;
  mustResetPassword: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  legacySourceUserId?: string;
}

export interface PublicSaasUser {
  id: string;
  organizationId: string;
  username: string;
  name: string;
  email: string;
  role: OrgRole;
  phone?: string;
  active: boolean;
  mustResetPassword: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface PlatformAdminAccount {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  scope: 'platform' | 'organization';
  organizationId: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  target: string;
  details: string;
}

export interface SupportAccessGrant {
  id: string;
  organizationId: string;
  requestedByAdminId: string;
  requestedByAdminEmail: string;
  reason: string;
  grantedAt: string;
  expiresAt: string;
  active: boolean;
}

export interface PublicOrgBranding {
  id: string;
  slug: string;
  displayName: string;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  status: OrgStatus;
  cityState: string;
}

export interface AuthSessionPayload {
  jti: string;
  scope: UserScope;
  userId: string;
  username: string;
  displayName: string;
  role: string;
  organizationId: string | null;
  orgSlug: string | null;
  mustResetPassword: boolean;
  iat: number;
  exp: number;
}

export interface AuthContextInfo extends AuthSessionPayload {
  via: 'bearer' | 'cookie';
}

export interface SaasDatabase {
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  platformAdmins: PlatformAdminAccount[];
  plans: Plan[];
  organizations: Record<string, Organization>;
  orgSettings: Record<string, OrganizationSettings>;
  subscriptions: Record<string, Subscription>;
  onboarding: Record<string, OnboardingChecklist>;
  users: Record<string, SaasUser>;
  orgData: Record<string, Record<string, unknown>>;
  auditLogs: AuditLog[];
  supportGrants: SupportAccessGrant[];
  revokedTokens: Record<string, number>;
}
