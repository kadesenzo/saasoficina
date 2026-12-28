import React, { useEffect, useState } from 'react';
import {
  Building2,
  ClipboardCheck,
  CreditCard,
  Database,
  KeyRound,
  Loader2,
  Palette,
  PauseCircle,
  PlayCircle,
  Plus,
  Save,
  ShieldCheck,
  Upload,
  UserPlus,
  X,
  AlertCircle,
  CheckCircle2,
  Clock,
  Receipt,
  Copy,
  ExternalLink
} from 'lucide-react';
import { platformApiFetch } from '../src/lib/api';
import { readValidatedImageFile } from '../src/utils/imageUpload';

export interface DrawerPlan {
  code: 'founders' | 'start' | 'pro' | 'business';
  name: string;
  monthlyPrice: number;
  regularMonthlyPrice: number;
  isFoundersProgram: boolean;
}

export interface DrawerOrgRow {
  organization: {
    id: string;
    slug: string;
    displayName: string;
    legalName: string;
    cnpj: string;
    status: 'DRAFT' | 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED';
    planCode: 'founders' | 'start' | 'pro' | 'business';
    isFounder: boolean;
    founderSlot?: number | null;
    enabledModules: string[];
    suspensionReason?: string;
    createdAt: string;
    updatedAt: string;
    legacyImport?: {
      importedAt: string;
      sourceFile: string;
      counts: Record<string, number>;
      warnings: string[];
    };
  };
  settings: {
    displayName: string;
    tradeName: string;
    legalName: string;
    cnpj: string;
    ie: string;
    im: string;
    zipCode: string;
    street: string;
    streetNumber: string;
    complement: string;
    neighborhood: string;
    city: string;
    state: string;
    address: string;
    cityState: string;
    phone: string;
    whatsapp: string;
    email: string;
    website: string;
    businessHours: string;
    responsibleName: string;
    documentContact: string;
    primaryColor: string;
    secondaryColor: string;
    logoUrl: string;
    coverImageUrl: string;
    documentHeader: string;
    documentFooter: string;
    osPrefix: string;
    budgetPrefix: string;
    receiptPrefix: string;
    checklistPrefix: string;
    nextOsNumber?: number;
    nextBudgetNumber?: number;
    nextReceiptNumber?: number;
    nextChecklistNumber?: number;
  } | null;
  subscription: {
    planCode: 'founders' | 'start' | 'pro' | 'business';
    status: 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';
    monthlyAmount: number;
    isFounder: boolean;
    freeMonths: number;
    founderStartedAt: string | null;
    founderEndsAt: string | null;
    currentPeriodEnd: string;
    provider?: string;
    notes: string;
  };
  implementationFee: {
    amount: number;
    status: 'PENDING' | 'PAID' | 'WAIVED';
    paymentMethod: string;
    paidAt: string | null;
    externalReference?: string;
    notes: string;
  };
  paymentsCount?: number;
  onboarding: {
    status:
      | 'AWAITING_REGISTRATION'
      | 'CONFIGURING'
      | 'AWAITING_INFO'
      | 'TESTING'
      | 'COMPLETED'
      | 'ACTIVE';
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
  };
  usersCount: number;
  counts: {
    clients: number;
    vehicles: number;
    orders: number;
    parts: number;
  };
}

interface OrgUserSummary {
  id: string;
  username: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  active: boolean;
  mustResetPassword: boolean;
  lastLoginAt?: string;
}

interface PaymentEntry {
  id: string;
  kind: 'SUBSCRIPTION' | 'IMPLEMENTATION_FEE';
  description: string;
  amount: number;
  status: 'PENDING' | 'APPROVED' | 'REFUSED' | 'CANCELLED' | 'OVERDUE';
  provider: string;
  paymentMethod: string;
  dueDate: string | null;
  paidAt: string | null;
  notes: string;
  createdAt: string;
}

const MODULE_LABELS: { key: string; label: string }[] = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'clients', label: 'Clientes' },
  { key: 'vehicles', label: 'Veículos' },
  { key: 'orders', label: 'Ordens de Serviço' },
  { key: 'budgets', label: 'Orçamentos' },
  { key: 'checklists', label: 'Checklists' },
  { key: 'photos', label: 'Fotos' },
  { key: 'inventory', label: 'Estoque' },
  { key: 'suppliers', label: 'Fornecedores' },
  { key: 'financial', label: 'Financeiro' },
  { key: 'employees', label: 'Funcionários' },
  { key: 'calendar', label: 'Agenda' },
  { key: 'warranties', label: 'Garantias' },
  { key: 'reports', label: 'Relatórios' },
  { key: 'patio', label: 'Pátio & Boxes' },
  { key: 'quality', label: 'Qualidade' },
  { key: 'fiscal', label: 'Fiscal (NF-e/NFS-e)' },
  { key: 'marketing', label: 'Marketing' },
  { key: 'reviews', label: 'Avaliações' },
  { key: 'after_sales', label: 'Pós-Venda' },
  { key: 'whatsapp', label: 'WhatsApp Hub' },
  { key: 'aurevon_motors', label: 'AUREVON Motors' },
  { key: 'aurevon_hub', label: 'Central AUREVON' }
];

const ONBOARDING_STATUS_OPTIONS: { value: DrawerOrgRow['onboarding']['status']; label: string }[] = [
  { value: 'AWAITING_REGISTRATION', label: '1. Aguardando cadastro' },
  { value: 'AWAITING_INFO', label: '2. Aguardando informações' },
  { value: 'CONFIGURING', label: '3. Em configuração' },
  { value: 'TESTING', label: '4. Em testes' },
  { value: 'COMPLETED', label: '5. Concluída' },
  { value: 'ACTIVE', label: '6. Ativa em produção' }
];

