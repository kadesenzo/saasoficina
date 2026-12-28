export type OrgStatus = 'DRAFT' | 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED';

export type OnboardingStatus =
  | 'AWAITING_REGISTRATION'
  | 'CONFIGURING'
  | 'AWAITING_INFO'
  | 'TESTING'
  | 'COMPLETED'
  | 'ACTIVE';

export type PlanCode = 'founders' | 'start' | 'pro' | 'business';

export type SubscriptionStatus = 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';

export type ImplementationFeeStatus = 'PENDING' | 'PAID' | 'WAIVED';

export type PaymentKind = 'SUBSCRIPTION' | 'IMPLEMENTATION_FEE';

export type BillingPaymentStatus = 'PENDING' | 'APPROVED' | 'REFUSED' | 'CANCELLED' | 'OVERDUE';

export type UserScope = 'platform' | 'organization';

export type OrgRole =
  | 'Dono'
  | 'Gerente'
  | 'Atendente'
  | 'Recepção'
  | 'Mecânico'
  | 'Estoque'
  | 'Financeiro'
  | 'Funcionário';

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
  'aurevon_motors',
  'aurevon_hub'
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
  termsAcceptedAt?: string | null;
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
  // Structured address
  zipCode: string;
  street: string;
  streetNumber: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  address: string;
  cityState: string;
  // Contacts & operational profile
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  businessHours: string;
  responsibleName: string;
  documentContact: string;
  // Visual identity
  logoUrl: string;
  coverImageUrl: string;
  primaryColor: string;
  secondaryColor: string;
  // Documents & independent numbering
  documentHeader: string;
  documentFooter: string;
  osPrefix: string;
  nextOsNumber: number;
  budgetPrefix: string;
  nextBudgetNumber: number;
  receiptPrefix: string;
  nextReceiptNumber: number;
  checklistPrefix: string;
  nextChecklistNumber: number;
  defaultVehicleTypes: string[];
  defaultServices: string[];
  updatedAt: string;
}

export interface ImplementationFee {
  organizationId: string;
  amount: number;
  status: ImplementationFeeStatus;
  paymentMethod: string;
  paidAt: string | null;
  externalReference?: string;
  notes: string;
  updatedAt: string;
}

export interface BillingPayment {
  id: string;
  organizationId: string;
  kind: PaymentKind;
  description: string;
  amount: number;
  status: BillingPaymentStatus;
  provider: 'manual' | 'cakto_pending' | 'cakto';
  paymentMethod: string;
  externalId?: string;
  dueDate: string | null;
  paidAt: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Subscription {
  organizationId: string;
  planCode: PlanCode;
  status: SubscriptionStatus;
  monthlyAmount: number;
  isFounder: boolean;
  freeMonths: number;
  founderStartedAt: string | null;
  founderEndsAt: string | null;
  trialEndsAt: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  provider: 'manual' | 'cakto_pending' | 'cakto';
  externalSubscriptionId?: string;
  notes: string;
  updatedAt: string;
}

export interface OnboardingChecklist {
  organizationId: string;
  status: OnboardingStatus;
  steps: {
    orgCreated: boolean;
    companyDataComplete: boolean;
    brandingConfigured: boolean;
    documentsConfigured: boolean;
    ownerAccountActive: boolean;
    teamInvited: boolean;
    servicesAndInventorySeeded: boolean;
    implementationFeeRecorded: boolean;
    subscriptionLinked: boolean;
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
  coverImageUrl: string;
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

export interface CommercialConfig {
  implementationFeeMin: number;
  implementationFeeMax: number;
  defaultImplementationFee: number;
  foundersLimit: number;
  foundersFreeMonths: number;
  gatewayStatus: 'AWAITING_CAKTO_CONFIG' | 'CHECKOUT_READY_WEBHOOK_PENDING' | 'ACTIVE';
  caktoSubscriptionCheckoutUrl: string;
  caktoImplementationCheckoutUrl: string;
  gatewayNote: string;
  updatedAt: string;
}

export interface SaasDatabase {
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  platformAdmins: PlatformAdminAccount[];
  plans: Plan[];
  commercialConfig?: CommercialConfig;
  organizations: Record<string, Organization>;
  orgSettings: Record<string, OrganizationSettings>;
  subscriptions: Record<string, Subscription>;
  implementationFees: Record<string, ImplementationFee>;
  payments: BillingPayment[];
  processedWebhookEvents: Record<string, string>;
  onboarding: Record<string, OnboardingChecklist>;
  users: Record<string, SaasUser>;
  orgData: Record<string, Record<string, unknown>>;
  auditLogs: AuditLog[];
  supportGrants: SupportAccessGrant[];
  revokedTokens: Record<string, number>;
}
