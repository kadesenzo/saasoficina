import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../src/lib/api';
import {
  Bot,
  Send,
  Plus,
  Trash2,
  ShieldCheck,
  Bell,
  Activity,
  Sliders,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Play,
  Smartphone,
  Wrench,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Sparkles,
  ExternalLink,
  RefreshCw,
  Power,
  Clock,
  Info,
  BarChart3
} from 'lucide-react';
import {
  AccountEntry,
  Appointment,
  AurevonAssistantConfig,
  AurevonConversation,
  AurevonDeviceRegistration,
  AurevonMessage,
  AurevonPendingAction,
  AurevonRule,
  AurevonRuleExecution,
  AurevonRuleTrigger,
  AurevonUsageStats,
  Client,
  DealershipLead,
  DealershipSale,
  DealershipVehicle,
  Employee,
  FinancialTransaction,
  NotificationPreference,
  Part,
  PushDeliveryStatus,
  PushDevice,
  PushNotificationCategory,
  PushNotificationLog,
  ServiceOrder,
  SystemNotification,
  UserSession
} from '../types';
import {
  DEFAULT_AUREVON_CONFIG,
  DEFAULT_AUREVON_RULES,
  DEFAULT_AUREVON_USAGE
} from '../src/data/aurevonCatalog';
import {
  appendAuditLog,
  isAdminRole,
  readWorkshopData,
  writeWorkshopData
} from '../src/utils/workshopHelpers';
import {
  runAurevonMonitoringSweep
} from '../src/utils/aurevonMonitor';
import {
  deletePushDevice,
  detectDeviceCapabilities,
  fetchPushDevices,
  fetchPushLogs,
  fetchPushPreferences,
  registerDeviceForRealPush,
  savePushPreference,
  sendDailySummaryPush,
  sendRealPushNotification,
  sendTestRealPush,
  togglePushDevice
} from '../src/utils/pushClient';
import PWAInstallButton from '../components/PWAInstallButton';

interface AurevonAIProps {
  session?: UserSession | null;
  syncData?: (key: string, data: any) => Promise<void>;
}

const ALL_TOOLS_META = [
  { id: 'consultar_faturamento', label: 'Consultar Faturamento (Oficina + Loja)', restricted: true },
  { id: 'consultar_lucro', label: 'Consultar Lucro Real & Margens', restricted: true },
  { id: 'consultar_despesas', label: 'Consultar Despesas & Contas a Pagar', restricted: true },
  { id: 'listar_ordens_pendentes', label: 'Listar Ordens de Serviço & Pátio', restricted: false },
  { id: 'consultar_estoque', label: 'Consultar Estoque (Peças + Veículos)', restricted: false },
  { id: 'consultar_comissoes_equipe', label: 'Consultar Comissões & Produtividade', restricted: true },
  { id: 'consultar_clientes_e_cobrancas', label: 'Consultar Clientes, Cobranças & Leads', restricted: false },
  { id: 'executar_acao_sistema', label: 'Executar Ações Controladas no Sistema', restricted: false }
];

const TRIGGER_LABELS: Record<AurevonRuleTrigger, string> = {
  OS_PARADA_HORAS: 'OS parada sem atualização (horas)',
  ORCAMENTO_SEM_RESPOSTA_DIAS: 'Orçamento sem resposta (dias)',
  PAGAMENTO_ATRASADO_DIAS: 'Pagamento pendente/atrasado (dias)',
  ESTOQUE_PECA_MINIMO: 'Estoque de peça abaixo/igual ao mínimo (un.)',
  VEICULO_LOJA_PARADO_DIAS: 'Veículo parado na loja Motors (dias)',
  LEAD_SEM_RETORNO_DIAS: 'Lead comercial sem retorno (dias)'
};

const NOTIFICATION_CATEGORIES: SystemNotification['category'][] = [
  'PATIO',
  'FINANCEIRO',
  'ESTOQUE',
  'QUALIDADE',
  'MECANICO',
  'SISTEMA'
];

const PUSH_CATEGORY_LABELS: { id: PushNotificationCategory; label: string; desc: string }[] = [
  { id: 'PATIO', label: 'Pátio & OS Atrasadas', desc: 'Alertas quando uma OS fica parada acima do limite.' },
  { id: 'FINANCEIRO', label: 'Financeiro & Cobranças', desc: 'Pagamentos pendentes, títulos atrasados e loja parada.' },
  { id: 'ESTOQUE', label: 'Estoque Crítico', desc: 'Peças abaixo ou no limite mínimo de reposição.' },
  { id: 'QUALIDADE', label: 'Orçamentos & Qualidade', desc: 'Orçamentos sem aprovação e revisões.' },
  { id: 'MECANICO', label: 'Pista & Mecânicos', desc: 'Atualizações técnicas de execução.' },
  { id: 'RESUMO_DIARIO', label: 'Resumos Diários', desc: 'Fechamento diário de faturamento e OS ativas.' },
  { id: 'SISTEMA', label: 'Alertas IA & Sistema', desc: 'Notificações criadas pela AUREVON AI.' }
];

