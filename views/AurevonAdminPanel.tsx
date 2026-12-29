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
  FileText,
  Pencil,
  Save,
  Sliders,
  Copy,
  ExternalLink
} from 'lucide-react';
import { platformApiFetch, setPlatformAuthToken } from '../src/lib/api';
import { useAuth } from '../src/contexts/AuthContext';
import PlatformLayout from '../components/PlatformLayout';
import OrgCreateModal from '../components/OrgCreateModal';
import OrgCommercialDrawer, { type DrawerOrgRow } from '../components/OrgCommercialDrawer';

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

interface CommercialConfig {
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

type OrgSummaryRow = DrawerOrgRow;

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

const ONBOARDING_STAGE_LABELS: Record<string, string> = {
  AWAITING_REGISTRATION: 'Aguardando cadastro',
  AWAITING_INFO: 'Aguardando info',
  CONFIGURING: 'Em configuração',
  TESTING: 'Em testes',
  COMPLETED: 'Concluída',
  ACTIVE: 'Ativa'
};

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  ACTIVE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  TRIAL: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  PAST_DUE: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  SUSPENDED: 'bg-red-500/15 text-red-300 border-red-500/30'
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Rascunho',
  ACTIVE: 'Ativa',
  TRIAL: 'Em teste',
  PAST_DUE: 'Inadimplente',
  SUSPENDED: 'Suspensa'
};

interface AurevonAdminPanelProps {
  section?: 'dashboard' | 'organizations' | 'subscriptions' | 'settings';
}

