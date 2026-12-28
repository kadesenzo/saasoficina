import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  orgApiFetch,
  platformApiFetch,
  scopedApiFetch,
  setOrgAuthToken,
  setPlatformAuthToken
} from '../lib/api';

export interface ActiveOrganization {
  id: string;
  slug: string;
  displayName: string;
  legalName: string;
  cnpj: string;
  status: 'DRAFT' | 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED';
  planCode: 'founders' | 'start' | 'pro' | 'business';
  isFounder: boolean;
  founderSlot?: number | null;
  enabledModules: string[];
  suspensionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveOrgSettings {
  organizationId: string;
  displayName: string;
  legalName: string;
  tradeName: string;
  cnpj: string;
  ie: string;
  im: string;
  zipCode?: string;
  street?: string;
  streetNumber?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  address: string;
  cityState: string;
  phone: string;
  whatsapp?: string;
  email: string;
  website?: string;
  businessHours?: string;
  responsibleName: string;
  documentContact?: string;
  logoUrl: string;
  coverImageUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  documentHeader: string;
  documentFooter: string;
  osPrefix: string;
  nextOsNumber: number;
  budgetPrefix?: string;
  nextBudgetNumber?: number;
  receiptPrefix?: string;
  nextReceiptNumber?: number;
  checklistPrefix?: string;
  nextChecklistNumber?: number;
  defaultVehicleTypes: string[];
  defaultServices: string[];
  updatedAt: string;
}

export interface AuthSessionUser {
  scope: 'platform' | 'organization';
  userId: string;
  username?: string;
  email?: string;
  name: string;
  role: string;
  mustResetPassword: boolean;
  organizationId?: string;
  orgSlug?: string;
}

export interface PublicOrgSummary {
  id: string;
  slug: string;
  displayName: string;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  status: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED';
  cityState: string;
}

interface AuthContextValue {
  loading: boolean;
  // Strictly isolated Workshop (Organization) session
  session: AuthSessionUser | null;
  organization: ActiveOrganization | null;
  settings: ActiveOrgSettings | null;
  // Strictly isolated AUREVON Platform Admin session
  platformSession: AuthSessionUser | null;
  platformAdminConfigured: boolean;
  passwordlessMode: boolean;
  publicOrganizations: PublicOrgSummary[];
  // Workshop actions
  enterDirect: (orgSlug?: string) => Promise<AuthSessionUser>;
  loginWorkshop: (params: { orgSlug: string; username: string; password: string }) => Promise<AuthSessionUser>;
  changePassword: (params: { currentPassword: string; newPassword: string }) => Promise<void>;
  updateLocalSettings: (next: ActiveOrgSettings) => void;
  refreshOrgSession: () => Promise<boolean>;
  logoutWorkshop: () => Promise<void>;
  // Platform actions
  enterPlatformDirect: () => Promise<AuthSessionUser>;
  loginPlatformAdmin: (params: { email: string; password: string }) => Promise<AuthSessionUser>;
  setupPlatformAdmin: (params: { email: string; name: string; password: string }) => Promise<AuthSessionUser>;
  refreshPlatformSession: () => Promise<boolean>;
  logoutPlatform: () => Promise<void>;
  // Legacy alias strictly mapped to workshop logout
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  refreshPublicStatus: () => Promise<boolean>;
  isModuleEnabled: (moduleKey: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function applyOrgBrandTheme(settings: ActiveOrgSettings | null) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const primary =
    settings?.primaryColor && /^#[0-9a-fA-F]{3,8}$/.test(settings.primaryColor)
      ? settings.primaryColor
      : '#4f46e5';
  const secondary =
    settings?.secondaryColor && /^#[0-9a-fA-F]{3,8}$/.test(settings.secondaryColor)
      ? settings.secondaryColor
      : '#0f172a';
  root.style.setProperty('--brand-primary', primary);
  root.style.setProperty('--brand-secondary', secondary);
}

export function resetPlatformBrandTheme() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--brand-primary', '#6366f1');
  root.style.setProperty('--brand-secondary', '#020617');
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);

