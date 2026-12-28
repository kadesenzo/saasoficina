import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Palette,
  Save,
  Loader2,
  FileText,
  ShieldCheck,
  AlertCircle,
  Lock,
  CreditCard,
  Receipt,
  Clock,
  ExternalLink
} from 'lucide-react';
import { ActiveOrgSettings, useAuth } from '../src/contexts/AuthContext';
import { orgApiFetch } from '../src/lib/api';
import { isAdminRole, isFinanceRole } from '../src/utils/workshopHelpers';
import AdminPanel from './AdminPanel';
import { UserSession } from '../types';

interface OrgSettingsPanelProps {
  session?: UserSession;
  syncData?: (key: string, data: any) => Promise<void>;
}

const ReadOnlyField: React.FC<{ label: string; value?: string; mono?: boolean; span?: string }> = ({
  label,
  value,
  mono,
  span
}) => (
  <div className={span}>
    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">{label}</p>
    <div
      className={`px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/10 text-xs text-zinc-200 min-h-[38px] flex items-center ${
        mono ? 'font-mono' : ''
      }`}
    >
      {value && value.trim() ? value : <span className="text-zinc-600 italic">Não configurado</span>}
    </div>
  </div>
);

export const OrgSettingsPanel: React.FC = () => {
  const { organization, settings, updateLocalSettings } = useAuth();
  const [businessHours, setBusinessHours] = useState('');
  const [defaultServicesText, setDefaultServicesText] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (settings) {
      setBusinessHours(settings.businessHours || '');
      setDefaultServicesText((settings.defaultServices || []).join('\n'));
    }
  }, [settings]);

  const previewColor =
    settings?.primaryColor && /^#[0-9a-fA-F]{3,8}$/.test(settings.primaryColor)
      ? settings.primaryColor
      : '#4f46e5';
  const previewName = settings?.tradeName || settings?.displayName || organization?.displayName || 'Oficina';

  const handleSaveOperational = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const defaultServices = defaultServicesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await orgApiFetch<{ settings: ActiveOrgSettings }>('/api/org/settings', {
        method: 'PUT',
        body: JSON.stringify({
          businessHours: businessHours.trim(),
          defaultServices
        })
      });
      if (res?.settings) {
        updateLocalSettings(res.settings);
      }
      setFeedback({
        type: 'success',
        text: 'Preferências operacionais salvas com sucesso.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Não foi possível salvar as preferências operacionais.'
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full space-y-6 pb-12">
      {/* Notice: Personalization Exclusive to AUREVON CONTROL */}
      <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-xs text-indigo-100 flex items-start gap-3">
        <Lock size={16} className="text-indigo-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-bold text-white">
            Identidade visual e personalização exclusivas da AUREVON Technology
          </p>
          <p className="text-indigo-200/80 leading-relaxed">
            Logotipo, capa, cores, razão social, CNPJ, endereço e modelos de documentos são configurados exclusivamente pela equipe AUREVON no painel <strong>AUREVON CONTROL</strong>. Esta oficina visualiza sua identidade oficial em modo somente leitura e pode ajustar apenas preferências operacionais abaixo.
          </p>
        </div>
      </div>

      {/* Live White-Label Read-Only Showcase Banner */}
      <div className="rounded-3xl bg-zinc-950 border border-white/10 p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 overflow-hidden relative">
        <div
          className="absolute -right-12 -top-12 w-56 h-56 rounded-full blur-3xl opacity-20 pointer-events-none"
          style={{ backgroundColor: previewColor }}
        />
        <div className="flex items-center gap-4 relative z-10">
          {settings?.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={previewName}
              className="w-16 h-16 rounded-2xl object-contain border border-white/15 bg-white p-1 shrink-0"
            />
          ) : (
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center text-white font-black text-xl border border-white/15 shrink-0"
              style={{ backgroundColor: previewColor }}
            >
              {previewName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="space-y-1">
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-zinc-400">
              Identidade Oficial da Oficina (Somente Leitura)
            </p>
            <h2 className="text-xl font-black text-white tracking-tight">{previewName}</h2>
            <p className="text-xs text-zinc-400 font-mono">
              Ambiente isolado: <span className="text-zinc-200">{organization?.slug || '-'}</span> • OS:{' '}
              <span className="text-zinc-200">{settings?.osPrefix || 'OS'}</span> • ORC:{' '}
              <span className="text-zinc-200">{settings?.budgetPrefix || 'ORC'}</span> • REC:{' '}
              <span className="text-zinc-200">{settings?.receiptPrefix || 'REC'}</span> • CHK:{' '}
              <span className="text-zinc-200">{settings?.checklistPrefix || 'CHK'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 relative z-10">
          <span
            className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider text-white shadow-lg"
            style={{ backgroundColor: previewColor }}
          >
            {previewColor}
          </span>
          <span
            className="px-4 py-2 rounded-xl text-xs font-bold border border-white/15 text-zinc-200 font-mono"
            style={{ backgroundColor: settings?.secondaryColor || '#0f172a' }}
          >
            {settings?.secondaryColor || '#0f172a'}
          </span>
        </div>
      </div>

      {/* Visual Identity (Read-Only) */}
      <div className="rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <Palette size={18} style={{ color: previewColor }} />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-white">
                Identidade Visual & Imagens
              </h3>
              <p className="text-xs text-zinc-400">
                Aplicada automaticamente no painel e nos documentos desta oficina.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[10px] font-bold text-zinc-400 flex items-center gap-1.5 shrink-0">
            <Lock size={11} /> Exclusivo AUREVON
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Logotipo Oficial</p>
            {settings?.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt="Logo"
                className="h-16 w-auto rounded-lg object-contain bg-white p-1 border border-white/10"
              />
            ) : (
              <p className="text-xs text-zinc-500 italic py-3">Logotipo ainda não enviado pela AUREVON.</p>
            )}
          </div>
          <div className="p-4 rounded-2xl bg-black/70 border border-white/10 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Imagem de Capa</p>
            {settings?.coverImageUrl ? (
              <img
                src={settings.coverImageUrl}
                alt="Capa"
                className="h-16 w-full rounded-lg object-cover border border-white/10"
              />
            ) : (
              <p className="text-xs text-zinc-500 italic py-3">Capa não configurada pela AUREVON.</p>
            )}
          </div>
        </div>
      </div>

      {/* Company Data (Read-Only) */}
      <div className="rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <Building2 size={18} style={{ color: previewColor }} />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-white">
                Dados Empresariais & Endereço
              </h3>
              <p className="text-xs text-zinc-400">
                Exibidos automaticamente em OS, orçamentos, checklists, recibos e relatórios.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[10px] font-bold text-zinc-400 flex items-center gap-1.5 shrink-0">
            <Lock size={11} /> Somente Leitura
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <ReadOnlyField label="Nome de Exibição" value={settings?.displayName} />
          <ReadOnlyField label="Nome Fantasia" value={settings?.tradeName} />
          <ReadOnlyField label="Razão Social" value={settings?.legalName} />
          <ReadOnlyField label="CNPJ" value={settings?.cnpj} mono />
          <ReadOnlyField label="Inscrição Estadual (IE)" value={settings?.ie} mono />
          <ReadOnlyField label="Responsável Legal" value={settings?.responsibleName} />
          <ReadOnlyField label="Telefone" value={settings?.phone} />
          <ReadOnlyField label="WhatsApp" value={settings?.whatsapp} />
          <ReadOnlyField label="E-mail Empresarial" value={settings?.email} />
          <ReadOnlyField label="Site / Instagram" value={settings?.website} />
          <ReadOnlyField
            label="Endereço Completo"
            value={settings?.address || [settings?.street, settings?.streetNumber, settings?.neighborhood, settings?.cityState].filter(Boolean).join(', ')}
            span="md:col-span-2"
          />
        </div>
      </div>

      {/* Document Templates (Read-Only) */}
      <div className="rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <FileText size={18} style={{ color: previewColor }} />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-white">
                Documentos Personalizados & Numeração
              </h3>
              <p className="text-xs text-zinc-400">
                Numeração sequencial independente para esta oficina.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[10px] font-bold text-zinc-400 flex items-center gap-1.5 shrink-0">
            <Lock size={11} /> Exclusivo AUREVON
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'OS', prefix: settings?.osPrefix || 'OS', next: settings?.nextOsNumber ?? 1 },
            { label: 'Orçamento', prefix: settings?.budgetPrefix || 'ORC', next: settings?.nextBudgetNumber ?? 1 },
            { label: 'Recibo', prefix: settings?.receiptPrefix || 'REC', next: settings?.nextReceiptNumber ?? 1 },
            { label: 'Checklist', prefix: settings?.checklistPrefix || 'CHK', next: settings?.nextChecklistNumber ?? 1 }
          ].map((item) => (
            <div key={item.label} className="p-3 rounded-2xl bg-black/70 border border-white/10 space-y-0.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">{item.label}</p>
              <p className="text-sm font-black font-mono text-white">
                {item.prefix}-{String(item.next).padStart(4, '0')}
              </p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ReadOnlyField label="Contato nos Documentos" value={settings?.documentContact} />
          <ReadOnlyField label="Cabeçalho dos Documentos" value={settings?.documentHeader} />
          <ReadOnlyField label="Rodapé / Garantia Padrão" value={settings?.documentFooter} span="md:col-span-2" />
        </div>
      </div>

      {/* Operational Preferences (Editable by Workshop Admin) */}
      <form onSubmit={handleSaveOperational} className="rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Clock size={18} style={{ color: previewColor }} />
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-white">
              Preferências Operacionais da Oficina
            </h3>
            <p className="text-xs text-zinc-400">
              Ajustes internos do dia a dia que não alteram a identidade visual nem os documentos oficiais.
            </p>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            {feedback.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Horário de Atendimento
            </label>
            <input
              type="text"
              value={businessHours}
              onChange={(e) => setBusinessHours(e.target.value)}
              placeholder="Ex.: Seg a Sex: 08:00 às 18:00 | Sáb: 08:00 às 12:00"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Serviços Padrão da Oficina (um por linha)
            </label>
            <textarea
              rows={4}
              value={defaultServicesText}
              onChange={(e) => setDefaultServicesText(e.target.value)}
              placeholder="Revisão preventiva&#10;Troca de óleo e filtros"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-zinc-500 flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-emerald-400" />
            Alterações salvas exclusivamente para esta oficina.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 rounded-2xl text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-xl disabled:opacity-60 cursor-pointer"
            style={{ backgroundColor: previewColor }}
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            Salvar Preferências Operacionais
          </button>
        </div>
      </form>
    </div>
  );
};

const OrgBillingTab: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [billing, setBilling] = useState<any>(null);

  useEffect(() => {
    orgApiFetch<any>('/api/org/billing')
      .then(setBilling)
      .catch((err) => setError(err?.message || 'Não foi possível carregar dados da assinatura.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-10 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
        <Loader2 size={16} className="animate-spin" /> Carregando assinatura...
      </div>
    );
  }
  if (error || !billing) {
    return (
      <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
        {error || 'Dados de cobrança indisponíveis.'}
      </div>
    );
  }

  const fee = billing.implementationFee;
  const sub = billing.subscription;
  const payments: any[] = billing.payments || [];

  return (
    <div className="space-y-5 pb-12">
      {billing.gatewayStatus === 'ACTIVE' ? (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-400" />
          <div>
            <strong>Pagamento online via Cakto ativo.</strong> Assim que o pagamento for confirmado pela Cakto, a situação da assinatura desta oficina é atualizada automaticamente.
          </div>
        </div>
      ) : billing.caktoCheckoutUrl ? (
        <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-xs text-indigo-200 flex items-start gap-2.5">
          <CreditCard size={15} className="shrink-0 mt-0.5 text-indigo-400" />
          <div>
            <strong>Checkout oficial Cakto disponível.</strong> Utilize os botões abaixo para realizar o pagamento identificado para esta oficina. Em caso de dúvidas ou confirmação manual, fale com a equipe AUREVON Technology.
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-400" />
          <div>
            <strong>Cobrança online indisponível no momento.</strong> Esta área é exclusiva para consulta da sua oficina. Para dúvidas comerciais ou alteração de plano, fale com a equipe AUREVON Technology.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-zinc-950 border border-white/10 p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-zinc-400 text-xs font-bold uppercase">
              <CreditCard size={15} /> Plano & Mensalidade
            </div>
            <p className="text-xl font-black text-white">{billing.plan?.name || sub.planCode}</p>
            <p className="text-sm text-zinc-300 font-mono">
              {sub.isFounder
                ? 'Programa Fundadores (12 meses gratuitos)'
                : `R$ ${Number(sub.monthlyAmount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} / mês`}
            </p>
            <p className="text-xs text-zinc-500">
              Status: <span className="text-white font-semibold">{sub.status}</span> • Vigência até{' '}
              {sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString('pt-BR') : '-'}
            </p>
          </div>
          {!sub.isFounder && billing.caktoCheckoutUrl && (
            <a
              href={billing.caktoCheckoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase tracking-wider transition-colors"
            >
              <ExternalLink size={14} /> Assinar / Pagar Mensalidade (Cakto)
            </a>
          )}
        </div>

        <div className="rounded-2xl bg-zinc-950 border border-white/10 p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-zinc-400 text-xs font-bold uppercase">
              <Receipt size={15} /> Taxa de Implementação
            </div>
            <p className="text-xl font-black text-white font-mono">
              R$ {Number(fee?.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
            <p className="text-xs text-zinc-300">
              Status:{' '}
              <span className="font-bold">
                {fee?.status === 'PAID' ? 'Paga' : fee?.status === 'WAIVED' ? 'Isenta' : 'Pendente'}
              </span>
            </p>
            {fee?.notes && <p className="text-xs text-zinc-500">{fee.notes}</p>}
          </div>
          {fee?.status === 'PENDING' && billing.caktoImplementationCheckoutUrl && (
            <a
              href={billing.caktoImplementationCheckoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider transition-colors"
            >
              <ExternalLink size={14} /> Pagar Taxa de Implementação (Cakto)
            </a>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-zinc-950 border border-white/10 overflow-hidden">
        <div className="p-4 border-b border-white/10">
          <h3 className="text-sm font-black uppercase tracking-wider text-white">
            Histórico de Pagamentos
          </h3>
        </div>
        {payments.length === 0 ? (
          <p className="p-6 text-xs text-zinc-500 text-center">Nenhum pagamento registrado até o momento.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {payments.map((p) => (
              <div key={p.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-white">{p.description}</p>
                  <p className="text-zinc-400 font-mono">
                    {p.kind === 'IMPLEMENTATION_FEE' ? 'Implementação' : 'Mensalidade'} • {p.paymentMethod}
                    {p.dueDate ? ` • Venc: ${new Date(p.dueDate).toLocaleDateString('pt-BR')}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-black text-white font-mono">
                    R$ {Number(p.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-[10px] font-bold text-zinc-400 uppercase">{p.status}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const WorkshopSettingsPage: React.FC<OrgSettingsPanelProps> = ({ session, syncData }) => {
  const { settings } = useAuth();
  const role = session?.role;
  const canViewBilling = isAdminRole(role) || isFinanceRole(role);
  const canManageTeam = isAdminRole(role);
  const [activeTab, setActiveTab] = useState<'branding' | 'billing' | 'governance'>('branding');
  const brandPrimary = settings?.primaryColor || '#4f46e5';

  return (
    <div className="w-full px-2 sm:px-4 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="text-2xl font-black text-white uppercase tracking-tight italic">
            Configurações da Oficina
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Visualize a identidade oficial configurada pela AUREVON, ajuste preferências operacionais e acompanhe sua assinatura.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 bg-zinc-950 p-1 rounded-2xl border border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('branding')}
            className={`px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'branding' ? 'text-white shadow-lg' : 'text-zinc-400 hover:text-white'
            }`}
            style={activeTab === 'branding' ? { backgroundColor: brandPrimary } : undefined}
          >
            <Palette size={13} /> Identidade & Operação
          </button>
          {canViewBilling && (
            <button
              type="button"
              onClick={() => setActiveTab('billing')}
              className={`px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'billing' ? 'text-white shadow-lg' : 'text-zinc-400 hover:text-white'
              }`}
              style={activeTab === 'billing' ? { backgroundColor: brandPrimary } : undefined}
            >
              <CreditCard size={13} /> Assinatura
            </button>
          )}
          {canManageTeam && (
            <button
              type="button"
              onClick={() => setActiveTab('governance')}
              className={`px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'governance' ? 'text-white shadow-lg' : 'text-zinc-400 hover:text-white'
              }`}
              style={activeTab === 'governance' ? { backgroundColor: brandPrimary } : undefined}
            >
              <Lock size={13} /> Usuários & Auditoria
            </button>
          )}
        </div>
      </div>

      {activeTab === 'branding' ? (
        <OrgSettingsPanel />
      ) : activeTab === 'billing' ? (
        <OrgBillingTab />
      ) : (
        <AdminPanel session={session} syncData={syncData} />
      )}
    </div>
  );
};

export default OrgSettingsPanel;
