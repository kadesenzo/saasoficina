import {
  AurevonDeviceRegistration,
  AurevonRule,
  AurevonRuleExecution,
  DealershipLead,
  DealershipVehicle,
  FinancialTransaction,
  OSStatus,
  Part,
  ServiceOrder,
  SystemNotification,
  AccountEntry
} from '../../types';
import { getVehicleStalledHours, isActiveWorkshopStatus } from './workshopHelpers';

export interface MonitoringSweepInput {
  orders: ServiceOrder[];
  parts: Part[];
  transactions?: FinancialTransaction[];
  accounts?: AccountEntry[];
  vehicles: DealershipVehicle[];
  leads: DealershipLead[];
  rules: AurevonRule[];
  notifications: SystemNotification[];
  devices?: AurevonDeviceRegistration[];
  allowBrowserPush?: boolean;
}

export interface MonitoringSweepResult {
  newNotifications: SystemNotification[];
  updatedNotifications: SystemNotification[];
  updatedRules: AurevonRule[];
  newExecutions: AurevonRuleExecution[];
  triggeredTotal: number;
  browserPushDispatched: number;
}

function daysBetween(dateStr?: string): number {
  if (!dateStr) return 0;
  const ts = new Date(dateStr).getTime();
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / 86400000));
}

export function getVehicleDaysInStock(vehicle: DealershipVehicle): number {
  if (vehicle.status === 'VENDIDO' && vehicle.soldDate) {
    const start = new Date(vehicle.entryDate).getTime();
    const end = new Date(vehicle.soldDate).getTime();
    if (!Number.isNaN(start) && !Number.isNaN(end)) {
      return Math.max(0, Math.floor((end - start) / 86400000));
    }
  }
  return daysBetween(vehicle.entryDate);
}

export function dispatchWebPushIfPermitted(
  title: string,
  body: string,
  category: SystemNotification['category'],
  devices: AurevonDeviceRegistration[] = [],
  relatedPath: string = '/aurevon-ai'
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  if (devices.length > 0) {
    const anyEnabled = devices.some(
      (d) => d.active && (!d.categories || d.categories.length === 0 || d.categories.includes(category))
    );
    if (!anyEnabled) return false;
  }

  const tag = `aurevon-${category}-${Date.now()}`;
  const url = relatedPath.startsWith('#') || relatedPath.startsWith('/#') ? relatedPath : `/#${relatedPath}`;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((reg) =>
        reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-badge-96x96.png',
          tag,
          data: { url, category }
        })
      )
      .catch(() => {
        try {
          new Notification(title, { body, tag, icon: '/pwa-192x192.png' });
        } catch {
          // ignore
        }
      });
    return true;
  }

  try {
    new Notification(title, { body, tag, icon: '/pwa-192x192.png' });
    return true;
  } catch {
    return false;
  }
}

