import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Palette,
  Save,
  Loader2,
  FileText,
  Image as ImageIcon,
  ShieldCheck,
  AlertCircle,
  Lock,
  Upload,
  CreditCard,
  Receipt
} from 'lucide-react';
import { ActiveOrgSettings, useAuth } from '../src/contexts/AuthContext';
import { orgApiFetch } from '../src/lib/api';
import { readValidatedImageFile } from '../src/utils/imageUpload';
import { isAdminRole, isFinanceRole } from '../src/utils/workshopHelpers';
import AdminPanel from './AdminPanel';
import { UserSession } from '../types';

interface OrgSettingsPanelProps {
  session?: UserSession;
  syncData?: (key: string, data: any) => Promise<void>;
}

const DEFAULT_PALETTES = [
  { label: 'Índigo', primary: '#4f46e5', secondary: '#0f172a' },
  { label: 'Esmeralda', primary: '#059669', secondary: '#064e3b' },
  { label: 'Carmim', primary: '#e11d48', secondary: '#18181b' },
  { label: 'Âmbar', primary: '#d97706', secondary: '#1c1917' },
  { label: 'Azul Royal', primary: '#2563eb', secondary: '#0f172a' },
  { label: 'Ciano', primary: '#0891b2', secondary: '#083344' }
];

