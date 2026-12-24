import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from '../lib/api';

export interface ActiveOrganization {
  id: string;
  slug: string;
  displayName: string;
  legalName: string;
  cnpj: string;
  status: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED';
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
  address: string;
  cityState: string;
  phone: string;
  email: string;
  responsibleName: string;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  documentHeader: string;
  documentFooter: string;
  osPrefix: string;
  nextOsNumber: number;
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
  session: AuthSessionUser | null;
  organization: ActiveOrganization | null;
  settings: ActiveOrgSettings | null;
  platformAdminConfigured: boolean;
  publicOrganizations: PublicOrgSummary[];
  loginWorkshop: (params: { orgSlug: string; username: string; password: string }) => Promise<AuthSessionUser>;
  loginPlatformAdmin: (params: { email: string; password: string }) => Promise<AuthSessionUser>;
  setupPlatformAdmin: (params: { email: string; name: string; password: string }) => Promise<AuthSessionUser>;
  changePassword: (params: { currentPassword: string; newPassword: string }) => Promise<void>;
  updateLocalSettings: (next: ActiveOrgSettings) => void;
  refreshSession: () => Promise<void>;
  refreshPublicStatus: () => Promise<void>;
  logout: () => Promise<void>;
  isModuleEnabled: (moduleKey: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyBrandTheme(settings: ActiveOrgSettings | null) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const primary = settings?.primaryColor && /^#[0-9a-fA-F]{3,8}$/.test(settings.primaryColor)
    ? settings.primaryColor
    : '#4f46e5';
  const secondary = settings?.secondaryColor && /^#[0-9a-fA-F]{3,8}$/.test(settings.secondaryColor)
    ? settings.secondaryColor
    : '#0f172a';
  root.style.setProperty('--brand-primary', primary);
  root.style.setProperty('--brand-secondary', secondary);
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<AuthSessionUser | null>(null);
  const [organization, setOrganization] = useState<ActiveOrganization | null>(null);
  const [settings, setSettings] = useState<ActiveOrgSettings | null>(null);
  const [platformAdminConfigured, setPlatformAdminConfigured] = useState(false);
  const [publicOrganizations, setPublicOrganizations] = useState<PublicOrgSummary[]>([]);

  const refreshPublicStatus = useCallback(async () => {
    try {
      const data = await apiFetch<{
        platformAdminConfigured: boolean;
        publicOrganizations: PublicOrgSummary[];
      }>('/api/auth/status');
      setPlatformAdminConfigured(Boolean(data.platformAdminConfigured));
      setPublicOrganizations(Array.isArray(data.publicOrganizations) ? data.publicOrganizations : []);
    } catch {
      // ignore non-fatal public status error
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiFetch<{
        scope: 'platform' | 'organization';
        session: AuthSessionUser;
        organization?: ActiveOrganization;
        settings?: ActiveOrgSettings;
      }>('/api/auth/me');
      setSession(data.session);
      setOrganization(data.organization || null);
      setSettings(data.settings || null);
      applyBrandTheme(data.settings || null);
    } catch {
      setSession(null);
      setOrganization(null);
      setSettings(null);
      applyBrandTheme(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await refreshPublicStatus();
      if (!active) return;
      await refreshSession();
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshPublicStatus, refreshSession]);

  const loginWorkshop = useCallback(async (params: { orgSlug: string; username: string; password: string }) => {
    const data = await apiFetch<{
      token: string;
      session: AuthSessionUser;
      organization: ActiveOrganization;
      settings: ActiveOrgSettings;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'workshop',
        orgSlug: params.orgSlug.trim().toLowerCase(),
        username: params.username.trim(),
        password: params.password
      })
    });
    setAuthToken(data.token);
    setSession(data.session);
    setOrganization(data.organization);
    setSettings(data.settings);
    applyBrandTheme(data.settings);
    return data.session;
  }, []);

  const loginPlatformAdmin = useCallback(async (params: { email: string; password: string }) => {
    const data = await apiFetch<{
      token: string;
      session: AuthSessionUser;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'platform',
        email: params.email.trim(),
        password: params.password
      })
    });
    setAuthToken(data.token);
    setSession(data.session);
    setOrganization(null);
    setSettings(null);
    applyBrandTheme(null);
    return data.session;
  }, []);

  const setupPlatformAdmin = useCallback(async (params: { email: string; name: string; password: string }) => {
    const data = await apiFetch<{
      token: string;
      session: AuthSessionUser;
    }>('/api/auth/setup-platform-admin', {
      method: 'POST',
      body: JSON.stringify(params)
    });
    setAuthToken(data.token);
    setSession(data.session);
    setPlatformAdminConfigured(true);
    setOrganization(null);
    setSettings(null);
    return data.session;
  }, []);

  const changePassword = useCallback(async (params: { currentPassword: string; newPassword: string }) => {
    const data = await apiFetch<{ token: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(params)
    });
    if (data.token) setAuthToken(data.token);
    setSession((prev) => (prev ? { ...prev, mustResetPassword: false } : prev));
  }, []);

  const updateLocalSettings = useCallback((next: ActiveOrgSettings) => {
    setSettings(next);
    applyBrandTheme(next);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore logout transport error
    }
    setAuthToken(null);
    setSession(null);
    setOrganization(null);
    setSettings(null);
    applyBrandTheme(null);
    await refreshPublicStatus();
  }, [refreshPublicStatus]);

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
        session,
        organization,
        settings,
        platformAdminConfigured,
        publicOrganizations,
        loginWorkshop,
        loginPlatformAdmin,
        setupPlatformAdmin,
        changePassword,
        updateLocalSettings,
        refreshSession,
        refreshPublicStatus,
        logout,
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
