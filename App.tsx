import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { HashRouter as Router, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { Lock, ArrowLeft, Loader2 } from 'lucide-react';
import LandingPage from './views/LandingPage';
import LoginPage from './views/LoginPage';
import AurevonAdminPanel from './views/AurevonAdminPanel';
import Dashboard from './views/Dashboard';
import ServiceOrders from './views/ServiceOrders';
import NewServiceOrder from './views/NewServiceOrder';
import Inventory from './views/Inventory';
import Clients from './views/Clients';
import ClientDetails from './views/ClientDetails';
import Vehicles from './views/Vehicles';
import VehicleDetails from './views/VehicleDetails';
import Employees from './views/Employees';
import Billing from './views/Billing';
import Financial from './views/Financial';
import Calendar from './views/Calendar';
import MechanicTerminal from './views/MechanicTerminal';
import ReceptionTerminal from './views/ReceptionTerminal';
import AdminPanel from './views/AdminPanel';
import AiAssistant from './views/AiAssistant';
import { ProjectDocument } from './views/ProjectDocument';
import Budgets from './views/Budgets';
import ChecklistsView from './views/ChecklistsView';
import Suppliers from './views/Suppliers';
import Reports from './views/Reports';
import Marketing from './views/Marketing';
import Reviews from './views/Reviews';
import AfterSales from './views/AfterSales';
import WhatsAppHub from './views/WhatsAppHub';
import Gallery from './views/Gallery';
import PatioBoard from './views/PatioBoard';
import QualityControl from './views/QualityControl';
import Fiscal from './views/Fiscal';
import AurevonAI from './views/AurevonAI';
import AurevonMotors from './views/AurevonMotors';
import AurevonHub from './views/AurevonHub';
import Sidebar from './components/Sidebar';
import Header, { WorkspaceMode } from './components/Header';
import { SyncStatus, UserSession, UserRole } from './types';
import { AuthProvider, useAuth } from './src/contexts/AuthContext';
import { apiFetch } from './src/lib/api';
import { isAdminRole, isMechanicRole, isReceptionRole, isStockRole } from './src/utils/workshopHelpers';

// Org-scoped localStorage sync interceptor state
let isApplyingRemoteUpdate = false;
let currentActiveOrgId: string | null = null;
const debounceTimers: Record<string, ReturnType<typeof setTimeout>> = {};
const ACTIVE_ORG_CACHE_MARKER = 'aurevon_active_org_id';

function clearPendingDebounceTimers() {
  for (const key of Object.keys(debounceTimers)) {
    clearTimeout(debounceTimers[key]);
    delete debounceTimers[key];
  }
}

export function purgeWorkshopLocalCache() {
  clearPendingDebounceTimers();
  if (typeof window === 'undefined') return;
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    if (
      k.startsWith('kaenpro_') ||
      k.startsWith('kaen_') ||
      k.startsWith('aurevon_org_')
    ) {
      keysToRemove.push(k);
    }
  }
  keysToRemove.forEach((k) => localStorage.removeItem(k));
  sessionStorage.removeItem('kaen_session');
  sessionStorage.removeItem('kaen_admin_unlocked');
  sessionStorage.removeItem(ACTIVE_ORG_CACHE_MARKER);
}

function writeOrgCacheKey(orgId: string, collectionKey: string, serialized: string) {
  const originalSetItem: (k: string, v: string) => void =
    (window as any).__aurevon_original_setItem || localStorage.setItem.bind(localStorage);
  originalSetItem(`aurevon_org_${orgId}_${collectionKey}`, serialized);
  // Phase 1 bridge for legacy views reading kaenpro_${session.username}_${key}
  // where session.username is strictly the immutable organization.id (never 'rafael').
  originalSetItem(`kaenpro_${orgId}_${collectionKey}`, serialized);
}

function extractScopedCollectionKey(fullKey: string, orgId: string): string | null {
  const aurevonPrefix = `aurevon_org_${orgId}_`;
  if (fullKey.startsWith(aurevonPrefix)) {
    const sub = fullKey.slice(aurevonPrefix.length);
    return /^[a-zA-Z0-9_-]{1,80}$/.test(sub) ? sub : null;
  }
  const legacyPrefix = `kaenpro_${orgId}_`;
  if (fullKey.startsWith(legacyPrefix)) {
    const sub = fullKey.slice(legacyPrefix.length);
    return /^[a-zA-Z0-9_-]{1,80}$/.test(sub) ? sub : null;
  }
  return null;
}