  // Environment 2: Workshop (organization) state
  const [orgSession, setOrgSession] = useState<AuthSessionUser | null>(null);
  const [organization, setOrganization] = useState<ActiveOrganization | null>(null);
  const [settings, setSettings] = useState<ActiveOrgSettings | null>(null);

  // Environment 1: AUREVON Technology (platform) state
  const [platformSession, setPlatformSession] = useState<AuthSessionUser | null>(null);

  const [platformAdminConfigured, setPlatformAdminConfigured] = useState(false);
  const [passwordlessMode, setPasswordlessMode] = useState(false);
  const [publicOrganizations, setPublicOrganizations] = useState<PublicOrgSummary[]>([]);

  const refreshPublicStatus = useCallback(async () => {
    try {
      const data = await scopedApiFetch<{
        platformAdminConfigured: boolean;
        passwordlessMode?: boolean;
        publicOrganizations: PublicOrgSummary[];
      }>('/api/auth/status', 'public');
      setPlatformAdminConfigured(Boolean(data.platformAdminConfigured));
      setPasswordlessMode(Boolean(data.passwordlessMode));
      setPublicOrganizations(Array.isArray(data.publicOrganizations) ? data.publicOrganizations : []);
      return Boolean(data.passwordlessMode);
    } catch {
      return false;
    }
  }, []);

  const refreshOrgSession = useCallback(async () => {
    try {
      const data = await orgApiFetch<{
        scope: 'organization';
        session: AuthSessionUser;
        organization: ActiveOrganization;
        settings: ActiveOrgSettings;
      }>('/api/auth/me?scope=organization');
      if (data.scope !== 'organization' || !data.organization) {
        throw new Error('Sessão inválida para oficina.');
      }
      setOrgSession(data.session);
      setOrganization(data.organization);
      setSettings(data.settings || null);
      return true;
    } catch {
      setOrgSession(null);
      setOrganization(null);
      setSettings(null);
      return false;
    }
  }, []);

  const refreshPlatformSession = useCallback(async () => {
    try {
      const data = await platformApiFetch<{
        scope: 'platform';
        session: AuthSessionUser;
      }>('/api/auth/me?scope=platform');
      if (data.scope !== 'platform') {
        throw new Error('Sessão inválida para plataforma.');
      }
      setPlatformSession(data.session);
      return true;
    } catch {
      setPlatformSession(null);
      return false;
    }
  }, []);

  const enterDirect = useCallback(async (orgSlug?: string) => {
    const data = await scopedApiFetch<{
      token: string;
      session: AuthSessionUser;
      organization: ActiveOrganization;
      settings: ActiveOrgSettings;
    }>('/api/auth/enter-direct', 'public', {
      method: 'POST',
      body: JSON.stringify(orgSlug ? { orgSlug } : {})
    });
    setOrgAuthToken(data.token);
    setOrgSession(data.session);
    setOrganization(data.organization);
    setSettings(data.settings);
    applyOrgBrandTheme(data.settings);
    return data.session;
  }, []);

  const enterPlatformDirect = useCallback(async () => {
    const data = await scopedApiFetch<{
      token: string;
      session: AuthSessionUser;
    }>('/api/auth/enter-platform-direct', 'public', { method: 'POST' });
    setPlatformAuthToken(data.token);
    setPlatformSession(data.session);
    resetPlatformBrandTheme();
    return data.session;
  }, []);

