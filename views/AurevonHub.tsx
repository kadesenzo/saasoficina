import React, { useState, useEffect, useMemo } from 'react';
import {
  Layers,
  ClipboardList,
  Bot,
  Zap,
  Terminal,
  Copy,
  Check,
  Search,
  CheckCircle2,
  Trash2,
  ArrowRight
} from 'lucide-react';
import {
  AurevonDiagnosticRecord,
  AurevonPlanTier,
  UserSession
} from '../types';
import {
  AUREVON_30_AUTOMATIONS,
  AUREVON_BOTS_CATALOG,
  AUREVON_PLANS,
  AUREVON_PROMPTS_LIBRARY,
  METODO_AUREVON_STEPS
} from '../src/data/aurevonCatalog';
import { readWorkshopData, writeWorkshopData } from '../src/utils/workshopHelpers';

interface AurevonHubProps {
  session?: UserSession | null;
  syncData?: (key: string, data: any) => Promise<void>;
}

const BOTTLENECK_OPTIONS = [
  'WhatsApp congestionado / demora no retorno',
  'Orçamentos enviados sem acompanhamento',
  'Falta de controle de lucro real por serviço/veículo',
  'Peças ou carros parados sem alerta',
  'Comissões calculadas manualmente',
  'Clientes não retornam para revisão / pós-venda',
  'Dono precisa cobrar equipe para saber status'
];