function triggerDebouncedOrgSync(fullKey: string, value: string, orgId: string) {
  if (isApplyingRemoteUpdate || !orgId) return;
  const cleanKey = extractScopedCollectionKey(fullKey, orgId);
  if (!cleanKey) return;

  const timerKey = `${orgId}:${cleanKey}`;
  if (debounceTimers[timerKey]) {
    clearTimeout(debounceTimers[timerKey]);
  }

  debounceTimers[timerKey] = setTimeout(async () => {
    delete debounceTimers[timerKey];
    if (currentActiveOrgId !== orgId) return;
    try {
      const parsed = JSON.parse(value);
      await apiFetch(`/api/org/data/${encodeURIComponent(cleanKey)}`, {
        method: 'POST',
        body: JSON.stringify(parsed)
      });
    } catch {
      // Ignore parse error or transient network issue; explicit sync retries on action.
    }
  }, 350);
}

interface ModuleGuardProps {
  moduleKey: string;
  children: React.ReactNode;
}

const ModuleGuard: React.FC<ModuleGuardProps> = ({ moduleKey, children }) => {
  const { isModuleEnabled, organization } = useAuth();
  if (isModuleEnabled(moduleKey)) {
    return <>{children}</>;
  }
  return (
    <div className="w-full max-w-xl mx-auto mt-16 p-8 rounded-3xl bg-zinc-950 border border-white/10 text-center space-y-5 shadow-2xl">
      <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
        <Lock size={26} />
      </div>
      <div className="space-y-2">
        <h2 className="text-xl font-black text-white tracking-tight">
          Módulo não incluído no plano atual
        </h2>
        <p className="text-sm text-zinc-400 leading-relaxed">
          O recurso solicitado não está habilitado para{' '}
          <span className="text-white font-semibold">
            {organization?.displayName || 'esta oficina'}
          </span>{' '}
          no plano contratado. Solicite a ativação à equipe AUREVON Technology.
        </p>
      </div>
      <Link
        to="/dashboard"
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold uppercase tracking-wider transition-colors"
      >
        <ArrowLeft size={14} />
        Voltar ao painel
      </Link>
    </div>
  );
};

interface PrivateLayoutProps {
  children: React.ReactNode;
  session: UserSession | null;
  syncStatus: SyncStatus;
  workspaceMode: WorkspaceMode;
  onLogout: (forgetDevice?: boolean) => void;
  onWorkspaceModeChange: (mode: WorkspaceMode) => void;
  syncData: (key: string, data: any) => Promise<void>;
  moduleKey?: string;
}

const PrivateLayout: React.FC<PrivateLayoutProps> = ({
  children,
  session,
  syncStatus,
  workspaceMode,
  onLogout,
  onWorkspaceModeChange,
  syncData,
  moduleKey
}) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const location = useLocation();
  const prevPathnameRef = useRef(location.pathname);

  useEffect(() => {
    if (prevPathnameRef.current !== location.pathname) {
      prevPathnameRef.current = location.pathname;
      if (workspaceMode !== 'PRINCIPAL') {
        onWorkspaceModeChange('PRINCIPAL');
      }
    }
  }, [location.pathname, workspaceMode, onWorkspaceModeChange]);

  if (!session) return <Navigate to="/login" replace />;

  const renderActiveContent = () => {
    switch (workspaceMode) {
      case 'MECANICO':
        return <MechanicTerminal session={session} syncData={syncData} />;
      case 'RECEPCAO':
        return <ReceptionTerminal session={session} syncData={syncData} />;
      case 'ESTOQUE':
        return <Inventory session={session} syncData={syncData} />;
      case 'ADMIN':
        return <AdminPanel session={session} syncData={syncData} />;
      case 'PRINCIPAL':
      default: {
        const content = React.isValidElement(children)
          ? React.cloneElement(children as React.ReactElement<any>, { session, syncData })
          : children;
        return moduleKey ? <ModuleGuard moduleKey={moduleKey}>{content}</ModuleGuard> : content;
      }
    }
  };

  return (
    <div className="flex h-screen bg-black overflow-hidden relative">
      <Sidebar
        role={session.role}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onNavigate={() => onWorkspaceModeChange('PRINCIPAL')}
      />

      <div className="flex-1 flex flex-col min-w-0 relative">
        <Header
          role={session.role}
          username={session.realUsername}
          syncStatus={syncStatus}
          onLogout={onLogout}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          workspaceMode={workspaceMode}
          onWorkspaceModeChange={onWorkspaceModeChange}
          tenant={session.username}
        />

        <main className="flex-1 overflow-y-auto overflow-x-visible bg-[#050505] scroll-smooth overscroll-contain no-scrollbar flex flex-col items-center">
          <div className="w-full max-w-[1200px] min-h-full flex flex-col items-center overflow-x-visible p-1 md:p-3">
            {renderActiveContent()}
          </div>
        </main>
      </div>
    </div>
  );
};

