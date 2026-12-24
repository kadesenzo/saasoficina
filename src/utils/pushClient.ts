import {
  NotificationPreference,
  PushDevice,
  PushNotificationCategory,
  PushNotificationLog,
  PushPlatform
} from '../../types';
import { apiFetch } from '../lib/api';

export interface DevicePushCapabilities {
  serviceWorkerSupported: boolean;
  pushManagerSupported: boolean;
  notificationSupported: boolean;
  permission: NotificationPermission | 'unsupported';
  platform: PushPlatform;
  isIOS: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
  requiresIOSHomeScreenInstall: boolean;
  defaultDeviceName: string;
}

export function detectDeviceCapabilities(): DevicePushCapabilities {
  if (typeof window === 'undefined') {
    return {
      serviceWorkerSupported: false,
      pushManagerSupported: false,
      notificationSupported: false,
      permission: 'unsupported',
      platform: 'unknown',
      isIOS: false,
      isAndroid: false,
      isStandalone: false,
      requiresIOSHomeScreenInstall: false,
      defaultDeviceName: 'Servidor'
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
  const isAndroid = /Android/i.test(ua);
  const platform: PushPlatform = isAndroid ? 'android' : isIOS ? 'ios' : 'desktop';
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true;

  const serviceWorkerSupported = 'serviceWorker' in navigator;
  const pushManagerSupported = 'PushManager' in window;
  const notificationSupported = 'Notification' in window;
  const permission: NotificationPermission | 'unsupported' = notificationSupported
    ? Notification.permission
    : 'unsupported';

  let defaultDeviceName = 'Navegador Desktop';
  if (isAndroid) {
    const modelMatch = ua.match(/Android\s+[\d.]+;\s+([^;)]+)/i);
    defaultDeviceName = modelMatch?.[1]
      ? `Android (${modelMatch[1].trim()})`
      : 'Celular Android';
  } else if (isIOS) {
    defaultDeviceName = isStandalone ? 'iPhone (App PWA)' : 'iPhone (Safari)';
  } else if (/Mac/i.test(ua)) {
    defaultDeviceName = 'Mac Desktop';
  } else if (/Windows/i.test(ua)) {
    defaultDeviceName = 'Windows Desktop';
  } else if (/Linux/i.test(ua)) {
    defaultDeviceName = 'Linux Desktop';
  }

  return {
    serviceWorkerSupported,
    pushManagerSupported,
    notificationSupported,
    permission,
    platform,
    isIOS,
    isAndroid,
    isStandalone,
    requiresIOSHomeScreenInstall: isIOS && !isStandalone,
    defaultDeviceName
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function ensureServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service Worker não suportado neste navegador.');
  }

  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing && (existing.active || existing.waiting || existing.installing)) {
    const ready = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<ServiceWorkerRegistration>((resolve) => setTimeout(() => resolve(existing), 3500))
    ]);
    return ready;
  }

  const ready = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<ServiceWorkerRegistration>((_, reject) =>
      setTimeout(() => reject(new Error('Tempo limite aguardando ativação do Service Worker.')), 5000)
    )
  ]).catch(async () => {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(async () =>
      navigator.serviceWorker.register('/dev-sw.js?dev-sw', { type: 'module', scope: '/' })
    );
    return reg;
  });

  return ready;
}

async function tryGetOptionalFirebaseToken(
  registration: ServiceWorkerRegistration
): Promise<string | undefined> {
  const fcmVapidKey = (import.meta as any).env?.VITE_FIREBASE_VAPID_KEY;
  if (!fcmVapidKey) return undefined;

  try {
    const { isSupported, getMessaging, getToken } = await import('firebase/messaging');
    const supported = await isSupported();
    if (!supported) return undefined;
    const { getApps, getApp } = await import('firebase/app');
    if (getApps().length === 0) return undefined;
    const messaging = getMessaging(getApp());
    const token = await getToken(messaging, {
      vapidKey: fcmVapidKey,
      serviceWorkerRegistration: registration
    });
    return token || undefined;
  } catch {
    return undefined;
  }
}

export async function getPushServerStatus(): Promise<{
  publicKey: string;
  vapidSubject: string;
  fcmWebConfigured: boolean;
  fcmServerConfigured: boolean;
}> {
  const res = await fetch('/api/push/public-key');
  if (!res.ok) {
    throw new Error('Não foi possível obter a chave pública Push do servidor.');
  }
  return res.json();
}