export const AurevonHub: React.FC<AurevonHubProps> = ({ session, syncData }) => {
  const tenant = session?.username || 'rafael';
  const [activeTab, setActiveTab] = useState<'METODO' | 'PLANOS' | 'AUTOMACOES' | 'PROMPTS'>('METODO');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Diagnostics state
  const [diagnostics, setDiagnostics] = useState<AurevonDiagnosticRecord[]>([]);
  const [selectedDiag, setSelectedDiag] = useState<AurevonDiagnosticRecord | null>(null);
  const [diagForm, setDiagForm] = useState({
    companyName: '',
    segment: 'Oficina Mecânica',
    contactName: '',
    teamSize: '4 a 10 colaboradores',
    whatsappOwner: 'Recepção / Vendedores no celular pessoal',
    unansweredQuotesHours: 24,
    profitControlMethod: 'Planilha manual ou estimativa mensal',
    mainBottlenecks: [
      'WhatsApp congestionado / demora no retorno',
      'Falta de controle de lucro real por serviço/veículo'
    ] as string[],
    notes: ''
  });

  // 30 Automations filter
  const [segmentFilter, setSegmentFilter] = useState<string>('Todos');
  const [autoSearch, setAutoSearch] = useState('');

  useEffect(() => {
    const load = () => {
      const list = readWorkshopData<AurevonDiagnosticRecord[]>(tenant, 'aurevon_diagnostics', []);
      setDiagnostics(list);
      if (list.length > 0 && !selectedDiag) {
        setSelectedDiag(list[0]);
      }
    };
    load();
    window.addEventListener('kaen_storage_updated', load);
    return () => window.removeEventListener('kaen_storage_updated', load);
  }, [tenant]);

  const persistDiagnostics = async (next: AurevonDiagnosticRecord[]) => {
    writeWorkshopData(tenant, 'aurevon_diagnostics', next);
    if (syncData) {
      await syncData('aurevon_diagnostics', next);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const toggleBottleneck = (item: string) => {
    setDiagForm((prev) => {
      const has = prev.mainBottlenecks.includes(item);
      return {
        ...prev,
        mainBottlenecks: has
          ? prev.mainBottlenecks.filter((x) => x !== item)
          : [...prev.mainBottlenecks, item]
      };
    });
  };

  const handleCreateDiagnostic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diagForm.companyName.trim()) return;

    const count = diagForm.mainBottlenecks.length;
    const needsExecutiveAI =
      count >= 4 ||
      diagForm.mainBottlenecks.some(
        (b) => b.includes('lucro real') || b.includes('Dono precisa')
      );
    const needsBots =
      diagForm.unansweredQuotesHours >= 4 ||
      diagForm.mainBottlenecks.some((b) => b.includes('WhatsApp') || b.includes('Orçamentos'));

    const recommendedPlan: AurevonPlanTier = needsExecutiveAI
      ? 'INTELIGENCIA_TOTAL'
      : needsBots
        ? 'AUTOMATIZADO'
        : 'ESSENCIAL';

    const estimatedHoursSavedPerMonth =
      18 + count * 9 + (diagForm.unansweredQuotesHours >= 12 ? 12 : 4);

    const record: AurevonDiagnosticRecord = {
      id: `diag-${Date.now()}`,
      companyName: diagForm.companyName.trim(),
      segment: diagForm.segment,
      contactName: diagForm.contactName.trim() || 'Responsável',
      teamSize: diagForm.teamSize,
      whatsappOwner: diagForm.whatsappOwner,
      unansweredQuotesHours: Number(diagForm.unansweredQuotesHours || 0),
      profitControlMethod: diagForm.profitControlMethod,
      mainBottlenecks: diagForm.mainBottlenecks,
      recommendedPlan,
      estimatedHoursSavedPerMonth,
      notes: diagForm.notes.trim(),
      createdAt: new Date().toISOString()
    };

    const next = [record, ...diagnostics];
    setDiagnostics(next);
    setSelectedDiag(record);
    await persistDiagnostics(next);
    setDiagForm({
      companyName: '',
      segment: 'Oficina Mecânica',
      contactName: '',
      teamSize: '4 a 10 colaboradores',
      whatsappOwner: 'Recepção / Vendedores no celular pessoal',
      unansweredQuotesHours: 24,
      profitControlMethod: 'Planilha manual ou estimativa mensal',
      mainBottlenecks: [],
      notes: ''
    });
  };

  const deleteDiagnostic = async (id: string) => {
    const next = diagnostics.filter((d) => d.id !== id);
    setDiagnostics(next);
    if (selectedDiag?.id === id) {
      setSelectedDiag(next[0] || null);
    }
    await persistDiagnostics(next);
  };

  const buildProposalText = (d: AurevonDiagnosticRecord) => {
    const planObj = AUREVON_PLANS.find((p) => p.id === d.recommendedPlan) || AUREVON_PLANS[2];
    return `PROPOSTA PERSONALIZADA — AUREVON TECHNOLOGY
Empresa: ${d.companyName} (${d.segment})
Contato: ${d.contactName} | Equipe: ${d.teamSize}

1. PROBLEMAS IDENTIFICADOS NO DIAGNÓSTICO
${d.mainBottlenecks.map((b) => `• ${b}`).join('\n')}
• Tempo médio de resposta a orçamentos: ${d.unansweredQuotesHours}h
• Controle de lucro atual: ${d.profitControlMethod}

2. SOLUÇÃO RECOMENDADA: ${planObj.number} — ${planObj.name.toUpperCase()}
${planObj.subtitle}

Entregas incluídas:
${planObj.features.map((f) => `✓ ${f}`).join('\n')}

3. IMPACTO OPERACIONAL ESTIMADO
• Economia estimada de ~${d.estimatedHoursSavedPerMonth} horas/mês da equipe e diretoria
• Implantação orientada pelo Método AUREVON (6 etapas)`;
  };

  const filteredAutomations = useMemo(() => {
    const q = autoSearch.trim().toLowerCase();
    return AUREVON_30_AUTOMATIONS.filter((a) => {
      if (segmentFilter !== 'Todos' && a.segment !== segmentFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.problem.toLowerCase().includes(q) ||
        a.solution.toLowerCase().includes(q)
      );
    });
  }, [segmentFilter, autoSearch]);

  const segments = [
    'Todos',
    'Oficina Mecânica',
    'Loja de Veículos',
    'Comércio & Varejo',
    'Restaurantes',
    'Imobiliárias',
    'Clínicas & Salões'
  ];

  return (
    <div className="w-full max-w-[1200px] mx-auto px-2 sm:px-4 pb-28 space-y-5 text-left">
      {/* HEADER */}
      <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            <Layers size={15} className="text-[#FF2D55]" />
            <span>AUREVON Technology · Hub Comercial & Engenharia</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            Método AUREVON, Diagnóstico, Planos, 12 Bots & 30 Automações
          </h1>
          <p className="text-xs text-zinc-400">
            Estrutura completa para diagnosticar empresas em 30–40 minutos, gerar proposta personalizada e implantar automação com IA.
          </p>
        </div>

        <div className="bg-black/70 border border-white/10 p-1 rounded-xl flex flex-wrap gap-1">
          {[
            { id: 'METODO', label: 'Diagnóstico & Método', icon: ClipboardList },
            { id: 'PLANOS', label: '3 Planos & 12 Bots', icon: Bot },
            { id: 'AUTOMACOES', label: '30 Automações', icon: Zap },
            { id: 'PROMPTS', label: 'Prompts 01–07', icon: Terminal }
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as any)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  active ? 'bg-[#FF2D55] text-white' : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon size={14} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: MÉTODO & DIAGNÓSTICO */}
      {activeTab === 'METODO' && (
        <div className="space-y-5">
          {/* 6 ETAPAS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {METODO_AUREVON_STEPS.map((st) => (
              <div
                key={st.step}
                className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4 space-y-1.5"
              >
                <span className="text-[11px] font-mono font-bold text-[#FF2D55]">
                  ETAPA {st.step}
                </span>
                <h3 className="text-sm font-bold text-white">{st.title}</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{st.description}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* DIAGNOSTIC BUILDER FORM */}
            <form
              onSubmit={handleCreateDiagnostic}
              className="lg:col-span-6 bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-4"
            >
              <div>
                <h2 className="text-sm font-bold text-white">Novo Diagnóstico Operacional (30–40 min)</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Preencha na reunião com o cliente para recomendar o plano ideal e gerar a proposta.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">Empresa</label>
                  <input
                    required
                    value={diagForm.companyName}
                    onChange={(e) => setDiagForm({ ...diagForm, companyName: e.target.value })}
                    placeholder="Ex: Auto Center Silva"
                    className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">Segmento</label>
                  <select
                    value={diagForm.segment}
                    onChange={(e) => setDiagForm({ ...diagForm, segment: e.target.value })}
                    className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="Oficina Mecânica">Oficina Mecânica</option>
                    <option value="Loja de Veículos">Loja de Veículos</option>
                    <option value="Comércio & Varejo">Comércio & Varejo</option>
                    <option value="Restaurante">Restaurante</option>
                    <option value="Imobiliária">Imobiliária</option>
                    <option value="Clínica / Salão">Clínica / Salão</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">Decisor / Contato</label>
                  <input
                    value={diagForm.contactName}
                    onChange={(e) => setDiagForm({ ...diagForm, contactName: e.target.value })}
                    placeholder="Ex: Marcos"
                    className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 font-semibold">Orçamento sem resposta (h)</label>
                  <input
                    type="number"
                    min={0}
                    value={diagForm.unansweredQuotesHours}
                    onChange={(e) => setDiagForm({ ...diagForm, unansweredQuotesHours: Number(e.target.value) })}
                    className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Quem responde o WhatsApp hoje?</label>
                <input
                  value={diagForm.whatsappOwner}
                  onChange={(e) => setDiagForm({ ...diagForm, whatsappOwner: e.target.value })}
                  className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 font-semibold">Como o dono acompanha o lucro?</label>
                <input
                  value={diagForm.profitControlMethod}
                  onChange={(e) => setDiagForm({ ...diagForm, profitControlMethod: e.target.value })}
                  className="mt-1 w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] text-zinc-400 font-semibold block">Gargalos Mapeados</label>
                <div className="space-y-1.5">
                  {BOTTLENECK_OPTIONS.map((item) => (
                    <label
                      key={item}
                      className="flex items-center gap-2 p-2 rounded-lg bg-black/50 border border-white/5 text-xs text-zinc-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={diagForm.mainBottlenecks.includes(item)}
                        onChange={() => toggleBottleneck(item)}
                        className="accent-[#FF2D55]"
                      />
                      <span>{item}</span>
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#FF2D55] hover:bg-[#e6244b] text-white text-xs font-bold cursor-pointer"
              >
                Gerar Proposta Personalizada
              </button>
            </form>

            {/* SAVED DIAGNOSTICS & PROPOSAL PREVIEW */}
            <div className="lg:col-span-6 space-y-4">
              {selectedDiag ? (
                <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold text-[#FF2D55] uppercase">
                        Proposta Recomendada · {selectedDiag.recommendedPlan.replace('_', ' ')}
                      </span>
                      <h3 className="text-base font-bold text-white">{selectedDiag.companyName}</h3>
                    </div>
                    <button
                      onClick={() => handleCopy(buildProposalText(selectedDiag), 'prop-copy')}
                      className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedId === 'prop-copy' ? (
                        <Check size={13} className="text-emerald-400" />
                      ) : (
                        <Copy size={13} />
                      )}
                      <span>{copiedId === 'prop-copy' ? 'Copiada' : 'Copiar Proposta'}</span>
                    </button>
                  </div>

                  <pre className="bg-black border border-white/10 rounded-xl p-4 text-[11px] text-zinc-200 whitespace-pre-wrap font-mono leading-relaxed">
                    {buildProposalText(selectedDiag)}
                  </pre>
                </div>
              ) : (
                <div className="bg-[#0B0B0E] border border-dashed border-white/10 rounded-2xl p-8 text-center text-xs text-zinc-400">
                  Preencha o formulário ao lado para gerar automaticamente a primeira proposta personalizada.
                </div>
              )}

              {diagnostics.length > 0 && (
                <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Diagnósticos Salvos ({diagnostics.length})
                  </h3>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {diagnostics.map((d) => (
                      <div
                        key={d.id}
                        className={`flex items-center justify-between p-2.5 rounded-xl border ${
                          selectedDiag?.id === d.id
                            ? 'bg-white/10 border-[#FF2D55]/40'
                            : 'bg-black/40 border-white/5'
                        }`}
                      >
                        <button
                          onClick={() => setSelectedDiag(d)}
                          className="text-left flex-1 cursor-pointer"
                        >
                          <p className="text-xs font-bold text-white">{d.companyName}</p>
                          <p className="text-[11px] text-zinc-400 font-mono">
                            {d.segment} · {d.recommendedPlan.replace('_', ' ')} · ~{d.estimatedHoursSavedPerMonth}h/mês
                          </p>
                        </button>
                        <button
                          onClick={() => deleteDiagnostic(d.id)}
                          className="p-1.5 text-zinc-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 3 PLANOS & 12 BOTS */}
      {activeTab === 'PLANOS' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {AUREVON_PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`rounded-2xl p-5 border flex flex-col justify-between space-y-4 ${
                  plan.highlighted
                    ? 'bg-[#120A0E] border-[#FF2D55]/60'
                    : 'bg-[#0B0B0E] border-white/10'
                }`}
              >
                <div className="space-y-2">
                  <span className="text-[11px] font-mono font-bold text-[#FF2D55]">{plan.number}</span>
                  <h2 className="text-lg font-black text-white">{plan.name}</h2>
                  <p className="text-xs text-zinc-300">{plan.audience}</p>
                  <p className="text-[11px] font-mono text-zinc-400 pt-1 border-t border-white/10">
                    {plan.monthlyLimitLabel}
                  </p>
                  <ul className="space-y-2 pt-2">
                    {plan.features.map((f) => (
                      <li key={f} className="text-xs text-zinc-200 flex items-start gap-2">
                        <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-white">Catálogo dos 12 Bots Especializados AUREVON</h2>
              <p className="text-xs text-zinc-400">
                Cada bot opera sobre dados reais com regras de autorização e zero resposta inventada.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {AUREVON_BOTS_CATALOG.map((bot, idx) => (
                <div
                  key={bot.name}
                  className="p-4 rounded-xl bg-black/50 border border-white/10 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                    <span className="text-[#FF2D55] font-bold">BOT {String(idx + 1).padStart(2, '0')}</span>
                    <span>{bot.channel} · {bot.role}</span>
                  </div>
                  <h3 className="text-xs font-bold text-white">{bot.name}</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">{bot.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 30 AUTOMAÇÕES */}
      {activeTab === 'AUTOMACOES' && (
        <div className="space-y-4">
          <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={autoSearch}
                onChange={(e) => setAutoSearch(e.target.value)}
                placeholder="Buscar automação, problema ou benefício..."
                className="w-full bg-black border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-[#FF2D55]"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {segments.map((seg) => (
                <button
                  key={seg}
                  onClick={() => setSegmentFilter(seg)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    segmentFilter === seg
                      ? 'bg-[#FF2D55] text-white'
                      : 'bg-black/60 text-zinc-400 hover:text-white border border-white/10'
                  }`}
                >
                  {seg}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredAutomations.map((item) => (
              <div
                key={item.id}
                className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4 space-y-2"
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-[#FF2D55] font-bold uppercase">{item.segment}</span>
                  <span className="text-zinc-500">{item.id.toUpperCase()}</span>
                </div>
                <h3 className="text-sm font-bold text-white">{item.title}</h3>
                <div className="space-y-1 text-xs">
                  <p className="text-zinc-400">
                    <strong className="text-zinc-300">Problema:</strong> {item.problem}
                  </p>
                  <p className="text-zinc-300">
                    <strong className="text-white">Solução:</strong> {item.solution}
                  </p>
                  <p className="text-emerald-400 font-semibold flex items-center gap-1 pt-1">
                    <ArrowRight size={12} /> {item.benefit}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: BIBLIOTECA DE PROMPTS (01–07) */}
      {activeTab === 'PROMPTS' && (
        <div className="space-y-3">
          {AUREVON_PROMPTS_LIBRARY.map((p) => (
            <div
              key={p.id}
              className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-mono font-bold text-[#FF2D55]">{p.code}</span>
                  <h3 className="text-sm font-bold text-white">{p.title}</h3>
                  <p className="text-xs text-zinc-400">{p.purpose}</p>
                </div>
                <button
                  onClick={() => handleCopy(p.prompt, p.id)}
                  className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-center"
                >
                  {copiedId === p.id ? (
                    <Check size={13} className="text-emerald-400" />
                  ) : (
                    <Copy size={13} />
                  )}
                  <span>{copiedId === p.id ? 'Copiado' : 'Copiar Prompt'}</span>
                </button>
              </div>
              <pre className="bg-black border border-white/10 rounded-xl p-4 text-xs text-zinc-200 whitespace-pre-wrap font-mono leading-relaxed">
                {p.prompt}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AurevonHub;
