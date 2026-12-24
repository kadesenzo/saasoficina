import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Database,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  LogOut,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  CreditCard,
  FileText
} from 'lucide-react';
import { apiFetch } from '../src/lib/api';
import { useAuth } from '../src/contexts/AuthContext';

interface Plan {
  code: 'founders' | 'start' | 'pro' | 'business';
  name: string;
  description: string;
  monthlyPrice: number;
  regularMonthlyPrice: number;
  maxUsers: number;
  freeMonths: number;
  limitOrganizations: number | null;
  includedModules: string[];
  isFoundersProgram: boolean;
}

interface OrgSummaryRow {
  organization: {
    id: string;
    slug: string;
    displayName: string;
    legalName: string;
    cnpj: string;
    status: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED';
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
    legalName: string;
    cnpj: string;
    cityState: string;
    phone: string;
    email: string;
    responsibleName: string;
    primaryColor: string;
    secondaryColor: string;
    logoUrl: string;
    address: string;
    osPrefix: string;
  } | null;
  subscription: {
    planCode: 'founders' | 'start' | 'pro' | 'business';
    status: 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';
    monthlyAmount: number;
    isFounder: boolean;
    freeMonths: number;
    currentPeriodEnd: string;
    notes: string;
  };
  onboarding: {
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
  };
  usersCount: number;
  counts: {
    clients: number;
    vehicles: number;
    orders: number;
    parts: number;
  };
}

interface AuditLogEntry {
  id: string;
  timestamp: string;
  scope: 'platform' | 'organization';
  organizationId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  target: string;
  details: string;
}

interface OrgUserSummary {
  id: string;
  username: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  mustResetPassword: boolean;
  lastLoginAt?: string;
}

const MODULE_LABELS: { key: string; label: string; group: 'Núcleo' | 'Ecossistema' }[] = [
  { key: 'dashboard', label: 'Dashboard', group: 'Núcleo' },
  { key: 'clients', label: 'Clientes', group: 'Núcleo' },
  { key: 'vehicles', label: 'Veículos', group: 'Núcleo' },
  { key: 'orders', label: 'Ordens de Serviço', group: 'Núcleo' },
  { key: 'budgets', label: 'Orçamentos', group: 'Núcleo' },
  { key: 'checklists', label: 'Checklists', group: 'Núcleo' },
  { key: 'photos', label: 'Fotos', group: 'Núcleo' },
  { key: 'inventory', label: 'Estoque', group: 'Núcleo' },
  { key: 'suppliers', label: 'Fornecedores', group: 'Núcleo' },
  { key: 'financial', label: 'Financeiro', group: 'Núcleo' },
  { key: 'employees', label: 'Funcionários', group: 'Núcleo' },
  { key: 'calendar', label: 'Agenda', group: 'Núcleo' },
  { key: 'warranties', label: 'Garantias', group: 'Núcleo' },
  { key: 'reports', label: 'Relatórios', group: 'Núcleo' },
  { key: 'patio', label: 'Pátio & Boxes', group: 'Núcleo' },
  { key: 'quality', label: 'Qualidade', group: 'Núcleo' },
  { key: 'fiscal', label: 'Fiscal (NF-e/NFS-e)', group: 'Ecossistema' },
  { key: 'marketing', label: 'Marketing', group: 'Ecossistema' },
  { key: 'reviews', label: 'Avaliações', group: 'Ecossistema' },
  { key: 'after_sales', label: 'Pós-Venda', group: 'Ecossistema' },
  { key: 'whatsapp', label: 'WhatsApp Hub', group: 'Ecossistema' },
  { key: 'ai_assistant', label: 'Assistente Técnico IA', group: 'Ecossistema' },
  { key: 'aurevon_ai', label: 'AUREVON AI (Nível 3)', group: 'Ecossistema' },
  { key: 'aurevon_motors', label: 'AUREVON Motors', group: 'Ecossistema' },
  { key: 'aurevon_hub', label: 'Central AUREVON', group: 'Ecossistema' }
];

const ONBOARDING_LABELS: { key: keyof OrgSummaryRow['onboarding']['steps']; label: string }[] = [
  { key: 'companyDataComplete', label: 'Dados empresariais e CNPJ concluídos' },
  { key: 'brandingConfigured', label: 'Logotipo e cores personalizadas' },
  { key: 'ownerAccountActive', label: 'Conta do proprietário ativa' },
  { key: 'teamInvited', label: 'Equipe e permissões cadastradas' },
  { key: 'servicesAndInventorySeeded', label: 'Serviços base e estoque inicial' },
  { key: 'trainingCompleted', label: 'Treinamento assistido realizado' },
  { key: 'goLiveApproved', label: 'Aprovação final de entrada em produção' }
];

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  TRIAL: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  PAST_DUE: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  SUSPENDED: 'bg-red-500/15 text-red-300 border-red-500/30'
};

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Ativa',
  TRIAL: 'Em teste',
  PAST_DUE: 'Inadimplente',
  SUSPENDED: 'Suspensa'
};