const AppShell: React.FC = () => {
  const {
    loading,
    session: authSession,
    organization,
    updateLocalSettings,
    logout
  } = useAuth();

  const [syncStatus, setSyncStatus] = useState<SyncStatus>(SyncStatus.SYNCED);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('PRINCIPAL');

  // Authenticated workshop session (never allowed when mustResetPassword is true or scope !== 'organization')
  const isWorkshopAuthenticated =
    Boolean(authSession) &&
    authSession?.scope === 'organization' &&
    !authSession.mustResetPassword &&
    Boolean(organization?.id);

  const activeOrgId = isWorkshopAuthenticated ? organization!.id : null;

  const session: UserSession | null = useMemo(() => {
    if (!isWorkshopAuthenticated || !authSession || !organization) return null;
    return {
      username: organization.id,
      activeUser: authSession.username || authSession.name,
      realUsername: authSession.name,
      role: authSession.role as UserRole,
      lastSync: new Date().toISOString()
    };
  }, [isWorkshopAuthenticated, authSession, organization]);

  // Install org-scoped localStorage.setItem interceptor once
  useEffect(() => {
    if (typeof window !== 'undefined' && !(window as any).__aurevon_storage_interceptor_installed) {
      (window as any).__aurevon_storage_interceptor_installed = true;
      const originalSetItem = localStorage.setItem.bind(localStorage);
      (window as any).__aurevon_original_setItem = originalSetItem;

      localStorage.setItem = function (key: string, value: string) {
        originalSetItem(key, value);
        if (!isApplyingRemoteUpdate && currentActiveOrgId) {
          triggerDebouncedOrgSync(key, value, currentActiveOrgId);
        }
      };
    }
  }, []);

  // Keep activeOrgId synchronized and isolate local cache across organization switches
  useEffect(() => {
    const previousMarker = sessionStorage.getItem(ACTIVE_ORG_CACHE_MARKER);
    if (activeOrgId) {
      if (previousMarker && previousMarker !== activeOrgId) {
        purgeWorkshopLocalCache();
      } else if (!previousMarker) {
        // Ensure no leftover un-scoped or legacy kaenpro_rafael_* cache leaks into a fresh login
        purgeWorkshopLocalCache();
      }
      currentActiveOrgId = activeOrgId;
      sessionStorage.setItem(ACTIVE_ORG_CACHE_MARKER, activeOrgId);
    } else {
      currentActiveOrgId = null;
    }
  }, [activeOrgId]);

  // Update starting workspace mode when role changes
  useEffect(() => {
    if (session) {
      if (isMechanicRole(session.role)) {
        setWorkspaceMode('MECANICO');
      } else if (isReceptionRole(session.role)) {
        setWorkspaceMode('RECEPCAO');
      } else if (isStockRole(session.role)) {
        setWorkspaceMode('ESTOQUE');
      } else {
        setWorkspaceMode('PRINCIPAL');
      }
    } else {
      setWorkspaceMode('PRINCIPAL');
    }
  }, [session?.username, session?.role]);

  const handleLogout = useCallback(
    async (_forgetDevice?: boolean) => {
      currentActiveOrgId = null;
      purgeWorkshopLocalCache();
      setWorkspaceMode('PRINCIPAL');
      await logout();
    },
    [logout]
  );

  // Real-time org-scoped synchronization stream, polling & backup handler
  useEffect(() => {
    if (!activeOrgId || !session) return;

    let cancelled = false;
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const applyServerData = (data: Record<string, unknown>, onlyDiff: boolean) => {
      let anyChanged = false;
      isApplyingRemoteUpdate = true;
      try {
        for (const [key, value] of Object.entries(data)) {
          if (typeof value === 'undefined') continue;
          const serialized = JSON.stringify(value);
          const primaryKey = `aurevon_org_${activeOrgId}_${key}`;
          if (!onlyDiff || localStorage.getItem(primaryKey) !== serialized) {
            writeOrgCacheKey(activeOrgId, key, serialized);
            anyChanged = true;
          }
        }
      } finally {
        isApplyingRemoteUpdate = false;
      }
      if (anyChanged || !onlyDiff) {
        window.dispatchEvent(new CustomEvent('kaen_storage_updated'));
      }
    };

    // 1. Initial load from authenticated /api/org/data
    const fetchInitialData = async () => {
      setSyncStatus(SyncStatus.SYNCING);
      try {
        const data = await apiFetch<Record<string, unknown>>('/api/org/data');
        if (!cancelled && data && typeof data === 'object') {
          applyServerData(data, false);
        }
      } catch (err) {
        console.warn('Falha ao carregar dados iniciais da oficina:', err);
      } finally {
        if (!cancelled) setSyncStatus(SyncStatus.SYNCED);
      }
    };
    fetchInitialData();

    // 2. Org-scoped SSE stream authenticated via HttpOnly session cookie
    const detectDevice = () => {
      const ua = navigator.userAgent;
      if (/tablet|ipad|playbook|silk/i.test(ua)) return 'Tablet';
      if (/mobile|iphone|ipod|android/i.test(ua)) return 'Celular';
      return 'Desktop PC';
    };

    const connectStream = () => {
      if (cancelled) return;
      const device = detectDevice();
      eventSource = new EventSource(
        `/api/org/sync-stream?device=${encodeURIComponent(device)}`,
        { withCredentials: true }
      );

      eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (!data) return;

          if (data.type === 'presence') {
            window.dispatchEvent(
              new CustomEvent('kaen_presence_updated', { detail: data.sessions })
            );
            return;
          }

          if (data.type === 'force_disconnect') {
            handleLogout();
            return;
          }

          if (data.type === 'connected') {
            return;
          }

          const { key, value } = data;
          if (!key) return;

          if (key === '__org_settings__' && value && typeof value === 'object') {
            updateLocalSettings(value);
            return;
          }

          const serialized = JSON.stringify(value);
          isApplyingRemoteUpdate = true;
          try {
            writeOrgCacheKey(activeOrgId, key, serialized);
          } finally {
            isApplyingRemoteUpdate = false;
          }
          window.dispatchEvent(
            new CustomEvent('kaen_storage_updated', { detail: { key, value } })
          );
        } catch (err) {
          console.error('Erro ao processar evento em tempo real:', err);
        }
      };

      eventSource.onerror = () => {
        eventSource?.close();
        if (!cancelled) {
          reconnectTimer = setTimeout(connectStream, 5000);
        }
      };
    };

    connectStream();

    // 3. Background polling & focus refresh
    const runSyncFetch = async () => {
      if (cancelled) return;
      try {
        const data = await apiFetch<Record<string, unknown>>(
          `/api/org/data?_t=${Date.now()}`
        );
        if (!cancelled && data && typeof data === 'object') {
          applyServerData(data, true);
        }
      } catch {
        // transient network failure
      }

      try {
        const list = await apiFetch<any[]>('/api/org/presence');
        if (!cancelled && Array.isArray(list)) {
          window.dispatchEvent(new CustomEvent('kaen_presence_updated', { detail: list }));
        }
      } catch {
        // transient network failure
      }
    };

    const pollInterval = setInterval(runSyncFetch, 4000);
    const handleSyncTrigger = () => {
      if (document.visibilityState === 'visible') {
        runSyncFetch();
      }
    };
    window.addEventListener('focus', handleSyncTrigger);
    document.addEventListener('visibilitychange', handleSyncTrigger);

    // 4. Org-scoped manual backup trigger (pushes only current organization's collections)
    const handleForceBackup = async () => {
      setSyncStatus(SyncStatus.SYNCING);
      try {
        const toPush: Record<string, unknown> = {};
        const prefix = `aurevon_org_${activeOrgId}_`;
        const legacyPrefix = `kaenpro_${activeOrgId}_`;

        for (let i = 0; i < localStorage.length; i++) {
          const fullKey = localStorage.key(i);
          if (!fullKey) continue;
          let cleanKey: string | null = null;
          if (fullKey.startsWith(prefix)) {
            cleanKey = fullKey.slice(prefix.length);
          } else if (fullKey.startsWith(legacyPrefix)) {
            cleanKey = fullKey.slice(legacyPrefix.length);
          }
          if (!cleanKey || !/^[a-zA-Z0-9_-]{1,80}$/.test(cleanKey)) continue;
          if (Object.prototype.hasOwnProperty.call(toPush, cleanKey)) continue;
          try {
            const raw = localStorage.getItem(fullKey);
            if (raw !== null) toPush[cleanKey] = JSON.parse(raw);
          } catch {
            // ignore non-JSON entry
          }
        }

        for (const [cleanKey, val] of Object.entries(toPush)) {
          if (val !== null && typeof val !== 'undefined') {
            await apiFetch(`/api/org/data/${encodeURIComponent(cleanKey)}`, {
              method: 'POST',
              body: JSON.stringify(val)
            });
          }
        }
      } catch (err) {
        console.error('Erro ao sincronizar backup da oficina:', err);
      } finally {
        if (!cancelled) setSyncStatus(SyncStatus.SYNCED);
      }
    };
    window.addEventListener('kaen_force_cloud_backup', handleForceBackup);

    return () => {
      cancelled = true;
      eventSource?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(pollInterval);
      window.removeEventListener('focus', handleSyncTrigger);
      document.removeEventListener('visibilitychange', handleSyncTrigger);
      window.removeEventListener('kaen_force_cloud_backup', handleForceBackup);
    };
  }, [activeOrgId, handleLogout, updateLocalSettings]);

  const syncData = useCallback(
    async (key: string, data: any) => {
      if (!activeOrgId) return;
      const serialized = JSON.stringify(data);
      isApplyingRemoteUpdate = true;
      try {
        writeOrgCacheKey(activeOrgId, key, serialized);
      } finally {
        isApplyingRemoteUpdate = false;
      }

      setSyncStatus(SyncStatus.SYNCING);
      try {
        await apiFetch(`/api/org/data/${encodeURIComponent(key)}`, {
          method: 'POST',
          body: JSON.stringify(data)
        });
        window.dispatchEvent(
          new CustomEvent('kaen_storage_updated', { detail: { key, value: data } })
        );
      } catch (err) {
        console.error('Falha ao sincronizar dados com o servidor:', err);
      } finally {
        setSyncStatus(SyncStatus.SYNCED);
      }
    },
    [activeOrgId]
  );

  const handleWorkspaceModeChange = (mode: WorkspaceMode) => {
    if (!session) return;
    if (mode === 'ADMIN' && !isAdminRole(session.role)) return;
    if (mode === 'RECEPCAO' && isMechanicRole(session.role)) return;
    if (mode === 'MECANICO' && isReceptionRole(session.role)) return;
    setWorkspaceMode(mode);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex flex-col items-center justify-center gap-3 text-zinc-400">
        <Loader2 size={28} className="animate-spin text-indigo-500" />
        <p className="text-xs font-bold uppercase tracking-[0.25em]">
          Carregando AUREVON Auto...
        </p>
      </div>
    );
  }

  const layoutProps = {
    session,
    syncStatus,
    workspaceMode,
    onLogout: handleLogout,
    onWorkspaceModeChange: handleWorkspaceModeChange,
    syncData
  };

  return (
    <Router>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/aurevon-admin" element={<AurevonAdminPanel />} />
        <Route
          path="/login"
          element={
            isWorkshopAuthenticated ? (
              <Navigate to="/dashboard" replace />
            ) : (
              <LoginPage />
            )
          }
        />

        <Route
          path="/dashboard"
          element={
            <PrivateLayout {...layoutProps} moduleKey="dashboard">
              <Dashboard />
            </PrivateLayout>
          }
        />
        <Route
          path="/patio"
          element={
            <PrivateLayout {...layoutProps} moduleKey="patio">
              <PatioBoard />
            </PrivateLayout>
          }
        />
        <Route
          path="/quality"
          element={
            <PrivateLayout {...layoutProps} moduleKey="quality">
              <QualityControl />
            </PrivateLayout>
          }
        />
        <Route
          path="/calendar"
          element={
            <PrivateLayout {...layoutProps} moduleKey="calendar">
              <Calendar />
            </PrivateLayout>
          }
        />
        <Route
          path="/orders"
          element={
            <PrivateLayout {...layoutProps} moduleKey="orders">
              <ServiceOrders role={session?.role} />
            </PrivateLayout>
          }
        />
        <Route
          path="/orders/new"
          element={
            <PrivateLayout {...layoutProps} moduleKey="orders">
              <NewServiceOrder />
            </PrivateLayout>
          }
        />
        <Route
          path="/new-order"
          element={
            <PrivateLayout {...layoutProps} moduleKey="orders">
              <NewServiceOrder />
            </PrivateLayout>
          }
        />
        <Route
          path="/billing"
          element={
            <PrivateLayout {...layoutProps} moduleKey="financial">
              <Billing />
            </PrivateLayout>
          }
        />
        <Route
          path="/fiscal"
          element={
            <PrivateLayout {...layoutProps} moduleKey="fiscal">
              <Fiscal />
            </PrivateLayout>
          }
        />
        <Route
          path="/financial"
          element={
            <PrivateLayout {...layoutProps} moduleKey="financial">
              <Financial />
            </PrivateLayout>
          }
        />
        <Route
          path="/inventory"
          element={
            <PrivateLayout {...layoutProps} moduleKey="inventory">
              <Inventory />
            </PrivateLayout>
          }
        />
        <Route
          path="/clients"
          element={
            <PrivateLayout {...layoutProps} moduleKey="clients">
              <Clients role={session?.role || 'Dono'} />
            </PrivateLayout>
          }
        />
        <Route
          path="/clients/:id"
          element={
            <PrivateLayout {...layoutProps} moduleKey="clients">
              <ClientDetails role={session?.role || 'Dono'} />
            </PrivateLayout>
          }
        />
        <Route
          path="/vehicles"
          element={
            <PrivateLayout {...layoutProps} moduleKey="vehicles">
              <Vehicles />
            </PrivateLayout>
          }
        />
        <Route
          path="/vehicles/:id"
          element={
            <PrivateLayout {...layoutProps} moduleKey="vehicles">
              <VehicleDetails />
            </PrivateLayout>
          }
        />
        <Route
          path="/employees"
          element={
            <PrivateLayout {...layoutProps} moduleKey="employees">
              <Employees />
            </PrivateLayout>
          }
        />
        <Route
          path="/ai-marketing"
          element={
            <PrivateLayout {...layoutProps} moduleKey="ai_assistant">
              <AiAssistant />
            </PrivateLayout>
          }
        />
        <Route
          path="/aurevon-ai"
          element={
            <PrivateLayout {...layoutProps} moduleKey="aurevon_ai">
              <AurevonAI />
            </PrivateLayout>
          }
        />
        <Route
          path="/motors"
          element={
            <PrivateLayout {...layoutProps} moduleKey="aurevon_motors">
              <AurevonMotors />
            </PrivateLayout>
          }
        />
        <Route
          path="/aurevon-hub"
          element={
            <PrivateLayout {...layoutProps} moduleKey="aurevon_hub">
              <AurevonHub />
            </PrivateLayout>
          }
        />
        <Route
          path="/project-dossier"
          element={
            <PrivateLayout {...layoutProps} moduleKey="dashboard">
              <ProjectDocument session={session} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/terminal"
          element={
            <PrivateLayout {...layoutProps} moduleKey="orders">
              <MechanicTerminal session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/budgets"
          element={
            <PrivateLayout {...layoutProps} moduleKey="budgets">
              <Budgets session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/checklists"
          element={
            <PrivateLayout {...layoutProps} moduleKey="checklists">
              <ChecklistsView session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/suppliers"
          element={
            <PrivateLayout {...layoutProps} moduleKey="suppliers">
              <Suppliers session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/reports"
          element={
            <PrivateLayout {...layoutProps} moduleKey="reports">
              <Reports session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/marketing"
          element={
            <PrivateLayout {...layoutProps} moduleKey="marketing">
              <Marketing session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/reviews"
          element={
            <PrivateLayout {...layoutProps} moduleKey="reviews">
              <Reviews session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/after-sales"
          element={
            <PrivateLayout {...layoutProps} moduleKey="after_sales">
              <AfterSales session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/whatsapp"
          element={
            <PrivateLayout {...layoutProps} moduleKey="whatsapp">
              <WhatsAppHub session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/gallery"
          element={
            <PrivateLayout {...layoutProps} moduleKey="photos">
              <Gallery session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/settings"
          element={
            <PrivateLayout {...layoutProps} moduleKey="admin">
              <AdminPanel session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route
          path="/users"
          element={
            <PrivateLayout {...layoutProps} moduleKey="admin">
              <AdminPanel session={session!} syncData={syncData} />
            </PrivateLayout>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
};

const App: React.FC = () => {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
};

export default App;