const AurevonAdminPanel: React.FC<AurevonAdminPanelProps> = ({ section = 'dashboard' }) => {
  const navigate = useNavigate();
  const {
    loading: authLoading,
    platformSession,
    platformAdminConfigured,
    passwordlessMode,
    enterPlatformDirect,
    setupPlatformAdmin,
    loginPlatformAdmin,
    logoutPlatform,
    refreshPlatformSession,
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
  const [loadingData, setLoadingData] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [kpis, setKpis] = useState({
    totalOrgs: 0,
    draftOrgs: 0,
    activeOrgs: 0,
    trialOrgs: 0,
    pastDueOrgs: 0,
    suspendedOrgs: 0,
    activeSubscriptions: 0,
    founderOrgs: 0,
    founderSlotsAvailable: 3,
    payingOrgs: 0,
    mrr: 0,
    implementationRevenuePaid: 0,
    implementationRevenuePending: 0,
    newOrgsLast30Days: 0
  });
  const [orgs, setOrgs] = useState<OrgSummaryRow[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [commercialConfig, setCommercialConfig] = useState<CommercialConfig>({
    implementationFeeMin: 250,
    implementationFeeMax: 400,
    defaultImplementationFee: 300,
    foundersLimit: 3,
    foundersFreeMonths: 12,
    gatewayStatus: 'CHECKOUT_READY_WEBHOOK_PENDING',
    caktoSubscriptionCheckoutUrl: 'https://pay.cakto.com.br/3bry3kc_1573752?sck=site',
    caktoImplementationCheckoutUrl: '',
    gatewayNote: '',
    updatedAt: ''
  });
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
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

  // Master platform admin credentials (configured securely in-app)
  const [adminAccountInfo, setAdminAccountInfo] = useState<{
    hasRealPassword: boolean;
    email: string;
    name: string;
    updatedAt: string | null;
  }>({ hasRealPassword: false, email: '', name: 'AUREVON Technology', updatedAt: null });
  const [adminCredName, setAdminCredName] = useState('');
  const [adminCredEmail, setAdminCredEmail] = useState('');
  const [adminCredPassword, setAdminCredPassword] = useState('');
  const [adminCredConfirm, setAdminCredConfirm] = useState('');
  const [savingAdminCreds, setSavingAdminCreds] = useState(false);
  const [dbStatus, setDbStatus] = useState<{
    configured: boolean;
    connected: boolean;
    mode: 'supabase' | 'local_json';
    hydratedFromSupabase: boolean;
    lastSyncedAt: string | null;
    lastError: string | null;
    host: string | null;
  } | null>(null);
  const [syncingDb, setSyncingDb] = useState(false);
  const [schemaSql, setSchemaSql] = useState('');
  const [showSchemaSql, setShowSchemaSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Onboarding wizard modal & drawer
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'dados' | 'brand' | 'commercial' | 'onboarding' | 'access'>('dados');

  const isPlatformAuthenticated = platformSession?.scope === 'platform';

  const loadConsoleData = useCallback(async () => {
    if (!isPlatformAuthenticated) return;
    setLoadingData(true);
    try {
      const [overview, logs, acct, dbInfo] = await Promise.all([
        platformApiFetch<{ kpis: typeof kpis; organizations: OrgSummaryRow[]; plans: Plan[]; commercialConfig?: CommercialConfig }>('/api/platform/overview'),
        platformApiFetch<AuditLogEntry[]>('/api/platform/audit-logs'),
        platformApiFetch<{ hasRealPassword: boolean; email: string; name: string; updatedAt: string | null }>('/api/platform/admin-account'),
        platformApiFetch<NonNullable<typeof dbStatus>>('/api/platform/database-status').catch(() => null)
      ]);
      setKpis(overview.kpis);
      setOrgs(overview.organizations);
      setPlans(overview.plans);
      if (overview.commercialConfig) setCommercialConfig(overview.commercialConfig);
      setAuditLogs(logs);
      if (dbInfo) setDbStatus(dbInfo);
      if (acct) {
        setAdminAccountInfo(acct);
        setAdminCredName((prev) => prev || acct.name || 'AUREVON Technology');
        setAdminCredEmail((prev) => prev || (acct.hasRealPassword ? acct.email : ''));
      }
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



  const handleSaveAdminCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminCredPassword.length < 10) {
      flash('err', 'A senha master precisa ter pelo menos 10 caracteres.');
      return;
    }
    if (adminCredPassword !== adminCredConfirm) {
      flash('err', 'As senhas não coincidem.');
      return;
    }
    setSavingAdminCreds(true);
    try {
      const res = await platformApiFetch<{
        token?: string;
        account: { hasRealPassword: boolean; email: string; name: string; updatedAt: string | null };
      }>('/api/platform/admin-account', {
        method: 'POST',
        body: JSON.stringify({
          name: adminCredName.trim(),
          email: adminCredEmail.trim(),
          password: adminCredPassword
        })
      });
      if (res?.token) setPlatformAuthToken(res.token);
      if (res?.account) setAdminAccountInfo(res.account);
      setAdminCredPassword('');
      setAdminCredConfirm('');
      await refreshPlatformSession();
      await refreshPublicStatus();
      await loadConsoleData();
      flash('ok', 'E-mail e senha master do painel AUREVON CONTROL salvos com sucesso!');
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao salvar credenciais do administrador.');
    } finally {
      setSavingAdminCreds(false);
    }
  };

  const handleLoadOrCopySchema = async (copyNow: boolean) => {
    try {
      let sql = schemaSql;
      if (!sql) {
        const res = await platformApiFetch<{ sql: string }>('/api/platform/database-schema');
        sql = res?.sql || '';
        setSchemaSql(sql);
      }
      if (!sql) {
        flash('err', 'SQL do Supabase indisponível no servidor.');
        return;
      }
      if (copyNow) {
        await navigator.clipboard?.writeText(sql);
        setCopiedSql(true);
        setTimeout(() => setCopiedSql(false), 3000);
        flash('ok', 'SQL copiado! Cole no SQL Editor do Supabase e clique em Run.');
      } else {
        setShowSchemaSql((prev) => !prev);
      }
    } catch (err: any) {
      flash('err', err?.message || 'Não foi possível carregar o SQL do Supabase.');
    }
  };

  const handleTestAndSyncSupabase = async () => {
    setSyncingDb(true);
    try {
      const next = await platformApiFetch<NonNullable<typeof dbStatus>>('/api/platform/database-sync', {
        method: 'POST'
      });
      setDbStatus(next);
      if (next.connected) {
        flash('ok', `Supabase conectado (${next.host || 'PostgreSQL'}) e dados sincronizados com sucesso!`);
      } else {
        flash('err', next.lastError || 'Ainda não foi possível conectar ao Supabase.');
      }
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao testar conexão com o Supabase.');
    } finally {
      setSyncingDb(false);
    }
  };

  const handleSaveCommercialConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await platformApiFetch<{ commercialConfig: CommercialConfig }>('/api/platform/commercial-config', {
        method: 'PATCH',
        body: JSON.stringify({
          implementationFeeMin: Number(commercialConfig.implementationFeeMin),
          implementationFeeMax: Number(commercialConfig.implementationFeeMax),
          defaultImplementationFee: Number(commercialConfig.defaultImplementationFee),
          foundersLimit: Number(commercialConfig.foundersLimit),
          foundersFreeMonths: Number(commercialConfig.foundersFreeMonths),
          caktoSubscriptionCheckoutUrl: commercialConfig.caktoSubscriptionCheckoutUrl,
          caktoImplementationCheckoutUrl: commercialConfig.caktoImplementationCheckoutUrl,
          gatewayNote: commercialConfig.gatewayNote
        })
      });
      if (res?.commercialConfig) setCommercialConfig(res.commercialConfig);
      await loadConsoleData();
      flash('ok', 'Parâmetros comerciais atualizados com sucesso.');
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao salvar parâmetros comerciais.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    setSavingPlan(true);
    try {
      await platformApiFetch(`/api/platform/plans/${editingPlan.code}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingPlan.name,
          description: editingPlan.description,
          monthlyPrice: Number(editingPlan.monthlyPrice),
          regularMonthlyPrice: Number(editingPlan.regularMonthlyPrice),
          maxUsers: Number(editingPlan.maxUsers),
          freeMonths: Number(editingPlan.freeMonths)
        })
      });
      setEditingPlan(null);
      await loadConsoleData();
      flash('ok', `Plano ${editingPlan.name} atualizado.`);
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao atualizar plano.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleRunIsolationTest = async () => {
    setRunningIso(true);
    try {
      const res = await platformApiFetch<typeof isoResult>('/api/platform/test-isolation');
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
            {passwordlessMode && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                <p className="text-xs text-emerald-200 leading-relaxed">
                  <strong>Acesso sem senha ativo (temporário).</strong> Entre diretamente no console corporativo da AUREVON Technology com sessão isolada.
                </p>
                <button
                  type="button"
                  disabled={authSubmitting}
                  onClick={async () => {
                    setAuthError(null);
                    setAuthSubmitting(true);
                    try {
                      await enterPlatformDirect();
                    } catch (err: any) {
                      setAuthError(err?.message || 'Erro ao acessar o console.');
                    } finally {
                      setAuthSubmitting(false);
                    }
                  }}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {authSubmitting ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                  Entrar direto no AUREVON Admin (sem senha)
                </button>
              </div>
            )}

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

  const averageTicket = kpis.payingOrgs > 0 ? kpis.mrr / kpis.payingOrgs : 0;
  const foundersProjectedMrr = kpis.founderOrgs * 139;

  return (
    <PlatformLayout
      adminName={platformSession?.name || 'AUREVON Technology'}
      adminEmail={platformSession?.email || 'admin@aurevon.tech'}
      loading={loadingData}
      passwordlessMode={passwordlessMode}
      onRefresh={loadConsoleData}
      onLogout={async () => {
        await logoutPlatform();
        navigate('/admin', { replace: true });
      }}
    >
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

      {/* SECTION: SAAS EXECUTIVE DASHBOARD (/admin) */}
      {section === 'dashboard' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-black text-white tracking-tight">Visão Geral do SaaS</h1>
              <p className="text-xs text-slate-400">
                Indicadores executivos, implantações e financeiro da plataforma AUREVON Auto.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/admin/organizations')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              <Plus size={14} /> Gerenciar / Cadastrar Oficinas
            </button>
          </div>

          {(() => {
            const checklist = [
              {
                label: 'Banco Supabase',
                done: Boolean(dbStatus?.connected),
                detail: dbStatus?.connected
                  ? `Conectado em ${dbStatus.host}`
                  : dbStatus?.configured
                  ? 'Secrets OK — falta rodar o SQL no Supabase'
                  : 'Falta SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY',
                action: () => navigate('/admin/settings')
              },
              {
                label: 'Senha Master Admin',
                done: Boolean(adminAccountInfo.hasRealPassword),
                detail: adminAccountInfo.hasRealPassword
                  ? `Ativa (${adminAccountInfo.email})`
                  : 'Defina seu e-mail e senha em Configurações',
                action: () => navigate('/admin/settings')
              },
              {
                label: 'Login Obrigatório',
                done: !passwordlessMode,
                detail: passwordlessMode
                  ? 'Ative DISABLE_PASSWORDLESS_MODE=true em Secrets'
                  : 'Ativo em todo o sistema',
                action: () => navigate('/admin/settings')
              },
              {
                label: 'Webhook Cakto',
                done: commercialConfig.gatewayStatus === 'ACTIVE',
                detail:
                  commercialConfig.gatewayStatus === 'ACTIVE'
                    ? 'Confirmação automática ativa'
                    : 'Checkout OK — falta CAKTO_WEBHOOK_SECRET',
                action: () => navigate('/admin/subscriptions')
              }
            ];
            const pendingCount = checklist.filter((c) => !c.done).length;
            if (pendingCount === 0) return null;
            return (
              <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                    <AlertCircle size={15} className="text-amber-400 shrink-0" />
                    O que falta para finalizar o lançamento ({pendingCount} pendente{pendingCount > 1 ? 's' : ''})
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/admin/settings')}
                    className="text-[11px] font-bold text-indigo-300 hover:text-indigo-200 cursor-pointer"
                  >
                    Abrir Configurações →
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {checklist.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.action}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        item.done
                          ? 'bg-emerald-500/5 border-emerald-500/25'
                          : 'bg-slate-950 border-slate-800 hover:border-amber-500/40'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                        {item.done ? (
                          <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                        ) : (
                          <AlertCircle size={13} className="text-amber-400 shrink-0" />
                        )}
                        <span className="truncate">{item.label}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">{item.detail}</p>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'Total Oficinas', value: kpis.totalOrgs, accent: 'text-white' },
              { label: 'Ativas', value: kpis.activeOrgs, accent: 'text-emerald-400' },
              { label: 'Rascunhos', value: kpis.draftOrgs, accent: 'text-slate-300' },
              { label: 'Inadimplentes', value: kpis.pastDueOrgs, accent: 'text-amber-400' },
              { label: 'Novas (30d)', value: kpis.newOrgsLast30Days, accent: 'text-sky-400' },
              { label: 'Fundadoras', value: `${kpis.founderOrgs}/3`, accent: 'text-amber-300' },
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
                <p className={`text-lg font-black tabular-nums ${card.accent}`}>{card.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">Indicadores Financeiros AUREVON</h2>
                <CreditCard size={16} className="text-indigo-400" />
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between py-2 border-b border-slate-800">
                  <span className="text-slate-400">MRR (Mensalidades Ativas)</span>
                  <span className="font-bold text-white tabular-nums">
                    R$ {kpis.mrr.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800">
                  <span className="text-slate-400">Assinaturas Ativas</span>
                  <span className="font-bold text-indigo-300 tabular-nums">{kpis.activeSubscriptions}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800">
                  <span className="text-slate-400">Implementação Paga</span>
                  <span className="font-bold text-emerald-400 tabular-nums">
                    R$ {kpis.implementationRevenuePaid.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800">
                  <span className="text-slate-400">Implementação Pendente</span>
                  <span className="font-bold text-amber-300 tabular-nums">
                    R$ {kpis.implementationRevenuePending.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-800">
                  <span className="text-slate-400">Ticket Médio (Pagantes: {kpis.payingOrgs})</span>
                  <span className="font-bold text-slate-200 tabular-nums">
                    R$ {averageTicket.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-400">Projeção pós-Founders</span>
                  <span className="font-bold text-amber-300 tabular-nums">
                    + R$ {foundersProjectedMrr.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">Clientes da Plataforma & Implantação</h2>
                <button
                  type="button"
                  onClick={() => navigate('/admin/organizations')}
                  className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 cursor-pointer"
                >
                  Ver todas ({orgs.length})
                </button>
              </div>
              <div className="space-y-3">
                {orgs.slice(0, 5).map((row) => (
                  <div
                    key={row.organization.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-white text-xs font-black shrink-0"
                        style={{ backgroundColor: row.settings?.primaryColor || '#4f46e5' }}
                      >
                        {row.organization.displayName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {row.organization.displayName}
                          {row.organization.isFounder && (
                            <span className="ml-2 text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              FOUNDER #{row.organization.founderSlot || 1}
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono truncate">
                          {row.organization.slug} · Plano {row.organization.planCode.toUpperCase()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="w-28">
                        <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                          <span>Implantação</span>
                          <span className="font-mono text-white">{row.onboarding.progressPercent}%</span>
                        </div>
                        <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-indigo-500 rounded-full"
                            style={{ width: `${row.onboarding.progressPercent}%` }}
                          />
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          STATUS_STYLES[row.organization.status] || STATUS_STYLES.TRIAL
                        }`}
                      >
                        {STATUS_LABELS[row.organization.status] || row.organization.status}
                      </span>
                    </div>
                  </div>
                ))}
                {orgs.length === 0 && (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    Nenhuma oficina cadastrada ainda.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION: ORGANIZATIONS & ONBOARDING (/admin/organizations) */}
      {section === 'organizations' && (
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
                  <option value="DRAFT">Rascunhos</option>
                  <option value="ACTIVE">Ativas</option>
                  <option value="TRIAL">Em teste</option>
                  <option value="PAST_DUE">Inadimplentes</option>
                  <option value="SUSPENDED">Suspensas</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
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
                        setDetailTab('dados');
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
                        {row.implementationFee && (
                          <span
                            className={`px-2 py-0.5 rounded-md border font-semibold ${
                              row.implementationFee.status === 'PAID'
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                : row.implementationFee.status === 'WAIVED'
                                ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                            }`}
                          >
                            Impl.:{' '}
                            {row.implementationFee.status === 'PAID'
                              ? 'Paga'
                              : row.implementationFee.status === 'WAIVED'
                              ? 'Isenta'
                              : `Pendente R$ ${row.implementationFee.amount}`}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 font-semibold">
                          {ONBOARDING_STAGE_LABELS[onboarding.status] || onboarding.status}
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

        {/* SECTION: SUBSCRIPTIONS, PLANS & FOUNDERS (/admin/subscriptions) */}
        {section === 'subscriptions' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-black text-white tracking-tight">Planos, Assinaturas & Founders</h1>
              <p className="text-xs text-slate-400">
                Controle comercial, MRR, taxa de implementação separada e programa exclusivo de 3 oficinas fundadoras.
              </p>
            </div>
            {commercialConfig.gatewayStatus === 'ACTIVE' ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-400" />
                <div>
                  <strong>Cakto conectada (Checkout + Webhook ativos).</strong> As oficinas já podem pagar pelo link oficial com identificação automática (<code className="font-mono text-emerald-300">sck</code>) e o servidor atualiza assinaturas e pagamentos automaticamente via webhook.
                </div>
              </div>
            ) : commercialConfig.gatewayStatus === 'CHECKOUT_READY_WEBHOOK_PENDING' ? (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <strong>Checkout Cakto configurado.</strong> Para ativar a confirmação automática, cadastre a URL de webhook abaixo na Cakto e defina a variável de servidor <code className="font-mono text-amber-300">CAKTO_WEBHOOK_SECRET</code> em <strong>Settings &gt; Secrets</strong>.
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <strong>Configure o link oficial de checkout Cakto</strong> em Parâmetros Comerciais Globais abaixo para liberar cobranças online por oficina.
                </div>
              </div>
            )}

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
                    <button
                      type="button"
                      onClick={() => setEditingPlan({ ...plan })}
                      className="mt-2 w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil size={12} /> Editar Preço / Condições
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Global Commercial Parameters Editor */}
            <form
              onSubmit={handleSaveCommercialConfig}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Sliders size={16} className="text-indigo-400" />
                  <div>
                    <h2 className="text-sm font-bold text-white">Parâmetros Comerciais Globais</h2>
                    <p className="text-[11px] text-slate-400">
                      Altere faixa de taxa de implementação e regras do Programa Fundadores sem editar código.
                    </p>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {savingConfig ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  Salvar Parâmetros
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Impl. Mínima (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={commercialConfig.implementationFeeMin}
                    onChange={(e) => setCommercialConfig((c) => ({ ...c, implementationFeeMin: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Impl. Máxima (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={commercialConfig.implementationFeeMax}
                    onChange={(e) => setCommercialConfig((c) => ({ ...c, implementationFeeMax: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Impl. Padrão (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={commercialConfig.defaultImplementationFee}
                    onChange={(e) => setCommercialConfig((c) => ({ ...c, defaultImplementationFee: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Vagas Founders</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={commercialConfig.foundersLimit}
                    onChange={(e) => setCommercialConfig((c) => ({ ...c, foundersLimit: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Meses Grátis</label>
                  <input
                    type="number"
                    min={0}
                    max={36}
                    value={commercialConfig.foundersFreeMonths}
                    onChange={(e) => setCommercialConfig((c) => ({ ...c, foundersFreeMonths: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <CreditCard size={14} className="text-indigo-400" />
                    Integração Cakto (Checkout & Webhook)
                  </h3>
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      commercialConfig.gatewayStatus === 'ACTIVE'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : commercialConfig.gatewayStatus === 'CHECKOUT_READY_WEBHOOK_PENDING'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                    }`}
                  >
                    {commercialConfig.gatewayStatus === 'ACTIVE'
                      ? 'Webhook ativo'
                      : commercialConfig.gatewayStatus === 'CHECKOUT_READY_WEBHOOK_PENDING'
                      ? 'Aguardando CAKTO_WEBHOOK_SECRET no servidor'
                      : 'Aguardando link de checkout'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Link Checkout Assinatura (Cakto)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        placeholder="https://pay.cakto.com.br/..."
                        value={commercialConfig.caktoSubscriptionCheckoutUrl}
                        onChange={(e) =>
                          setCommercialConfig((c) => ({ ...c, caktoSubscriptionCheckoutUrl: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-[11px]"
                      />
                      {commercialConfig.caktoSubscriptionCheckoutUrl && (
                        <a
                          href={commercialConfig.caktoSubscriptionCheckoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir checkout Cakto"
                          className="px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0"
                        >
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Link Checkout Implementação (Cakto — opcional)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        placeholder="https://pay.cakto.com.br/..."
                        value={commercialConfig.caktoImplementationCheckoutUrl}
                        onChange={(e) =>
                          setCommercialConfig((c) => ({ ...c, caktoImplementationCheckoutUrl: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-[11px]"
                      />
                      {commercialConfig.caktoImplementationCheckoutUrl && (
                        <a
                          href={commercialConfig.caktoImplementationCheckoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir checkout de implementação Cakto"
                          className="px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0"
                        >
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-400">
                    URL do Webhook Cakto (cadastrar em Integrações &gt; Webhooks)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={
                        typeof window !== 'undefined'
                          ? `${window.location.origin}/api/webhooks/cakto`
                          : '/api/webhooks/cakto'
                      }
                      className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-indigo-300 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/api/webhooks/cakto`;
                        navigator.clipboard?.writeText(url).then(() => {
                          setCopiedWebhook(true);
                          setTimeout(() => setCopiedWebhook(false), 2500);
                        });
                      }}
                      className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Copy size={12} />
                      {copiedWebhook ? 'Copiado!' : 'Copiar'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Eventos recomendados na Cakto:{' '}
                    <code className="font-mono text-slate-300">
                      purchase_approved, purchase_refused, pix_gerado, boleto_gerado, refund, chargeback, subscription_created, subscription_renewed, subscription_canceled, subscription_late
                    </code>
                    . O segredo do webhook deve ser configurado apenas no servidor como{' '}
                    <code className="font-mono text-amber-300">CAKTO_WEBHOOK_SECRET</code>.
                  </p>
                </div>
              </div>
            </form>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">Assinaturas Ativas & Programa Founders</h2>
                <span className="text-xs text-slate-400 tabular-nums">
                  {kpis.founderOrgs}/3 vagas Founders ocupadas
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Oficina</th>
                      <th className="px-4 py-3 font-semibold">Plano</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Valor Mensal</th>
                      <th className="px-4 py-3 font-semibold">Vigência</th>
                      <th className="px-4 py-3 font-semibold text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {orgs.map((row) => (
                      <tr key={row.organization.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-semibold text-white">
                          {row.organization.displayName}
                          {row.organization.isFounder && (
                            <span className="ml-2 text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              FOUNDER #{row.organization.founderSlot || 1}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 uppercase font-mono text-indigo-300">{row.subscription.planCode}</td>
                        <td className="px-4 py-3">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${STATUS_STYLES[row.organization.status] || STATUS_STYLES.TRIAL}`}>
                            {STATUS_LABELS[row.organization.status] || row.organization.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-slate-200">
                          R$ {Number(row.subscription.monthlyAmount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-slate-400 font-mono text-[11px]">
                          {row.subscription.currentPeriodEnd
                            ? new Date(row.subscription.currentPeriodEnd).toLocaleDateString('pt-BR')
                            : '-'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrgId(row.organization.id);
                              setDetailTab('commercial');
                            }}
                            className="text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer"
                          >
                            Gerenciar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SECTION: SECURITY, ISOLATION & AUDIT (/admin/settings) */}
        {section === 'settings' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-black text-white tracking-tight">Segurança, Isolamento & Auditoria</h1>
              <p className="text-xs text-slate-400">
                Verificação ativa da arquitetura multi-tenant, credenciais master, banco de dados, registros de auditoria e governança LGPD.
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Database size={18} className={dbStatus?.connected ? 'text-emerald-400' : 'text-amber-400'} />
                    Banco de Dados (Supabase PostgreSQL)
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {dbStatus?.connected
                      ? `Sincronização ativa com ${dbStatus.host || 'Supabase'}${dbStatus.lastSyncedAt ? ` • último envio ${new Date(dbStatus.lastSyncedAt).toLocaleString('pt-BR')}` : ''}.`
                      : dbStatus?.configured
                      ? `Secrets conectados em ${dbStatus.host || 'Supabase'}. ${dbStatus.lastError || 'Execute o SQL abaixo no SQL Editor do Supabase e clique em Testar e Sincronizar Agora.'}`
                      : 'Operando com cache local (aurevon_saas_db.json). Adicione SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY em Settings > Secrets e rode o SQL no SQL Editor.'}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${
                    dbStatus?.connected
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {dbStatus?.connected ? 'Supabase conectado' : dbStatus?.configured ? 'Falta rodar SQL' : 'Aguardando Secrets'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleLoadOrCopySchema(true)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy size={13} /> {copiedSql ? 'SQL Copiado!' : 'Copiar SQL das Tabelas'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLoadOrCopySchema(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  {showSchemaSql ? 'Ocultar SQL' : 'Ver SQL'}
                </button>
                <button
                  type="button"
                  disabled={syncingDb}
                  onClick={() => void handleTestAndSyncSupabase()}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  {syncingDb ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  Testar e Sincronizar Agora
                </button>
              </div>

              {showSchemaSql && schemaSql && (
                <pre className="p-3.5 rounded-xl bg-black border border-slate-800 text-[11px] text-emerald-300 font-mono overflow-x-auto max-h-64">
                  {schemaSql}
                </pre>
              )}
            </div>

            <form
              onSubmit={handleSaveAdminCredentials}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <KeyRound size={18} className="text-indigo-400" />
                    Acesso Master do Painel (E-mail e Senha)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Defina seu próprio login e senha diretamente aqui com hash <code className="text-slate-300">scrypt</code>. Nunca envie sua senha pelo chat.
                  </p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${
                    adminAccountInfo.hasRealPassword
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {adminAccountInfo.hasRealPassword ? 'Senha master ativa' : 'Aguardando definição de senha'}
                </span>
              </div>

              {passwordlessMode && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
                  <strong>Modo sem senha temporário ativo.</strong> Depois de salvar seu e-mail e senha abaixo, defina{' '}
                  <code className="font-mono text-amber-300">DISABLE_PASSWORDLESS_MODE=true</code> em{' '}
                  <strong>Settings &gt; Secrets</strong> para exigir login com senha no painel administrativo e em todas as oficinas.
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Nome do Administrador</label>
                  <input
                    type="text"
                    required
                    value={adminCredName}
                    onChange={(e) => setAdminCredName(e.target.value)}
                    placeholder="Ex: AUREVON Technology"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">E-mail de Login Admin</label>
                  <input
                    type="email"
                    required
                    value={adminCredEmail}
                    onChange={(e) => setAdminCredEmail(e.target.value)}
                    placeholder="seuemail@dominio.com"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Nova Senha Master (mín. 10 caracteres)</label>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={adminCredPassword}
                    onChange={(e) => setAdminCredPassword(e.target.value)}
                    placeholder="Digite uma senha forte"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Confirmar Nova Senha</label>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={adminCredConfirm}
                    onChange={(e) => setAdminCredConfirm(e.target.value)}
                    placeholder="Repita a senha"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-slate-500">
                  {adminAccountInfo.hasRealPassword
                    ? `Login atual: ${adminAccountInfo.email}`
                    : 'Você pode salvar seu e-mail e senha agora mesmo sem bloquear seu acesso atual.'}
                </p>
                <button
                  type="submit"
                  disabled={savingAdminCreds}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {savingAdminCreds ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  {adminAccountInfo.hasRealPassword ? 'Atualizar Senha Master' : 'Salvar E-mail e Senha Master'}
                </button>
              </div>
            </form>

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
          </div>
        )}

      {showCreateModal && (
        <OrgCreateModal
          plans={plans}
          founderSlotsAvailable={kpis.founderSlotsAvailable}
          onClose={() => setShowCreateModal(false)}
          onCreated={async (msg) => {
            setShowCreateModal(false);
            await loadConsoleData();
            await refreshPublicStatus();
            flash('ok', msg);
          }}
        />
      )}

      {selectedOrg && (
        <OrgCommercialDrawer
          orgRow={selectedOrg}
          plans={plans}
          initialTab={detailTab}
          caktoSubscriptionCheckoutUrl={commercialConfig.caktoSubscriptionCheckoutUrl}
          caktoImplementationCheckoutUrl={commercialConfig.caktoImplementationCheckoutUrl}
          gatewayStatus={commercialConfig.gatewayStatus}
          onClose={() => setSelectedOrgId(null)}
          onRefresh={async () => {
            await loadConsoleData();
            await refreshPublicStatus();
          }}
          onFeedback={flash}
        />
      )}
      {editingPlan && (
        <div className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePlan}
            className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                Editar Plano: <span className="text-indigo-400 uppercase">{editingPlan.code}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Nome do Plano</label>
                <input
                  type="text"
                  required
                  value={editingPlan.name}
                  onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Descrição</label>
                <textarea
                  rows={2}
                  value={editingPlan.description}
                  onChange={(e) => setEditingPlan({ ...editingPlan, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Mensalidade (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingPlan.monthlyPrice}
                    onChange={(e) => setEditingPlan({ ...editingPlan, monthlyPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Preço Regular (R$)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingPlan.regularMonthlyPrice}
                    onChange={(e) => setEditingPlan({ ...editingPlan, regularMonthlyPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Máx. Usuários</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={editingPlan.maxUsers}
                    onChange={(e) => setEditingPlan({ ...editingPlan, maxUsers: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Meses Gratuitos</label>
                  <input
                    type="number"
                    min={0}
                    max={36}
                    value={editingPlan.freeMonths}
                    onChange={(e) => setEditingPlan({ ...editingPlan, freeMonths: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPlan}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {savingPlan ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                Salvar Plano
              </button>
            </div>
          </form>
        </div>
      )}
    </PlatformLayout>
  );
};

export default AurevonAdminPanel;