  // Bootstrap each environment independently based on active route
  useEffect(() => {
    let active = true;
    (async () => {
      const isPasswordless = await refreshPublicStatus();
      if (!active) return;

      const hashPath = (window.location.hash || '').replace(/^#/, '');
      const onPlatformRoute =
        hashPath.startsWith('/admin') || hashPath.startsWith('/aurevon-admin');

      const [hasOrg, hasPlatform] = await Promise.all([
        refreshOrgSession(),
        refreshPlatformSession()
      ]);
      if (!active) return;

      if (isPasswordless) {
        if (onPlatformRoute && !hasPlatform) {
          try {
            await enterPlatformDirect();
          } catch {
            // fallback to platform login screen
          }
        } else if (!onPlatformRoute && !hasOrg && hashPath !== '/login') {
          try {
            await enterDirect();
          } catch {
            // fallback to workshop login screen
          }
        }
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshPublicStatus, refreshOrgSession, refreshPlatformSession, enterDirect, enterPlatformDirect]);

  const loginWorkshop = useCallback(
    async (params: { orgSlug: string; username: string; password: string }) => {
      const data = await scopedApiFetch<{
        token: string;
        session: AuthSessionUser;
        organization: ActiveOrganization;
        settings: ActiveOrgSettings;
      }>('/api/auth/login', 'public', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'workshop',
          orgSlug: params.orgSlug.trim().toLowerCase(),
          username: params.username.trim(),
          password: params.password
        })
      });
      setOrgAuthToken(data.token);
      setOrgSession(data.session);
      setOrganization(data.organization);
      setSettings(data.settings);
      applyOrgBrandTheme(data.settings);
      return data.session;
    },
    []
  );

  const loginPlatformAdmin = useCallback(async (params: { email: string; password: string }) => {
    const data = await scopedApiFetch<{
      token: string;
      session: AuthSessionUser;
    }>('/api/auth/login', 'public', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'platform',
        email: params.email.trim(),
        password: params.password
      })
    });
    setPlatformAuthToken(data.token);
    setPlatformSession(data.session);
    resetPlatformBrandTheme();
    return data.session;
  }, []);

  const setupPlatformAdmin = useCallback(
    async (params: { email: string; name: string; password: string }) => {
      const data = await scopedApiFetch<{
        token: string;
        session: AuthSessionUser;
      }>('/api/auth/setup-platform-admin', 'public', {
        method: 'POST',
        body: JSON.stringify(params)
      });
      setPlatformAuthToken(data.token);
      setPlatformSession(data.session);
      setPlatformAdminConfigured(true);
      resetPlatformBrandTheme();
      return data.session;
    },
    []
  );

  const changePassword = useCallback(
    async (params: { currentPassword: string; newPassword: string }) => {
      const data = await orgApiFetch<{ token: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(params)
      });
      if (data.token) setOrgAuthToken(data.token);
      setOrgSession((prev) => (prev ? { ...prev, mustResetPassword: false } : prev));
    },
    []
  );

  const updateLocalSettings = useCallback((next: ActiveOrgSettings) => {
    setSettings(next);
    setOrganization((prev) =>
      prev && prev.id === next.organizationId
        ? {
            ...prev,
            displayName: next.displayName,
            legalName: next.legalName,
            cnpj: next.cnpj
          }
        : prev
    );
    applyOrgBrandTheme(next);
  }, []);

  const logoutWorkshop = useCallback(async () => {
    try {
      await orgApiFetch('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ scope: 'organization' })
      });
    } catch {
      // ignore transport error
    }
    setOrgAuthToken(null);
    setOrgSession(null);
    setOrganization(null);
    setSettings(null);
    await refreshPublicStatus();
  }, [refreshPublicStatus]);

  const logoutPlatform = useCallback(async () => {
    try {
      await platformApiFetch('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ scope: 'platform' })
      });
    } catch {
      // ignore transport error
    }
    setPlatformAuthToken(null);
    setPlatformSession(null);
    await refreshPublicStatus();
  }, [refreshPublicStatus]);

  const refreshSession = useCallback(async () => {
    await Promise.all([refreshOrgSession(), refreshPlatformSession()]);
  }, [refreshOrgSession, refreshPlatformSession]);

  const isModuleEnabled = useCallback(
    (moduleKey: string) => {
      if (!organization) return false;
      if (moduleKey === 'dashboard' || moduleKey === 'admin') return true;
      return organization.enabledModules.includes(moduleKey);
    },
    [organization]
  );

  return (
    <AuthContext.Provider
      value={{
        loading,
        session: orgSession,
        organization,
        settings,
        platformSession,
        platformAdminConfigured,
        passwordlessMode,
        publicOrganizations,
        enterDirect,
        loginWorkshop,
        changePassword,
        updateLocalSettings,
        refreshOrgSession,
        logoutWorkshop,
        enterPlatformDirect,
        loginPlatformAdmin,
        setupPlatformAdmin,
        refreshPlatformSession,
        logoutPlatform,
        logout: logoutWorkshop,
        refreshSession,
        refreshPublicStatus,
        isModuleEnabled
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return ctx;
}
