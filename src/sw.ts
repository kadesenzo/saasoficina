import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { clientsClaim } from 'workbox-core';

interface SwNotificationAction {
  action: string;
  title: string;
}

interface SwNotificationOptions extends NotificationOptions {
  vibrate?: number[];
  renotify?: boolean;
  actions?: SwNotificationAction[];
}

interface SwPushEvent extends Event {
  data?: {
    text: () => string;
    json: () => any;
  } | null;
  waitUntil: (promise: Promise<any>) => void;
}

interface SwNotificationEvent extends Event {
  notification: Notification;
  action: string;
  waitUntil: (promise: Promise<any>) => void;
}

interface SwWindowClient {
  id: string;
  url: string;
  focused: boolean;
  focus: () => Promise<SwWindowClient>;
  navigate?: (url: string) => Promise<SwWindowClient | null>;
  postMessage: (message: any) => void;
}

interface SwExtendableEvent extends Event {
  waitUntil: (promise: Promise<any>) => void;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  skipWaiting: () => Promise<void>;
  registration: ServiceWorkerRegistration & {
    showNotification: (title: string, options?: SwNotificationOptions) => Promise<void>;
  };
  clients: {
    matchAll: (options?: {
      type?: 'window' | 'worker' | 'sharedworker' | 'all';
      includeUncontrolled?: boolean;
    }) => Promise<SwWindowClient[]>;
    openWindow: (url: string) => Promise<SwWindowClient | null>;
  };
  location: Location;
  addEventListener: (type: string, listener: (event: any) => void) => void;
}

const sw = self as unknown as SwGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SwGlobalScope).__WB_MANIFEST || []);

sw.addEventListener('install', () => {
  void sw.skipWaiting();
});

sw.addEventListener('activate', (event: SwExtendableEvent) => {
  event.waitUntil(
    (async () => {
      await clientsClaim();
    })()
  );
});

async function sendAck(logId: string | undefined, eventName: 'RECEIVED_BY_SW' | 'CLICKED_BY_USER') {
  if (!logId) return;
  try {
    await fetch('/api/push/ack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ logId, event: eventName })
    });
  } catch {
    // non-blocking delivery telemetry
  }
}

sw.addEventListener('push', (event: SwPushEvent) => {
  let payload: Record<string, any> = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      try {
        payload = { title: 'AUREVON AI', body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  // Normalize both Web Push JSON payloads and FCM notification payloads
  const notifObj = payload.notification || {};
  const dataObj = payload.data || {};
  const title = payload.title || notifObj.title || 'AUREVON AI · MM Car';
  const body =
    payload.body ||
    notifObj.body ||
    dataObj.body ||
    'Nova atualização operacional registrada no AUREVON AI.';
  const targetUrl = payload.url || dataObj.url || notifObj.click_action || '/#/aurevon-ai';
  const logId = payload.logId || dataObj.logId;
  const category = payload.category || dataObj.category || 'SISTEMA';
  const tag = payload.tag || dataObj.tag || `aurevon-${category}-${logId || Date.now()}`;

  const options: SwNotificationOptions = {
    body,
    icon: payload.icon || notifObj.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-badge-96x96.png',
    tag,
    renotify: true,
    requireInteraction: Boolean(payload.requireInteraction ?? (dataObj.priority === 'CRITICAL')),
    vibrate: [220, 100, 220],
    data: {
      url: targetUrl,
      logId,
      category
    },
    actions: [{ action: 'open', title: 'Abrir no AUREVON' }]
  };

  event.waitUntil(
    Promise.all([
      sw.registration.showNotification(title, options),
      sendAck(logId, 'RECEIVED_BY_SW')
    ])
  );
});

sw.addEventListener('notificationclick', (event: SwNotificationEvent) => {
  event.notification.close();
  const data = (event.notification.data || {}) as { url?: string; logId?: string };
  const rawUrl = data.url || '/#/aurevon-ai';
  const targetHref = rawUrl.startsWith('http')
    ? rawUrl
    : new URL(rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`, sw.location.origin).href;

  event.waitUntil(
    (async () => {
      await sendAck(data.logId, 'CLICKED_BY_USER');
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
      });

      for (const client of windowClients) {
        if (client.url.startsWith(sw.location.origin)) {
          await client.focus();
          client.postMessage({ type: 'AUREVON_NAVIGATE', url: rawUrl });
          if (typeof client.navigate === 'function' && client.url !== targetHref) {
            try {
              await client.navigate(targetHref);
            } catch {
              // Hash navigation already posted via postMessage
            }
          }
          return;
        }
      }

      if (sw.clients.openWindow) {
        await sw.clients.openWindow(targetHref);
      }
    })()
  );
});

sw.addEventListener('pushsubscriptionchange', (event: any) => {
  event.waitUntil(
    (async () => {
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
      });
      for (const client of windowClients) {
        client.postMessage({ type: 'AUREVON_SUBSCRIPTION_CHANGED' });
      }
    })()
  );
});