const ONBOARDING_LABELS: { key: keyof DrawerOrgRow['onboarding']['steps']; label: string }[] = [
  { key: 'orgCreated', label: 'Cadastro inicial criado' },
  { key: 'companyDataComplete', label: 'Dados empresariais, CNPJ e endereço completos' },
  { key: 'brandingConfigured', label: 'Logotipo e cores personalizadas' },
  { key: 'documentsConfigured', label: 'Cabeçalho, rodapé e prefixos configurados' },
  { key: 'ownerAccountActive', label: 'Conta do proprietário ativa' },
  { key: 'teamInvited', label: 'Equipe e permissões cadastradas' },
  { key: 'servicesAndInventorySeeded', label: 'Serviços base e estrutura operacional' },
  { key: 'implementationFeeRecorded', label: 'Taxa de implementação definida / registrada' },
  { key: 'subscriptionLinked', label: 'Plano / assinatura vinculada' },
  { key: 'trainingCompleted', label: 'Treinamento assistido realizado' },
  { key: 'goLiveApproved', label: 'Aprovação final de entrada em produção' }
];

const PAYMENT_STATUS_BADGES: Record<PaymentEntry['status'], { label: string; cls: string }> = {
  PENDING: { label: 'Pendente', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  APPROVED: { label: 'Aprovado', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  REFUSED: { label: 'Recusado', cls: 'bg-red-500/15 text-red-300 border-red-500/30' },
  CANCELLED: { label: 'Cancelado', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
  OVERDUE: { label: 'Atrasado', cls: 'bg-orange-500/15 text-orange-300 border-orange-500/30' }
};

interface OrgCommercialDrawerProps {
  orgRow: DrawerOrgRow;
  plans: DrawerPlan[];
  initialTab?: 'dados' | 'brand' | 'commercial' | 'onboarding' | 'access';
  caktoSubscriptionCheckoutUrl?: string;
  caktoImplementationCheckoutUrl?: string;
  gatewayStatus?: 'AWAITING_CAKTO_CONFIG' | 'CHECKOUT_READY_WEBHOOK_PENDING' | 'ACTIVE';
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

function buildPrefilledCaktoUrl(
  baseUrl: string | undefined,
  orgRow: DrawerOrgRow,
  tag: 'sub' | 'impl'
): string {
  if (!baseUrl) return '';
  try {
    const u = new URL(baseUrl);
    if (u.protocol !== 'https:') return '';
    u.searchParams.set('sck', `org_${orgRow.organization.slug}_${tag}`);
    const name = orgRow.settings?.responsibleName || orgRow.organization.displayName;
    if (name) u.searchParams.set('name', name);
    if (orgRow.settings?.email) u.searchParams.set('email', orgRow.settings.email);
    const digitsPhone = (orgRow.settings?.whatsapp || orgRow.settings?.phone || '').replace(/\D/g, '');
    if (digitsPhone.length >= 10) {
      u.searchParams.set('phone', digitsPhone.startsWith('55') ? digitsPhone : `55${digitsPhone}`);
    }
    const digitsDoc = (orgRow.settings?.cnpj || orgRow.organization.cnpj || '').replace(/\D/g, '');
    if (digitsDoc.length === 11 || digitsDoc.length === 14) {
      u.searchParams.set('document', digitsDoc);
    }
    return u.toString();
  } catch {
    return '';
  }
}

export const OrgCommercialDrawer: React.FC<OrgCommercialDrawerProps> = ({
  orgRow,
  plans,
  initialTab = 'dados',
  caktoSubscriptionCheckoutUrl,
  caktoImplementationCheckoutUrl,
  gatewayStatus,
  onClose,
  onRefresh,
  onFeedback
}) => {
  const orgId = orgRow.organization.id;
  const [tab, setTab] = useState<'dados' | 'brand' | 'commercial' | 'onboarding' | 'access'>(initialTab);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Settings form (dados + brand)
  const [settingsForm, setSettingsForm] = useState({
    displayName: '',
    tradeName: '',
    legalName: '',
    cnpj: '',
    ie: '',
    phone: '',
    whatsapp: '',
    email: '',
    website: '',
    zipCode: '',
    street: '',
    streetNumber: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: '',
    businessHours: '',
    responsibleName: '',
    documentContact: '',
    logoUrl: '',
    coverImageUrl: '',
    primaryColor: '#4f46e5',
    secondaryColor: '#0f172a',
    documentHeader: '',
    documentFooter: '',
    osPrefix: 'OS',
    budgetPrefix: 'ORC',
    receiptPrefix: 'REC',
    checklistPrefix: 'CHK'
  });

  // Commercial states
  const [suspendReason, setSuspendReason] = useState(orgRow.organization.suspensionReason || '');
  const [feeAmount, setFeeAmount] = useState(String(orgRow.implementationFee?.amount ?? 0));
  const [feeStatus, setFeeStatus] = useState<'PENDING' | 'PAID' | 'WAIVED'>(
    orgRow.implementationFee?.status || 'PENDING'
  );
  const [feeMethod, setFeeMethod] = useState(orgRow.implementationFee?.paymentMethod || 'PIX');
  const [feeNotes, setFeeNotes] = useState(orgRow.implementationFee?.notes || '');
  const [founderStart, setFounderStart] = useState(
    orgRow.subscription.founderStartedAt ? orgRow.subscription.founderStartedAt.slice(0, 10) : ''
  );
  const [founderEnd, setFounderEnd] = useState(
    orgRow.subscription.founderEndsAt ? orgRow.subscription.founderEndsAt.slice(0, 10) : ''
  );
  const [subMonthly, setSubMonthly] = useState(String(orgRow.subscription.monthlyAmount ?? 0));
  const [subNotes, setSubNotes] = useState(orgRow.subscription.notes || '');

  // Payments ledger
  const [payments, setPayments] = useState<PaymentEntry[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [newPayment, setNewPayment] = useState({
    kind: 'SUBSCRIPTION' as 'SUBSCRIPTION' | 'IMPLEMENTATION_FEE',
    description: '',
    amount: '',
    status: 'PENDING' as PaymentEntry['status'],
    paymentMethod: 'PIX',
    dueDate: '',
    notes: ''
  });

  // Onboarding notes
  const [onboardingNotes, setOnboardingNotes] = useState(orgRow.onboarding.notes || '');

  // Users / access
  const [users, setUsers] = useState<OrgUserSummary[]>([]);
  const [newUser, setNewUser] = useState({
    name: '',
    username: '',
    email: '',
    phone: '',
    role: 'Atendente',
    password: ''
  });
  const [resetPassTarget, setResetPassTarget] = useState('');
  const [resetPassValue, setResetPassValue] = useState('');
  const [supportReason, setSupportReason] = useState('');
  const [supportDuration, setSupportDuration] = useState(60);
  const [importingLegacy, setImportingLegacy] = useState(false);

  useEffect(() => {
    const s = orgRow.settings;
    setSettingsForm({
      displayName: s?.displayName || orgRow.organization.displayName || '',
      tradeName: s?.tradeName || orgRow.organization.displayName || '',
      legalName: s?.legalName || orgRow.organization.legalName || '',
      cnpj: s?.cnpj || orgRow.organization.cnpj || '',
      ie: s?.ie || '',
      phone: s?.phone || '',
      whatsapp: s?.whatsapp || '',
      email: s?.email || '',
      website: s?.website || '',
      zipCode: s?.zipCode || '',
      street: s?.street || '',
      streetNumber: s?.streetNumber || '',
      complement: s?.complement || '',
      neighborhood: s?.neighborhood || '',
      city: s?.city || '',
      state: s?.state || '',
      businessHours: s?.businessHours || '',
      responsibleName: s?.responsibleName || '',
      documentContact: s?.documentContact || '',
      logoUrl: s?.logoUrl || '',
      coverImageUrl: s?.coverImageUrl || '',
      primaryColor: s?.primaryColor || '#4f46e5',
      secondaryColor: s?.secondaryColor || '#0f172a',
      documentHeader: s?.documentHeader || '',
      documentFooter: s?.documentFooter || '',
      osPrefix: s?.osPrefix || 'OS',
      budgetPrefix: s?.budgetPrefix || 'ORC',
      receiptPrefix: s?.receiptPrefix || 'REC',
      checklistPrefix: s?.checklistPrefix || 'CHK'
    });
    setSuspendReason(orgRow.organization.suspensionReason || '');
    setFeeAmount(String(orgRow.implementationFee?.amount ?? 0));
    setFeeStatus(orgRow.implementationFee?.status || 'PENDING');
    setFeeMethod(orgRow.implementationFee?.paymentMethod || 'PIX');
    setFeeNotes(orgRow.implementationFee?.notes || '');
    setFounderStart(
      orgRow.subscription.founderStartedAt ? orgRow.subscription.founderStartedAt.slice(0, 10) : ''
    );
    setFounderEnd(
      orgRow.subscription.founderEndsAt ? orgRow.subscription.founderEndsAt.slice(0, 10) : ''
    );
    setSubMonthly(String(orgRow.subscription.monthlyAmount ?? 0));
    setSubNotes(orgRow.subscription.notes || '');
    setOnboardingNotes(orgRow.onboarding.notes || '');
  }, [orgRow]);

  const loadPayments = async () => {
    setLoadingPayments(true);
    try {
      const list = await platformApiFetch<PaymentEntry[]>(
        `/api/platform/organizations/${encodeURIComponent(orgId)}/payments`
      );
      setPayments(Array.isArray(list) ? list : []);
    } catch {
      setPayments([]);
    } finally {
      setLoadingPayments(false);
    }
  };

  const loadUsers = async () => {
    try {
      const list = await platformApiFetch<OrgUserSummary[]>(
        `/api/platform/organizations/${encodeURIComponent(orgId)}/users`
      );
      setUsers(Array.isArray(list) ? list : []);
    } catch {
      setUsers([]);
    }
  };

  useEffect(() => {
    loadPayments();
    loadUsers();
  }, [orgId]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await platformApiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/settings`, {
        method: 'PUT',
        body: JSON.stringify(settingsForm)
      });
      await onRefresh();
      onFeedback('ok', 'Dados e identidade visual atualizados exclusivamente para esta oficina.');
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao salvar dados da oficina.');
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = async (field: 'logoUrl' | 'coverImageUrl', file?: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await readValidatedImageFile(file);
      setSettingsForm((p) => ({ ...p, [field]: dataUrl }));
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao processar imagem.');
    }
  };

  const handleOrgStatus = async (status: DrawerOrgRow['organization']['status']) => {
    try {
      await platformApiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          suspensionReason: status === 'SUSPENDED' ? suspendReason : ''
        })
      });
      await onRefresh();
      onFeedback('ok', 'Status da oficina atualizado.');
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao alterar status.');
    }
  };

  const handleToggleModule = async (modKey: string) => {
    if (modKey === 'dashboard') return;
    const current = orgRow.organization.enabledModules;
    const next = current.includes(modKey) ? current.filter((m) => m !== modKey) : [...current, modKey];
    try {
      await platformApiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabledModules: next })
      });
      await onRefresh();
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao alterar módulos.');
    }
  };

  const handleUpdateSubscription = async (planCode?: DrawerPlan['code']) => {
    setSaving(true);
    try {
      const nextPlan = planCode || orgRow.subscription.planCode;
      await platformApiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/subscription`, {
        method: 'PATCH',
        body: JSON.stringify({
          planCode: nextPlan,
          isFounder: nextPlan === 'founders',
          status: planCode ? 'ACTIVE' : orgRow.subscription.status,
          monthlyAmount: planCode ? undefined : Number(subMonthly || 0),
          notes: subNotes,
          founderStartedAt: founderStart ? new Date(founderStart + 'T12:00:00Z').toISOString() : null,
          founderEndsAt: founderEnd ? new Date(founderEnd + 'T12:00:00Z').toISOString() : null
        })
      });
      await onRefresh();
      onFeedback('ok', 'Assinatura atualizada com sucesso.');
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao atualizar assinatura.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveImplementationFee = async () => {
    setSaving(true);
    try {
      await platformApiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/implementation-fee`, {
        method: 'PATCH',
        body: JSON.stringify({
          amount: Math.max(0, Number(feeAmount || 0)),
          status: feeStatus,
          paymentMethod: feeMethod,
          notes: feeNotes
        })
      });
      await onRefresh();
      onFeedback('ok', 'Taxa de implementação atualizada.');
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao atualizar taxa de implementação.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(newPayment.amount);
    if (!amount || amount <= 0) {
      onFeedback('err', 'Informe um valor maior que zero.');
      return;
    }
    setSaving(true);
    try {
      await platformApiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          kind: newPayment.kind,
          description:
            newPayment.description.trim() ||
            (newPayment.kind === 'IMPLEMENTATION_FEE' ? 'Taxa de implementação' : 'Mensalidade SaaS'),
          amount,
          status: newPayment.status,
          paymentMethod: newPayment.paymentMethod,
          dueDate: newPayment.dueDate || null,
          notes: newPayment.notes
        })
      });
      setNewPayment({
        kind: 'SUBSCRIPTION',
        description: '',
        amount: '',
        status: 'PENDING',
        paymentMethod: 'PIX',
        dueDate: '',
        notes: ''
      });
      await loadPayments();
      await onRefresh();
      onFeedback('ok', 'Lançamento financeiro registrado no histórico desta oficina.');
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao registrar pagamento.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePaymentStatus = async (paymentId: string, status: PaymentEntry['status']) => {
    try {
      await platformApiFetch(
        `/api/platform/organizations/${encodeURIComponent(orgId)}/payments/${encodeURIComponent(paymentId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status })
        }
      );
      await loadPayments();
      await onRefresh();
      onFeedback('ok', `Pagamento atualizado para ${PAYMENT_STATUS_BADGES[status].label}.`);
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao atualizar pagamento.');
    }
  };

  const handleOnboardingUpdate = async (patch: {
    status?: DrawerOrgRow['onboarding']['status'];
    steps?: Partial<DrawerOrgRow['onboarding']['steps']>;
    notes?: string;
  }) => {
    try {
      await platformApiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/onboarding`, {
        method: 'PATCH',
        body: JSON.stringify(patch)
      });
      await onRefresh();
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao atualizar implantação.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await platformApiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/users`, {
        method: 'POST',
        body: JSON.stringify(newUser)
      });
      setNewUser({ name: '', username: '', email: '', phone: '', role: 'Atendente', password: '' });
      await loadUsers();
      await onRefresh();
      onFeedback('ok', 'Usuário adicionado à equipe da oficina.');
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao criar usuário.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetPassValue || resetPassValue.length < 8) {
      onFeedback('err', 'A senha temporária deve ter pelo menos 8 caracteres.');
      return;
    }
    try {
      await platformApiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/reset-owner-password`, {
        method: 'POST',
        body: JSON.stringify({ username: resetPassTarget || undefined, newPassword: resetPassValue })
      });
      setResetPassValue('');
      await loadUsers();
      onFeedback('ok', 'Senha temporária definida! O usuário precisará alterá-la no próximo login.');
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao redefinir senha.');
    }
  };

  const handleGrantSupportAccess = async () => {
    try {
      await platformApiFetch('/api/platform/support-access', {
        method: 'POST',
        body: JSON.stringify({
          organizationId: orgId,
          reason: supportReason,
          durationMinutes: supportDuration
        })
      });
      setSupportReason('');
      await onRefresh();
      onFeedback('ok', 'Autorização temporária de suporte registrada em auditoria.');
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao registrar suporte.');
    }
  };

  const handleImportLegacy = async () => {
    if (
      !window.confirm(
        `Importar backup legado kaen_db.json (somente leitura) para "${orgRow.organization.displayName}"?`
      )
    ) {
      return;
    }
    setImportingLegacy(true);
    try {
      const res = await platformApiFetch<any>(
        `/api/platform/organizations/${encodeURIComponent(orgId)}/import-legacy-kaen`,
        { method: 'POST' }
      );
      await onRefresh();
      await loadUsers();
      onFeedback(
        'ok',
        `Backup importado: ${res.importedCounts?.clients || 0} clientes, ${res.importedCounts?.orders || 0} OS.`
      );
    } catch (err: any) {
      onFeedback('err', err?.message || 'Erro ao importar backup legado.');
    } finally {
      setImportingLegacy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-2xl bg-slate-900 border-l border-slate-800 h-full overflow-y-auto flex flex-col">
        {/* Sticky header */}
        <div className="p-5 border-b border-slate-800 bg-slate-900 sticky top-0 z-20 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {settingsForm.logoUrl ? (
                <img
                  src={settingsForm.logoUrl}
                  alt={settingsForm.displayName}
                  className="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0"
                />
              ) : (
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0"
                  style={{ backgroundColor: settingsForm.primaryColor || '#4f46e5' }}
                >
                  {(orgRow.organization.displayName || 'OF').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-white truncate">
                  {orgRow.organization.displayName}
                </h2>
                <p className="text-[11px] font-mono text-slate-400 truncate">
                  {orgRow.organization.slug} • ID: {orgRow.organization.id}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {[
              { id: 'dados', label: 'Dados & Endereço', icon: Building2 },
              { id: 'brand', label: 'Identidade Visual', icon: Palette },
              { id: 'commercial', label: 'Comercial & Pagamentos', icon: CreditCard },
              { id: 'onboarding', label: `Implantação (${orgRow.onboarding.progressPercent}%)`, icon: ClipboardCheck },
              { id: 'access', label: 'Equipe & LGPD', icon: KeyRound }
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as any)}
                  className={`px-3 py-2 rounded-lg text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    tab === t.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Icon size={13} /> {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 flex-1">
          {/* TAB 1: DADOS & ENDEREÇO */}
          {tab === 'dados' && (
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Nome de Exibição *</label>
                  <input
                    required
                    type="text"
                    value={settingsForm.displayName}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, displayName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Nome Fantasia</label>
                  <input
                    type="text"
                    value={settingsForm.tradeName}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, tradeName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Razão Social</label>
                  <input
                    type="text"
                    value={settingsForm.legalName}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, legalName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">CNPJ</label>
                  <input
                    type="text"
                    value={settingsForm.cnpj}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, cnpj: e.target.value }))}
                    placeholder="00.000.000/0001-00"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Inscrição Estadual</label>
                  <input
                    type="text"
                    value={settingsForm.ie}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, ie: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Telefone</label>
                  <input
                    type="text"
                    value={settingsForm.phone}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">WhatsApp</label>
                  <input
                    type="text"
                    value={settingsForm.whatsapp}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, whatsapp: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">E-mail Comercial</label>
                  <input
                    type="email"
                    value={settingsForm.email}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, email: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Site / Instagram</label>
                  <input
                    type="text"
                    value={settingsForm.website}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, website: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Responsável Legal</label>
                  <input
                    type="text"
                    value={settingsForm.responsibleName}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, responsibleName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Horário de Atendimento</label>
                  <input
                    type="text"
                    value={settingsForm.businessHours}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, businessHours: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-3">
                <p className="text-xs font-bold text-indigo-300">Endereço Estruturado</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">CEP</label>
                    <input
                      type="text"
                      value={settingsForm.zipCode}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, zipCode: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">Rua / Avenida</label>
                    <input
                      type="text"
                      value={settingsForm.street}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, street: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">Número</label>
                    <input
                      type="text"
                      value={settingsForm.streetNumber}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, streetNumber: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">Complemento</label>
                    <input
                      type="text"
                      value={settingsForm.complement}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, complement: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">Bairro</label>
                    <input
                      type="text"
                      value={settingsForm.neighborhood}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, neighborhood: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">Cidade</label>
                    <input
                      type="text"
                      value={settingsForm.city}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, city: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">UF</label>
                    <input
                      type="text"
                      maxLength={2}
                      value={settingsForm.state}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, state: e.target.value.toUpperCase() }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Salvar Dados & Endereço
              </button>
            </form>
          )}

          {/* TAB 2: IDENTIDADE VISUAL & DOCUMENTOS */}
          {tab === 'brand' && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                  <p className="text-xs font-bold text-white">Logotipo da Oficina</p>
                  {settingsForm.logoUrl && (
                    <img
                      src={settingsForm.logoUrl}
                      alt="Logo"
                      className="h-16 w-auto rounded-lg object-contain border border-slate-700 bg-black p-1"
                    />
                  )}
                  <input
                    type="text"
                    value={settingsForm.logoUrl}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, logoUrl: e.target.value }))}
                    placeholder="URL da imagem ou faça upload"
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold cursor-pointer">
                    <Upload size={12} /> Enviar logo (PNG/JPG/WebP)
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleImageUpload('logoUrl', e.target.files?.[0])}
                    />
                  </label>
                </div>

                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                  <p className="text-xs font-bold text-white">Imagem de Capa</p>
                  {settingsForm.coverImageUrl && (
                    <img
                      src={settingsForm.coverImageUrl}
                      alt="Capa"
                      className="h-16 w-full rounded-lg object-cover border border-slate-700"
                    />
                  )}
                  <input
                    type="text"
                    value={settingsForm.coverImageUrl}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, coverImageUrl: e.target.value }))}
                    placeholder="URL da capa ou faça upload"
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold cursor-pointer">
                    <Upload size={12} /> Enviar capa (PNG/JPG/WebP)
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleImageUpload('coverImageUrl', e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Cor Primária</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={settingsForm.primaryColor}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, primaryColor: e.target.value }))}
                      className="w-10 h-9 rounded bg-slate-950 border border-slate-700 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={settingsForm.primaryColor}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, primaryColor: e.target.value }))}
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">Cor Secundária</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={settingsForm.secondaryColor}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, secondaryColor: e.target.value }))}
                      className="w-10 h-9 rounded bg-slate-950 border border-slate-700 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={settingsForm.secondaryColor}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, secondaryColor: e.target.value }))}
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <p className="text-xs font-bold text-white">Prefixos de Numeração Independente</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">OS</label>
                    <input
                      type="text"
                      maxLength={10}
                      value={settingsForm.osPrefix}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, osPrefix: e.target.value.toUpperCase() }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Orçamento</label>
                    <input
                      type="text"
                      maxLength={10}
                      value={settingsForm.budgetPrefix}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, budgetPrefix: e.target.value.toUpperCase() }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Recibo</label>
                    <input
                      type="text"
                      maxLength={10}
                      value={settingsForm.receiptPrefix}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, receiptPrefix: e.target.value.toUpperCase() }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Checklist</label>
                    <input
                      type="text"
                      maxLength={10}
                      value={settingsForm.checklistPrefix}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, checklistPrefix: e.target.value.toUpperCase() }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Contato para Documentos
                  </label>
                  <input
                    type="text"
                    value={settingsForm.documentContact}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, documentContact: e.target.value }))}
                    placeholder="Ex.: atendimento@oficina.com.br | (11) 99999-9999"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Cabeçalho Padrão dos Documentos
                  </label>
                  <textarea
                    rows={2}
                    value={settingsForm.documentHeader}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, documentHeader: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Rodapé / Termo de Garantia
                  </label>
                  <textarea
                    rows={2}
                    value={settingsForm.documentFooter}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, documentFooter: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Salvar Identidade Visual & Documentos
              </button>
            </form>
          )}

          {/* TAB 3: COMERCIAL, ASSINATURA, IMPLEMENTAÇÃO & PAGAMENTOS */}
          {tab === 'commercial' && (
            <div className="space-y-5">
              {/* Cakto Checkout Links for this Workshop */}
              {(() => {
                const subUrl = buildPrefilledCaktoUrl(caktoSubscriptionCheckoutUrl, orgRow, 'sub');
                const implUrl = buildPrefilledCaktoUrl(caktoImplementationCheckoutUrl, orgRow, 'impl');
                const copyLink = (key: string, url: string) => {
                  navigator.clipboard?.writeText(url).then(() => {
                    setCopiedKey(key);
                    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2500);
                  });
                };
                if (!subUrl && !implUrl) {
                  return (
                    <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2.5">
                      <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                      <div>
                        <p className="font-bold">Link de checkout Cakto não configurado</p>
                        <p className="text-amber-200/80 mt-0.5">
                          Configure o link oficial em Planos &amp; Assinaturas &gt; Parâmetros Comerciais Globais para gerar links identificados por oficina.
                        </p>
                      </div>
                    </div>
                  );
                }
                const isActive = gatewayStatus === 'ACTIVE';
                return (
                  <div
                    className={`p-3.5 rounded-xl border text-[11px] space-y-2.5 ${
                      isActive
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
                        : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-100'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {isActive ? (
                        <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-400" />
                      ) : (
                        <CreditCard size={15} className="shrink-0 mt-0.5 text-indigo-400" />
                      )}
                      <div>
                        <p className="font-bold">
                          {isActive
                            ? 'Cakto ativa — Checkout identificado & Webhook conectado'
                            : 'Checkout Cakto pronto para esta oficina (Webhook aguardando CAKTO_WEBHOOK_SECRET)'}
                        </p>
                        <p className="opacity-80 mt-0.5">
                          Links pré-preenchidos com <code className="font-mono">sck=org_{orgRow.organization.slug}_sub</code> e dados cadastrais para conciliação automática.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {subUrl && (
                        <>
                          <a
                            href={subUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center gap-1.5"
                          >
                            <ExternalLink size={12} /> Abrir Checkout Assinatura
                          </a>
                          <button
                            type="button"
                            onClick={() => copyLink('sub', subUrl)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Copy size={12} /> {copiedKey === 'sub' ? 'Link Copiado!' : 'Copiar Link Assinatura'}
                          </button>
                        </>
                      )}
                      {implUrl && (
                        <>
                          <a
                            href={implUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5"
                          >
                            <ExternalLink size={12} /> Checkout Implementação
                          </a>
                          <button
                            type="button"
                            onClick={() => copyLink('impl', implUrl)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Copy size={12} /> {copiedKey === 'impl' ? 'Link Copiado!' : 'Copiar Link Impl.'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Org operational status */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <p className="text-xs font-bold text-white">Situação Operacional da Oficina</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleOrgStatus('DRAFT')}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    Rascunho
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOrgStatus('TRIAL')}
                    className="px-3 py-1.5 rounded-lg bg-sky-600/20 border border-sky-500/40 text-sky-300 text-xs font-bold cursor-pointer"
                  >
                    Em Teste
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOrgStatus('ACTIVE')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <PlayCircle size={13} /> Ativar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOrgStatus('PAST_DUE')}
                    className="px-3 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-300 text-xs font-bold cursor-pointer"
                  >
                    Inadimplente
                  </button>
                </div>
                <div className="flex gap-2 pt-2 border-t border-slate-800">
                  <input
                    type="text"
                    value={suspendReason}
                    onChange={(e) => setSuspendReason(e.target.value)}
                    placeholder="Motivo da suspensão (opcional)"
                    className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleOrgStatus('SUSPENDED')}
                    className="px-3 py-1.5 rounded-lg bg-red-600/20 border border-red-500/40 text-red-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <PauseCircle size={13} /> Suspender
                  </button>
                </div>
              </div>

              {/* Subscription & Founder Period */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-white">Assinatura Mensal & Plano</p>
                  <span className="text-[11px] font-mono text-indigo-300 uppercase">
                    {orgRow.subscription.planCode}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {plans.map((p) => (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => handleUpdateSubscription(p.code)}
                      className={`p-2.5 rounded-xl border text-left text-[11px] cursor-pointer ${
                        orgRow.subscription.planCode === p.code
                          ? 'bg-indigo-600/20 border-indigo-500 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300'
                      }`}
                    >
                      <p className="font-bold truncate">{p.name}</p>
                      <p className="text-slate-400">
                        {p.monthlyPrice === 0 ? '12m grátis' : `R$ ${p.monthlyPrice}/mês`}
                      </p>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                      Mensalidade (R$)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={subMonthly}
                      onChange={(e) => setSubMonthly(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  {orgRow.organization.isFounder && (
                    <>
                      <div>
                        <label className="block text-[10px] font-semibold text-amber-300 mb-1">
                          Início Founder
                        </label>
                        <input
                          type="date"
                          value={founderStart}
                          onChange={(e) => setFounderStart(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-amber-300 mb-1">
                          Fim Gratuidade Founder
                        </label>
                        <input
                          type="date"
                          value={founderEnd}
                          onChange={(e) => setFounderEnd(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                        />
                      </div>
                    </>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={subNotes}
                    onChange={(e) => setSubNotes(e.target.value)}
                    placeholder="Observações comerciais da assinatura..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleUpdateSubscription()}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Atualizar
                  </button>
                </div>
              </div>

              {/* Separate Implementation Fee */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Receipt size={14} className="text-emerald-400" /> Taxa de Implementação (Separada da Mensalidade)
                  </p>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      feeStatus === 'PAID'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : feeStatus === 'WAIVED'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {feeStatus === 'PAID' ? 'Paga' : feeStatus === 'WAIVED' ? 'Isenta' : 'Pendente'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Valor (R$ 250–400)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={feeAmount}
                      onChange={(e) => setFeeAmount(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Status</label>
                    <select
                      value={feeStatus}
                      onChange={(e) => setFeeStatus(e.target.value as any)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="PENDING">Pendente</option>
                      <option value="PAID">Paga</option>
                      <option value="WAIVED">Isenta (Founder / Cortesia)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Forma</label>
                    <select
                      value={feeMethod}
                      onChange={(e) => setFeeMethod(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="PIX">PIX</option>
                      <option value="CARTAO">Cartão</option>
                      <option value="BOLETO">Boleto</option>
                      <option value="ISENTO">Isento</option>
                    </select>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={feeNotes}
                    onChange={(e) => setFeeNotes(e.target.value)}
                    placeholder="Condição comercial / observação da taxa..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveImplementationFee}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Salvar Taxa
                  </button>
                </div>
              </div>

              {/* Payment History Ledger */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Clock size={14} className="text-indigo-400" /> Histórico de Pagamentos ({payments.length})
                </p>
                <form onSubmit={handleCreatePayment} className="grid grid-cols-2 sm:grid-cols-6 gap-2 pb-3 border-b border-slate-800">
                  <select
                    value={newPayment.kind}
                    onChange={(e) => setNewPayment((p) => ({ ...p, kind: e.target.value as any }))}
                    className="col-span-2 sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white"
                  >
                    <option value="SUBSCRIPTION">Mensalidade</option>
                    <option value="IMPLEMENTATION_FEE">Taxa Implementação</option>
                  </select>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    placeholder="Valor (R$)"
                    value={newPayment.amount}
                    onChange={(e) => setNewPayment((p) => ({ ...p, amount: e.target.value }))}
                    className="col-span-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white"
                  />
                  <select
                    value={newPayment.status}
                    onChange={(e) => setNewPayment((p) => ({ ...p, status: e.target.value as any }))}
                    className="col-span-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white"
                  >
                    <option value="PENDING">Pendente</option>
                    <option value="APPROVED">Aprovado</option>
                    <option value="REFUSED">Recusado</option>
                    <option value="OVERDUE">Atrasado</option>
                  </select>
                  <input
                    type="date"
                    value={newPayment.dueDate}
                    onChange={(e) => setNewPayment((p) => ({ ...p, dueDate: e.target.value }))}
                    className="col-span-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="col-span-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus size={12} /> Lançar
                  </button>
                  <input
                    type="text"
                    placeholder="Descrição (ex.: Mensalidade Janeiro/2027)"
                    value={newPayment.description}
                    onChange={(e) => setNewPayment((p) => ({ ...p, description: e.target.value }))}
                    className="col-span-2 sm:col-span-4 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white"
                  />
                  <select
                    value={newPayment.paymentMethod}
                    onChange={(e) => setNewPayment((p) => ({ ...p, paymentMethod: e.target.value }))}
                    className="col-span-2 sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-white"
                  >
                    <option value="PIX">PIX</option>
                    <option value="CARTAO">Cartão</option>
                    <option value="BOLETO">Boleto</option>
                  </select>
                </form>

                {loadingPayments ? (
                  <p className="text-[11px] text-slate-400">Carregando histórico...</p>
                ) : payments.length === 0 ? (
                  <p className="text-[11px] text-slate-500">Nenhum pagamento registrado para esta oficina.</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {payments.map((pay) => {
                      const badge = PAYMENT_STATUS_BADGES[pay.status];
                      return (
                        <div
                          key={pay.id}
                          className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
                        >
                          <div>
                            <p className="font-semibold text-white">
                              {pay.description}{' '}
                              <span className="text-[10px] text-slate-400 font-normal">
                                ({pay.kind === 'IMPLEMENTATION_FEE' ? 'Implementação' : 'Mensalidade'} • {pay.paymentMethod})
                              </span>
                            </p>
                            <p className="text-slate-400 font-mono">
                              R$ {Number(pay.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              {pay.dueDate ? ` • Venc: ${new Date(pay.dueDate).toLocaleDateString('pt-BR')}` : ''}
                              {pay.paidAt ? ` • Pago: ${new Date(pay.paidAt).toLocaleDateString('pt-BR')}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}>
                              {badge.label}
                            </span>
                            {pay.status !== 'APPROVED' && (
                              <button
                                type="button"
                                onClick={() => handleUpdatePaymentStatus(pay.id, 'APPROVED')}
                                className="px-2 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 text-[10px] font-bold cursor-pointer"
                              >
                                Aprovar
                              </button>
                            )}
                            {pay.status === 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => handleUpdatePaymentStatus(pay.id, 'REFUSED')}
                                className="px-2 py-0.5 rounded bg-red-600/20 hover:bg-red-600/35 text-red-300 text-[10px] font-bold cursor-pointer"
                              >
                                Recusar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Modules */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-white">Módulos Habilitados nesta Oficina</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {MODULE_LABELS.map((m) => {
                    const active = orgRow.organization.enabledModules.includes(m.key);
                    return (
                      <label
                        key={m.key}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] cursor-pointer"
                      >
                        <span className="text-slate-200 truncate">{m.label}</span>
                        <input
                          type="checkbox"
                          checked={active}
                          disabled={m.key === 'dashboard'}
                          onChange={() => handleToggleModule(m.key)}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: IMPLANTAÇÃO (6 ETAPAS + CHECKLIST 11 ITENS) */}
          {tab === 'onboarding' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Etapa Formal de Implantação</span>
                  <span className="font-mono font-bold text-indigo-300">
                    {orgRow.onboarding.progressPercent}% concluído
                  </span>
                </div>
                <select
                  value={orgRow.onboarding.status}
                  onChange={(e) =>
                    handleOnboardingUpdate({ status: e.target.value as DrawerOrgRow['onboarding']['status'] })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white"
                >
                  {ONBOARDING_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 transition-all"
                    style={{ width: `${orgRow.onboarding.progressPercent}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                {ONBOARDING_LABELS.map((item) => {
                  const done = Boolean(orgRow.onboarding.steps[item.key]);
                  return (
                    <label
                      key={item.key}
                      className="flex items-center gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={(e) =>
                          handleOnboardingUpdate({ steps: { [item.key]: e.target.checked } })
                        }
                      />
                      <span className={done ? 'text-emerald-300 line-through' : 'text-slate-200'}>
                        {item.label}
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="space-y-2 pt-2">
                <label className="block text-[11px] font-semibold text-slate-300">Anotações de Implantação</label>
                <textarea
                  rows={3}
                  value={onboardingNotes}
                  onChange={(e) => setOnboardingNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => handleOnboardingUpdate({ notes: onboardingNotes })}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 size={14} /> Salvar Anotações
                </button>
              </div>
            </div>
          )}

          {/* TAB 5: EQUIPE, SENHAS, LGPD & LEGADO */}
          {tab === 'access' && (
            <div className="space-y-5">
              {/* Users list */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <p className="text-xs font-bold text-white flex items-center gap-2">
                  <UserPlus size={14} className="text-indigo-400" /> Equipe da Oficina ({users.length})
                </p>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {users.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between text-[11px] p-2 rounded-lg bg-slate-900 border border-slate-800"
                    >
                      <div>
                        <span className="font-semibold text-white">{u.name}</span>{' '}
                        <span className="font-mono text-slate-400">({u.username})</span>
                        {u.mustResetPassword && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-bold">
                            TROCA PENDENTE
                          </span>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold text-[10px]">
                        {u.role}
                      </span>
                    </div>
                  ))}
                  {users.length === 0 && (
                    <p className="text-[11px] text-slate-500">Nenhum usuário cadastrado ainda.</p>
                  )}
                </div>

                {/* Add new user */}
                <form onSubmit={handleCreateUser} className="pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    required
                    type="text"
                    placeholder="Nome completo *"
                    value={newUser.name}
                    onChange={(e) => setNewUser((p) => ({ ...p, name: e.target.value }))}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <input
                    required
                    type="text"
                    placeholder="Login (username) *"
                    value={newUser.username}
                    onChange={(e) => setNewUser((p) => ({ ...p, username: e.target.value }))}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                  />
                  <input
                    type="email"
                    placeholder="E-mail"
                    value={newUser.email}
                    onChange={(e) => setNewUser((p) => ({ ...p, email: e.target.value }))}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <select
                    value={newUser.role}
                    onChange={(e) => setNewUser((p) => ({ ...p, role: e.target.value }))}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    <option value="Dono">Dono</option>
                    <option value="Gerente">Gerente</option>
                    <option value="Atendente">Atendente</option>
                    <option value="Financeiro">Financeiro</option>
                    <option value="Mecânico">Mecânico</option>
                    <option value="Estoque">Estoque</option>
                  </select>
                  <input
                    required
                    type="password"
                    minLength={8}
                    placeholder="Senha inicial (8+ caracteres) *"
                    value={newUser.password}
                    onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                    className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="sm:col-span-2 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Adicionar Usuário à Oficina
                  </button>
                </form>
              </div>

              {/* Reset password */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <p className="text-xs font-bold text-white flex items-center gap-2">
                  <KeyRound size={14} className="text-amber-400" /> Redefinir Senha Temporária
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={resetPassTarget}
                    onChange={(e) => setResetPassTarget(e.target.value)}
                    placeholder="username (vazio = Dono)"
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                  />
                  <input
                    type="password"
                    value={resetPassValue}
                    onChange={(e) => setResetPassValue(e.target.value)}
                    placeholder="Nova senha temporária (8+)"
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleResetPassword}
                  className="w-full py-2 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-300 text-xs font-bold cursor-pointer"
                >
                  Definir Senha Temporária
                </button>
              </div>

              {/* LGPD support access */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <p className="text-xs font-bold text-white flex items-center gap-2">
                  <ShieldCheck size={14} className="text-emerald-400" /> Autorização de Suporte (LGPD)
                </p>
                <input
                  type="text"
                  value={supportReason}
                  onChange={(e) => setSupportReason(e.target.value)}
                  placeholder="Motivo detalhado do suporte..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={supportDuration}
                    onChange={(e) => setSupportDuration(Number(e.target.value))}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    <option value={30}>30 minutos</option>
                    <option value={60}>1 hora</option>
                    <option value={120}>2 horas</option>
                    <option value={240}>4 horas</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleGrantSupportAccess}
                    className="flex-1 py-2 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold cursor-pointer"
                  >
                    Registrar Autorização
                  </button>
                </div>
              </div>

              {/* Legacy backup importer */}
              <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/25 space-y-2.5">
                <p className="text-xs font-bold text-amber-300 flex items-center gap-2">
                  <Database size={14} /> Importar Backup Legado (kaen_db.json)
                </p>
                <p className="text-[11px] text-slate-300">
                  Importação idempotente em modo somente leitura. O arquivo original nunca é alterado.
                </p>
                <button
                  type="button"
                  disabled={importingLegacy}
                  onClick={handleImportLegacy}
                  className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {importingLegacy ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />}
                  Importar Backup para esta Oficina
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OrgCommercialDrawer;