export function runAurevonMonitoringSweep(input: MonitoringSweepInput): MonitoringSweepResult {
  const {
    orders,
    parts,
    accounts = [],
    vehicles,
    leads,
    rules,
    notifications,
    devices = [],
    allowBrowserPush = false
  } = input;

  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const newNotifications: SystemNotification[] = [];
  const newExecutions: AurevonRuleExecution[] = [];
  let browserPushDispatched = 0;

  const updatedRules: AurevonRule[] = rules.map((rule) => {
    if (!rule.active) return rule;

    const cooldownMs = Math.max(1, rule.cooldownHours || 12) * 3600000;
    const prevAlerted = { ...(rule.lastAlertedKeys || {}) };
    const matches: {
      key: string;
      title: string;
      message: string;
      category: SystemNotification['category'];
      relatedPath: string;
      relatedId?: string;
    }[] = [];

    if (rule.trigger === 'OS_PARADA_HORAS') {
      for (const ord of orders) {
        if (!isActiveWorkshopStatus(ord.status)) continue;
        const hours = getVehicleStalledHours(ord);
        if (hours >= rule.thresholdValue) {
          matches.push({
            key: `os-stalled-${ord.id}`,
            title: `OS #${ord.osNumber} parada há ${hours}h`,
            message: `${ord.vehicleModel} (${ord.vehiclePlate}) no status "${ord.status}" sem atualização acima de ${rule.thresholdValue}h.`,
            category: 'PATIO',
            relatedPath: '/patio',
            relatedId: ord.id
          });
        }
      }
    } else if (rule.trigger === 'ORCAMENTO_SEM_RESPOSTA_DIAS') {
      for (const ord of orders) {
        if (
          ord.status !== OSStatus.ORCAMENTO_ENVIADO &&
          ord.status !== OSStatus.AGUARDANDO_APROVACAO &&
          ord.status !== OSStatus.ORCAMENTO
        ) {
          continue;
        }
        const days = daysBetween(ord.updatedAt || ord.createdAt);
        if (days >= rule.thresholdValue) {
          matches.push({
            key: `budget-wait-${ord.id}`,
            title: `Orçamento #${ord.osNumber} sem retorno (${days}d)`,
            message: `${ord.clientName} • ${ord.vehicleModel} (${ord.vehiclePlate}) — R$ ${(ord.totalValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.`,
            category: 'QUALIDADE',
            relatedPath: '/budgets',
            relatedId: ord.id
          });
        }
      }
    } else if (rule.trigger === 'PAGAMENTO_ATRASADO_DIAS') {
      for (const ord of orders) {
        if (ord.paymentStatus === 'Pago' || ord.status === OSStatus.CANCELADO) continue;
        const isConcluded =
          ord.status === OSStatus.PRONTO ||
          ord.status === OSStatus.ENTREGUE ||
          ord.status === OSStatus.FINALIZADO;
        const days = daysBetween(ord.dueDate || ord.deliveredAt || ord.updatedAt || ord.createdAt);
        if (isConcluded && days >= rule.thresholdValue) {
          matches.push({
            key: `pay-os-${ord.id}`,
            title: `Cobrança pendente OS #${ord.osNumber} (${days}d)`,
            message: `${ord.clientName} possui saldo em aberto de R$ ${(ord.totalValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}.`,
            category: 'FINANCEIRO',
            relatedPath: '/billing',
            relatedId: ord.id
          });
        }
      }
      for (const acc of accounts) {
        if (acc.kind !== 'RECEBER' || acc.status === 'PAGO') continue;
        const days = daysBetween(acc.dueDate);
        if (acc.status === 'ATRASADO' || days >= rule.thresholdValue) {
          matches.push({
            key: `pay-acc-${acc.id}`,
            title: `Título a receber atrasado: ${acc.title}`,
            message: `${acc.partyName} — R$ ${(acc.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (${days}d).`,
            category: 'FINANCEIRO',
            relatedPath: '/billing',
            relatedId: acc.id
          });
        }
      }
    } else if (rule.trigger === 'ESTOQUE_PECA_MINIMO') {
      for (const part of parts) {
        const minLimit = Math.max(part.minStock || 0, rule.thresholdValue);
        if ((part.stock || 0) <= minLimit) {
          matches.push({
            key: `stock-part-${part.id}`,
            title: `Estoque crítico: ${part.name}`,
            message: `Saldo atual ${part.stock} un. (mínimo ${minLimit} un.) • SKU ${part.sku || 'N/A'}.`,
            category: 'ESTOQUE',
            relatedPath: '/inventory',
            relatedId: part.id
          });
        }
      }
    } else if (rule.trigger === 'VEICULO_LOJA_PARADO_DIAS') {
      for (const veh of vehicles) {
        if (veh.status === 'VENDIDO') continue;
        const days = getVehicleDaysInStock(veh);
        if (days >= rule.thresholdValue) {
          const invested =
            (veh.purchasePrice || 0) +
            (veh.expenses || []).reduce((acc, e) => acc + (e.amount || 0), 0);
          matches.push({
            key: `motors-veh-${veh.id}`,
            title: `Veículo parado há ${days} dias: ${veh.brand} ${veh.model}`,
            message: `Placa ${veh.plate} • Capital investido R$ ${invested.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}. Avaliar ajuste de preço ou campanha.`,
            category: 'FINANCEIRO',
            relatedPath: '/motors',
            relatedId: veh.id
          });
        }
      }
    } else if (rule.trigger === 'LEAD_SEM_RETORNO_DIAS') {
      for (const lead of leads) {
        if (lead.status === 'FECHADO' || lead.status === 'PERDIDO') continue;
        const days = daysBetween(lead.lastContactAt || lead.createdAt);
        if (days >= rule.thresholdValue) {
          matches.push({
            key: `motors-lead-${lead.id}`,
            title: `Lead sem retorno (${days}d): ${lead.clientName}`,
            message: `Interesse em ${lead.desiredModel} • Vendedor: ${lead.salesperson || 'Não atribuído'}.`,
            category: 'SISTEMA',
            relatedPath: '/motors',
            relatedId: lead.id
          });
        }
      }
    }

    let firedForRule = 0;
    for (const match of matches) {
      const lastTs = prevAlerted[match.key] ? new Date(prevAlerted[match.key]).getTime() : 0;
      if (lastTs && nowMs - lastTs < cooldownMs) {
        continue;
      }

      prevAlerted[match.key] = nowIso;
      firedForRule++;

      const notif: SystemNotification = {
        id: `notif-mon-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: match.title,
        message: match.message,
        category: match.category,
        severity: rule.priority,
        targetRoles: rule.targetRoles,
        relatedPath: match.relatedPath,
        relatedId: match.relatedId,
        readBy: [],
        createdAt: nowIso
      };
      newNotifications.push(notif);

      if (allowBrowserPush && rule.actionType === 'NOTIFICAR_E_PUSH') {
        const pushed = dispatchWebPushIfPermitted(match.title, match.message, match.category, devices);
        if (pushed) browserPushDispatched++;
      }
    }

    const status: AurevonRuleExecution['status'] =
      firedForRule > 0
        ? 'DISPARADA'
        : matches.length > 0
          ? 'IGNORADA_COOLDOWN'
          : 'SEM_OCORRENCIAS';

    newExecutions.push({
      id: `exec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ruleId: rule.id,
      ruleName: rule.name,
      matchedCount: matches.length,
      summary:
        firedForRule > 0
          ? `${firedForRule} novo(s) alerta(s) emitido(s) (${matches.length} ocorrência(s) detectada(s)).`
          : matches.length > 0
            ? `${matches.length} ocorrência(s) em período de cooldown (${rule.cooldownHours}h).`
            : 'Nenhuma ocorrência fora do limite configurado.',
      status,
      executedAt: nowIso
    });

    return {
      ...rule,
      lastTriggeredAt: firedForRule > 0 ? nowIso : rule.lastTriggeredAt,
      lastAlertedKeys: prevAlerted
    };
  });

  const updatedNotifications = [...newNotifications, ...notifications].slice(0, 150);

  return {
    newNotifications,
    updatedNotifications,
    updatedRules,
    newExecutions,
    triggeredTotal: newNotifications.length,
    browserPushDispatched
  };
}