export const OrgSettingsPanel: React.FC = () => {
  const { organization, settings, updateLocalSettings } = useAuth();
  const [form, setForm] = useState<Partial<ActiveOrgSettings>>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (settings) {
      setForm({
        displayName: settings.displayName || '',
        legalName: settings.legalName || '',
        tradeName: settings.tradeName || '',
        cnpj: settings.cnpj || '',
        ie: settings.ie || '',
        im: settings.im || '',
        zipCode: settings.zipCode || '',
        street: settings.street || '',
        streetNumber: settings.streetNumber || '',
        complement: settings.complement || '',
        neighborhood: settings.neighborhood || '',
        city: settings.city || '',
        state: settings.state || '',
        address: settings.address || '',
        cityState: settings.cityState || '',
        phone: settings.phone || '',
        whatsapp: settings.whatsapp || '',
        email: settings.email || '',
        website: settings.website || '',
        businessHours: settings.businessHours || '',
        responsibleName: settings.responsibleName || '',
        documentContact: settings.documentContact || '',
        logoUrl: settings.logoUrl || '',
        coverImageUrl: settings.coverImageUrl || '',
        primaryColor: settings.primaryColor || '#4f46e5',
        secondaryColor: settings.secondaryColor || '#0f172a',
        osPrefix: settings.osPrefix || 'OS',
        budgetPrefix: settings.budgetPrefix || 'ORC',
        receiptPrefix: settings.receiptPrefix || 'REC',
        checklistPrefix: settings.checklistPrefix || 'CHK',
        documentHeader: settings.documentHeader || '',
        documentFooter: settings.documentFooter || ''
      });
    }
  }, [settings]);

  const previewColor =
    form.primaryColor && /^#[0-9a-fA-F]{3,8}$/.test(form.primaryColor)
      ? form.primaryColor
      : '#4f46e5';
  const previewName = form.tradeName || form.displayName || organization?.displayName || 'Minha Oficina';

  const handleImageUpload = async (field: 'logoUrl' | 'coverImageUrl', file?: File | null) => {
    if (!file) return;
    setFeedback(null);
    try {
      const dataUrl = await readValidatedImageFile(file);
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao carregar imagem.' });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const res = await orgApiFetch<{ settings: ActiveOrgSettings }>('/api/org/settings', {
        method: 'PUT',
        body: JSON.stringify(form)
      });
      if (res?.settings) {
        updateLocalSettings(res.settings);
      }
      setFeedback({
        type: 'success',
        text: 'Identidade visual, endereço e documentos salvos exclusivamente para esta oficina.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Não foi possível salvar as configurações.'
      });
    } finally {
      setSaving(false);
    }
  };

  const setField = (key: keyof ActiveOrgSettings, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <form onSubmit={handleSave} className="w-full space-y-6 pb-12">
      {/* Live White-Label Preview Banner */}
      <div className="rounded-3xl bg-zinc-950 border border-white/10 p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 overflow-hidden relative">
        <div
          className="absolute -right-12 -top-12 w-56 h-56 rounded-full blur-3xl opacity-20 pointer-events-none"
          style={{ backgroundColor: previewColor }}
        />
        <div className="flex items-center gap-4 relative z-10">
          {form.logoUrl ? (
            <img
              src={form.logoUrl}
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
              Prévia da Identidade Própria
            </p>
            <h2 className="text-xl font-black text-white tracking-tight">{previewName}</h2>
            <p className="text-xs text-zinc-400 font-mono">
              Ambiente isolado: <span className="text-zinc-200">{organization?.slug || '-'}</span> • OS:{' '}
              <span className="text-zinc-200">{form.osPrefix || 'OS'}</span> • ORC:{' '}
              <span className="text-zinc-200">{form.budgetPrefix || 'ORC'}</span> • REC:{' '}
              <span className="text-zinc-200">{form.receiptPrefix || 'REC'}</span> • CHK:{' '}
              <span className="text-zinc-200">{form.checklistPrefix || 'CHK'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 relative z-10">
          <span
            className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider text-white shadow-lg"
            style={{ backgroundColor: previewColor }}
          >
            Cor Primária
          </span>
          <span
            className="px-4 py-2 rounded-xl text-xs font-bold border border-white/15 text-zinc-200"
            style={{ backgroundColor: form.secondaryColor || '#0f172a' }}
          >
            Secundária
          </span>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-center gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Visual Identity */}
      <div className="rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Palette size={18} style={{ color: previewColor }} />
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-white">
              Identidade Visual, Logotipo & Capa
            </h3>
            <p className="text-xs text-zinc-400">
              Aplicada automaticamente apenas no painel e documentos desta oficina.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-black border border-white/10 space-y-2.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Logotipo da Oficina
            </label>
            {form.logoUrl && (
              <img
                src={form.logoUrl}
                alt="Logo"
                className="h-14 w-auto rounded-lg object-contain bg-white p-1 border border-white/10"
              />
            )}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <ImageIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={form.logoUrl || ''}
                  onChange={(e) => setField('logoUrl', e.target.value)}
                  placeholder="URL ou faça upload ao lado"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                />
              </div>
              <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
                <Upload size={13} /> Enviar
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleImageUpload('logoUrl', e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-black border border-white/10 space-y-2.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Foto de Capa (Opcional)
            </label>
            {form.coverImageUrl && (
              <img
                src={form.coverImageUrl}
                alt="Capa"
                className="h-14 w-full rounded-lg object-cover border border-white/10"
              />
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={form.coverImageUrl || ''}
                onChange={(e) => setField('coverImageUrl', e.target.value)}
                placeholder="URL da capa ou faça upload"
                className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
              />
              <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
                <Upload size={13} /> Enviar
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleImageUpload('coverImageUrl', e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Cor Primária
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={previewColor}
                onChange={(e) => setField('primaryColor', e.target.value)}
                className="w-11 h-10 rounded-lg bg-black border border-white/10 cursor-pointer"
              />
              <input
                type="text"
                value={form.primaryColor || ''}
                onChange={(e) => setField('primaryColor', e.target.value)}
                className="flex-1 px-3 py-2.5 rounded-xl bg-black border border-white/10 text-xs font-mono text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Cor Secundária
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={
                  form.secondaryColor && /^#[0-9a-fA-F]{3,8}$/.test(form.secondaryColor)
                    ? form.secondaryColor
                    : '#0f172a'
                }
                onChange={(e) => setField('secondaryColor', e.target.value)}
                className="w-11 h-10 rounded-lg bg-black border border-white/10 cursor-pointer"
              />
              <input
                type="text"
                value={form.secondaryColor || ''}
                onChange={(e) => setField('secondaryColor', e.target.value)}
                className="flex-1 px-3 py-2.5 rounded-xl bg-black border border-white/10 text-xs font-mono text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Paletas Rápidas
            </label>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {DEFAULT_PALETTES.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  title={p.label}
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      primaryColor: p.primary,
                      secondaryColor: p.secondary
                    }))
                  }
                  className="w-7 h-7 rounded-lg border border-white/20 hover:scale-110 transition-transform cursor-pointer"
                  style={{ backgroundColor: p.primary }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Company Information & Structured Address */}
      <div className="rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Building2 size={18} style={{ color: previewColor }} />
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-white">
              Dados Empresariais & Endereço
            </h3>
            <p className="text-xs text-zinc-400">
              Utilizados automaticamente em todas as OS, orçamentos, checklists, recibos e relatórios.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Nome de Exibição *
            </label>
            <input
              type="text"
              required
              value={form.displayName || ''}
              onChange={(e) => setField('displayName', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Nome Fantasia
            </label>
            <input
              type="text"
              value={form.tradeName || ''}
              onChange={(e) => setField('tradeName', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Razão Social
            </label>
            <input
              type="text"
              value={form.legalName || ''}
              onChange={(e) => setField('legalName', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              CNPJ
            </label>
            <input
              type="text"
              value={form.cnpj || ''}
              onChange={(e) => setField('cnpj', e.target.value)}
              placeholder="00.000.000/0001-00"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Inscrição Estadual (IE)
            </label>
            <input
              type="text"
              value={form.ie || ''}
              onChange={(e) => setField('ie', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Responsável Legal
            </label>
            <input
              type="text"
              value={form.responsibleName || ''}
              onChange={(e) => setField('responsibleName', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Telefone
            </label>
            <input
              type="text"
              value={form.phone || ''}
              onChange={(e) => setField('phone', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              WhatsApp
            </label>
            <input
              type="text"
              value={form.whatsapp || ''}
              onChange={(e) => setField('whatsapp', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              E-mail Empresarial
            </label>
            <input
              type="email"
              value={form.email || ''}
              onChange={(e) => setField('email', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Site / Instagram
            </label>
            <input
              type="text"
              value={form.website || ''}
              onChange={(e) => setField('website', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Horário de Atendimento
            </label>
            <input
              type="text"
              value={form.businessHours || ''}
              onChange={(e) => setField('businessHours', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              CEP
            </label>
            <input
              type="text"
              value={form.zipCode || ''}
              onChange={(e) => setField('zipCode', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm font-mono text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Rua / Avenida
            </label>
            <input
              type="text"
              value={form.street || ''}
              onChange={(e) => setField('street', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Número
            </label>
            <input
              type="text"
              value={form.streetNumber || ''}
              onChange={(e) => setField('streetNumber', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Complemento
            </label>
            <input
              type="text"
              value={form.complement || ''}
              onChange={(e) => setField('complement', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Bairro
            </label>
            <input
              type="text"
              value={form.neighborhood || ''}
              onChange={(e) => setField('neighborhood', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Cidade
            </label>
            <input
              type="text"
              value={form.city || ''}
              onChange={(e) => setField('city', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              UF
            </label>
            <input
              type="text"
              maxLength={2}
              value={form.state || ''}
              onChange={(e) => setField('state', e.target.value.toUpperCase())}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm font-mono text-white"
            />
          </div>
        </div>
      </div>

      {/* Document Customization & Independent Numbering */}
      <div className="rounded-3xl bg-zinc-950 border border-white/10 p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <FileText size={18} style={{ color: previewColor }} />
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-white">
              Documentos Personalizados & Numeração Independente
            </h3>
            <p className="text-xs text-zinc-400">
              Prefixos e textos exclusivos impressos em OS, Orçamentos, Recibos, Checklists e Termos de Entrega.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { key: 'osPrefix' as const, label: 'Prefixo OS', next: settings?.nextOsNumber ?? 1 },
            { key: 'budgetPrefix' as const, label: 'Prefixo Orçamento', next: settings?.nextBudgetNumber ?? 1 },
            { key: 'receiptPrefix' as const, label: 'Prefixo Recibo', next: settings?.nextReceiptNumber ?? 1 },
            { key: 'checklistPrefix' as const, label: 'Prefixo Checklist', next: settings?.nextChecklistNumber ?? 1 }
          ].map((item) => (
            <div key={item.key} className="p-3 rounded-2xl bg-black border border-white/10 space-y-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                {item.label}
              </label>
              <input
                type="text"
                maxLength={10}
                value={(form[item.key] as string) || ''}
                onChange={(e) => setField(item.key, e.target.value.toUpperCase())}
                className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-white/10 text-sm font-mono text-white"
              />
              <p className="text-[10px] text-zinc-500 font-mono">
                Próx: {String(item.next).padStart(4, '0')}
              </p>
            </div>
          ))}
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Contato para Exibir nos Documentos
          </label>
          <input
            type="text"
            value={form.documentContact || ''}
            onChange={(e) => setField('documentContact', e.target.value)}
            placeholder="Ex.: atendimento@oficina.com.br | (11) 99999-9999"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Cabeçalho dos Documentos
            </label>
            <textarea
              rows={3}
              value={form.documentHeader || ''}
              onChange={(e) => setField('documentHeader', e.target.value)}
              placeholder="Ex.: Especialista em manutenção automotiva."
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Rodapé / Garantia Padrão
            </label>
            <textarea
              rows={3}
              value={form.documentFooter || ''}
              onChange={(e) => setField('documentFooter', e.target.value)}
              placeholder="Ex.: Garantia de 90 dias para mão de obra conforme CDC."
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/10 text-sm text-white"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-zinc-500 flex items-center gap-1.5">
          <ShieldCheck size={14} className="text-emerald-400" />
          Alterações isoladas nesta organização — não afetam outras oficinas nem o painel AUREVON.
        </p>
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-3 rounded-2xl text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-xl disabled:opacity-60 cursor-pointer"
          style={{ backgroundColor: previewColor }}
        >
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          Salvar Identidade da Oficina
        </button>
      </div>
    </form>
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
      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
        <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-400" />
        <div>
          <strong>Pagamento online em ativação.</strong> Esta área é exclusiva para consulta da sua oficina. Para dúvidas comerciais ou alteração de plano, fale com a equipe AUREVON Technology.
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-zinc-950 border border-white/10 p-5 space-y-2">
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

        <div className="rounded-2xl bg-zinc-950 border border-white/10 p-5 space-y-2">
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
            Gerencie identidade visual própria, dados empresariais, documentos e assinatura.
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
            <Palette size={13} /> Identidade & Empresa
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
