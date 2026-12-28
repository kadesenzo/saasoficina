import React, { useState } from 'react';
import {
  Building2,
  MapPin,
  Palette,
  Wrench,
  CreditCard,
  X,
  Loader2,
  Save,
  Upload,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { platformApiFetch } from '../src/lib/api';
import { readValidatedImageFile } from '../src/utils/imageUpload';

interface PlanLite {
  code: 'founders' | 'start' | 'pro' | 'business';
  name: string;
  monthlyPrice: number;
  isFoundersProgram: boolean;
}

interface OrgCreateModalProps {
  plans: PlanLite[];
  founderSlotsAvailable: number;
  onClose: () => void;
  onCreated: (message: string) => Promise<void> | void;
}

const TABS = [
  { id: 'id', label: '1. Identificação', icon: Building2 },
  { id: 'address', label: '2. Endereço', icon: MapPin },
  { id: 'brand', label: '3. Identidade Visual', icon: Palette },
  { id: 'ops', label: '4. Operacional', icon: Wrench },
  { id: 'commercial', label: '5. Comercial & Acesso', icon: CreditCard }
] as const;

type TabId = (typeof TABS)[number]['id'];

export const OrgCreateModal: React.FC<OrgCreateModalProps> = ({
  plans,
  founderSlotsAvailable,
  onClose,
  onCreated
}) => {
  const [tab, setTab] = useState<TabId>('id');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    tradeName: '',
    displayName: '',
    slug: '',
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
    logoUrl: '',
    coverImageUrl: '',
    primaryColor: '#4f46e5',
    secondaryColor: '#0f172a',
    documentContact: '',
    documentHeader: '',
    documentFooter: '',
    osPrefix: 'OS',
    budgetPrefix: 'ORC',
    receiptPrefix: 'REC',
    checklistPrefix: 'CHK',
    responsibleName: '',
    businessHours: 'Seg a Sex: 08:00 às 18:00 | Sáb: 08:00 às 12:00',
    servicesText:
      'Revisão preventiva\nTroca de óleo e filtros\nDiagnóstico eletrônico\nSistema de freios\nSuspensão e alinhamento',
    planCode: (founderSlotsAvailable > 0 ? 'founders' : 'start') as 'founders' | 'start' | 'pro' | 'business',
    implementationFeeAmount: founderSlotsAvailable > 0 ? 0 : 300,
    implementationFeeStatus: (founderSlotsAvailable > 0 ? 'WAIVED' : 'PENDING') as 'PENDING' | 'PAID' | 'WAIVED',
    ownerName: '',
    ownerUsername: '',
    ownerEmail: '',
    ownerPassword: ''
  });

  const [initialEmployees, setInitialEmployees] = useState<
    { name: string; role: string; email: string; phone: string }[]
  >([]);
  const [empDraft, setEmpDraft] = useState({ name: '', role: 'Mecânico', email: '', phone: '' });

  const autoSlug = (val: string) =>
    val
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50);

  const handleImageUpload = async (field: 'logoUrl' | 'coverImageUrl', file?: File | null) => {
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readValidatedImageFile(file);
      setForm((p) => ({ ...p, [field]: dataUrl }));
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar imagem.');
    }
  };

  const addEmployee = () => {
    if (!empDraft.name.trim()) return;
    setInitialEmployees((prev) => [...prev, { ...empDraft, name: empDraft.name.trim() }]);
    setEmpDraft({ name: '', role: 'Mecânico', email: '', phone: '' });
  };

  const submitOrg = async (saveAsDraft: boolean) => {
    setError(null);
    const displayName = (form.displayName || form.tradeName).trim();
    if (!displayName) {
      setError('Informe ao menos o Nome Fantasia ou Nome de Exibição da oficina.');
      setTab('id');
      return;
    }
    if (!saveAsDraft && (!form.ownerPassword || form.ownerPassword.length < 8)) {
      setError('Defina uma senha inicial (8+ caracteres) para o proprietário ou clique em "Salvar Rascunho".');
      setTab('commercial');
      return;
    }
    setSaving(true);
    try {
      const defaultServices = form.servicesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await platformApiFetch('/api/platform/organizations', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          displayName,
          tradeName: form.tradeName || displayName,
          slug: form.slug || autoSlug(displayName),
          isFounder: form.planCode === 'founders',
          defaultServices,
          initialEmployees,
          saveAsDraft,
          status: saveAsDraft ? 'DRAFT' : form.planCode === 'founders' ? 'ACTIVE' : 'TRIAL',
          onboardingStatus: saveAsDraft ? 'AWAITING_INFO' : form.planCode === 'founders' ? 'ACTIVE' : 'CONFIGURING',
          ownerName: form.ownerName || form.responsibleName || 'Proprietário'
        })
      });
      await onCreated(
        saveAsDraft
          ? `Rascunho parcial de "${displayName}" salvo com sucesso!`
          : `Oficina "${displayName}" cadastrada com ambiente isolado!`
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Erro ao cadastrar oficina.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[92vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div>
            <h2 className="text-lg font-black text-white">Cadastrar Nova Oficina</h2>
            <p className="text-xs text-slate-400">
              Cadastro manual completo — você pode salvar como rascunho parcial e finalizar depois.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-slate-800 flex items-center gap-1 overflow-x-auto bg-slate-950/40">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2.5 text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-indigo-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon size={13} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {tab === 'id' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nome Fantasia *</label>
                <input
                  type="text"
                  value={form.tradeName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((p) => ({
                      ...p,
                      tradeName: val,
                      displayName: p.displayName ? p.displayName : val,
                      slug: p.slug ? p.slug : autoSlug(val)
                    }));
                  }}
                  placeholder="Ex.: Oficina Modelo Auto Center"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nome no Sistema</label>
                <input
                  type="text"
                  value={form.displayName}
                  onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
                  placeholder="Ex.: Oficina Modelo"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Razão Social</label>
                <input
                  type="text"
                  value={form.legalName}
                  onChange={(e) => setForm((p) => ({ ...p, legalName: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Código / Slug Único</label>
                <input
                  type="text"
                  value={form.slug}
                  onChange={(e) => setForm((p) => ({ ...p, slug: autoSlug(e.target.value) }))}
                  placeholder="ex.: oficina-modelo"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">CNPJ</label>
                <input
                  type="text"
                  value={form.cnpj}
                  onChange={(e) => setForm((p) => ({ ...p, cnpj: e.target.value }))}
                  placeholder="00.000.000/0001-00"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Inscrição Estadual (IE)</label>
                <input
                  type="text"
                  value={form.ie}
                  onChange={(e) => setForm((p) => ({ ...p, ie: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Telefone</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="(00) 0000-0000"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">WhatsApp</label>
                <input
                  type="text"
                  value={form.whatsapp}
                  onChange={(e) => setForm((p) => ({ ...p, whatsapp: e.target.value }))}
                  placeholder="(00) 90000-0000"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">E-mail</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="contato@oficina.com.br"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Site (opcional)</label>
                <input
                  type="url"
                  value={form.website}
                  onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
                  placeholder="https://oficina.com.br"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            </div>
          )}

          {tab === 'address' && (
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-slate-300 font-semibold mb-1">CEP</label>
                <input
                  type="text"
                  value={form.zipCode}
                  onChange={(e) => setForm((p) => ({ ...p, zipCode: e.target.value }))}
                  placeholder="00000-000"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-slate-300 font-semibold mb-1">Rua / Avenida</label>
                <input
                  type="text"
                  value={form.street}
                  onChange={(e) => setForm((p) => ({ ...p, street: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-slate-300 font-semibold mb-1">Número</label>
                <input
                  type="text"
                  value={form.streetNumber}
                  onChange={(e) => setForm((p) => ({ ...p, streetNumber: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-300 font-semibold mb-1">Complemento</label>
                <input
                  type="text"
                  value={form.complement}
                  onChange={(e) => setForm((p) => ({ ...p, complement: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-300 font-semibold mb-1">Bairro</label>
                <input
                  type="text"
                  value={form.neighborhood}
                  onChange={(e) => setForm((p) => ({ ...p, neighborhood: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-slate-300 font-semibold mb-1">Cidade</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-slate-300 font-semibold mb-1">UF</label>
                <input
                  type="text"
                  maxLength={2}
                  value={form.state}
                  onChange={(e) => setForm((p) => ({ ...p, state: e.target.value.toUpperCase() }))}
                  placeholder="SP"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-white"
                />
              </div>
            </div>
          )}

          {tab === 'brand' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <p className="font-bold text-white">Logotipo da Oficina</p>
                  <div className="flex items-center gap-3">
                    {form.logoUrl ? (
                      <img src={form.logoUrl} alt="Logo" className="w-12 h-12 rounded-xl object-cover border border-slate-700" />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-black"
                        style={{ backgroundColor: form.primaryColor }}
                      >
                        {(form.displayName || form.tradeName || 'OF').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <label className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer">
                      <Upload size={13} /> Enviar Logo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleImageUpload('logoUrl', e.target.files?.[0])}
                      />
                    </label>
                  </div>
                  <input
                    type="url"
                    value={form.logoUrl}
                    onChange={(e) => setForm((p) => ({ ...p, logoUrl: e.target.value }))}
                    placeholder="Ou cole a URL do logotipo"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>

                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <p className="font-bold text-white">Foto de Apresentação / Fachada</p>
                  <div className="flex items-center gap-3">
                    {form.coverImageUrl ? (
                      <img src={form.coverImageUrl} alt="Capa" className="w-20 h-12 rounded-lg object-cover border border-slate-700" />
                    ) : (
                      <div className="w-20 h-12 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-[10px] text-slate-500">
                        Sem foto
                      </div>
                    )}
                    <label className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer">
                      <Upload size={13} /> Enviar Foto
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleImageUpload('coverImageUrl', e.target.files?.[0])}
                      />
                    </label>
                  </div>
                  <input
                    type="url"
                    value={form.coverImageUrl}
                    onChange={(e) => setForm((p) => ({ ...p, coverImageUrl: e.target.value }))}
                    placeholder="Ou cole a URL da foto"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Cor Principal</label>
                  <input
                    type="color"
                    value={form.primaryColor}
                    onChange={(e) => setForm((p) => ({ ...p, primaryColor: e.target.value }))}
                    className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Cor Secundária</label>
                  <input
                    type="color"
                    value={form.secondaryColor}
                    onChange={(e) => setForm((p) => ({ ...p, secondaryColor: e.target.value }))}
                    className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Prefixo OS</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={form.osPrefix}
                    onChange={(e) => setForm((p) => ({ ...p, osPrefix: e.target.value.toUpperCase() }))}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Prefixo Orçamento</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={form.budgetPrefix}
                    onChange={(e) => setForm((p) => ({ ...p, budgetPrefix: e.target.value.toUpperCase() }))}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Contato nos Documentos</label>
                  <input
                    type="text"
                    value={form.documentContact}
                    onChange={(e) => setForm((p) => ({ ...p, documentContact: e.target.value }))}
                    placeholder="Ex.: WhatsApp (11) 99999-0000 • contato@..."
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Prefixo Recibo / Checklist</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      value={form.receiptPrefix}
                      onChange={(e) => setForm((p) => ({ ...p, receiptPrefix: e.target.value.toUpperCase() }))}
                      placeholder="REC"
                      className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white"
                    />
                    <input
                      type="text"
                      maxLength={8}
                      value={form.checklistPrefix}
                      onChange={(e) => setForm((p) => ({ ...p, checklistPrefix: e.target.value.toUpperCase() }))}
                      placeholder="CHK"
                      className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 font-mono text-white"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'ops' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Nome do Responsável</label>
                  <input
                    type="text"
                    value={form.responsibleName}
                    onChange={(e) => setForm((p) => ({ ...p, responsibleName: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Horário de Funcionamento</label>
                  <input
                    type="text"
                    value={form.businessHours}
                    onChange={(e) => setForm((p) => ({ ...p, businessHours: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Serviços Oferecidos (um por linha)</label>
                <textarea
                  rows={4}
                  value={form.servicesText}
                  onChange={(e) => setForm((p) => ({ ...p, servicesText: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <p className="font-bold text-white">Funcionários Iniciais (opcional)</p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={empDraft.name}
                    onChange={(e) => setEmpDraft((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Nome"
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                  <select
                    value={empDraft.role}
                    onChange={(e) => setEmpDraft((p) => ({ ...p, role: e.target.value }))}
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value="Gerente">Gerente</option>
                    <option value="Atendente">Atendente</option>
                    <option value="Financeiro">Financeiro</option>
                    <option value="Mecânico">Mecânico</option>
                    <option value="Estoque">Estoque</option>
                  </select>
                  <input
                    type="text"
                    value={empDraft.phone}
                    onChange={(e) => setEmpDraft((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="Telefone"
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                  <button
                    type="button"
                    onClick={addEmployee}
                    className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus size={14} /> Adicionar
                  </button>
                </div>
                {initialEmployees.length > 0 && (
                  <div className="space-y-1.5">
                    {initialEmployees.map((emp, idx) => (
                      <div key={idx} className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-900 border border-slate-800">
                        <span className="text-slate-200">
                          <strong>{emp.name}</strong> • {emp.role} {emp.phone ? `• ${emp.phone}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => setInitialEmployees((p) => p.filter((_, i) => i !== idx))}
                          className="text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'commercial' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {plans.map((p) => {
                  const selected = form.planCode === p.code;
                  const disabled = p.isFoundersProgram && founderSlotsAvailable <= 0;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          planCode: p.code,
                          implementationFeeAmount: p.isFoundersProgram ? 0 : prev.implementationFeeAmount || 300,
                          implementationFeeStatus: p.isFoundersProgram ? 'WAIVED' : prev.implementationFeeStatus === 'WAIVED' ? 'PENDING' : prev.implementationFeeStatus
                        }))
                      }
                      className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 ${
                        selected ? 'bg-indigo-600/20 border-indigo-500 text-white' : 'bg-slate-950 border-slate-800 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold">{p.name}</span>
                        {selected && <CheckCircle2 size={14} className="text-indigo-400" />}
                      </div>
                      <p className="text-slate-400 mt-1">
                        {p.isFoundersProgram ? '12 meses grátis (Programa Fundadores)' : `R$ ${p.monthlyPrice}/mês`}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Taxa de Implementação (R$ 250–400)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10}
                    value={form.implementationFeeAmount}
                    onChange={(e) => setForm((p) => ({ ...p, implementationFeeAmount: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Status da Implementação</label>
                  <select
                    value={form.implementationFeeStatus}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, implementationFeeStatus: e.target.value as 'PENDING' | 'PAID' | 'WAIVED' }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    <option value="PENDING">Pendente</option>
                    <option value="PAID">Paga</option>
                    <option value="WAIVED">Isenta (ex.: Fundador)</option>
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <p className="font-bold text-white">Acesso do Proprietário (opcional ao salvar rascunho)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={form.ownerName}
                    onChange={(e) => setForm((p) => ({ ...p, ownerName: e.target.value }))}
                    placeholder="Nome do proprietário"
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                  <input
                    type="text"
                    value={form.ownerUsername}
                    onChange={(e) => setForm((p) => ({ ...p, ownerUsername: e.target.value }))}
                    placeholder="Login (ex.: dono.oficina)"
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
                  />
                  <input
                    type="email"
                    value={form.ownerEmail}
                    onChange={(e) => setForm((p) => ({ ...p, ownerEmail: e.target.value }))}
                    placeholder="E-mail do proprietário"
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                  <input
                    type="password"
                    value={form.ownerPassword}
                    onChange={(e) => setForm((p) => ({ ...p, ownerPassword: e.target.value }))}
                    placeholder="Senha inicial (8+ caracteres)"
                    className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => submitOrg(true)}
              className="px-4 py-2.5 rounded-xl bg-amber-600/20 border border-amber-500/40 hover:bg-amber-600/30 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save size={14} /> Salvar Rascunho Parcial
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => submitOrg(false)}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              Concluir Cadastro
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OrgCreateModal;