export async function registerDeviceForRealPush(params: {
  tenantId: string;
  userId: string;
  userName?: string;
  userRole: string;
  customDeviceName?: string;
}): Promise<{ device: PushDevice; permission: NotificationPermission }> {
  const caps = detectDeviceCapabilities();
  if (caps.requiresIOSHomeScreenInstall) {
    throw new Error(
      'No iPhone/iPad, instale primeiro o app na Tela de Início pelo Safari (Compartilhar > Adicionar à Tela de Início) e abra pelo ícone instalado.'
    );
  }
  if (!caps.notificationSupported || !caps.serviceWorkerSupported || !caps.pushManagerSupported) {
    throw new Error(
      'Este navegador não suporta Push Web em segundo plano. Use Chrome no Android, Edge/Chrome no computador ou Safari PWA no iOS 16.4+.'
    );
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Permissão bloqueada pelo usuário. Libere notificações nas configurações do site no navegador.'
        : 'Permissão de notificações não foi concedida.'
    );
  }

  const registration = await ensureServiceWorkerRegistration();
  const { publicKey } = await getPushServerStatus();
  const convertedKey = urlBase64ToUint8Array(publicKey);

  let subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    try {
      const existingServerKey = subscription.options?.applicationServerKey;
      if (existingServerKey) {
        const existingArr = new Uint8Array(existingServerKey);
        const mismatch =
          existingArr.length !== convertedKey.length ||
          existingArr.some((b, i) => b !== convertedKey[i]);
        if (mismatch) {
          await subscription.unsubscribe();
          subscription = null;
        }
      }
    } catch {
      // keep existing subscription if comparison unavailable
    }
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: convertedKey
    });
  }

  const subJson = subscription.toJSON();
  const fcmToken = await tryGetOptionalFirebaseToken(registration);
  const deviceName = (params.customDeviceName || '').trim() || `${caps.defaultDeviceName} · ${params.userId}`;

  const data = await apiFetch<{ device?: PushDevice; error?: string }>('/api/push/register', {
    method: 'POST',
    body: JSON.stringify({
      device_name: deviceName,
      platform: caps.platform,
      channel: fcmToken ? 'FCM_WEB' : caps.isStandalone ? 'PWA_MOBILE' : 'WEB_PUSH',
      push_subscription: subJson,
      fcm_token: fcmToken
    })
  });

  if (!data?.device) {
    throw new Error(data?.error || 'Falha ao salvar dispositivo no backend.');
  }

  try {
    localStorage.setItem(`aurevon_current_push_device_${params.tenantId}`, data.device.id);
  } catch {
    // ignore storage quota errors
  }

  return { device: data.device as PushDevice, permission };
}

export async function fetchPushDevices(
  _tenantId: string,
  _userId?: string,
  _role?: string
): Promise<PushDevice[]> {
  try {
    return await apiFetch<PushDevice[]>('/api/push/devices');
  } catch {
    return [];
  }
}

export async function togglePushDevice(
  deviceId: string,
  _tenantId: string,
  isActive: boolean
): Promise<PushDevice | null> {
  try {
    const data = await apiFetch<{ device?: PushDevice }>(
      `/api/push/devices/${encodeURIComponent(deviceId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ is_active: isActive })
      }
    );
    return data.device || null;
  } catch {
    return null;
  }
}

export async function deletePushDevice(deviceId: string, _tenantId: string): Promise<boolean> {
  try {
    await apiFetch(`/api/push/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}

export async function fetchPushPreferences(
  _tenantId: string,
  _userId: string
): Promise<NotificationPreference[]> {
  try {
    return await apiFetch<NotificationPreference[]>('/api/push/preferences');
  } catch {
    return [];
  }
}

export async function savePushPreference(params: {
  tenantId: string;
  userId: string;
  notificationType: PushNotificationCategory;
  pushEnabled: boolean;
}): Promise<boolean> {
  try {
    await apiFetch('/api/push/preferences', {
      method: 'POST',
      body: JSON.stringify({
        notification_type: params.notificationType,
        push_enabled: params.pushEnabled
      })
    });
    return true;
  } catch {
    return false;
  }
}

export async function fetchPushLogs(_tenantId: string): Promise<PushNotificationLog[]> {
  try {
    return await apiFetch<PushNotificationLog[]>('/api/push/logs');
  } catch {
    return [];
  }
}

export async function sendRealPushNotification(params: {
  tenantId: string;
  title: string;
  body: string;
  notificationType: PushNotificationCategory;
  targetUrl?: string;
  dedupKey?: string;
  cooldownMinutes?: number;
  targetDeviceId?: string;
  targetRoles?: string[];
  delaySeconds?: number;
}): Promise<{
  success: boolean;
  scheduled?: boolean;
  enqueued?: number;
  logs?: PushNotificationLog[];
  message?: string;
}> {
  return apiFetch('/api/push/send', {
    method: 'POST',
    body: JSON.stringify({
      title: params.title,
      body: params.body,
      notification_type: params.notificationType,
      target_url: params.targetUrl || '/#/aurevon-ai',
      dedup_key: params.dedupKey,
      cooldown_minutes: params.cooldownMinutes || 0,
      target_device_id: params.targetDeviceId,
      target_roles: params.targetRoles,
      delay_seconds: params.delaySeconds || 0
    })
  });
}

export async function sendTestRealPush(params: {
  tenantId: string;
  userId?: string;
  deviceId?: string;
  delaySeconds?: number;
  preset?: 'TESTE' | 'OS_ATRASADA' | 'FINANCEIRO';
}) {
  return apiFetch('/api/push/test', {
    method: 'POST',
    body: JSON.stringify({
      user_id: params.userId,
      device_id: params.deviceId,
      delay_seconds: params.delaySeconds || 0,
      preset: params.preset || 'TESTE'
    })
  });
}

export async function sendDailySummaryPush(_tenantId: string) {
  return apiFetch('/api/push/daily-summary', {
    method: 'POST',
    body: JSON.stringify({})
  });
}