const DELIVERY_STATUS_META: Record<PushDeliveryStatus, { label: string; color: string }> = {
  ENFILEIRADA: { label: 'Enfileirada', color: 'bg-zinc-800 text-zinc-300 border-white/10' },
  ACEITA_PROVEDOR_PUSH: { label: 'Aceita p/ Envio (FCM/Push)', color: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  CONFIRMADA_SW: { label: 'Recebida no Aparelho (SW)', color: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  ABERTA_PELO_USUARIO: { label: 'Aberta pelo Usuário', color: 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50' },
  TOKEN_INVALIDO: { label: 'Token Inválido / Expirado', color: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  FALHA: { label: 'Falha no Envio', color: 'bg-red-500/15 text-red-300 border-red-500/30' }
};

export const AurevonAI: React.FC<AurevonAIProps> = ({ session, syncData }) => {
  const navigate = useNavigate();
  const tenant = session?.username || 'rafael';
  const activeUsername = session?.realUsername || session?.activeUser || 'Operador';
  const userRole = session?.role || 'Dono';
  const isAdmin = isAdminRole(userRole);

  const [activeTab, setActiveTab] = useState<'CHAT' | 'MONITOR' | 'NOTIFS' | 'GOV'>('CHAT');

  // Persistent States
  const [config, setConfig] = useState<AurevonAssistantConfig>(DEFAULT_AUREVON_CONFIG);
  const [conversations, setConversations] = useState<AurevonConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [rules, setRules] = useState<AurevonRule[]>(DEFAULT_AUREVON_RULES);
  const [executions, setExecutions] = useState<AurevonRuleExecution[]>([]);
  const [devices, setDevices] = useState<AurevonDeviceRegistration[]>([]);
  const [usage, setUsage] = useState<AurevonUsageStats>(DEFAULT_AUREVON_USAGE);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);

  // Operational collections for monitoring & grounded context snapshot
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [accounts, setAccounts] = useState<AccountEntry[]>([]);
  const [motorsVehicles, setMotorsVehicles] = useState<DealershipVehicle[]>([]);
  const [motorsSales, setMotorsSales] = useState<DealershipSale[]>([]);
  const [motorsLeads, setMotorsLeads] = useState<DealershipLead[]>([]);

  // Chat UI state
  const [inputMsg, setInputMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState<{ runtime?: string; geminiConfigured?: boolean; unreachableStatus?: number } | null>(null);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmingActionId, setConfirmingActionId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Monitor UI state
  const [sweepBanner, setSweepBanner] = useState<string | null>(null);
  const [showNewRuleForm, setShowNewRuleForm] = useState(false);
  const [newRuleForm, setNewRuleForm] = useState<{
    name: string;
    description: string;
    trigger: AurevonRuleTrigger;
    thresholdValue: number;
    cooldownHours: number;
    priority: 'INFO' | 'WARNING' | 'CRITICAL';
  }>({
    name: '',
    description: '',
    trigger: 'OS_PARADA_HORAS',
    thresholdValue: 24,
    cooldownHours: 12,
    priority: 'WARNING'
  });

  // Real Mobile Push UI state
  const [notifFilter, setNotifFilter] = useState<'TODAS' | SystemNotification['category']>('TODAS');
  const [pushDevices, setPushDevices] = useState<PushDevice[]>([]);
  const [pushLogs, setPushLogs] = useState<PushNotificationLog[]>([]);
  const [pushPrefs, setPushPrefs] = useState<NotificationPreference[]>([]);
  const [customDeviceName, setCustomDeviceName] = useState<string>('');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [currentDeviceId, setCurrentDeviceId] = useState<string>(() => {
    try {
      return localStorage.getItem(`aurevon_current_push_device_${tenant}`) || '';
    } catch {
      return '';
    }
  });
  const pushCaps = useMemo(() => detectDeviceCapabilities(), [pushStatusMsg, activeTab]);

  // Governance save banner
  const [govSaved, setGovSaved] = useState(false);

  const persist = async (key: string, value: any) => {
    writeWorkshopData(tenant, key, value);
    if (syncData) {
      await syncData(key, value);
    }
  };

  const loadPushBackendState = async () => {
    try {
      const [devs, prefs, logs] = await Promise.all([
        fetchPushDevices(tenant, activeUsername, userRole),
        fetchPushPreferences(tenant, activeUsername),
        fetchPushLogs(tenant)
      ]);
      setPushDevices(devs);
      setPushPrefs(prefs);
      setPushLogs(logs);
    } catch {
      // ignore background fetch error
    }
  };

  const loadAllState = () => {
    const cfg = readWorkshopData<AurevonAssistantConfig>(tenant, 'aurevon_config', DEFAULT_AUREVON_CONFIG);
    setConfig({ ...DEFAULT_AUREVON_CONFIG, ...cfg });

    const convs = readWorkshopData<AurevonConversation[]>(tenant, 'aurevon_conversations', []);
    setConversations(convs);
    if (convs.length > 0) {
      setActiveConvId((prev) => (prev && convs.some((c) => c.id === prev) ? prev : convs[0].id));
    }

    const rls = readWorkshopData<AurevonRule[]>(tenant, 'aurevon_rules', []);
    setRules(rls.length > 0 ? rls : DEFAULT_AUREVON_RULES);

    setExecutions(readWorkshopData<AurevonRuleExecution[]>(tenant, 'aurevon_executions', []));
    setDevices(readWorkshopData<AurevonDeviceRegistration[]>(tenant, 'aurevon_devices', []));
    setUsage(readWorkshopData<AurevonUsageStats>(tenant, 'aurevon_usage', DEFAULT_AUREVON_USAGE));
    setNotifications(readWorkshopData<SystemNotification[]>(tenant, 'notifications', []));

    setOrders(readWorkshopData<ServiceOrder[]>(tenant, 'orders', []));
    setParts(readWorkshopData<Part[]>(tenant, 'parts', []));
    setTransactions(readWorkshopData<FinancialTransaction[]>(tenant, 'transactions', []));
    setAccounts(readWorkshopData<AccountEntry[]>(tenant, 'accounts', []));
    setMotorsVehicles(readWorkshopData<DealershipVehicle[]>(tenant, 'motors_vehicles', []));
    setMotorsSales(readWorkshopData<DealershipSale[]>(tenant, 'motors_sales', []));
    setMotorsLeads(readWorkshopData<DealershipLead[]>(tenant, 'motors_leads', []));
  };

  useEffect(() => {
    loadAllState();
    void loadPushBackendState();
    fetch('/api/aurevon/status')
      .then(async (r) => {
        const text = await r.text();
        try {
          const d = JSON.parse(text);
          if (r.ok && d && typeof d.geminiConfigured === 'boolean') {
            setServerStatus({ runtime: d.runtime, geminiConfigured: d.geminiConfigured });
            return;
          }
        } catch {
          // non-JSON response (e.g. HTML 404/500)
        }
        setServerStatus({ unreachableStatus: r.status || 500 });
      })
      .catch(() => {
        setServerStatus({ unreachableStatus: 503 });
      });
    window.addEventListener('kaen_storage_updated', loadAllState);
    return () => window.removeEventListener('kaen_storage_updated', loadAllState);
  }, [tenant]);

  useEffect(() => {
    if (activeTab === 'NOTIFS') {
      void loadPushBackendState();
    }
  }, [activeTab]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages?.length, sending]);

  const suggestedPrompts = useMemo(() => {
    if (isAdmin) {
      return [
        'Qual foi o faturamento e o lucro líquido real neste mês (oficina + loja)?',
        'Quais ordens de serviço estão paradas há mais de 48h no pátio?',
        'Quais veículos estão parados na loja e qual o capital imobilizado?',
        'Quanto cada mecânico e vendedor gerou de comissão e vendas?'
      ];
    }
    return [
      'Quais ordens de serviço estão ativas ou paradas no pátio agora?',
      'Quais peças estão abaixo do estoque mínimo?',
      'Liste os orçamentos aguardando aprovação do cliente.',
      'Quais veículos estão disponíveis no estoque da loja?'
    ];
  }, [isAdmin]);

  const startNewConversation = () => {
    const newConv: AurevonConversation = {
      id: `conv-${Date.now()}`,
      title: `Consulta ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
      createdBy: activeUsername,
      segment: config.segment,
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const next = [newConv, ...conversations];
    setConversations(next);
    setActiveConvId(newConv.id);
    persist('aurevon_conversations', next);
  };

  const deleteConversation = (id: string) => {
    const next = conversations.filter((c) => c.id !== id);
    setConversations(next);
    if (activeConvId === id) {
      setActiveConvId(next[0]?.id || '');
    }
    persist('aurevon_conversations', next);
  };

  const handleSendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? inputMsg).trim();
    if (!text || sending) return;

    setChatError(null);
    setSending(true);
    if (!overrideText) setInputMsg('');

    let targetConv = activeConversation;
    let workingConvs = [...conversations];

    if (!targetConv) {
      targetConv = {
        id: `conv-${Date.now()}`,
        title: text.slice(0, 42) + (text.length > 42 ? '...' : ''),
        createdBy: activeUsername,
        segment: config.segment,
        messages: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      workingConvs = [targetConv, ...workingConvs];
      setActiveConvId(targetConv.id);
    }

    const userMessage: AurevonMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString()
    };

    const updatedTitle =
      targetConv.messages.length === 0
        ? text.slice(0, 42) + (text.length > 42 ? '...' : '')
        : targetConv.title;

    const convWithUser: AurevonConversation = {
      ...targetConv,
      title: updatedTitle,
      messages: [...targetConv.messages, userMessage],
      updatedAt: new Date().toISOString()
    };

    workingConvs = workingConvs.map((c) => (c.id === convWithUser.id ? convWithUser : c));
    setConversations(workingConvs);
    await persist('aurevon_conversations', workingConvs);

    try {
      const compactOrders = orders.map(({ beforePhoto, afterPhoto, inspectionPhotos, checklistPhotos, signature, signatureDataUrl, attachments, ...rest }: any) => rest);
      const compactVehicles = motorsVehicles.map(({ photos, images, attachments, ...rest }: any) => rest);
      const snapshot = {
        orders: compactOrders,
        clients: readWorkshopData<Client[]>(tenant, 'clients', []).map(({ avatar, photo, ...c }: any) => c),
        parts: parts.map(({ image, photo, ...p }: any) => p),
        transactions,
        employees: readWorkshopData<Employee[]>(tenant, 'employees', []),
        appointments: readWorkshopData<Appointment[]>(tenant, 'appointments', []),
        accounts,
        notifications: notifications.slice(0, 40),
        rules,
        motorsVehicles: compactVehicles,
        motorsSales,
        motorsLeads,
        usage
      };

      const data: any = await apiFetch('/api/aurevon/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          history: convWithUser.messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          config,
          snapshot
        })
      });

      const assistantMsg: AurevonMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        timestamp: new Date().toISOString(),
        toolsUsed: data.toolsUsed || [],
        pendingAction: data.pendingAction || undefined,
        model: data.model || 'gemini-4-hydrogen'
      };

      const convFinal: AurevonConversation = {
        ...convWithUser,
        messages: [...convWithUser.messages, assistantMsg],
        updatedAt: new Date().toISOString()
      };

      const nextList = workingConvs.map((c) => (c.id === convFinal.id ? convFinal : c));
      setConversations(nextList);
      await persist('aurevon_conversations', nextList);

      if (data.usageUpdate) {
        setUsage(data.usageUpdate);
        await persist('aurevon_usage', data.usageUpdate);
      }
      if (Array.isArray(data.updatedNotifications)) {
        setNotifications(data.updatedNotifications);
        await persist('notifications', data.updatedNotifications);
      }
      if (Array.isArray(data.updatedAppointments)) {
        await persist('appointments', data.updatedAppointments);
      }
      if (Array.isArray(data.updatedRules)) {
        setRules(data.updatedRules);
        await persist('aurevon_rules', data.updatedRules);
      }
    } catch (err: any) {
      setChatError(err.message || 'Falha de comunicação com o servidor AUREVON AI.');
      const nextUsage: AurevonUsageStats = {
        ...usage,
        totalErrors: (usage.totalErrors || 0) + 1
      };
      setUsage(nextUsage);
      persist('aurevon_usage', nextUsage);
    } finally {
      setSending(false);
    }
  };

  const handleConfirmPendingAction = async (
    convId: string,
    msgId: string,
    pendingAction: AurevonPendingAction,
    approved: boolean
  ) => {
    setConfirmingActionId(pendingAction.id);
    setChatError(null);
    try {
      const compactSnapshotOrders = orders.map(({ beforePhoto, afterPhoto, inspectionPhotos, checklistPhotos, signature, signatureDataUrl, attachments, ...rest }: any) => rest);
      const data: any = await apiFetch('/api/aurevon/confirm-action', {
        method: 'POST',
        body: JSON.stringify({
          approved,
          pendingAction,
          snapshotOrders: compactSnapshotOrders
        })
      });

      if (Array.isArray(data.updatedOrders)) {
        setOrders(data.updatedOrders);
        await persist('orders', data.updatedOrders);
      }

      const nextStatus: AurevonPendingAction['status'] = approved ? 'CONFIRMADO' : 'RECUSADO';
      const updatedConvs = conversations.map((conv) => {
        if (conv.id !== convId) return conv;
        return {
          ...conv,
          messages: conv.messages.map((m) => {
            if (m.id !== msgId || !m.pendingAction) return m;
            return {
              ...m,
              pendingAction: {
                ...m.pendingAction,
                status: nextStatus,
                resolvedAt: new Date().toISOString(),
                resolvedBy: activeUsername
              }
            };
          })
        };
      });

      setConversations(updatedConvs);
      await persist('aurevon_conversations', updatedConvs);
    } catch (err: any) {
      setChatError(err.message || 'Falha ao confirmar ação.');
    } finally {
      setConfirmingActionId(null);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const exportExecutiveSummary = () => {
    if (!activeConversation) return;
    const lines = [
      `RESUMO EXECUTIVO — ${config.assistantName} (${config.companyDisplayName})`,
      `Gerado por: ${activeUsername} (${userRole}) em ${new Date().toLocaleString('pt-BR')}`,
      `Conversa: ${activeConversation.title}`,
      '------------------------------------------------------------',
      ...activeConversation.messages.map(
        (m) => `[${m.role === 'user' ? 'PERGUNTA' : config.assistantName}] ${m.content}`
      )
    ];
    handleCopy(lines.join('\n\n'), 'export-conv');
  };

  // ============================================================
  // MONITORING & RULES HANDLERS
  // ============================================================
  const handleRunSweep = async () => {
    const res = runAurevonMonitoringSweep({
      orders,
      parts,
      transactions,
      accounts,
      vehicles: motorsVehicles,
      leads: motorsLeads,
      rules,
      notifications,
      devices,
      allowBrowserPush: config.pushNotificationsEnabled
    });

    setRules(res.updatedRules);
    setNotifications(res.updatedNotifications);
    const nextExecs = [...res.newExecutions, ...executions].slice(0, 80);
    setExecutions(nextExecs);

    await persist('aurevon_rules', res.updatedRules);
    await persist('notifications', res.updatedNotifications);
    await persist('aurevon_executions', nextExecs);

    let realPushSentCount = 0;
    if (config.pushNotificationsEnabled && res.newNotifications.length > 0) {
      for (const n of res.newNotifications.slice(0, 5)) {
        try {
          const pushRes = await sendRealPushNotification({
            tenantId: tenant,
            title: n.title,
            body: n.message,
            notificationType: n.category,
            targetUrl: n.relatedPath ? `/#${n.relatedPath}` : '/#/aurevon-ai',
            dedupKey: `sweep-${n.category}-${n.relatedId || n.title.slice(0, 20)}`,
            cooldownMinutes: 120
          });
          realPushSentCount += pushRes.enqueued || 0;
        } catch {
          // continue sweep
        }
      }
      void loadPushBackendState();
    }

    appendAuditLog(
      tenant,
      activeUsername,
      'AUREVON_MONITOR_SWEEP',
      `${res.triggeredTotal} alerta(s)`,
      `Push real backend: ${realPushSentCount} · Push navegador: ${res.browserPushDispatched}`
    );

    setSweepBanner(
      res.triggeredTotal > 0
        ? `Varredura concluída: ${res.triggeredTotal} novo(s) alerta(s) gerado(s) (${realPushSentCount} envio(s) push real enfileirado(s)).`
        : 'Varredura concluída: nenhuma nova ocorrência fora do período de cooldown.'
    );
    setTimeout(() => setSweepBanner(null), 5000);
  };

  const handleToggleRule = (id: string) => {
    const next = rules.map((r) => (r.id === id ? { ...r, active: !r.active } : r));
    setRules(next);
    persist('aurevon_rules', next);
  };

  const handleUpdateRuleField = (id: string, field: 'thresholdValue' | 'cooldownHours', val: number) => {
    const next = rules.map((r) => (r.id === id ? { ...r, [field]: Math.max(1, val) } : r));
    setRules(next);
    persist('aurevon_rules', next);
  };

  const handleAddCustomRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleForm.name.trim()) return;
    const created: AurevonRule = {
      id: `rule-${Date.now()}`,
      name: newRuleForm.name.trim(),
      description: newRuleForm.description.trim() || TRIGGER_LABELS[newRuleForm.trigger],
      trigger: newRuleForm.trigger,
      thresholdValue: Math.max(1, newRuleForm.thresholdValue),
      cooldownHours: Math.max(1, newRuleForm.cooldownHours),
      priority: newRuleForm.priority,
      targetRoles: ['Dono', 'Gerente'],
      actionType: 'NOTIFICAR_E_PUSH',
      active: true,
      lastAlertedKeys: {},
      createdAt: new Date().toISOString()
    };
    const next = [created, ...rules];
    setRules(next);
    persist('aurevon_rules', next);
    setShowNewRuleForm(false);
    setNewRuleForm({
      name: '',
      description: '',
      trigger: 'OS_PARADA_HORAS',
      thresholdValue: 24,
      cooldownHours: 12,
      priority: 'WARNING'
    });
  };

  // ============================================================
  // REAL MOBILE PUSH & NOTIFICATIONS HANDLERS
  // ============================================================
  const handleRegisterDevicePush = async () => {
    setPushBusy(true);
    setPushStatusMsg(null);
    try {
      const { device } = await registerDeviceForRealPush({
        tenantId: tenant,
        userId: activeUsername,
        userName: activeUsername,
        userRole,
        customDeviceName
      });
      setCurrentDeviceId(device.id);
      setCustomDeviceName('');
      await loadPushBackendState();

      // Immediately fire a real confirmation push through Service Worker
      await sendTestRealPush({
        tenantId: tenant,
        userId: activeUsername,
        deviceId: device.id,
        preset: 'TESTE'
      });
      setTimeout(() => void loadPushBackendState(), 1200);
      setPushStatusMsg({
        type: 'ok',
        text: `Aparelho "${device.device_name}" conectado ao servidor Push! Disparamos uma notificação de confirmação agora.`
      });
    } catch (err: any) {
      setPushStatusMsg({
        type: 'err',
        text: err?.message || 'Não foi possível ativar notificações push neste aparelho.'
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPushPreset = async (
    preset: 'TESTE' | 'OS_ATRASADA' | 'FINANCEIRO',
    delaySeconds: number = 0,
    targetDeviceId?: string
  ) => {
    setPushBusy(true);
    setPushStatusMsg(null);
    try {
      await sendTestRealPush({
        tenantId: tenant,
        userId: targetDeviceId ? undefined : activeUsername,
        deviceId: targetDeviceId,
        delaySeconds,
        preset
      });
      if (delaySeconds > 0) {
        setPushStatusMsg({
          type: 'info',
          text: `Push agendado para ${delaySeconds}s! Minimize o aplicativo ou bloqueie a tela do celular agora para ver chegar na barra do Android/iPhone.`
        });
        setTimeout(() => void loadPushBackendState(), (delaySeconds + 2) * 1000);
      } else {
        setPushStatusMsg({
          type: 'ok',
          text: 'Push enfileirado e enviado ao provedor. Acompanhe o status real abaixo em "Histórico de Entregas".'
        });
        setTimeout(() => void loadPushBackendState(), 1200);
      }
    } catch (err: any) {
      setPushStatusMsg({
        type: 'err',
        text: err?.message || 'Falha ao enviar push de teste.'
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendDailySummary = async () => {
    setPushBusy(true);
    setPushStatusMsg(null);
    try {
      const res = await sendDailySummaryPush(tenant);
      await loadPushBackendState();
      setPushStatusMsg({
        type: 'ok',
        text: `Resumo diário enviado (${res.enqueued || 0} aparelho(s) notificado(s)).`
      });
    } catch (err: any) {
      setPushStatusMsg({
        type: 'err',
        text: err?.message || 'Erro ao enviar resumo diário.'
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleToggleDeviceActive = async (dev: PushDevice) => {
    await togglePushDevice(dev.id, tenant, !dev.is_active);
    await loadPushBackendState();
  };

  const handleRemoveDevice = async (deviceId: string) => {
    await deletePushDevice(deviceId, tenant);
    if (deviceId === currentDeviceId) {
      setCurrentDeviceId('');
      try {
        localStorage.removeItem(`aurevon_current_push_device_${tenant}`);
      } catch {
        // ignore
      }
    }
    await loadPushBackendState();
  };

  const handleTogglePushPref = async (cat: PushNotificationCategory, nextVal: boolean) => {
    setPushPrefs((prev) =>
      prev.map((p) => (p.notification_type === cat ? { ...p, push_enabled: nextVal } : p))
    );
    await savePushPreference({
      tenantId: tenant,
      userId: activeUsername,
      notificationType: cat,
      pushEnabled: nextVal
    });
    await loadPushBackendState();
  };

  const markNotifRead = (id: string) => {
    const next = notifications.map((n) =>
      n.id === id ? { ...n, readBy: Array.from(new Set([...(n.readBy || []), activeUsername])) } : n
    );
    setNotifications(next);
    persist('notifications', next);
  };

  const filteredNotifications = useMemo(() => {
    if (notifFilter === 'TODAS') return notifications;
    return notifications.filter((n) => n.category === notifFilter);
  }, [notifications, notifFilter]);

  // ============================================================
  // GOVERNANCE HANDLERS
  // ============================================================
  const toggleToolInConfig = (toolId: string) => {
    const has = config.enabledTools.includes(toolId);
    setConfig({
      ...config,
      enabledTools: has
        ? config.enabledTools.filter((t) => t !== toolId)
        : [...config.enabledTools, toolId]
    });
  };

  const handleSaveGovernance = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = { ...config, updatedAt: new Date().toISOString() };
    setConfig(updated);
    await persist('aurevon_config', updated);
    appendAuditLog(
      tenant,
      activeUsername,
      'AUREVON_GOVERNANCE_UPDATE',
      updated.assistantName,
      `Plano: ${updated.planTier} • Ferramentas ativas: ${updated.enabledTools.length}`
    );
    setGovSaved(true);
    setTimeout(() => setGovSaved(false), 3000);
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto px-2 sm:px-4 pb-28 space-y-5 text-left">
      {/* HEADER BAR */}
      <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            <Bot size={15} className="text-[#FF2D55]" />
            <span>AUREVON AI · Nível 3 Operacional</span>
            <span>·</span>
            <span className="text-zinc-300">{config.companyDisplayName}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            {config.assistantName} — Assistente & Monitoramento Contínuo
          </h1>
          <p className="text-xs text-zinc-400">
            Operador: <span className="text-zinc-200 font-semibold">{activeUsername}</span> ({userRole})
            {' · '}Plano <span className="text-zinc-200 font-semibold">{config.planTier.replace('_', ' ')}</span>
            {' · '}Ferramentas reais sem invenção de valores
          </p>
        </div>

        {/* SEGMENTED NAVIGATION */}
        <div className="bg-black/70 border border-white/10 p-1 rounded-xl flex flex-wrap gap-1">
          {[
            { id: 'CHAT', label: 'Assistente IA', icon: Sparkles },
            { id: 'MONITOR', label: 'Monitoramento', icon: Activity },
            { id: 'NOTIFS', label: 'Notificações & Push', icon: Bell },
            { id: 'GOV', label: 'Governança & Uso', icon: Sliders }
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FF2D55] text-white'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: ASSISTENTE OPERACIONAL NÍVEL 3 */}
      {activeTab === 'CHAT' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* CONVERSATIONS SIDEBAR */}
          <div className="lg:col-span-4 bg-[#0B0B0E] border border-white/10 rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Histórico de Consultas
              </h2>
              <button
                onClick={startNewConversation}
                className="px-3 py-1.5 bg-[#FF2D55] hover:bg-[#e6244b] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} /> Nova
              </button>
            </div>

            {!isAdmin && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200 flex items-start gap-2">
                <Lock size={14} className="shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Perfil <strong>{userRole}</strong>: consultas financeiras de lucro, faturamento e comissões ficam restritas à Diretoria/Gerência.
                </span>
              </div>
            )}

            <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
              {conversations.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500 border border-dashed border-white/10 rounded-xl px-3">
                  Nenhuma conversa registrada. Envie uma pergunta ou clique em uma sugestão ao lado.
                </div>
              ) : (
                conversations.map((conv) => {
                  const isSel = conv.id === activeConvId;
                  return (
                    <div
                      key={conv.id}
                      className={`group flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-colors ${
                        isSel
                          ? 'bg-white/10 border-[#FF2D55]/50 text-white'
                          : 'bg-black/40 border-white/5 text-zinc-400 hover:text-white hover:border-white/15'
                      }`}
                    >
                      <button
                        onClick={() => setActiveConvId(conv.id)}
                        className="flex-1 text-left min-w-0 cursor-pointer"
                      >
                        <p className="text-xs font-semibold truncate">{conv.title}</p>
                        <p className="text-[10px] text-zinc-500 font-mono tabular-nums mt-0.5">
                          {conv.messages.length} msg · {new Date(conv.updatedAt).toLocaleDateString('pt-BR')}
                        </p>
                      </button>
                      <button
                        onClick={() => deleteConversation(conv.id)}
                        className="p-1.5 text-zinc-500 hover:text-red-400 opacity-70 group-hover:opacity-100 cursor-pointer"
                        title="Excluir conversa"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-3 border-t border-white/10 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Perguntas Rápidas
              </p>
              <div className="space-y-1.5">
                {suggestedPrompts.map((promptText) => (
                  <button
                    key={promptText}
                    onClick={() => handleSendMessage(promptText)}
                    disabled={sending}
                    className="w-full text-left p-2.5 rounded-xl bg-black/50 hover:bg-white/5 border border-white/10 text-[11px] text-zinc-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* CHAT STREAM */}
          <div className="lg:col-span-8 bg-[#0B0B0E] border border-white/10 rounded-2xl flex flex-col h-[640px]">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {activeConversation ? activeConversation.title : 'Nova Consulta Operacional'}
                </p>
                <p className="text-[11px] text-zinc-400">
                  Consultas diretas sobre OS, caixa, lucro real, peças e estoque Motors
                </p>
              </div>
              {activeConversation && activeConversation.messages.length > 0 && (
                <button
                  onClick={exportExecutiveSummary}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-zinc-200 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedId === 'export-conv' ? (
                    <Check size={13} className="text-emerald-400" />
                  ) : (
                    <Copy size={13} />
                  )}
                  <span>{copiedId === 'export-conv' ? 'Resumo Copiado' : 'Exportar Resumo'}</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {serverStatus?.unreachableStatus ? (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-start gap-2.5">
                  <AlertTriangle size={15} className="shrink-0 mt-0.5 text-red-400" />
                  <span>
                    Backend /api não respondeu corretamente (HTTP {serverStatus.unreachableStatus}). Verifique os logs da função serverless na Vercel e confirme que o deploy inclui a pasta api/.
                  </span>
                </div>
              ) : serverStatus && serverStatus.geminiConfigured === false && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    {serverStatus.runtime === 'vercel'
                      ? 'Variável GEMINI_API_KEY ausente na Vercel. Configure em Vercel > Project Settings > Environment Variables e execute um Redeploy para ativar o assistente.'
                      : 'Variável GEMINI_API_KEY não encontrada no servidor. Verifique Settings > Secrets.'}
                  </span>
                </div>
              )}

              {(!activeConversation || activeConversation.messages.length === 0) && (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#FF2D55]/15 border border-[#FF2D55]/30 flex items-center justify-center text-[#FF2D55]">
                    <Bot size={24} />
                  </div>
                  <h3 className="text-sm font-bold text-white">
                    Pronto para consultar a operação em tempo real
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Pergunte sobre faturamento, lucro líquido real da oficina e da loja, OS paradas no pátio, veículos sem venda há 60+ dias ou peça para criar um alerta/regra.
                  </p>
                </div>
              )}

              {activeConversation?.messages.map((msg) => {
                const isUser = msg.role === 'user';
                const traceOpen = expandedTraces[msg.id];
                return (
                  <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                        isUser
                          ? 'bg-[#FF2D55] text-white'
                          : 'bg-zinc-900/90 border border-white/10 text-zinc-100'
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{msg.content}</div>

                      {/* TOOL CALL TRACE */}
                      {!isUser && msg.toolsUsed && msg.toolsUsed.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-white/10">
                          <button
                            onClick={() =>
                              setExpandedTraces((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                            }
                            className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <Wrench size={12} className="text-emerald-400" />
                            <span className="font-mono tabular-nums">
                              {msg.toolsUsed.length} ferramenta(s) auditada(s)
                            </span>
                            {traceOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </button>

                          {traceOpen && (
                            <div className="mt-2 space-y-1.5">
                              {msg.toolsUsed.map((t) => (
                                <div
                                  key={t.id}
                                  className="p-2 rounded-lg bg-black/50 border border-white/10 text-[11px] flex flex-col gap-0.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono font-bold text-zinc-200">{t.toolName}</span>
                                    <span
                                      className={`font-bold text-[10px] ${
                                        t.status === 'EXECUTADO'
                                          ? 'text-emerald-400'
                                          : t.status === 'AGUARDANDO_CONFIRMACAO'
                                            ? 'text-amber-400'
                                            : 'text-red-400'
                                      }`}
                                    >
                                      {t.status}
                                    </span>
                                  </div>
                                  <span className="text-zinc-400">{t.summary}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* HUMAN CONFIRMATION CARD FOR SENSITIVE ACTIONS */}
                      {!isUser && msg.pendingAction && (
                        <div className="mt-3 p-3.5 rounded-xl bg-black/70 border border-amber-500/40 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                              <ShieldCheck size={14} /> Confirmação Humana Obrigatória
                            </span>
                            <span className="text-[10px] font-mono text-zinc-400">
                              {msg.pendingAction.status}
                            </span>
                          </div>
                          <div>
                            <p className="text-xs font-bold text-white">{msg.pendingAction.title}</p>
                            <p className="text-[11px] text-zinc-300 mt-0.5">{msg.pendingAction.description}</p>
                          </div>

                          {msg.pendingAction.status === 'PENDENTE' ? (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                onClick={() =>
                                  handleConfirmPendingAction(
                                    activeConversation.id,
                                    msg.id,
                                    msg.pendingAction!,
                                    true
                                  )
                                }
                                disabled={confirmingActionId === msg.pendingAction.id}
                                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 size={13} /> Confirmar Execução
                              </button>
                              <button
                                onClick={() =>
                                  handleConfirmPendingAction(
                                    activeConversation.id,
                                    msg.id,
                                    msg.pendingAction!,
                                    false
                                  )
                                }
                                disabled={confirmingActionId === msg.pendingAction.id}
                                className="px-3.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle size={13} /> Recusar
                              </button>
                            </div>
                          ) : (
                            <p
                              className={`text-[11px] font-semibold ${
                                msg.pendingAction.status === 'CONFIRMADO'
                                  ? 'text-emerald-400'
                                  : 'text-red-400'
                              }`}
                            >
                              {msg.pendingAction.status === 'CONFIRMADO'
                                ? `Confirmado e gravado por ${msg.pendingAction.resolvedBy || activeUsername}`
                                : `Recusado por ${msg.pendingAction.resolvedBy || activeUsername}`}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] text-zinc-500 mt-1 px-1 font-mono tabular-nums">
                      {new Date(msg.timestamp).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>
                );
              })}

              {sending && (
                <div className="flex items-center gap-2 text-xs text-zinc-400 bg-zinc-900/70 border border-white/10 rounded-xl px-4 py-3 w-fit">
                  <div className="w-3.5 h-3.5 border-2 border-[#FF2D55] border-t-transparent rounded-full animate-spin" />
                  <span>Consultando ferramentas e consolidando números reais...</span>
                </div>
              )}

              {chatError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>{chatError}</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="p-4 border-t border-white/10 flex items-center gap-2"
            >
              <input
                type="text"
                value={inputMsg}
                onChange={(e) => setInputMsg(e.target.value)}
                placeholder="Pergunte sobre faturamento, lucro real, OS paradas, estoque ou crie um alerta..."
                className="flex-1 bg-black border border-white/10 focus:border-[#FF2D55] rounded-xl px-4 py-3 text-xs text-white outline-none"
              />
              <button
                type="submit"
                disabled={sending || !inputMsg.trim()}
                className="px-4 py-3 rounded-xl bg-[#FF2D55] hover:bg-[#e6244b] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Send size={14} />
                <span className="hidden sm:inline">Enviar</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: MONITORAMENTO & AUTOMAÇÕES */}
      {activeTab === 'MONITOR' && (
        <div className="space-y-4">
          <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-white">Regras Determinísticas & Cooldown Anti-Duplicidade</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Avaliação automática sobre pátio, orçamentos, inadimplência, estoque de peças, loja Motors e leads sem custo de tokens.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setShowNewRuleForm((v) => !v)}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} /> Nova Regra
              </button>
              <button
                onClick={handleRunSweep}
                className="px-4 py-2 rounded-xl bg-[#FF2D55] hover:bg-[#e6244b] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Play size={14} /> Executar Varredura Agora
              </button>
            </div>
          </div>

          {sweepBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{sweepBanner}</span>
            </div>
          )}

          {showNewRuleForm && (
            <form
              onSubmit={handleAddCustomRule}
              className="bg-[#0B0B0E] border border-[#FF2D55]/40 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4"
            >
              <div className="md:col-span-2 space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Nome da Regra</label>
                <input
                  type="text"
                  required
                  value={newRuleForm.name}
                  onChange={(e) => setNewRuleForm({ ...newRuleForm, name: e.target.value })}
                  placeholder="Ex: Alerta crítico carro parado na funilaria"
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-[#FF2D55]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Prioridade</label>
                <select
                  value={newRuleForm.priority}
                  onChange={(e) => setNewRuleForm({ ...newRuleForm, priority: e.target.value as any })}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="INFO">INFO</option>
                  <option value="WARNING">WARNING</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Gatilho</label>
                <select
                  value={newRuleForm.trigger}
                  onChange={(e) => setNewRuleForm({ ...newRuleForm, trigger: e.target.value as AurevonRuleTrigger })}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none"
                >
                  {Object.entries(TRIGGER_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Limite (horas / dias / un.)</label>
                <input
                  type="number"
                  min={1}
                  value={newRuleForm.thresholdValue}
                  onChange={(e) => setNewRuleForm({ ...newRuleForm, thresholdValue: Number(e.target.value) })}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Cooldown (horas)</label>
                <input
                  type="number"
                  min={1}
                  value={newRuleForm.cooldownHours}
                  onChange={(e) => setNewRuleForm({ ...newRuleForm, cooldownHours: Number(e.target.value) })}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                />
              </div>
              <div className="md:col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewRuleForm(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-900 text-xs text-zinc-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#FF2D55] text-xs font-bold text-white cursor-pointer"
                >
                  Salvar Regra
                </button>
              </div>
            </form>
          )}

          {/* RULES LIST */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-[11px] font-bold">
                      <span
                        className={
                          rule.priority === 'CRITICAL'
                            ? 'text-red-400'
                            : rule.priority === 'WARNING'
                              ? 'text-amber-400'
                              : 'text-sky-400'
                        }
                      >
                        {rule.priority}
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-zinc-400">{TRIGGER_LABELS[rule.trigger]}</span>
                    </div>
                    <h3 className="text-sm font-bold text-white mt-1">{rule.name}</h3>
                    <p className="text-xs text-zinc-400 mt-0.5">{rule.description}</p>
                  </div>

                  <button
                    onClick={() => handleToggleRule(rule.id)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer shrink-0 ${
                      rule.active
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-zinc-900 text-zinc-500 border border-white/10'
                    }`}
                  >
                    {rule.active ? 'Ativa' : 'Pausada'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/5">
                  <div>
                    <label className="text-[10px] text-zinc-500 uppercase font-bold block">Limite</label>
                    <input
                      type="number"
                      min={1}
                      value={rule.thresholdValue}
                      onChange={(e) => handleUpdateRuleField(rule.id, 'thresholdValue', Number(e.target.value))}
                      className="mt-1 w-full bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500 uppercase font-bold block">Cooldown (h)</label>
                    <input
                      type="number"
                      min={1}
                      value={rule.cooldownHours}
                      onChange={(e) => handleUpdateRuleField(rule.id, 'cooldownHours', Number(e.target.value))}
                      className="mt-1 w-full bg-black border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-white"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* EXECUTION HISTORY TABLE */}
          <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Histórico de Execuções do Motor
            </h3>
            {executions.length === 0 ? (
              <p className="text-xs text-zinc-500 py-4">
                Nenhuma varredura executada ainda. Clique em "Executar Varredura Agora" acima.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400">
                      <th className="py-2 pr-3 font-semibold">Horário</th>
                      <th className="py-2 pr-3 font-semibold">Regra</th>
                      <th className="py-2 pr-3 font-semibold">Status</th>
                      <th className="py-2 pr-3 font-semibold">Resumo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {executions.slice(0, 20).map((ex) => (
                      <tr key={ex.id}>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                          {new Date(ex.executedAt).toLocaleString('pt-BR')}
                        </td>
                        <td className="py-2.5 pr-3 text-white font-medium">{ex.ruleName}</td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">
                          <span
                            className={
                              ex.status === 'DISPARADA'
                                ? 'text-[#FF2D55] font-bold'
                                : ex.status === 'IGNORADA_COOLDOWN'
                                  ? 'text-amber-400'
                                  : 'text-zinc-400'
                            }
                          >
                            {ex.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-300">{ex.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: NOTIFICAÇÕES & PUSH REAL NO APARELHO */}
      {activeTab === 'NOTIFS' && (
        <div className="space-y-4">
          {/* TOP BANNER: PWA + DEVICE ACTIVATION & REAL PUSH TEST */}
          <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Smartphone size={17} className="text-[#FF2D55]" />
                  <h2 className="text-sm font-bold text-white">
                    Notificações Push Reais no Aparelho (Android · iPhone PWA · Desktop)
                  </h2>
                </div>
                <p className="text-xs text-zinc-400">
                  Envie alertas direto para a barra de notificações do celular via Service Worker + Web Push/FCM, mesmo com o aplicativo minimizado ou fechado.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={() => void loadPushBackendState()}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw size={13} /> Atualizar Status
                </button>
              </div>
            </div>

            {/* CAPABILITY DIAGNOSTICS STRIP */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                <p className="text-[10px] uppercase font-bold text-zinc-500">Suporte Push Web</p>
                <p className={`text-xs font-bold mt-1 ${pushCaps.pushManagerSupported ? 'text-emerald-400' : 'text-red-400'}`}>
                  {pushCaps.pushManagerSupported ? 'Compatível' : 'Não suportado'} ({pushCaps.platform.toUpperCase()})
                </p>
              </div>
              <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                <p className="text-[10px] uppercase font-bold text-zinc-500">Service Worker</p>
                <p className={`text-xs font-bold mt-1 ${pushCaps.serviceWorkerSupported ? 'text-emerald-400' : 'text-red-400'}`}>
                  {pushCaps.serviceWorkerSupported ? 'Ativo para Segundo Plano' : 'Indisponível'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                <p className="text-[10px] uppercase font-bold text-zinc-500">Permissão do Sistema</p>
                <p
                  className={`text-xs font-bold mt-1 ${
                    pushCaps.permission === 'granted'
                      ? 'text-emerald-400'
                      : pushCaps.permission === 'denied'
                        ? 'text-red-400'
                        : 'text-amber-400'
                  }`}
                >
                  {pushCaps.permission === 'granted'
                    ? 'Concedida (Pronto)'
                    : pushCaps.permission === 'denied'
                      ? 'Bloqueada no Navegador'
                      : 'Aguardando Ativação'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-black/50 border border-white/10">
                <p className="text-[10px] uppercase font-bold text-zinc-500">Modo App PWA</p>
                <p className={`text-xs font-bold mt-1 ${pushCaps.isStandalone ? 'text-emerald-400' : 'text-zinc-300'}`}>
                  {pushCaps.isStandalone ? 'Instalado na Tela Inicial' : 'Aberto no Navegador'}
                </p>
              </div>
            </div>

            {pushCaps.requiresIOSHomeScreenInstall && (
              <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-200 flex items-start gap-2.5">
                <Info size={16} className="shrink-0 mt-0.5 text-sky-400" />
                <div>
                  <p className="font-bold text-white">Atenção usuários de iPhone / iPad (iOS 16.4+):</p>
                  <p className="text-zinc-300 mt-0.5">
                    A Apple exige que o app seja adicionado à Tela de Início pelo Safari (Compartilhar → Adicionar à Tela de Início) e aberto pelo ícone instalado para liberar Push na barra de notificações.
                  </p>
                </div>
              </div>
            )}

            {/* ACTIVATION & DELAYED REAL-DEVICE TESTING CONTROLS */}
            <div className="p-4 rounded-xl bg-black/50 border border-white/10 space-y-3">
              <div className="flex flex-col md:flex-row gap-2.5">
                <input
                  type="text"
                  value={customDeviceName}
                  onChange={(e) => setCustomDeviceName(e.target.value)}
                  placeholder={`Nome deste aparelho (ex: ${pushCaps.defaultDeviceName})`}
                  className="flex-1 bg-black border border-white/10 focus:border-[#FF2D55] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                />
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleRegisterDevicePush()}
                  className="px-4 py-2.5 rounded-xl bg-[#FF2D55] hover:bg-[#e6244b] disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  {pushBusy ? 'Conectando...' : 'Ativar Push Real neste Aparelho'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleTestPushPreset('TESTE', 0)}
                  className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white cursor-pointer"
                >
                  Enviar Push Agora
                </button>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleTestPushPreset('OS_ATRASADA', 5)}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-xs font-bold text-amber-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Clock size={13} /> Testar OS Atrasada em 5s (Feche o App)
                </button>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleTestPushPreset('FINANCEIRO', 5)}
                  className="px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-bold text-sky-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Clock size={13} /> Testar Alerta Financeiro em 5s
                </button>
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleSendDailySummary()}
                  className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-bold text-emerald-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <BarChart3 size={13} /> Enviar Resumo Diário Agora
                </button>
              </div>

              {pushStatusMsg && (
                <div
                  className={`p-3 rounded-xl border text-xs ${
                    pushStatusMsg.type === 'ok'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : pushStatusMsg.type === 'err'
                        ? 'bg-red-500/10 border-red-500/30 text-red-200'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  }`}
                >
                  {pushStatusMsg.text}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT COLUMN: CONNECTED DEVICES + PREFERENCES */}
            <div className="lg:col-span-5 space-y-4">
              {/* PUSH_DEVICES MANAGER */}
              <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Dispositivos Conectados ({pushDevices.length})
                  </h3>
                  <span className="text-[11px] font-mono text-zinc-500">Tabela push_devices</span>
                </div>

                {pushDevices.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-500 border border-dashed border-white/10 rounded-xl px-3">
                    Nenhum aparelho conectado ainda. Clique em "Ativar Push Real neste Aparelho" acima pelo celular ou navegador.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                    {pushDevices.map((dev) => {
                      const isThisDevice = dev.id === currentDeviceId;
                      return (
                        <div
                          key={dev.id}
                          className={`p-3.5 rounded-xl border space-y-2 ${
                            isThisDevice
                              ? 'bg-[#FF2D55]/5 border-[#FF2D55]/40'
                              : 'bg-black/50 border-white/10'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-xs font-bold text-white truncate">{dev.device_name}</p>
                                {isThisDevice && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#FF2D55] text-white text-[9px] font-bold uppercase">
                                    Este aparelho
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-zinc-400 mt-0.5">
                                {dev.user_name || dev.user_id} ({dev.user_role}) · {dev.platform.toUpperCase()}
                              </p>
                              <p className="text-[10px] font-mono text-zinc-500 truncate mt-0.5">
                                Canal: {dev.endpoint_preview}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleToggleDeviceActive(dev)}
                                title={dev.is_active ? 'Desativar notificações neste aparelho' : 'Reativar notificações neste aparelho'}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer ${
                                  dev.is_active
                                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                    : 'bg-zinc-900 border-white/10 text-zinc-400'
                                }`}
                              >
                                <Power size={11} /> {dev.is_active ? 'Ativo' : 'Pausado'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRemoveDevice(dev.id)}
                                className="p-1.5 text-zinc-500 hover:text-red-400 cursor-pointer"
                                title="Remover dispositivo"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[10px] text-zinc-500">
                            <span className="font-mono">
                              Último uso:{' '}
                              {dev.last_used_at
                                ? new Date(dev.last_used_at).toLocaleString('pt-BR')
                                : 'Recente'}
                            </span>
                            {dev.is_active && (
                              <button
                                type="button"
                                onClick={() => void handleTestPushPreset('TESTE', 0, dev.id)}
                                className="text-[#FF2D55] hover:underline font-bold cursor-pointer"
                              >
                                Testar só neste
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* NOTIFICATION_PREFERENCES */}
              <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Preferências por Tipo ({activeUsername})
                  </h3>
                  <span className="text-[11px] font-mono text-zinc-500">notification_preferences</span>
                </div>

                <div className="space-y-2">
                  {PUSH_CATEGORY_LABELS.map((cat) => {
                    const pref = pushPrefs.find((p) => p.notification_type === cat.id);
                    const enabled = pref ? pref.push_enabled : true;
                    return (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-black/50 border border-white/10"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white">{cat.label}</p>
                          <p className="text-[10px] text-zinc-400">{cat.desc}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleTogglePushPref(cat.id, !enabled)}
                          className={`px-3 py-1 rounded-lg text-[10px] font-bold border shrink-0 cursor-pointer ${
                            enabled
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                              : 'bg-zinc-900 border-white/10 text-zinc-500'
                          }`}
                        >
                          {enabled ? 'Ativo' : 'Silenciado'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: REAL PUSH DELIVERY LOGS + OPERATIONAL INBOX */}
            <div className="lg:col-span-7 space-y-4">
              {/* PUSH_NOTIFICATION_LOGS */}
              <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Histórico Real de Entregas Push
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      Status honesto por ciclo: Enfileirada → Aceita FCM/Push → Recebida SW → Aberta pelo Usuário
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-500">push_notification_logs</span>
                </div>

                {pushLogs.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-500 border border-dashed border-white/10 rounded-xl">
                    Nenhum disparo Push registrado ainda. Ative um aparelho e clique em "Enviar Push Agora".
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                    {pushLogs.slice(0, 30).map((log) => {
                      const st = DELIVERY_STATUS_META[log.delivery_status] || DELIVERY_STATUS_META.FALHA;
                      return (
                        <div
                          key={log.id}
                          className="p-3 rounded-xl bg-black/50 border border-white/10 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${st.color}`}>
                              {st.label}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                              {new Date(log.created_at).toLocaleString('pt-BR')}
                              {log.provider_status_code ? ` · HTTP ${log.provider_status_code}` : ''}
                              {log.attempts > 0 ? ` · ${log.attempts} tent.` : ''}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-white">{log.notification_title}</p>
                          <p className="text-[11px] text-zinc-300">{log.notification_body}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500 pt-1 border-t border-white/5">
                            <span>
                              Destino: {log.device_name || log.user_id} · {log.notification_type}
                            </span>
                            {log.error_message && (
                              <span className="text-red-400">{log.error_message}</span>
                            )}
                            {log.delivered_at && (
                              <span className="text-emerald-400 font-mono">
                                Confirmado SW: {new Date(log.delivered_at).toLocaleTimeString('pt-BR')}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* OPERATIONAL INBOX */}
              <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-white">Caixa de Alertas Operacionais</h2>
                  <div className="flex flex-wrap gap-1">
                    {(['TODAS', ...NOTIFICATION_CATEGORIES] as const).map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setNotifFilter(cat)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          notifFilter === cat
                            ? 'bg-white text-black'
                            : 'bg-black/50 text-zinc-400 hover:text-white border border-white/10'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  {filteredNotifications.length === 0 ? (
                    <div className="py-8 text-center text-xs text-zinc-500 border border-dashed border-white/10 rounded-xl">
                      Nenhuma notificação nesta categoria.
                    </div>
                  ) : (
                    filteredNotifications.map((n) => {
                      const isRead = n.readBy?.includes(activeUsername);
                      return (
                        <div
                          key={n.id}
                          className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isRead
                              ? 'bg-black/30 border-white/5 opacity-70'
                              : 'bg-zinc-900/70 border-[#FF2D55]/30'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-[11px] font-mono">
                              <span
                                className={
                                  n.severity === 'CRITICAL'
                                    ? 'text-red-400 font-bold'
                                    : n.severity === 'WARNING'
                                      ? 'text-amber-400 font-bold'
                                      : 'text-sky-400 font-bold'
                                }
                              >
                                {n.category}
                              </span>
                              <span className="text-zinc-600">·</span>
                              <span className="text-zinc-400 tabular-nums">
                                {new Date(n.createdAt).toLocaleString('pt-BR')}
                              </span>
                            </div>
                            <p className="text-xs font-bold text-white">{n.title}</p>
                            <p className="text-xs text-zinc-300">{n.message}</p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {n.relatedPath && (
                              <button
                                onClick={() => navigate(n.relatedPath!)}
                                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
                              >
                                Abrir <ExternalLink size={12} />
                              </button>
                            )}
                            {!isRead && (
                              <button
                                onClick={() => markNotifRead(n.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-bold cursor-pointer"
                              >
                                Marcar lida
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: GOVERNANÇA, PERMISSÕES & CONSUMO */}
      {activeTab === 'GOV' && (
        <div className="space-y-4">
          {/* USAGE TRACKING KPI STRIP */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4">
              <p className="text-[11px] text-zinc-400 font-semibold">Consultas IA (Mês)</p>
              <p className="text-2xl font-black font-mono tabular-nums text-white mt-1">
                {usage.totalMessages}
                <span className="text-xs text-zinc-500 font-normal"> / {config.monthlyMessageLimit}</span>
              </p>
            </div>
            <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4">
              <p className="text-[11px] text-zinc-400 font-semibold">Ferramentas Executadas</p>
              <p className="text-2xl font-black font-mono tabular-nums text-emerald-400 mt-1">
                {usage.totalToolCalls}
              </p>
            </div>
            <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4">
              <p className="text-[11px] text-zinc-400 font-semibold">Tokens Estimados</p>
              <p className="text-2xl font-black font-mono tabular-nums text-white mt-1">
                {usage.totalTokensEstimated.toLocaleString('pt-BR')}
              </p>
            </div>
            <div className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-4">
              <p className="text-[11px] text-zinc-400 font-semibold">Custo Operacional Est.</p>
              <p className="text-2xl font-black font-mono tabular-nums text-white mt-1">
                R$ {usage.estimatedCostBrl.toLocaleString('pt-BR', { minimumFractionDigits: 4 })}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSaveGovernance}
            className="bg-[#0B0B0E] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-white">Configuração & Limites do Assistente</h2>
                <p className="text-xs text-zinc-400">
                  Personalização por empresa cliente (multi-tenant) e controle estrito de ferramentas.
                </p>
              </div>
              {govSaved && (
                <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 size={14} /> Governança salva
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Nome do Assistente</label>
                <input
                  type="text"
                  value={config.assistantName}
                  onChange={(e) => setConfig({ ...config, assistantName: e.target.value })}
                  disabled={!isAdmin}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white disabled:opacity-60"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Empresa / Tenant</label>
                <input
                  type="text"
                  value={config.companyDisplayName}
                  onChange={(e) => setConfig({ ...config, companyDisplayName: e.target.value })}
                  disabled={!isAdmin}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white disabled:opacity-60"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Plano AUREVON</label>
                <select
                  value={config.planTier}
                  onChange={(e) => setConfig({ ...config, planTier: e.target.value as any })}
                  disabled={!isAdmin}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white disabled:opacity-60"
                >
                  <option value="ESSENCIAL">Plano 1 · Essencial</option>
                  <option value="AUTOMATIZADO">Plano 2 · Automatizado</option>
                  <option value="INTELIGENCIA_TOTAL">Plano 3 · Inteligência Total</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Segmento</label>
                <select
                  value={config.segment}
                  onChange={(e) => setConfig({ ...config, segment: e.target.value as any })}
                  disabled={!isAdmin}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white disabled:opacity-60"
                >
                  <option value="HIBRIDO_AUTOMOTIVO">Oficina + Loja de Veículos</option>
                  <option value="OFICINA">Oficina Mecânica</option>
                  <option value="LOJA_VEICULOS">Loja de Veículos</option>
                  <option value="COMERCIO">Comércio & Serviços</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Personalidade</label>
                <select
                  value={config.personality}
                  onChange={(e) => setConfig({ ...config, personality: e.target.value as any })}
                  disabled={!isAdmin}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs text-white disabled:opacity-60"
                >
                  <option value="EXECUTIVO">Executivo Direto</option>
                  <option value="TECNICO">Técnico Operacional</option>
                  <option value="COMERCIAL">Comercial & Retenção</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-400">Limite Mensal de Mensagens</label>
                <input
                  type="number"
                  min={50}
                  value={config.monthlyMessageLimit}
                  onChange={(e) => setConfig({ ...config, monthlyMessageLimit: Number(e.target.value) })}
                  disabled={!isAdmin}
                  className="w-full bg-black border border-white/10 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-white disabled:opacity-60"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-400">Instruções Específicas da Empresa</label>
              <textarea
                rows={3}
                value={config.customInstructions}
                onChange={(e) => setConfig({ ...config, customInstructions: e.target.value })}
                disabled={!isAdmin}
                className="w-full bg-black border border-white/10 rounded-xl p-3 text-xs text-white disabled:opacity-60"
              />
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Ferramentas Autorizadas no Motor
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ALL_TOOLS_META.map((tool) => {
                  const enabled = config.enabledTools.includes(tool.id);
                  return (
                    <label
                      key={tool.id}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-black/50 border border-white/10 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={enabled}
                          disabled={!isAdmin}
                          onChange={() => toggleToolInConfig(tool.id)}
                          className="accent-[#FF2D55]"
                        />
                        <span className="text-xs text-zinc-200">{tool.label}</span>
                      </div>
                      {tool.restricted && (
                        <span className="text-[10px] font-mono text-amber-400">Dono/Gerente</span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>

            {isAdmin && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#FF2D55] hover:bg-[#e6244b] text-white text-xs font-bold cursor-pointer"
                >
                  Salvar Governança
                </button>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
};

export default AurevonAI;