const AurevonAdminPanel: React.FC = () => {
  const navigate = useNavigate();
  const {
    loading: authLoading,
    session,
    platformAdminConfigured,
    setupPlatformAdmin,
    loginPlatformAdmin,
    logout,
    refreshPublicStatus
  } = useAuth();

  // Auth form states
  const [setupName, setSetupName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Console states
  const [activeTab, setActiveTab] = useState<'orgs' | 'plans' | 'isolation' | 'audit'>('orgs');
  const [loadingData, setLoadingData] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [kpis, setKpis] = useState({
    totalOrgs: 0,
    activeOrgs: 0,
    trialOrgs: 0,
    pastDueOrgs: 0,
    suspendedOrgs: 0,
    founderOrgs: 0,
    founderSlotsAvailable: 3,
    payingOrgs: 0,
    mrr: 0
  });
  const [orgs, setOrgs] = useState<OrgSummaryRow[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Isolation test
  const [isoResult, setIsoResult] = useState<{
    passed: boolean;
    executedAt: string;
    checks: { name: string; passed: boolean; detail: string }[];
  } | null>(null);
  const [runningIso, setRunningIso] = useState(false);

  // Onboarding wizard modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [creatingOrg, setCreatingOrg] = useState(false);
  const [createForm, setCreateForm] = useState({
    displayName: '',
    slug: '',
    legalName: '',
    cnpj: '',
    cityState: '',
    address: '',
    phone: '',
    email: '',
    responsibleName: '',
    primaryColor: '#4f46e5',
    secondaryColor: '#0f172a',
    osPrefix: 'OS',
    planCode: 'founders' as 'founders' | 'start' | 'pro' | 'business',
    isFounder: true,
    enabledModules: MODULE_LABELS.filter((m) => m.group === 'Núcleo').map((m) => m.key),
    ownerName: '',
    ownerUsername: '',
    ownerEmail: '',
    ownerPassword: ''
  });

  // Org detail drawer
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'general' | 'subscription' | 'onboarding' | 'access'>('general');
  const [selectedOrgUsers, setSelectedOrgUsers] = useState<OrgUserSummary[]>([]);
  const [resetPassTarget, setResetPassTarget] = useState('');
  const [resetPassValue, setResetPassValue] = useState('');
  const [supportReason, setSupportReason] = useState('');
  const [supportDuration, setSupportDuration] = useState(60);
  const [importingLegacy, setImportingLegacy] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');

  const isPlatformAuthenticated = session?.scope === 'platform';

  const loadConsoleData = useCallback(async () => {
    if (!isPlatformAuthenticated) return;
    setLoadingData(true);
    try {
      const [overview, logs] = await Promise.all([
        apiFetch<{ kpis: typeof kpis; organizations: OrgSummaryRow[]; plans: Plan[] }>('/api/platform/overview'),
        apiFetch<AuditLogEntry[]>('/api/platform/audit-logs')
      ]);
      setKpis(overview.kpis);
      setOrgs(overview.organizations);
      setPlans(overview.plans);
      setAuditLogs(logs);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao carregar dados do console.' });
    } finally {
      setLoadingData(false);
    }
  }, [isPlatformAuthenticated]);

  useEffect(() => {
    loadConsoleData();
  }, [loadConsoleData]);

  const selectedOrg = useMemo(
    () => orgs.find((o) => o.organization.id === selectedOrgId) || null,
    [orgs, selectedOrgId]
  );

  useEffect(() => {
    if (!selectedOrgId || !isPlatformAuthenticated) return;
    setSuspendReason(selectedOrg?.organization.suspensionReason || '');
    apiFetch<OrgUserSummary[]>(`/api/platform/organizations/${encodeURIComponent(selectedOrgId)}/users`)
      .then(setSelectedOrgUsers)
      .catch(() => setSelectedOrgUsers([]));
  }, [selectedOrgId, isPlatformAuthenticated, selectedOrg?.organization.suspensionReason]);

  const filteredOrgs = useMemo(() => {
    return orgs.filter((row) => {
      const matchStatus = statusFilter === 'ALL' || row.organization.status === statusFilter;
      const q = searchTerm.trim().toLowerCase();
      const matchSearch =
        !q ||
        row.organization.displayName.toLowerCase().includes(q) ||
        row.organization.slug.toLowerCase().includes(q) ||
        row.organization.cnpj.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [orgs, searchTerm, statusFilter]);

  const flash = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback((prev) => (prev?.text === text ? null : prev)), 6000);
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      await setupPlatformAdmin({
        name: setupName.trim(),
        email: setupEmail.trim(),
        password: setupPassword
      });
    } catch (err: any) {
      setAuthError(err?.message || 'Erro ao criar administrador da plataforma.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      await loginPlatformAdmin({ email: loginEmail.trim(), password: loginPassword });
    } catch (err: any) {
      setAuthError(err?.message || 'Credenciais inválidas.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingOrg(true);
    try {
      await apiFetch('/api/platform/organizations', {
        method: 'POST',
        body: JSON.stringify(createForm)
      });
      setShowCreateModal(false);
      setWizardStep(1);
      setCreateForm({
        displayName: '',
        slug: '',
        legalName: '',
        cnpj: '',
        cityState: '',
        address: '',
        phone: '',
        email: '',
        responsibleName: '',
        primaryColor: '#4f46e5',
        secondaryColor: '#0f172a',
        osPrefix: 'OS',
        planCode: kpis.founderSlotsAvailable > 0 ? 'founders' : 'start',
        isFounder: kpis.founderSlotsAvailable > 0,
        enabledModules: MODULE_LABELS.filter((m) => m.group === 'Núcleo').map((m) => m.key),
        ownerName: '',
        ownerUsername: '',
        ownerEmail: '',
        ownerPassword: ''
      });
      await loadConsoleData();
      await refreshPublicStatus();
      flash('ok', 'Nova oficina cadastrada com ambiente isolado!');
    } catch (err: any) {
      flash('err', err?.message || 'Falha ao cadastrar oficina.');
    } finally {
      setCreatingOrg(false);
    }
  };

  const handleStatusChange = async (orgId: string, status: 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'SUSPENDED') => {
    try {
      await apiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, suspensionReason: status === 'SUSPENDED' ? suspendReason : '' })
      });
      await loadConsoleData();
      await refreshPublicStatus();
      flash('ok', `Status atualizado para ${STATUS_LABELS[status]}.`);
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao alterar status.');
    }
  };

  const handleToggleModule = async (org: OrgSummaryRow['organization'], modKey: string) => {
    if (modKey === 'dashboard') return;
    const has = org.enabledModules.includes(modKey);
    const next = has
      ? org.enabledModules.filter((m) => m !== modKey)
      : [...org.enabledModules, modKey];
    try {
      await apiFetch(`/api/platform/organizations/${encodeURIComponent(org.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabledModules: next })
      });
      await loadConsoleData();
      flash('ok', 'Módulos da oficina atualizados.');
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao atualizar módulos.');
    }
  };

  const handleUpdateSubscription = async (orgId: string, planCode: Plan['code'], status: string) => {
    try {
      await apiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/subscription`, {
        method: 'PATCH',
        body: JSON.stringify({
          planCode,
          isFounder: planCode === 'founders',
          status
        })
      });
      await loadConsoleData();
      flash('ok', 'Assinatura e plano atualizados.');
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao atualizar assinatura.');
    }
  };

  const handleToggleOnboardingStep = async (
    orgId: string,
    stepKey: keyof OrgSummaryRow['onboarding']['steps'],
    value: boolean
  ) => {
    try {
      await apiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/onboarding`, {
        method: 'PATCH',
        body: JSON.stringify({ steps: { [stepKey]: value } })
      });
      await loadConsoleData();
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao atualizar checklist.');
    }
  };

  const handleResetPassword = async (orgId: string) => {
    if (!resetPassValue || resetPassValue.length < 8) {
      flash('err', 'A senha temporária deve ter pelo menos 8 caracteres.');
      return;
    }
    try {
      await apiFetch(`/api/platform/organizations/${encodeURIComponent(orgId)}/reset-owner-password`, {
        method: 'POST',
        body: JSON.stringify({ username: resetPassTarget || undefined, newPassword: resetPassValue })
      });
      setResetPassValue('');
      const users = await apiFetch<OrgUserSummary[]>(`/api/platform/organizations/${encodeURIComponent(orgId)}/users`);
      setSelectedOrgUsers(users);
      flash('ok', 'Senha temporária definida! O usuário precisará alterá-la no próximo login.');
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao redefinir senha.');
    }
  };

  const handleGrantSupportAccess = async (orgId: string) => {
    try {
      await apiFetch('/api/platform/support-access', {
        method: 'POST',
        body: JSON.stringify({ organizationId: orgId, reason: supportReason, durationMinutes: supportDuration })
      });
      setSupportReason('');
      await loadConsoleData();
      flash('ok', 'Autorização temporária de suporte registrada em auditoria.');
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao registrar acesso de suporte.');
    }
  };

  const handleImportLegacyKaen = async (orgId: string, displayName: string) => {
    if (!window.confirm(`Importar dados legados do backup kaen_db.json (somente leitura) para "${displayName}"? Senhas antigas em texto puro e chaves privadas serão descartadas automaticamente.`)) {
      return;
    }
    setImportingLegacy(true);
    try {
      const res = await apiFetch<any>(
        `/api/platform/organizations/${encodeURIComponent(orgId)}/import-legacy-kaen`,
        { method: 'POST' }
      );
      await loadConsoleData();
      const users = await apiFetch<OrgUserSummary[]>(`/api/platform/organizations/${encodeURIComponent(orgId)}/users`);
      setSelectedOrgUsers(users);
      flash(
        'ok',
        `Backup importado: ${res.importedCounts?.clients || 0} clientes, ${res.importedCounts?.vehicles || 0} veículos, ${res.importedCounts?.orders || 0} OS, ${res.importedUsers || 0} usuário(s) sem senha.`
      );
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao importar backup legado.');
    } finally {
      setImportingLegacy(false);
    }
  };

  const handleRunIsolationTest = async () => {
    setRunningIso(true);
    try {
      const res = await apiFetch<typeof isoResult>('/api/platform/test-isolation');
      setIsoResult(res);
      await loadConsoleData();
      flash(res?.passed ? 'ok' : 'err', res?.passed ? 'Todos os testes de isolamento passaram.' : 'Falha detectada em um dos testes.');
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao executar teste de isolamento.');
    } finally {
      setRunningIso(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#020617] text-slate-300 flex items-center justify-center gap-2 text-sm">
        <Loader2 size={18} className="animate-spin text-indigo-400" />
        Verificando sessão da plataforma...
      </div>
    );
  }

  // Unauthenticated view (Setup first admin OR login)
  if (!isPlatformAuthenticated) {
    return (
      <div className="min-h-screen bg-[#020617] text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
                <Layers size={20} />
              </div>
              <div>
                <h1 className="text-lg font-black text-white tracking-tight">AUREVON SaaS Admin</h1>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                  AUREVON Technology · Governança
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft size={14} /> Login Oficinas
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
            {!platformAdminConfigured ? (
              <>
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    <Sparkles size={13} /> Configuração inicial única
                  </div>
                  <h2 className="text-xl font-bold text-white">Criar Administrador Master</h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Nenhuma conta master existe ainda. Defina o administrador principal da plataforma
                    AUREVON Auto (esta tela é bloqueada permanentemente após a criação).
                  </p>
                </div>

                {authError && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-start gap-2">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                )}

                <form onSubmit={handleSetupSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Nome completo</label>
                    <input
                      type="text"
                      required
                      value={setupName}
                      onChange={(e) => setSetupName(e.target.value)}
                      placeholder="Seu nome"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">E-mail corporativo</label>
                    <input
                      type="email"
                      required
                      value={setupEmail}
                      onChange={(e) => setSetupEmail(e.target.value)}
                      placeholder="admin@aurevon.tech"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Senha master (mínimo 10 caracteres)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={10}
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      placeholder="Crie uma senha forte"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {authSubmitting ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                    Ativar Console AUREVON
                  </button>
                </form>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-white">Acesso Executivo</h2>
                  <p className="text-xs text-slate-400">
                    Área exclusiva da equipe AUREVON Technology para gerenciar oficinas, planos e implantação.
                  </p>
                </div>

                {authError && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-start gap-2">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">E-mail</label>
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="admin@aurevon.tech"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Senha</label>
                    <input
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••••"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {authSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
                    Entrar no Console
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100">
      {/* Top Executive Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shrink-0">
              <Layers size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-black text-white truncate">AUREVON Auto · Console SaaS</p>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 truncate">
                AUREVON Technology · {session?.email || session?.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadConsoleData}
              className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Atualizar dados"
            >
              <RefreshCw size={15} className={loadingData ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              <Building2 size={14} /> Login Oficinas
            </button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/aurevon-admin', { replace: true });
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-red-300 hover:bg-red-500/10 cursor-pointer"
            >
              <LogOut size={14} /> Sair
            </button>
          </div>
        </div>

        {/* Navigation tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto pb-0">
          {[
            { id: 'orgs', label: 'Oficinas & Onboarding', icon: Building2 },
            { id: 'plans', label: 'Planos Oficiais', icon: CreditCard },
            { id: 'isolation', label: 'Segurança & Isolamento', icon: ShieldCheck },
            { id: 'audit', label: 'Auditoria', icon: FileText }
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-indigo-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'ok' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              <span>{feedback.text}</span>
            </div>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {/* TAB 1: OVERVIEW & ORGS */}
        {activeTab === 'orgs' && (
          <div className="space-y-6">
            {/* Real KPI Grid */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Total de Oficinas', value: kpis.totalOrgs, accent: 'text-white' },
                { label: 'Ativas', value: kpis.activeOrgs, accent: 'text-emerald-400' },
                { label: 'Em Teste', value: kpis.trialOrgs, accent: 'text-sky-400' },
                { label: 'Suspensas', value: kpis.suspendedOrgs, accent: 'text-red-400' },
                {
                  label: 'Fundadoras (12m)',
                  value: `${kpis.founderOrgs}/3`,
                  accent: 'text-amber-300'
                },
                {
                  label: 'MRR Real',
                  value: `R$ ${kpis.mrr.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
                  accent: 'text-indigo-300'
                }
              ].map((card) => (
                <div
                  key={card.label}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1"
                >
                  <p className="text-[11px] font-medium text-slate-400">{card.label}</p>
                  <p className={`text-xl font-black tabular-nums ${card.accent}`}>{card.value}</p>
                </div>
              ))}
            </div>

            {/* Action & Filter Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 max-w-xl">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar por nome, slug ou CNPJ..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="ALL">Todos os status</option>
                  <option value="ACTIVE">Ativas</option>
                  <option value="TRIAL">Em teste</option>
                  <option value="PAST_DUE">Inadimplentes</option>
                  <option value="SUSPENDED">Suspensas</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCreateForm((prev) => ({
                    ...prev,
                    planCode: kpis.founderSlotsAvailable > 0 ? 'founders' : 'start',
                    isFounder: kpis.founderSlotsAvailable > 0
                  }));
                  setWizardStep(1);
                  setShowCreateModal(true);
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus size={15} /> Cadastrar Nova Oficina
              </button>
            </div>

            {/* Organizations List */}
            {filteredOrgs.length === 0 ? (
              <div className="bg-slate-900/60 border border-dashed border-slate-800 rounded-2xl p-12 text-center space-y-3">
                <Building2 size={32} className="mx-auto text-slate-600" />
                <h3 className="text-sm font-bold text-white">Nenhuma oficina encontrada</h3>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Cadastre a primeira oficina parceira pelo assistente de implantação. O arquivo
                  legado <code className="text-slate-300">kaen_db.json</code> permanece intacto como backup.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredOrgs.map((row) => {
                  const { organization: org, settings, subscription, onboarding, counts, usersCount } = row;
                  return (
                    <div
                      key={org.id}
                      onClick={() => {
                        setSelectedOrgId(org.id);
                        setDetailTab('general');
                      }}
                      className="bg-slate-900 border border-slate-800 hover:border-indigo-500/60 rounded-2xl p-5 space-y-4 transition-all cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {settings?.logoUrl ? (
                            <img
                              src={settings.logoUrl}
                              alt={org.displayName}
                              className="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0"
                            />
                          ) : (
                            <div
                              className="w-11 h-11 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0"
                              style={{ backgroundColor: settings?.primaryColor || '#4f46e5' }}
                            >
                              {org.displayName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-white truncate">{org.displayName}</h3>
                            <p className="text-[11px] font-mono text-slate-400 truncate">
                              {org.slug} {org.cnpj ? `• ${org.cnpj}` : ''}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold border shrink-0 ${STATUS_STYLES[org.status]}`}
                        >
                          {STATUS_LABELS[org.status]}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-200 font-semibold">
                          {org.isFounder
                            ? `Fundadora #${org.founderSlot}/3 • 12m grátis`
                            : `Plano ${org.planCode.toUpperCase()} • R$ ${subscription.monthlyAmount}/mês`}
                        </span>
                        <span className="text-slate-400 flex items-center gap-1">
                          <Users size={12} /> {usersCount} usuário(s)
                        </span>
                        {org.legacyImport && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-300 font-semibold">
                            Backup legado importado
                          </span>
                        )}
                      </div>

                      {/* Operational counts (metadata only - LGPD safe) */}
                      <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-800/80 text-center">
                        <div>
                          <p className="text-xs font-bold text-white tabular-nums">{counts.clients}</p>
                          <p className="text-[10px] text-slate-500">Clientes</p>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-white tabular-nums">{counts.vehicles}</p>
                          <p className="text-[10px] text-slate-500">Veículos</p>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-white tabular-nums">{counts.orders}</p>
                          <p className="text-[10px] text-slate-500">OS</p>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-white tabular-nums">{counts.parts}</p>
                          <p className="text-[10px] text-slate-500">Peças</p>
                        </div>
                      </div>

                      {/* Onboarding progress */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>Implantação assistida</span>
                          <span className="font-mono font-bold text-slate-200">{onboarding.progressPercent}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-indigo-500 transition-all"
                            style={{ width: `${onboarding.progressPercent}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: PLANS */}
        {activeTab === 'plans' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {plans.map((plan) => (
              <div
                key={plan.code}
                className={`rounded-2xl p-5 border flex flex-col justify-between space-y-4 ${
                  plan.isFoundersProgram
                    ? 'bg-gradient-to-b from-indigo-950/60 to-slate-900 border-indigo-500/50'
                    : 'bg-slate-900 border-slate-800'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-white">{plan.name}</h3>
                    {plan.isFoundersProgram && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        {kpis.founderSlotsAvailable} vaga(s)
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{plan.description}</p>
                  <div className="pt-2">
                    <p className="text-2xl font-black text-white tabular-nums">
                      {plan.monthlyPrice === 0 ? 'R$ 0' : `R$ ${plan.monthlyPrice}`}
                      <span className="text-xs font-medium text-slate-400"> /mês</span>
                    </p>
                    {plan.isFoundersProgram && (
                      <p className="text-[11px] text-emerald-400 font-semibold">
                        12 meses gratuitos (após: R$ {plan.regularMonthlyPrice}/mês)
                      </p>
                    )}
                  </div>
                </div>
                <div className="space-y-2 pt-3 border-t border-slate-800 text-xs text-slate-300">
                  <p>Até <strong>{plan.maxUsers}</strong> usuários ativos</p>
                  <p><strong>{plan.includedModules.length}</strong> módulos incluídos</p>
                  {plan.limitOrganizations && (
                    <p className="text-amber-300">Limite: {plan.limitOrganizations} oficinas</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: ISOLATION & SECURITY */}
        {activeTab === 'isolation' && (
          <div className="space-y-5">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <ShieldCheck size={18} className="text-emerald-400" />
                    Teste Automático de Isolamento Multi-Tenant
                  </h2>
                  <p className="text-xs text-slate-400">
                    Cria duas oficinas temporárias em memória/base, valida separação estrita, bloqueio de
                    suspensão e ausência de fallback legado, e remove os dados de teste ao final.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunIsolationTest}
                  disabled={runningIso}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {runningIso ? <Loader2 size={14} className="animate-spin" /> : <Activity size={14} />}
                  Executar Teste Agora
                </button>
              </div>

              {isoResult && (
                <div className="space-y-3 pt-3 border-t border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className={isoResult.passed ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                      {isoResult.passed ? 'Resultado: APROVADO' : 'Resultado: ATENÇÃO'}
                    </span>
                    <span className="text-slate-500 font-mono">
                      {new Date(isoResult.executedAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {isoResult.checks.map((c) => (
                      <div
                        key={c.name}
                        className={`p-3.5 rounded-xl border ${
                          c.passed
                            ? 'bg-emerald-500/5 border-emerald-500/25'
                            : 'bg-red-500/5 border-red-500/25'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-bold text-white">
                          {c.passed ? (
                            <CheckCircle2 size={14} className="text-emerald-400" />
                          ) : (
                            <ShieldAlert size={14} className="text-red-400" />
                          )}
                          {c.name}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">{c.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-2 text-xs text-slate-300">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Database size={16} className="text-indigo-400" />
                Garantias LGPD e Backup Legado
              </div>
              <p>• O arquivo <code className="text-slate-200">kaen_db.json</code> é mantido 100% intacto como backup somente leitura.</p>
              <p>• O console AUREVON SaaS exibe apenas metadados e contagens operacionais — nunca lista clientes finais sem autorização de suporte registrada.</p>
              <p>• Todas as senhas novas usam hash <code className="text-slate-200">scrypt</code> com salt aleatório e sessões assinadas com HMAC-SHA256.</p>
              <p>• Endpoints legados compartilhados (<code className="text-slate-200">/api/sync/*</code>, <code className="text-slate-200">/api/rooms/*</code>) foram desativados permanentemente (HTTP 410).</p>
            </div>
          </div>
        )}

        {/* TAB 4: AUDIT LOGS */}
        {activeTab === 'audit' && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Registro de Auditoria da Plataforma</h2>
              <span className="text-xs text-slate-400 tabular-nums">{auditLogs.length} evento(s)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Data/Hora</th>
                    <th className="px-4 py-3 font-semibold">Escopo</th>
                    <th className="px-4 py-3 font-semibold">Ação</th>
                    <th className="px-4 py-3 font-semibold">Responsável</th>
                    <th className="px-4 py-3 font-semibold">Alvo / Detalhes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleString('pt-BR')}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 uppercase">
                          {log.scope === 'platform' ? 'Plataforma' : 'Oficina'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-indigo-300">{log.action}</td>
                      <td className="px-4 py-2.5 text-slate-200">{log.actorName}</td>
                      <td className="px-4 py-2.5 text-slate-400">
                        <span className="text-slate-200 font-medium">{log.target}</span>
                        {log.details ? ` — ${log.details}` : ''}
                      </td>
                    </tr>
                  ))}
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        Nenhum evento registrado ainda.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* ONBOARDING WIZARD MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between sticky top-0 bg-slate-900 z-10">
              <div>
                <h2 className="text-base font-bold text-white">Cadastrar Nova Oficina</h2>
                <p className="text-xs text-slate-400">Etapa {wizardStep} de 3 — Implantação assistida AUREVON</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateOrg} className="p-6 space-y-5">
              {wizardStep === 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Nome de exibição *</label>
                    <input
                      type="text"
                      required
                      value={createForm.displayName}
                      onChange={(e) => {
                        const val = e.target.value;
                        const autoSlug = val
                          .normalize('NFD')
                          .replace(/[\u0300-\u036f]/g, '')
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, '-')
                          .replace(/^-+|-+$/g, '');
                        setCreateForm((p) => ({
                          ...p,
                          displayName: val,
                          slug: p.slug ? p.slug : autoSlug
                        }));
                      }}
                      placeholder="Ex.: Auto Center Modelo"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Código / Slug único *</label>
                    <input
                      type="text"
                      required
                      value={createForm.slug}
                      onChange={(e) => setCreateForm((p) => ({ ...p, slug: e.target.value }))}
                      placeholder="ex.: auto-center-modelo"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">CNPJ</label>
                    <input
                      type="text"
                      value={createForm.cnpj}
                      onChange={(e) => setCreateForm((p) => ({ ...p, cnpj: e.target.value }))}
                      placeholder="00.000.000/0001-00"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Razão Social</label>
                    <input
                      type="text"
                      value={createForm.legalName}
                      onChange={(e) => setCreateForm((p) => ({ ...p, legalName: e.target.value }))}
                      placeholder="Razão social LTDA"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Cidade / UF</label>
                    <input
                      type="text"
                      value={createForm.cityState}
                      onChange={(e) => setCreateForm((p) => ({ ...p, cityState: e.target.value }))}
                      placeholder="São Paulo/SP"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Telefone / WhatsApp</label>
                    <input
                      type="text"
                      value={createForm.phone}
                      onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="(11) 99999-9999"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Endereço</label>
                    <input
                      type="text"
                      value={createForm.address}
                      onChange={(e) => setCreateForm((p) => ({ ...p, address: e.target.value }))}
                      placeholder="Rua, número, bairro"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Cor primária</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={createForm.primaryColor}
                        onChange={(e) => setCreateForm((p) => ({ ...p, primaryColor: e.target.value }))}
                        className="w-10 h-9 rounded bg-slate-950 border border-slate-700 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={createForm.primaryColor}
                        onChange={(e) => setCreateForm((p) => ({ ...p, primaryColor: e.target.value }))}
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Prefixo das OS</label>
                    <input
                      type="text"
                      value={createForm.osPrefix}
                      onChange={(e) => setCreateForm((p) => ({ ...p, osPrefix: e.target.value.toUpperCase() }))}
                      placeholder="OS"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
                    />
                  </div>
                </div>
              )}

              {wizardStep === 2 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {plans.map((p) => {
                      const disabled = p.isFoundersProgram && kpis.founderSlotsAvailable <= 0;
                      const selected = createForm.planCode === p.code;
                      return (
                        <button
                          key={p.code}
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            setCreateForm((prev) => ({
                              ...prev,
                              planCode: p.code,
                              isFounder: p.isFoundersProgram,
                              enabledModules: [...p.includedModules]
                            }))
                          }
                          className={`p-4 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 ${
                            selected
                              ? 'bg-indigo-600/15 border-indigo-500 text-white'
                              : 'bg-slate-950 border-slate-800 text-slate-300'
                          }`}
                        >
                          <p className="text-sm font-bold">{p.name}</p>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {p.isFoundersProgram
                              ? `12 meses grátis (${kpis.founderSlotsAvailable} vagas)`
                              : `R$ ${p.monthlyPrice}/mês • até ${p.maxUsers} usuários`}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2 pt-2">
                    <p className="text-xs font-semibold text-slate-300">Módulos habilitados</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {MODULE_LABELS.map((m) => {
                        const checked = createForm.enabledModules.includes(m.key);
                        return (
                          <label
                            key={m.key}
                            className="flex items-center gap-2 p-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={m.key === 'dashboard'}
                              onChange={() => {
                                setCreateForm((prev) => ({
                                  ...prev,
                                  enabledModules: checked
                                    ? prev.enabledModules.filter((k) => k !== m.key)
                                    : [...prev.enabledModules, m.key]
                                }));
                              }}
                            />
                            <span className="truncate">{m.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {wizardStep === 3 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-xs text-indigo-200">
                    Defina o primeiro administrador (Dono) desta oficina. A senha será protegida com hash <code className="text-white">scrypt</code>.
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Nome do proprietário *</label>
                    <input
                      type="text"
                      required
                      value={createForm.ownerName}
                      onChange={(e) => setCreateForm((p) => ({ ...p, ownerName: e.target.value }))}
                      placeholder="Nome completo"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Login (username) *</label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={createForm.ownerUsername}
                      onChange={(e) => setCreateForm((p) => ({ ...p, ownerUsername: e.target.value }))}
                      placeholder="ex.: diretor"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">E-mail do proprietário *</label>
                    <input
                      type="email"
                      required
                      value={createForm.ownerEmail}
                      onChange={(e) => setCreateForm((p) => ({ ...p, ownerEmail: e.target.value }))}
                      placeholder="dono@oficina.com"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Senha inicial (mínimo 8 caracteres) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={createForm.ownerPassword}
                      onChange={(e) => setCreateForm((p) => ({ ...p, ownerPassword: e.target.value }))}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => (wizardStep > 1 ? setWizardStep((s) => (s - 1) as any) : setShowCreateModal(false))}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  {wizardStep > 1 ? 'Voltar' : 'Cancelar'}
                </button>
                {wizardStep < 3 ? (
                  <button
                    type="button"
                    onClick={() => setWizardStep((s) => (s + 1) as any)}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Próxima Etapa
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={creatingOrg}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {creatingOrg ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                    Criar Ambiente da Oficina
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ORGANIZATION DETAIL DRAWER */}
      {selectedOrg && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-xl bg-slate-900 border-l border-slate-800 h-full overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">{selectedOrg.organization.displayName}</h2>
                <p className="text-xs font-mono text-slate-400">
                  {selectedOrg.organization.slug} • ID: {selectedOrg.organization.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrgId(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex items-center gap-1 border-b border-slate-800 overflow-x-auto">
              {[
                { id: 'general', label: 'Status & Módulos' },
                { id: 'subscription', label: 'Assinatura' },
                { id: 'onboarding', label: 'Implantação' },
                { id: 'access', label: 'Acessos & Legado' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDetailTab(t.id as any)}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 whitespace-nowrap cursor-pointer ${
                    detailTab === t.id
                      ? 'border-indigo-500 text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {detailTab === 'general' && (
              <div className="space-y-5">
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                  <p className="text-xs font-bold text-white">Situação Operacional</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleStatusChange(selectedOrg.organization.id, 'ACTIVE')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <PlayCircle size={14} /> Ativar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(selectedOrg.organization.id, 'TRIAL')}
                      className="px-3 py-1.5 rounded-lg bg-sky-600/20 border border-sky-500/40 text-sky-300 text-xs font-bold cursor-pointer"
                    >
                      Colocar em Teste
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(selectedOrg.organization.id, 'PAST_DUE')}
                      className="px-3 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-300 text-xs font-bold cursor-pointer"
                    >
                      Inadimplente
                    </button>
                  </div>
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <input
                      type="text"
                      value={suspendReason}
                      onChange={(e) => setSuspendReason(e.target.value)}
                      placeholder="Motivo da suspensão (opcional)"
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleStatusChange(selectedOrg.organization.id, 'SUSPENDED')}
                      className="px-3 py-1.5 rounded-lg bg-red-600/20 border border-red-500/40 text-red-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <PauseCircle size={14} /> Suspender Ambiente
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-white">Módulos Ativos</p>
                  <div className="grid grid-cols-2 gap-2">
                    {MODULE_LABELS.map((m) => {
                      const active = selectedOrg.organization.enabledModules.includes(m.key);
                      return (
                        <label
                          key={m.key}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs cursor-pointer"
                        >
                          <span className="text-slate-200 truncate">{m.label}</span>
                          <input
                            type="checkbox"
                            checked={active}
                            disabled={m.key === 'dashboard'}
                            onChange={() => handleToggleModule(selectedOrg.organization, m.key)}
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {detailTab === 'subscription' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
                  <p className="text-slate-400">Plano atual</p>
                  <p className="text-base font-bold text-white">
                    {selectedOrg.organization.isFounder
                      ? `Programa Fundadores (#${selectedOrg.organization.founderSlot}/3 — 12m grátis)`
                      : selectedOrg.subscription.planCode.toUpperCase()}
                  </p>
                  <p className="text-slate-300">
                    Valor mensal: <strong>R$ {selectedOrg.subscription.monthlyAmount.toFixed(2)}</strong> • Status: {selectedOrg.subscription.status}
                  </p>
                  <p className="text-slate-500">
                    Vigência até {new Date(selectedOrg.subscription.currentPeriodEnd).toLocaleDateString('pt-BR')}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-white">Alterar Plano</p>
                  <div className="grid grid-cols-2 gap-2">
                    {plans.map((p) => (
                      <button
                        key={p.code}
                        type="button"
                        onClick={() => handleUpdateSubscription(selectedOrg.organization.id, p.code, 'ACTIVE')}
                        className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                          selectedOrg.subscription.planCode === p.code
                            ? 'bg-indigo-600/20 border-indigo-500 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-300'
                        }`}
                      >
                        <p className="font-bold">{p.name}</p>
                        <p className="text-slate-400">
                          {p.monthlyPrice === 0 ? '12m grátis' : `R$ ${p.monthlyPrice}/mês`}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {detailTab === 'onboarding' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white flex items-center gap-2">
                    <ClipboardCheck size={15} className="text-indigo-400" /> Progresso de Implantação
                  </span>
                  <span className="font-mono font-bold text-indigo-300">
                    {selectedOrg.onboarding.progressPercent}%
                  </span>
                </div>
                {ONBOARDING_LABELS.map((item) => {
                  const done = selectedOrg.onboarding.steps[item.key];
                  return (
                    <label
                      key={item.key}
                      className="flex items-center gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={(e) =>
                          handleToggleOnboardingStep(selectedOrg.organization.id, item.key, e.target.checked)
                        }
                      />
                      <span className={done ? 'text-emerald-300 line-through' : 'text-slate-200'}>
                        {item.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {detailTab === 'access' && (
              <div className="space-y-5">
                {/* Users list & temp password reset */}
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                  <p className="text-xs font-bold text-white flex items-center gap-2">
                    <KeyRound size={14} className="text-indigo-400" /> Usuários & Redefinição de Senha
                  </p>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {selectedOrgUsers.map((u) => (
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
                        <span className="text-slate-400">{u.role}</span>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-800">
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
                    onClick={() => handleResetPassword(selectedOrg.organization.id)}
                    className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Definir Senha Temporária
                  </button>
                </div>

                {/* Timed LGPD support grant */}
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                  <p className="text-xs font-bold text-white flex items-center gap-2">
                    <ShieldCheck size={14} className="text-emerald-400" /> Autorização de Suporte (LGPD)
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Registre formalmente o motivo e duração antes de qualquer atendimento técnico nesta oficina.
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
                      onClick={() => handleGrantSupportAccess(selectedOrg.organization.id)}
                      className="flex-1 py-2 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold cursor-pointer"
                    >
                      Registrar Autorização
                    </button>
                  </div>
                </div>

                {/* Explicit read-only legacy backup importer */}
                <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/25 space-y-3">
                  <p className="text-xs font-bold text-amber-300 flex items-center gap-2">
                    <Database size={14} /> Importar Backup Legado (kaen_db.json)
                  </p>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Lê o arquivo <code className="text-white">kaen_db.json</code> em modo somente leitura e importa
                    clientes, veículos e OS de forma idempotente exclusivamente para esta oficina. Senhas antigas em texto puro e
                    chaves privadas VAPID são descartadas automaticamente.
                  </p>
                  <button
                    type="button"
                    disabled={importingLegacy}
                    onClick={() => handleImportLegacyKaen(selectedOrg.organization.id, selectedOrg.organization.displayName)}
                    className="w-full py-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {importingLegacy ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />}
                    Importar Backup para esta Oficina
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AurevonAdminPanel;
