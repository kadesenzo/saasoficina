import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import * as webpushNs from "web-push";
import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import {
  clearSessionCookie,
  createAuthMiddlewares,
  hashPassword,
  issueSessionToken,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest
} from "./src/server/auth";
import {
  allocateNextDocumentNumber,
  authenticateOrgUser,
  authenticatePlatformAdmin,
  createBillingPayment,
  createOrganization,
  createOrgUser,
  deleteOrgUser,
  ensureDefaultOpenAccessOrg,
  ensureDefaultPlatformAdmin,
  ensureSaasDbReady,
  findPublicOrgBrandingBySlug,
  flushCriticalDatabaseWrite,
  flushPendingDatabaseWrites,
  getActiveOrganizationIds,
  getAllOrgData,
  getCommercialConfig,
  getDatabaseStatus,
  getOrgBillingSummary,
  getOrgCollection,
  getOrganizationById,
  getOrganizationSettings,
  getOrgUserById,
  getPlatformAdminAccountInfo,
  getPlatformOverview,
  getPublicOrgAppointmentsBucket,
  grantSupportAccess,
  hasPlatformAdminAccountInDb,
  hasPlatformAdminSetup,
  hydrateSaasDbFromSupabase,
  testAndSyncSupabase,
  upsertPlatformAdminAccount,
  importLegacyKaenBackup,
  isOrgExists,
  isOrgSuspended,
  isCaktoWebhookSecretConfigured,
  isTokenRevoked,
  listAuditLogs,
  listOrgPayments,
  listOrgUsers,
  listPlans,
  listPublicOrganizationsSummary,
  loadSaasDb,
  persistSaasDb,
  processCaktoWebhookEvent,
  recordAuditLog,
  resetOwnerPassword,
  revokeTokenJti,
  runIsolationSelfTest,
  sanitizeCollectionKey,
  sanitizeUser,
  setOrgCollection,
  setupFirstPlatformAdmin,
  updateBillingPaymentStatus,
  updateCommercialConfig,
  updateImplementationFee,
  updateOnboarding,
  updateOrganization,
  updateOrganizationSettings,
  updateOrgUser,
  updatePlan,
  updateSubscription
} from "./src/server/saasStore";
import type {
  BillingPaymentStatus,
  ImplementationFeeStatus,
  ModuleKey,
  OnboardingStatus,
  OrgRole,
  OrgStatus,
  PaymentKind,
  PlanCode,
  SubscriptionStatus
} from "./src/server/types";

const webpush: typeof webpushNs = ((webpushNs as any).default || webpushNs) as typeof webpushNs;

const app = express();
const PORT = 3000;
const authMw = createAuthMiddlewares({
  isTokenRevoked,
  isOrgSuspended,
  isOrgExists
});

let cachedAiClient: GoogleGenAI | null = null;
let cachedAiKey = "";

function resolveGeminiApiKey(): string {
  const raw = String(
    process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      process.env.API_KEY ||
      process.env.VITE_GEMINI_API_KEY ||
      ""
  ).trim();
  return raw.replace(/^["']|["']$/g, "").trim();
}

function getGeminiClient(): GoogleGenAI {
  const key = resolveGeminiApiKey();
  if (!key) {
    throw new Error("GEMINI_API_KEY is not configured. Please set it in Settings.");
  }
  if (!cachedAiClient || cachedAiKey !== key) {
    cachedAiKey = key;
    cachedAiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedAiClient;
}

function isFatalApiKeyError(err: any): boolean {
  const msg = String(err?.message || err || "");
  return (
    msg.includes("GEMINI_API_KEY is not configured") ||
    msg.includes("API_KEY_INVALID") ||
    msg.includes("API key not valid")
  );
}

function isModelUnavailableError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || "").toLowerCase();
  return (
    status === 404 ||
    msg.includes("404") ||
    msg.includes("not_found") ||
    msg.includes("is not found") ||
    msg.includes("not supported for generatecontent") ||
    msg.includes("unknown model") ||
    (status === 400 && msg.includes("model"))
  );
}

function isTransientGeminiError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || "");
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("Timeout (") ||
    msg.includes("ECONNRESET") ||
    msg.includes("ETIMEDOUT")
  );
}

function formatGeminiError(err: any): string {
  const raw = String(err?.message || err || "Erro desconhecido ao consultar IA.");
  const onVercel = Boolean(process.env.VERCEL);
  if (raw.includes("GEMINI_API_KEY is not configured")) {
    return onVercel
      ? "Chave GEMINI_API_KEY não configurada na Vercel. Acesse Vercel > Settings > Environment Variables, adicione GEMINI_API_KEY e faça um Redeploy."
      : "Chave GEMINI_API_KEY não configurada no ambiente do servidor (Settings > Secrets).";
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("API key not valid")) {
    return onVercel
      ? "Chave GEMINI_API_KEY inválida na Vercel. Verifique o valor em Vercel > Settings > Environment Variables e faça Redeploy."
      : "Chave de API inválida ou sem permissão. Verifique em Settings > Secrets.";
  }
  if (raw.includes("PERMISSION_DENIED")) {
    return "Permissão negada pela API Gemini. Verifique se a chave possui acesso à API Generative Language.";
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE") || raw.includes("high demand") || raw.includes("Timeout (")) {
    return "Os servidores de IA estão com pico temporário de demanda (503). Tente enviar sua pergunta novamente em alguns segundos.";
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return "Limite temporário de requisições atingido (429). Aguarde alguns segundos e tente novamente.";
  }
  return raw;
}

const transientModelCooldownUntil = new Map<string, number>();
const unavailableModelUntil = new Map<string, number>();

function buildGeminiModelPlan(preferredModel?: string): string[] {
  const isVercel = Boolean(process.env.VERCEL);
  const envOverride = String(process.env.GEMINI_MODEL || "").trim();
  const baseLadder = isVercel
    ? ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-3-flash-preview", "gemini-4-hydrogen", "gemini-3.1-flash-lite"]
    : ["gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite"];

  const ordered: string[] = [];
  const pushUnique = (m?: string) => {
    const clean = String(m || "").trim();
    if (clean && !ordered.includes(clean)) ordered.push(clean);
  };

  if (envOverride) pushUnique(envOverride);
  if (preferredModel && !(isVercel && preferredModel === "gemini-4-hydrogen")) {
    pushUnique(preferredModel);
  }
  for (const m of baseLadder) pushUnique(m);

  const now = Date.now();
  const available = ordered.filter((m) => (unavailableModelUntil.get(m) || 0) <= now);
  const pool = available.length > 0 ? available : ordered;

  const ready = pool.filter((m) => (transientModelCooldownUntil.get(m) || 0) <= now);
  const cooling = pool.filter((m) => (transientModelCooldownUntil.get(m) || 0) > now);
  return [...ready, ...cooling];
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout (${ms}ms) aguardando ${label} (503)`));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function generateWithGeminiResilient(params: {
  contents: any;
  config?: any;
  preferredModel?: string;
}): Promise<{ response: any; modelUsed: string }> {
  const client = getGeminiClient();
  const isVercel = Boolean(process.env.VERCEL);
  const modelPlan = buildGeminiModelPlan(params.preferredModel);
  let lastError: any = null;

  for (let i = 0; i < modelPlan.length; i++) {
    const model = modelPlan[i];
    const timeoutMs = isVercel ? (i === 0 ? 7500 : 6000) : 18000;
    try {
      const response = await withTimeout(
        client.models.generateContent({
          model,
          contents: params.contents,
          config: params.config
        }),
        timeoutMs,
        model
      );
      return { response, modelUsed: model };
    } catch (err: any) {
      lastError = err;
      console.warn(`[Gemini Attempt ${i + 1}/${modelPlan.length} | ${model}] failed:`, err?.message || err);

      if (isFatalApiKeyError(err)) {
        break;
      }

      if (isModelUnavailableError(err)) {
        unavailableModelUntil.set(model, Date.now() + 600000);
      } else if (isTransientGeminiError(err)) {
        transientModelCooldownUntil.set(model, Date.now() + 180000);
      } else if (i === modelPlan.length - 1) {
        break;
      }

      if (i === modelPlan.length - 1) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, isVercel ? 200 : 400));
    }
  }
  throw lastError;
}

// Push metadata store (strictly separate from legacy kaen_db.json and NEVER stores VAPID private keys)
const PUSH_DB_PATH = process.env.VERCEL
  ? "/tmp/aurevon_push_state.json"
  : path.join(process.cwd(), "aurevon_push_state.json");

app.use(express.json({ limit: "25mb" }));

// Immediate health check route for container supervisor and proxy
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", uptime: process.uptime(), timestamp: new Date().toISOString() });
});

// Ensure Supabase state is hydrated on every cold start / stale serverless container
// before any authenticated or public API route reads or writes data.
app.use("/api", async (_req, _res, next) => {
  try {
    await ensureSaasDbReady();
  } catch (err: any) {
    console.warn("[AUREVON API] Aviso na hidratação automática do banco:", err?.message || err);
  }
  next();
});

let pushDbCache: Record<string, any> | null = null;

function readPushDb(): Record<string, any> {
  if (pushDbCache === null) {
    try {
      if (fs.existsSync(PUSH_DB_PATH)) {
        pushDbCache = JSON.parse(fs.readFileSync(PUSH_DB_PATH, "utf-8"));
      } else {
        pushDbCache = {};
      }
    } catch {
      pushDbCache = {};
    }
  }
  return pushDbCache || {};
}

function writePushDb(data: Record<string, any>) {
  pushDbCache = data;
  try {
    const tmp = `${PUSH_DB_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
    fs.renameSync(tmp, PUSH_DB_PATH);
  } catch (e) {
    console.error("Error writing push state store:", e);
  }
}

// Organization-scoped presence registry (NEVER cross-tenant!)
interface ActiveSession {
  id: string;
  organizationId: string;
  userId: string;
  activeUser: string;
  realUsername: string;
  role: string;
  device: string;
  ip: string;
  timestamp: string;
  res: express.Response;
}

const activeSessions: Record<string, ActiveSession[]> = {};
const clients: Record<string, express.Response[]> = {};

function broadcastToOrg(organizationId: string, payload: any) {
  const orgClients = clients[organizationId] || [];
  const activeClients: express.Response[] = [];
  for (const res of orgClients) {
    try {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
      activeClients.push(res);
    } catch {
      // client disconnected
    }
  }
  clients[organizationId] = activeClients;
}

function broadcastPresenceForOrg(organizationId: string) {
  const list = activeSessions[organizationId] || [];
  const payload = list.map((s) => ({
    id: s.id,
    activeUser: s.activeUser,
    realUsername: s.realUsername,
    role: s.role,
    device: s.device,
    ip: s.ip,
    timestamp: s.timestamp
  }));

  for (const session of list) {
    try {
      session.res.write(`data: ${JSON.stringify({ type: "presence", sessions: payload })}\n\n`);
    } catch {
      // ignore
    }
  }
}

// ============================================================
// AUTHENTICATION ROUTES (/api/auth/*)
// ============================================================
// Password login is ALWAYS required by default for production security.
const PASSWORDLESS_MODE =
  process.env.ALLOW_PASSWORDLESS_MODE === "true" &&
  process.env.DISABLE_PASSWORDLESS_MODE !== "true";

app.get("/api/auth/status", async (req, res) => {
  try {
    await ensureSaasDbReady();
  } catch (err: any) {
    console.warn("[AUREVON Auth] Aviso ao sincronizar banco em /api/auth/status:", err?.message || err);
  }
  const slugParam = typeof req.query.slug === "string" ? req.query.slug.trim() : "";
  const orgBranding = slugParam ? findPublicOrgBrandingBySlug(slugParam) : null;
  res.json({
    platformAdminConfigured: hasPlatformAdminSetup(),
    platformAdminInDb: hasPlatformAdminAccountInDb(),
    passwordlessMode: PASSWORDLESS_MODE,
    publicOrganizations: listPublicOrganizationsSummary(),
    organization: orgBranding
  });
});

app.post("/api/auth/enter-direct", (req, res) => {
  if (!PASSWORDLESS_MODE) {
    return res.status(403).json({
      error: "O acesso direto sem senha está desativado. Utilize usuário e senha."
    });
  }
  try {
    const requestedSlug = typeof req.body?.orgSlug === "string" ? req.body.orgSlug.trim() : undefined;
    const { organization, settings, user } = ensureDefaultOpenAccessOrg(requestedSlug);
    const { token, payload } = issueSessionToken({
      scope: "organization",
      userId: user.id,
      username: user.username,
      displayName: user.name,
      role: user.role,
      organizationId: organization.id,
      orgSlug: organization.slug,
      mustResetPassword: false
    });
    setSessionCookie(req, res, token, "organization");

    recordAuditLog({
      scope: "organization",
      organizationId: organization.id,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: "DIRECT_ACCESS_SESSION",
      target: user.username,
      details: "Sessão de oficina iniciada em modo temporário sem senha."
    });

    return res.json({
      success: true,
      passwordlessMode: true,
      token,
      session: {
        scope: payload.scope,
        userId: user.id,
        username: user.username,
        name: user.name,
        email: user.email,
        role: user.role,
        mustResetPassword: false,
        organizationId: organization.id,
        orgSlug: organization.slug
      },
      organization,
      settings
    });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || "Erro ao iniciar acesso direto da oficina." });
  }
});

app.post("/api/auth/enter-platform-direct", (req, res) => {
  if (!PASSWORDLESS_MODE) {
    return res.status(403).json({
      error: "O acesso direto administrativo sem senha está desativado."
    });
  }
  try {
    const admin = ensureDefaultPlatformAdmin();
    const { token, payload } = issueSessionToken({
      scope: "platform",
      userId: admin.id,
      username: admin.email,
      displayName: admin.name,
      role: "PLATFORM_ADMIN",
      organizationId: null,
      orgSlug: null,
      mustResetPassword: false
    });
    setSessionCookie(req, res, token, "platform");

    recordAuditLog({
      scope: "platform",
      organizationId: null,
      actorId: admin.id,
      actorName: admin.email,
      actorRole: "PLATFORM_ADMIN",
      action: "PLATFORM_DIRECT_SESSION",
      target: admin.email,
      details: "Sessão administrativa AUREVON iniciada em modo temporário sem senha."
    });

    return res.json({
      success: true,
      passwordlessMode: true,
      token,
      session: {
        scope: payload.scope,
        userId: admin.id,
        email: admin.email,
        name: admin.name,
        role: payload.role,
        mustResetPassword: false
      }
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Erro ao iniciar sessão administrativa." });
  }
});

app.post("/api/auth/setup-platform-admin", async (req, res) => {
  try {
    await ensureSaasDbReady({ forceRefresh: true });
    const { email, name, password } = req.body || {};
    const admin = setupFirstPlatformAdmin({
      email: String(email || ""),
      name: String(name || ""),
      password: String(password || "")
    });
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao salvar administrador no banco de dados: ${flushed.error || "verifique a conexão com o Supabase."}`
      });
    }
    const { token, payload } = issueSessionToken({
      scope: "platform",
      userId: admin.id,
      username: admin.email,
      displayName: admin.name,
      role: "PLATFORM_ADMIN",
      organizationId: null,
      orgSlug: null,
      mustResetPassword: false
    });
    setSessionCookie(req, res, token, "platform");
    res.status(201).json({
      success: true,
      token,
      session: {
        scope: payload.scope,
        userId: payload.userId,
        email: admin.email,
        name: admin.name,
        role: payload.role,
        mustResetPassword: false
      }
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao configurar administrador da plataforma." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    await ensureSaasDbReady({ forceRefresh: true });
    const { mode = "workshop", orgSlug, username, email, password } = req.body || {};
    const cleanPassword = String(password || "");
    if (!cleanPassword) {
      return res.status(400).json({ error: "Informe a senha." });
    }

    if (mode === "platform") {
      const admin = authenticatePlatformAdmin(String(email || username || ""), cleanPassword);
      if (!admin) {
        return res.status(401).json({ error: "Credenciais de administrador da plataforma inválidas." });
      }
      const { token, payload } = issueSessionToken({
        scope: "platform",
        userId: admin.id,
        username: admin.email,
        displayName: admin.name,
        role: "PLATFORM_ADMIN",
        organizationId: null,
        orgSlug: null,
        mustResetPassword: false
      });
      setSessionCookie(req, res, token, "platform");
      recordAuditLog({
        scope: "platform",
        organizationId: null,
        actorId: admin.id,
        actorName: admin.email,
        actorRole: "PLATFORM_ADMIN",
        action: "PLATFORM_LOGIN",
        target: admin.email,
        details: "Acesso ao console AUREVON SaaS Admin."
      });
      return res.json({
        success: true,
        token,
        session: {
          scope: payload.scope,
          userId: payload.userId,
          email: admin.email,
          name: admin.name,
          role: payload.role,
          mustResetPassword: false
        }
      });
    }

    // Workshop multi-tenant login
    const slug = String(orgSlug || "").trim();
    const identifier = String(username || email || "").trim();
    if (!slug || !identifier) {
      return res.status(400).json({ error: "Informe o código da oficina e o usuário." });
    }

    const authResult = authenticateOrgUser(slug, identifier, cleanPassword);
    if (!authResult) {
      return res.status(401).json({ error: "Oficina, usuário ou senha inválidos." });
    }

    const { user, organization } = authResult;
    if (organization.status === "SUSPENDED") {
      return res.status(403).json({
        error: "Este ambiente está temporariamente suspenso. Entre em contato com a AUREVON Technology."
      });
    }

    const settings = getOrganizationSettings(organization.id);
    const { token, payload } = issueSessionToken({
      scope: "organization",
      userId: user.id,
      username: user.username,
      displayName: user.name,
      role: user.role,
      organizationId: organization.id,
      orgSlug: organization.slug,
      mustResetPassword: user.mustResetPassword
    });
    setSessionCookie(req, res, token, "organization");

    recordAuditLog({
      scope: "organization",
      organizationId: organization.id,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: "USER_LOGIN",
      target: user.username,
      details: `Acesso autenticado na oficina ${organization.slug}.`
    });

    return res.json({
      success: true,
      token,
      session: {
        scope: payload.scope,
        userId: user.id,
        username: user.username,
        name: user.name,
        email: user.email,
        role: user.role,
        mustResetPassword: user.mustResetPassword,
        organizationId: organization.id,
        orgSlug: organization.slug
      },
      organization,
      settings
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Erro interno ao autenticar." });
  }
});

app.get("/api/auth/me", authMw.requireAuth, (req: AuthenticatedRequest, res) => {
  const ctx = req.auth!;
  if (ctx.scope === "platform") {
    return res.json({
      scope: "platform",
      session: {
        scope: ctx.scope,
        userId: ctx.userId,
        email: ctx.username,
        name: ctx.displayName,
        role: ctx.role,
        mustResetPassword: false
      }
    });
  }

  if (!ctx.organizationId) {
    return res.status(401).json({ error: "Sessão sem contexto de oficina." });
  }
  const org = getOrganizationById(ctx.organizationId);
  if (!org) {
    return res.status(404).json({ error: "Oficina não encontrada." });
  }
  if (org.status === "SUSPENDED") {
    return res.status(403).json({ error: "Ambiente da oficina está suspenso." });
  }
  const user = getOrgUserById(org.id, ctx.userId);
  if (!user || !user.active) {
    return res.status(401).json({ error: "Usuário inativo ou removido." });
  }
  const settings = getOrganizationSettings(org.id);
  return res.json({
    scope: "organization",
    session: {
      scope: "organization",
      userId: user.id,
      username: user.username,
      name: user.name,
      email: user.email,
      role: user.role,
      mustResetPassword: user.mustResetPassword,
      organizationId: org.id,
      orgSlug: org.slug
    },
    organization: org,
    settings
  });
});

app.post("/api/auth/logout", (req: AuthenticatedRequest, res) => {
  const scope = req.body?.scope === "platform" ? "platform" : req.body?.scope === "organization" ? "organization" : undefined;
  // Best-effort revoke the targeted token if provided via cookie or bearer
  if (scope) {
    const fn = scope === "platform" ? authMw.requirePlatformAdmin : authMw.requireOrgContext;
    fn(req, {
      status: () => ({ json: () => {} })
    } as any, () => {
      if (req.auth?.jti && req.auth?.exp) {
        revokeTokenJti(req.auth.jti, req.auth.exp);
      }
    });
  }
  clearSessionCookie(req, res, scope);
  res.json({ success: true, scope: scope || "all" });
});

app.post("/api/auth/change-password", authMw.requireOrgContext, async (req: AuthenticatedRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const ctx = req.auth!;
    const user = getOrgUserById(ctx.organizationId!, ctx.userId);
    if (!user) return res.status(404).json({ error: "Usuário não encontrado." });

    if (!user.mustResetPassword && !verifyPassword(String(currentPassword || ""), user.passwordHash)) {
      return res.status(400).json({ error: "Senha atual incorreta." });
    }
    const cleanNew = String(newPassword || "");
    if (cleanNew.length < 8) {
      return res.status(400).json({ error: "A nova senha deve ter pelo menos 8 caracteres." });
    }
    user.passwordHash = hashPassword(cleanNew);
    user.mustResetPassword = false;
    user.updatedAt = new Date().toISOString();
    persistSaasDb();

    recordAuditLog({
      scope: "organization",
      organizationId: ctx.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: "PASSWORD_CHANGED",
      target: user.username,
      details: "Senha atualizada pelo próprio usuário."
    });

    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao persistir nova senha no banco de dados: ${flushed.error || "verifique a conexão com o Supabase."}`
      });
    }

    const { token } = issueSessionToken({
      scope: "organization",
      userId: user.id,
      username: user.username,
      displayName: user.name,
      role: user.role,
      organizationId: ctx.organizationId,
      orgSlug: ctx.orgSlug,
      mustResetPassword: false
    });
    setSessionCookie(req, res, token, "organization");

    res.json({ success: true, token, user: sanitizeUser(user) });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao alterar senha." });
  }
});

// ============================================================
// TENANT-SCOPED ORGANIZATION ROUTES (/api/org/*)
// `organizationId` is ALWAYS derived from req.auth.organizationId
// ============================================================
app.get("/api/org/data", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  try {
    const data = getAllOrgData(req.auth!.organizationId!);
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Erro ao carregar dados da oficina." });
  }
});

app.post("/api/org/data/:key", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.auth!.organizationId!;
    const cleanKey = sanitizeCollectionKey(String(req.params.key || ""));
    if (!cleanKey) {
      return res.status(400).json({ error: "Chave de coleção inválida ou reservada." });
    }
    const savedKey = setOrgCollection(orgId, cleanKey, req.body);
    broadcastToOrg(orgId, { key: savedKey, value: req.body });
    res.json({ success: true, key: savedKey });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao salvar coleção." });
  }
});

app.get("/api/org/settings", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  const orgId = req.auth!.organizationId!;
  res.json({
    organization: getOrganizationById(orgId),
    settings: getOrganizationSettings(orgId)
  });
});

const PLATFORM_EXCLUSIVE_SETTINGS_FIELDS = new Set([
  "displayName",
  "tradeName",
  "legalName",
  "cnpj",
  "ie",
  "im",
  "logoUrl",
  "coverImageUrl",
  "primaryColor",
  "secondaryColor",
  "documentHeader",
  "documentFooter",
  "documentContact",
  "osPrefix",
  "budgetPrefix",
  "receiptPrefix",
  "checklistPrefix",
  "nextOsNumber",
  "nextBudgetNumber",
  "nextReceiptNumber",
  "nextChecklistNumber",
  "address",
  "cityState",
  "zipCode",
  "street",
  "streetNumber",
  "complement",
  "neighborhood",
  "city",
  "state",
  "phone",
  "whatsapp",
  "email",
  "website",
  "responsibleName"
]);

app.put("/api/org/settings", authMw.requireOrgAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.auth!.organizationId!;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const attemptedRestricted = Object.keys(body).filter((k) => PLATFORM_EXCLUSIVE_SETTINGS_FIELDS.has(k));
    if (attemptedRestricted.length > 0) {
      return res.status(403).json({
        error:
          "Identidade visual, dados empresariais, contatos e personalização de documentos são configurados exclusivamente pela equipe AUREVON Technology no painel AUREVON CONTROL.",
        restrictedFields: attemptedRestricted
      });
    }

    const operationalPatch: Record<string, unknown> = {};
    if (typeof body.businessHours === "string") operationalPatch.businessHours = body.businessHours;
    if (Array.isArray(body.defaultVehicleTypes)) operationalPatch.defaultVehicleTypes = body.defaultVehicleTypes;
    if (Array.isArray(body.defaultServices)) operationalPatch.defaultServices = body.defaultServices;

    const updated = updateOrganizationSettings(orgId, operationalPatch);
    recordAuditLog({
      scope: "organization",
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorName: req.auth!.displayName,
      actorRole: req.auth!.role,
      action: "OPERATIONAL_PREFS_UPDATED",
      target: updated.displayName,
      details: "Preferências operacionais da oficina atualizadas."
    });
    broadcastToOrg(orgId, { key: "__org_settings__", value: updated });
    res.json({ success: true, settings: updated });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao salvar preferências operacionais." });
  }
});

// Strictly org-scoped billing summary (only Dono, Gerente, or Financeiro)
app.get("/api/org/billing", authMw.requireOrgFinanceOrAdmin, (req: AuthenticatedRequest, res) => {
  try {
    res.json(getOrgBillingSummary(req.auth!.organizationId!));
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao consultar assinatura da oficina." });
  }
});

// Independent document sequence numbering per organization
app.post("/api/org/documents/next-number", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  try {
    const docType = String(req.body?.docType || "os");
    if (!["os", "budget", "receipt", "checklist"].includes(docType)) {
      return res.status(400).json({ error: "Tipo de documento inválido." });
    }
    const allocated = allocateNextDocumentNumber(
      req.auth!.organizationId!,
      docType as "os" | "budget" | "receipt" | "checklist"
    );
    const updatedSettings = getOrganizationSettings(req.auth!.organizationId!);
    if (updatedSettings) {
      broadcastToOrg(req.auth!.organizationId!, { key: "__org_settings__", value: updatedSettings });
    }
    res.json({ success: true, ...allocated });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao gerar numeração do documento." });
  }
});

app.get("/api/org/users", authMw.requireOrgAdmin, (req: AuthenticatedRequest, res) => {
  res.json(listOrgUsers(req.auth!.organizationId!));
});

app.post("/api/org/users", authMw.requireOrgAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.auth!.organizationId!;
    const { username, name, email, phone, role, password } = req.body || {};
    const user = createOrgUser(orgId, {
      username: String(username || ""),
      name: String(name || ""),
      email: email ? String(email) : "",
      phone: phone ? String(phone) : "",
      role: role as OrgRole,
      password: String(password || "")
    });
    recordAuditLog({
      scope: "organization",
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorName: req.auth!.displayName,
      actorRole: req.auth!.role,
      action: "USER_CREATED",
      target: user.username,
      details: `Perfil: ${user.role}`
    });
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao salvar usuário no banco de dados: ${flushed.error || "verifique a conexão com o Supabase."}`
      });
    }
    res.status(201).json({ success: true, user });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao criar usuário." });
  }
});

app.patch("/api/org/users/:userId", authMw.requireOrgAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.auth!.organizationId!;
    const user = updateOrgUser(orgId, String(req.params.userId), req.body || {});
    recordAuditLog({
      scope: "organization",
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorName: req.auth!.displayName,
      actorRole: req.auth!.role,
      action: "USER_UPDATED",
      target: user.username,
      details: `Ativo: ${user.active} | Perfil: ${user.role}`
    });
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao atualizar usuário no banco de dados: ${flushed.error || "verifique a conexão com o Supabase."}`
      });
    }
    res.json({ success: true, user });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao atualizar usuário." });
  }
});

app.delete("/api/org/users/:userId", authMw.requireOrgAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = req.auth!.organizationId!;
    deleteOrgUser(orgId, String(req.params.userId));
    recordAuditLog({
      scope: "organization",
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorName: req.auth!.displayName,
      actorRole: req.auth!.role,
      action: "USER_DELETED",
      target: String(req.params.userId),
      details: "Usuário removido da oficina."
    });
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao remover usuário no banco de dados: ${flushed.error || "verifique a conexão com o Supabase."}`
      });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao remover usuário." });
  }
});

app.get("/api/org/audit-logs", authMw.requireOrgAdmin, (req: AuthenticatedRequest, res) => {
  res.json(listAuditLogs({ organizationId: req.auth!.organizationId!, scope: "organization", limit: 200 }));
});

app.get("/api/org/presence", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  const orgId = req.auth!.organizationId!;
  const list = activeSessions[orgId] || [];
  res.json(
    list.map((s) => ({
      id: s.id,
      activeUser: s.activeUser,
      realUsername: s.realUsername,
      role: s.role,
      device: s.device,
      ip: s.ip,
      timestamp: s.timestamp
    }))
  );
});

app.post("/api/org/presence/disconnect/:sessionId", authMw.requireOrgAdmin, (req: AuthenticatedRequest, res) => {
  const orgId = req.auth!.organizationId!;
  const sessionId = String(req.params.sessionId || "");
  if (activeSessions[orgId]) {
    const target = activeSessions[orgId].find((s) => s.id === sessionId);
    if (target) {
      try {
        target.res.write(
          `data: ${JSON.stringify({ type: "force_disconnect", message: "Sessão encerrada pelo administrador da oficina." })}\n\n`
        );
        target.res.end();
      } catch {
        // ignore
      }
      activeSessions[orgId] = activeSessions[orgId].filter((s) => s.id !== sessionId);
      broadcastPresenceForOrg(orgId);
      return res.json({ success: true });
    }
  }
  return res.status(404).json({ error: "Sessão não encontrada nesta oficina." });
});

app.get("/api/org/sync-stream", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  const ctx = req.auth!;
  const orgId = ctx.organizationId!;
  const device = String(req.query.device || "Dispositivo Web").slice(0, 80);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  const clientIp = (String(req.headers["x-forwarded-for"] || req.ip || "127.0.0.1")).split(",")[0].trim();
  const sessionId = `${orgId}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

  if (!activeSessions[orgId]) activeSessions[orgId] = [];
  if (!clients[orgId]) clients[orgId] = [];

  const newSession: ActiveSession = {
    id: sessionId,
    organizationId: orgId,
    userId: ctx.userId,
    activeUser: ctx.displayName,
    realUsername: ctx.username,
    role: ctx.role,
    device,
    ip: clientIp,
    timestamp: new Date().toISOString(),
    res
  };

  activeSessions[orgId].push(newSession);
  clients[orgId].push(res);

  res.write(`data: ${JSON.stringify({ type: "connected", id: sessionId, organizationId: orgId })}\n\n`);
  setTimeout(() => broadcastPresenceForOrg(orgId), 100);

  req.on("close", () => {
    activeSessions[orgId] = (activeSessions[orgId] || []).filter((s) => s.id !== sessionId);
    clients[orgId] = (clients[orgId] || []).filter((c) => c !== res);
    broadcastPresenceForOrg(orgId);
  });
});

// Public booking endpoint scoped explicitly by active organization slug
app.post("/api/public/appointments/:orgSlug", (req, res) => {
  try {
    const newAppointment = req.body;
    if (!newAppointment || !newAppointment.clientName) {
      return res.status(400).json({ error: "Dados de agendamento inválidos." });
    }
    const sanitized = {
      ...newAppointment,
      id: newAppointment.id || `appt-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
      createdAt: new Date().toISOString()
    };
    const { orgId, key, saved } = getPublicOrgAppointmentsBucket(String(req.params.orgSlug || ""), sanitized);
    const updatedList = getOrgCollection<any[]>(orgId, "appointments", []);
    broadcastToOrg(orgId, { key, value: updatedList });
    res.json({ success: true, appointment: saved });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao registrar agendamento." });
  }
});

// ============================================================
// OFFICIAL CAKTO WEBHOOK ENDPOINT (POST /api/webhooks/cakto)
// Validates top-level `secret` against process.env.CAKTO_WEBHOOK_SECRET
// Responds fast (<8s) per official Cakto documentation.
// ============================================================
app.post("/api/webhooks/cakto", (req, res) => {
  const configuredSecret = (process.env.CAKTO_WEBHOOK_SECRET || "").trim();
  if (!isCaktoWebhookSecretConfigured() || !configuredSecret) {
    return res.status(503).json({
      error: "Webhook Cakto aguardando configuração de CAKTO_WEBHOOK_SECRET no servidor."
    });
  }

  const body = req.body && typeof req.body === "object" ? (req.body as Record<string, any>) : {};
  const receivedSecret = String(body.secret || req.headers["x-webhook-secret"] || "").trim();
  if (!receivedSecret) {
    return res.status(401).json({ error: "Secret do webhook ausente." });
  }

  const a = crypto.createHash("sha256").update(receivedSecret).digest();
  const b = crypto.createHash("sha256").update(configuredSecret).digest();
  if (!crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Secret do webhook inválido." });
  }

  const event = String(body.event || "").trim();
  if (!event) {
    return res.status(400).json({ error: "Campo event obrigatório." });
  }

  try {
    const result = processCaktoWebhookEvent(event, body.data);
    return res.status(200).json({ ok: true, ...result });
  } catch (err: any) {
    console.error("[Cakto Webhook] Erro ao processar evento:", err);
    return res.status(500).json({ error: "Erro interno ao processar webhook Cakto." });
  }
});

// ============================================================
// AUREVON PLATFORM ADMIN ROUTES (/api/platform/*)
// LGPD-aware: metadata & onboarding management only; no silent reading of client lists
// ============================================================
app.get("/api/platform/overview", authMw.requirePlatformAdmin, (_req, res) => {
  res.json(getPlatformOverview());
});

app.get("/api/platform/admin-account", authMw.requirePlatformAdmin, (_req, res) => {
  res.json({
    ...getPlatformAdminAccountInfo(),
    passwordlessMode: PASSWORDLESS_MODE
  });
});

app.get("/api/platform/database-status", authMw.requirePlatformAdmin, (_req, res) => {
  res.json(getDatabaseStatus());
});

app.get("/api/platform/database-schema", authMw.requirePlatformAdmin, (_req, res) => {
  try {
    const schemaPath = path.resolve(process.cwd(), "supabase", "schema.sql");
    const sql = fs.existsSync(schemaPath) ? fs.readFileSync(schemaPath, "utf8") : "";
    if (!sql) return res.status(404).json({ error: "Arquivo supabase/schema.sql não encontrado." });
    res.json({ sql });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Erro ao ler SQL do Supabase." });
  }
});

app.post("/api/platform/database-sync", authMw.requirePlatformAdmin, async (_req, res) => {
  try {
    const status = await testAndSyncSupabase();
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Erro ao testar sincronização com o Supabase." });
  }
});

app.post("/api/platform/admin-account", authMw.requirePlatformAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const { name, email, password } = req.body || {};
    const admin = upsertPlatformAdminAccount(
      {
        name: String(name || ""),
        email: String(email || ""),
        password: String(password || "")
      },
      { id: req.auth!.userId, name: req.auth!.username }
    );
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao salvar conta master no banco de dados: ${flushed.error || "verifique a conexão com o Supabase."}`
      });
    }
    const { token, payload } = issueSessionToken({
      scope: "platform",
      userId: admin.id,
      username: admin.email,
      displayName: admin.name,
      role: "PLATFORM_ADMIN",
      organizationId: null,
      orgSlug: null,
      mustResetPassword: false
    });
    setSessionCookie(req, res, token, "platform");
    res.json({
      success: true,
      token,
      account: getPlatformAdminAccountInfo(),
      passwordlessMode: PASSWORDLESS_MODE,
      session: {
        scope: payload.scope,
        userId: admin.id,
        email: admin.email,
        name: admin.name,
        role: payload.role,
        mustResetPassword: false
      }
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao salvar credenciais do administrador." });
  }
});

app.get("/api/platform/plans", authMw.requirePlatformAdmin, (_req, res) => {
  res.json(listPlans());
});

app.patch("/api/platform/plans/:code", authMw.requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const code = String(req.params.code || "") as PlanCode;
    const updated = updatePlan(code, req.body || {}, {
      id: req.auth!.userId,
      name: req.auth!.username
    });
    res.json({ success: true, plan: updated });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao atualizar plano." });
  }
});

app.get("/api/platform/commercial-config", authMw.requirePlatformAdmin, (_req, res) => {
  res.json(getCommercialConfig());
});

app.patch("/api/platform/commercial-config", authMw.requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const updated = updateCommercialConfig(req.body || {}, {
      id: req.auth!.userId,
      name: req.auth!.username
    });
    res.json({ success: true, commercialConfig: updated });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao atualizar parâmetros comerciais." });
  }
});

app.get("/api/platform/organizations", authMw.requirePlatformAdmin, (_req, res) => {
  res.json(getPlatformOverview().organizations);
});

app.post("/api/platform/organizations", authMw.requirePlatformAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body || {};
    const result = createOrganization(
      {
        displayName: String(body.displayName || body.tradeName || ""),
        tradeName: body.tradeName ? String(body.tradeName) : undefined,
        slug: body.slug ? String(body.slug) : undefined,
        legalName: body.legalName ? String(body.legalName) : undefined,
        cnpj: body.cnpj ? String(body.cnpj) : undefined,
        ie: body.ie ? String(body.ie) : undefined,
        im: body.im ? String(body.im) : undefined,
        zipCode: body.zipCode ? String(body.zipCode) : undefined,
        street: body.street ? String(body.street) : undefined,
        streetNumber: body.streetNumber ? String(body.streetNumber) : undefined,
        complement: body.complement ? String(body.complement) : undefined,
        neighborhood: body.neighborhood ? String(body.neighborhood) : undefined,
        city: body.city ? String(body.city) : undefined,
        state: body.state ? String(body.state) : undefined,
        address: body.address ? String(body.address) : undefined,
        cityState: body.cityState ? String(body.cityState) : undefined,
        phone: body.phone ? String(body.phone) : undefined,
        whatsapp: body.whatsapp ? String(body.whatsapp) : undefined,
        email: body.email ? String(body.email) : undefined,
        website: body.website ? String(body.website) : undefined,
        businessHours: body.businessHours ? String(body.businessHours) : undefined,
        responsibleName: body.responsibleName ? String(body.responsibleName) : undefined,
        documentContact: body.documentContact ? String(body.documentContact) : undefined,
        logoUrl: body.logoUrl ? String(body.logoUrl) : undefined,
        coverImageUrl: body.coverImageUrl ? String(body.coverImageUrl) : undefined,
        primaryColor: body.primaryColor ? String(body.primaryColor) : undefined,
        secondaryColor: body.secondaryColor ? String(body.secondaryColor) : undefined,
        osPrefix: body.osPrefix ? String(body.osPrefix) : undefined,
        budgetPrefix: body.budgetPrefix ? String(body.budgetPrefix) : undefined,
        receiptPrefix: body.receiptPrefix ? String(body.receiptPrefix) : undefined,
        checklistPrefix: body.checklistPrefix ? String(body.checklistPrefix) : undefined,
        documentHeader: body.documentHeader ? String(body.documentHeader) : undefined,
        documentFooter: body.documentFooter ? String(body.documentFooter) : undefined,
        defaultServices: Array.isArray(body.defaultServices) ? body.defaultServices : undefined,
        initialEmployees: Array.isArray(body.initialEmployees) ? body.initialEmployees : undefined,
        planCode: (body.planCode || "founders") as PlanCode,
        isFounder: Boolean(body.isFounder),
        status: body.status as OrgStatus | undefined,
        onboardingStatus: body.onboardingStatus as OnboardingStatus | undefined,
        saveAsDraft: Boolean(body.saveAsDraft),
        implementationFeeAmount: typeof body.implementationFeeAmount === "number" ? body.implementationFeeAmount : undefined,
        implementationFeeStatus: body.implementationFeeStatus as ImplementationFeeStatus | undefined,
        enabledModules: Array.isArray(body.enabledModules) ? (body.enabledModules as ModuleKey[]) : undefined,
        ownerName: body.ownerName ? String(body.ownerName) : undefined,
        ownerUsername: body.ownerUsername ? String(body.ownerUsername) : undefined,
        ownerEmail: body.ownerEmail ? String(body.ownerEmail) : body.email ? String(body.email) : undefined,
        ownerPassword: body.ownerPassword ? String(body.ownerPassword) : undefined
      },
      { id: req.auth!.userId, name: req.auth!.username }
    );
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Oficina criada localmente, mas falhou ao gravar no Supabase: ${flushed.error || "verifique as tabelas e a chave secreta do Supabase."}`
      });
    }
    res.status(201).json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao cadastrar oficina." });
  }
});

app.patch("/api/platform/organizations/:id", authMw.requirePlatformAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const updated = updateOrganization(
      String(req.params.id),
      req.body || {},
      { id: req.auth!.userId, name: req.auth!.username }
    );
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao salvar alteração da oficina no Supabase: ${flushed.error || "verifique a conexão com o banco."}`
      });
    }
    res.json({ success: true, organization: updated });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao atualizar oficina." });
  }
});

app.put("/api/platform/organizations/:id/settings", authMw.requirePlatformAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = String(req.params.id);
    const updated = updateOrganizationSettings(orgId, req.body || {});
    recordAuditLog({
      scope: "platform",
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorName: req.auth!.username,
      actorRole: "PLATFORM_ADMIN",
      action: "ORG_BRANDING_UPDATED_BY_PLATFORM",
      target: updated.displayName,
      details: "Identidade visual e dados empresariais atualizados pelo painel AUREVON."
    });
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao salvar configurações da oficina no Supabase: ${flushed.error || "verifique a conexão com o banco."}`
      });
    }
    broadcastToOrg(orgId, { key: "__org_settings__", value: updated });
    res.json({ success: true, settings: updated });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao atualizar identidade visual da oficina." });
  }
});

app.patch("/api/platform/organizations/:id/subscription", authMw.requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body || {};
    const sub = updateSubscription(
      String(req.params.id),
      {
        planCode: body.planCode as PlanCode | undefined,
        status: body.status as SubscriptionStatus | undefined,
        monthlyAmount: typeof body.monthlyAmount === "number" ? body.monthlyAmount : undefined,
        notes: typeof body.notes === "string" ? body.notes : undefined,
        isFounder: typeof body.isFounder === "boolean" ? body.isFounder : undefined,
        founderStartedAt: body.founderStartedAt === null || typeof body.founderStartedAt === "string" ? body.founderStartedAt : undefined,
        founderEndsAt: body.founderEndsAt === null || typeof body.founderEndsAt === "string" ? body.founderEndsAt : undefined
      },
      { id: req.auth!.userId, name: req.auth!.username }
    );
    res.json({ success: true, subscription: sub });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao atualizar assinatura." });
  }
});

app.patch("/api/platform/organizations/:id/implementation-fee", authMw.requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body || {};
    const fee = updateImplementationFee(
      String(req.params.id),
      {
        amount: typeof body.amount === "number" ? body.amount : undefined,
        status: body.status as ImplementationFeeStatus | undefined,
        paymentMethod: typeof body.paymentMethod === "string" ? body.paymentMethod : undefined,
        paidAt: typeof body.paidAt === "string" || body.paidAt === null ? body.paidAt : undefined,
        externalReference: typeof body.externalReference === "string" ? body.externalReference : undefined,
        notes: typeof body.notes === "string" ? body.notes : undefined
      },
      { id: req.auth!.userId, name: req.auth!.username }
    );
    res.json({ success: true, implementationFee: fee });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao atualizar taxa de implementação." });
  }
});

app.get("/api/platform/organizations/:id/payments", authMw.requirePlatformAdmin, (req, res) => {
  res.json(listOrgPayments(String(req.params.id)));
});

app.post("/api/platform/organizations/:id/payments", authMw.requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body || {};
    const payment = createBillingPayment(
      String(req.params.id),
      {
        kind: (body.kind || "SUBSCRIPTION") as PaymentKind,
        description: String(body.description || ""),
        amount: Number(body.amount || 0),
        status: body.status as BillingPaymentStatus | undefined,
        paymentMethod: body.paymentMethod ? String(body.paymentMethod) : "PIX",
        dueDate: body.dueDate ? String(body.dueDate) : null,
        paidAt: body.paidAt ? String(body.paidAt) : null,
        externalId: body.externalId ? String(body.externalId) : undefined,
        notes: body.notes ? String(body.notes) : ""
      },
      { id: req.auth!.userId, name: req.auth!.username }
    );
    res.status(201).json({ success: true, payment });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao registrar pagamento." });
  }
});

app.patch("/api/platform/organizations/:id/payments/:paymentId", authMw.requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body || {};
    const payment = updateBillingPaymentStatus(
      String(req.params.id),
      String(req.params.paymentId),
      body.status as BillingPaymentStatus,
      { id: req.auth!.userId, name: req.auth!.username },
      typeof body.notes === "string" ? body.notes : undefined
    );
    res.json({ success: true, payment });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao atualizar status do pagamento." });
  }
});

app.patch("/api/platform/organizations/:id/onboarding", authMw.requirePlatformAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const ob = updateOnboarding(
      String(req.params.id),
      body.steps || {},
      body.notes,
      body.status as OnboardingStatus | undefined
    );
    res.json({ success: true, onboarding: ob });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao atualizar checklist." });
  }
});

app.post("/api/platform/organizations/:id/reset-owner-password", authMw.requirePlatformAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body || {};
    const user = resetOwnerPassword(
      String(req.params.id),
      String(body.newPassword || ""),
      { id: req.auth!.userId, name: req.auth!.username },
      body.username ? String(body.username) : undefined
    );
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao salvar nova senha no Supabase: ${flushed.error || "verifique a conexão com o banco."}`
      });
    }
    res.json({ success: true, user });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao redefinir senha." });
  }
});

app.get("/api/platform/organizations/:id/users", authMw.requirePlatformAdmin, (req, res) => {
  res.json(listOrgUsers(String(req.params.id)));
});

app.post("/api/platform/organizations/:id/users", authMw.requirePlatformAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const orgId = String(req.params.id);
    const { username, name, email, phone, role, password } = req.body || {};
    const user = createOrgUser(orgId, {
      username: String(username || ""),
      name: String(name || ""),
      email: email ? String(email) : "",
      phone: phone ? String(phone) : "",
      role: (role || "Mecânico") as OrgRole,
      password: String(password || "")
    });
    recordAuditLog({
      scope: "platform",
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorName: req.auth!.username,
      actorRole: "PLATFORM_ADMIN",
      action: "USER_CREATED_BY_PLATFORM",
      target: user.username,
      details: `Perfil: ${user.role}`
    });
    const flushed = await flushCriticalDatabaseWrite();
    if (!flushed.ok) {
      return res.status(503).json({
        error: `Falha ao salvar usuário no Supabase: ${flushed.error || "verifique a conexão com o banco."}`
      });
    }
    res.status(201).json({ success: true, user });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao cadastrar usuário na oficina." });
  }
});

app.post("/api/platform/organizations/:id/import-legacy-kaen", authMw.requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const result = importLegacyKaenBackup(String(req.params.id), {
      id: req.auth!.userId,
      name: req.auth!.username
    });
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao importar backup legado." });
  }
});

app.get("/api/platform/audit-logs", authMw.requirePlatformAdmin, (req, res) => {
  const orgId = typeof req.query.organizationId === "string" ? req.query.organizationId : undefined;
  res.json(listAuditLogs({ organizationId: orgId, limit: 300 }));
});

app.post("/api/platform/support-access", authMw.requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body || {};
    const grant = grantSupportAccess(
      String(body.organizationId || ""),
      String(body.reason || ""),
      Number(body.durationMinutes || 60),
      { id: req.auth!.userId, email: req.auth!.username }
    );
    res.status(201).json({ success: true, grant });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Erro ao registrar autorização de suporte." });
  }
});

app.get("/api/platform/test-isolation", authMw.requirePlatformAdmin, (req: AuthenticatedRequest, res) => {
  const result = runIsolationSelfTest({ id: req.auth!.userId, name: req.auth!.username });
  res.json(result);
});

// Cloud status endpoint (public non-sensitive metadata)
app.get("/api/cloud-status", (_req, res) => {
  let projectId = "inner-cortex-507pf";
  let databaseId = "(default)";
  try {
    const cfgPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
      if (cfg.projectId) projectId = cfg.projectId;
      if (cfg.firestoreDatabaseId) databaseId = cfg.firestoreDatabaseId;
    }
  } catch {
    // ignore read error
  }
  res.json({
    online: true,
    firestoreConnected: true,
    firestoreProject: projectId,
    firestoreDatabaseId: databaseId,
    saasMode: "multi-tenant",
    timestamp: new Date().toISOString()
  });
});

// Retired legacy endpoints (explicitly return 410 Gone to guarantee zero cross-tenant leakage)
const retiredLegacyHandler: express.RequestHandler = (_req, res) => {
  res.status(410).json({
    error: "Endpoint legado desativado por segurança multi-tenant. Utilize os endpoints autenticados /api/auth/* e /api/org/*."
  });
};
app.all("/api/sync/:username", retiredLegacyHandler);
app.all("/api/sync/:username/:key", retiredLegacyHandler);
app.all("/api/cloud-sync-all", retiredLegacyHandler);
app.all("/api/presence/:username", retiredLegacyHandler);
app.all("/api/presence/disconnect/:username/:sessionId", retiredLegacyHandler);
app.all("/api/sync-stream/:username", retiredLegacyHandler);
app.all("/api/rooms/create", retiredLegacyHandler);
app.all("/api/rooms/join", retiredLegacyHandler);
app.all("/api/public/appointments", retiredLegacyHandler);

// GEMINI-POWERED BUSINESS CONTENT & CRM MARKETING GENERATOR ENDPOINTS

app.post("/api/gemini/viral-posts", authMw.requireOrgContext, async (req, res) => {
  const { niche, platform, goal, targetAudience, postTone, postQty } = req.body;
  try {
    const prompt = `Gere exatamente ${postQty || 3} posts de redes sociais altamente virais voltados para o nicho de oficinas mecânicas e automotivas, especificamente: "${niche || 'Oficina Mecânica'}".
    Plataforma de destino: ${platform || 'Instagram'}.
    Objetivo principal das postagens: ${goal || 'Atrair novos clientes para Revisão'}.
    Público-alvo desejado: ${targetAudience || 'Motoristas e proprietários de carros da região'}.
    Tom geral da comunicação: ${postTone || 'Profissional, autoritativo e direto'}.
    Responda em português no formato JSON especificado. Para cada post individual, forneça um título provocativo ou gancho inicial, uma legenda completa rica em gatilhos e apelos estruturados de segurança/manutenção, hashtags oportunas do setor automotivo, e um prompt detalhado em português para geração de imagem artística e criativa via inteligência artificial (DALL-E/Midjourney) que represente perfeitamente a mensagem.`;

    const { response } = await generateWithGeminiResilient({
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            posts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  caption: { type: Type.STRING },
                  hashtags: { type: Type.STRING },
                  imagePrompt: { type: Type.STRING }
                },
                required: ["title", "caption", "hashtags", "imagePrompt"]
              }
            }
          },
          required: ["posts"]
        }
      }
    });

    const result = JSON.parse((response.text ?? "{}").trim());
    result.generationContext = { niche, platform };
    res.json(result);
  } catch (error: any) {
    console.error("Gemini Viral Posts Generation Failed:", error);
    res.status(500).json({ error: formatGeminiError(error) });
  }
});

app.post("/api/gemini/reels-script", authMw.requireOrgContext, async (req, res) => {
  const { theme, tone } = req.body;
  try {
    const prompt = `Escreva um roteiro magnético e cinematográfico de Reels/Shorts/TikTok de altíssima conversão automotiva.
    Tema desafiador do vídeo: "${theme || '3 ruídos estranhos no freio da sua SUV que indicam perigo imediato'}".
    Tom de voz ideal da narração: ${tone || 'Alerta dinâmico e enérgico'}.
    Forneça um gancho frontal fortíssimo de reter atenção nos primeiros 3 segundos para evitar que o usuário dê scroll. Esboce de 3 a 5 sequências ou cenas rápidas, cada uma descrevendo exatamente qual cena visual cortar na gravação física da oficina (Corte de Câmera) e a respectiva fala acelerada de locução profissional, e encerre com uma chamada de ação (CTA) para encaminhar o fluxo de visualização aos botões de agendamento.`;

    const { response } = await generateWithGeminiResilient({
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hook: { type: Type.STRING },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  visual: { type: Type.STRING },
                  narration: { type: Type.STRING },
                  duration: { type: Type.STRING },
                  audioBg: { type: Type.STRING }
                },
                required: ["visual", "narration", "duration", "audioBg"]
              }
            },
            cta: { type: Type.STRING }
          },
          required: ["hook", "scenes", "cta"]
        }
      }
    });

    const result = JSON.parse((response.text ?? "{}").trim());
    result.rawText = response.text;
    res.json(result);
  } catch (error: any) {
    console.error("Gemini Reels Script Generation Failed:", error);
    res.status(500).json({ error: formatGeminiError(error) });
  }
});

app.post("/api/gemini/campaign-ads", authMw.requireOrgContext, async (req, res) => {
  const { product, audience, budget } = req.body;
  try {
    const prompt = `Formule uma matriz completa de anúncios persuasivos direto-para-conversão em tráfego pago visando captar leads automotivos para o produto/serviço: "${product || 'Revisão Completa MM Car Auto Center'}".
    Audiência de motoristas alvo: ${audience || 'Motoristas da cidade e motoristas de aplicativo'}.
    Orçamento estipulado das campanhas: ${budget || 'Baixo ou intermediário'}.
    Escreva anúncios diferentes focados com ângulos de vendas distintos (como economia a longo prazo, perigo imediato nas estradas, ou proposta irresistível por tempo limitado).`;

    const { response } = await generateWithGeminiResilient({
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            campaigns: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  platform: { type: Type.STRING },
                  angle: { type: Type.STRING },
                  copy: { type: Type.STRING },
                  headline: { type: Type.STRING }
                },
                required: ["platform", "angle", "copy", "headline"]
              }
            }
          },
          required: ["campaigns"]
        }
      }
    });

    const result = JSON.parse((response.text ?? "{}").trim());
    result.product = product;
    result.budget = budget;
    res.json(result);
  } catch (error: any) {
    console.error("Gemini Ads Matrix Generation Failed:", error);
    res.status(500).json({ error: formatGeminiError(error) });
  }
});

app.post("/api/gemini/crm-message", authMw.requireOrgContext, async (req, res) => {
  const { clientName, clientPhone, messageType, details } = req.body;
  try {
    const prompt = `Escreva uma mensagem de WhatsApp extremamente Curta, Elegante, Rápida e Objetiva no estilo de lembrete formal de faturamento ou cobrança de alto padrão para o cliente de nome "${clientName}".
    Código/Tipo do relacionamento: ${messageType} (as opções legítimas são: feedback rápido pós-entrega, agendamento de revisão programada, ou aviso elegante de cobrança de orçamento/fatura em aberto).
    Detalhes adicionais ou valores a incluir: "${details || 'Nenhum detalhe adicional inserido'}".

    REGRAS CRÍTICAS DE TEXTO:
    1. Nunca gere um texto longo ou parágrafo floreado. Seja muito direto, prático e rápido.
    2. Use formatação profissional e limpa com termos formais adequados ("estilo cobrança/protocolo").
    3. Use marcadores gráficos sofisticados (como ⚡, ↳, *negritos*) e espaçamento minimalista para o WhatsApp.
    4. Limite o corpo principal a no máximo 4 ou 5 linhas.

    Exemplo de layout esperado (siga similar em português):
    ※ *MM CAR AUTO CENTER* ※
    ↳ *AVISO DE REVISÃO / FATURA*
    Prezado *${clientName}*, identificamos...
    *Status:* [Detalhe curto]
    Agradecemos a preferência.`;

    const { response } = await generateWithGeminiResilient({
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            message: { type: Type.STRING }
          },
          required: ["message"]
        }
      }
    });

    const result = JSON.parse((response.text ?? "{}").trim());
    result.clientName = clientName;
    result.playerPhone = clientPhone;
    result.type = messageType;
    res.json(result);
  } catch (error: any) {
    console.error("Gemini CRM Message Generation Failed:", error);
    res.status(500).json({ error: formatGeminiError(error) });
  }
});

// ============================================================
// AUREVON AI — NÍVEL 3 (ASSISTENTE OPERACIONAL + FUNCTION CALLING)
// ============================================================

function sanitizeTenantId(raw?: string): string {
  const clean = String(raw || "").trim();
  return clean;
}

function resolveCollection<T>(_db: Record<string, any>, orgId: string, key: string, snapshotVal: any, fallback: T): T {
  const stored = getOrgCollection<T | undefined>(orgId, key, undefined);
  if (typeof stored !== "undefined") return stored;
  if (Array.isArray(snapshotVal) && snapshotVal.length > 0) return snapshotVal as T;
  if (snapshotVal && !Array.isArray(snapshotVal) && typeof snapshotVal === "object" && Object.keys(snapshotVal).length > 0) {
    return snapshotVal as T;
  }
  return fallback;
}

function persistTenantKey(_db: Record<string, any>, orgId: string, key: string, value: any) {
  const savedKey = setOrgCollection(orgId, key, value);
  broadcastToOrg(orgId, { key: savedKey, value });
}

function resolveAuthoritativeRole(_db: Record<string, any>, orgId: string, userIdOrName: string, clientRole: string): string {
  const users = listOrgUsers(orgId);
  const needle = String(userIdOrName || "").toLowerCase();
  const matched = users.find(
    (u) => u.id === userIdOrName || u.username.toLowerCase() === needle || u.name.toLowerCase() === needle
  );
  return matched?.role || clientRole || "Funcionário";
}

function isServerAdminRole(role: string): boolean {
  const r = String(role || "").toLowerCase();
  return r === "dono" || r === "gerente";
}

function isWithinPeriod(dateStr: string | undefined, period: string): boolean {
  if (!dateStr || period === "tudo") return true;
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return false;
  const now = new Date();
  if (period === "hoje") {
    return dt.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
  }
  if (period === "semana") {
    return now.getTime() - dt.getTime() <= 7 * 86400000;
  }
  if (period === "mes") {
    return dt.getUTCFullYear() === now.getUTCFullYear() && dt.getUTCMonth() === now.getUTCMonth();
  }
  return true;
}

const AUREVON_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "consultar_faturamento",
    description: "Consulta faturamento real da oficina e/ou da loja de veículos (Motors) em um período. Restrito a Dono e Gerente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        periodo: { type: Type.STRING, description: "Valores: hoje, semana, mes, tudo" },
        origem: { type: Type.STRING, description: "Valores: oficina, motors, consolidado" }
      },
      required: ["periodo"]
    }
  },
  {
    name: "consultar_lucro",
    description: "Calcula lucro real descontando custos de peças, compras de veículos, despesas e reformas. Restrito a Dono e Gerente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        periodo: { type: Type.STRING, description: "Valores: mes, tudo, comparativo" }
      },
      required: ["periodo"]
    }
  },
  {
    name: "consultar_despesas",
    description: "Lista e soma despesas registradas e contas a pagar em aberto ou pagas. Restrito a Dono e Gerente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        periodo: { type: Type.STRING, description: "Valores: mes, tudo" }
      },
      required: ["periodo"]
    }
  },
  {
    name: "listar_ordens_pendentes",
    description: "Lista ordens de serviço ativas, paradas no pátio, aguardando aprovação ou em execução.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        filtro: { type: Type.STRING, description: "Valores: paradas, aguardando_aprovacao, em_execucao, todas" },
        horas_minimas: { type: Type.NUMBER, description: "Limite de horas sem atualização para filtro paradas (padrão 48)" }
      },
      required: ["filtro"]
    }
  },
  {
    name: "consultar_estoque",
    description: "Consulta peças da oficina abaixo do estoque mínimo e/ou veículos disponíveis ou parados na loja (Motors).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        alvo: { type: Type.STRING, description: "Valores: pecas_oficina, veiculos_loja, ambos" },
        dias_parado_minimo: { type: Type.NUMBER, description: "Dias mínimos em estoque para destacar carros parados (ex: 30 ou 60)" }
      },
      required: ["alvo"]
    }
  },
  {
    name: "consultar_comissoes_equipe",
    description: "Calcula desempenho e comissões da equipe da oficina (mecânicos) e vendedores da loja. Restrito a Dono e Gerente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        setor: { type: Type.STRING, description: "Valores: oficina, motors, ambos" }
      },
      required: ["setor"]
    }
  },
  {
    name: "consultar_clientes_e_cobrancas",
    description: "Consulta cobranças em atraso, orçamentos sem resposta, compromissos da agenda ou leads da loja.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        tipo: { type: Type.STRING, description: "Valores: atrasados, orcamentos_sem_retorno, agenda, leads_loja" }
      },
      required: ["tipo"]
    }
  },
  {
    name: "executar_acao_sistema",
    description: "Executa ou prepara ações no sistema. Ações seguras (notificação, lembrete, regra) executam direto; ações financeiras ou de status de OS exigem confirmação humana.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        acao: {
          type: Type.STRING,
          description: "Valores: CRIAR_NOTIFICACAO, CRIAR_LEMBRETE_AGENDA, CRIAR_REGRA_MONITORAMENTO, ATUALIZAR_STATUS_OS, APLICAR_DESCONTO_OS, REGISTRAR_PAGAMENTO_OS"
        },
        titulo: { type: Type.STRING, description: "Título curto da ação, notificação ou regra" },
        descricao: { type: Type.STRING, description: "Detalhes da ação ou lembrete" },
        osNumber: { type: Type.STRING, description: "Número da OS quando aplicável" },
        valor: { type: Type.NUMBER, description: "Valor em R$ ou limite numérico da regra" },
        novoStatus: { type: Type.STRING, description: "Novo status da OS quando aplicável" }
      },
      required: ["acao", "titulo"]
    }
  }
];

app.get("/api/aurevon/status", (_req, res) => {
  res.json({
    ok: true,
    runtime: process.env.VERCEL ? "vercel" : "node",
    geminiConfigured: Boolean(resolveGeminiApiKey()),
    modelPlan: buildGeminiModelPlan()
  });
});

app.post("/api/aurevon/chat", authMw.requireOrgContext, async (req: AuthenticatedRequest, res) => {
  const startedAt = Date.now();
  try {
    const {
      message,
      history = [],
      config: clientConfig,
      snapshot = {}
    } = req.body || {};

    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "Mensagem é obrigatória." });
    }

    const tenant = req.auth!.organizationId!;
    const username = req.auth!.displayName;
    const authoritativeRole = req.auth!.role;
    const db = {};
    const isAdmin = isServerAdminRole(authoritativeRole);
    const orgSettings = getOrganizationSettings(tenant);

    const storedConfig = resolveCollection<any>(db, tenant, "aurevon_config", clientConfig, {});
    const config = {
      assistantName: storedConfig.assistantName || "AUREVON AI",
      companyDisplayName: storedConfig.companyDisplayName || orgSettings?.displayName || "Oficina",
      segment: storedConfig.segment || "HIBRIDO_AUTOMOTIVO",
      planTier: storedConfig.planTier || "INTELIGENCIA_TOTAL",
      personality: storedConfig.personality || "EXECUTIVO",
      customInstructions: storedConfig.customInstructions || "",
      enabledTools: Array.isArray(storedConfig.enabledTools)
        ? storedConfig.enabledTools
        : AUREVON_TOOL_DECLARATIONS.map((t) => t.name),
      monthlyMessageLimit: Number(storedConfig.monthlyMessageLimit || 3000),
      allowSensitiveActionsWithConfirmation: storedConfig.allowSensitiveActionsWithConfirmation !== false
    };

    const currentUsage = resolveCollection<any>(db, tenant, "aurevon_usage", snapshot.usage, {
      totalMessages: 0,
      totalToolCalls: 0,
      totalTokensEstimated: 0,
      totalErrors: 0,
      estimatedCostBrl: 0,
      lastResetAt: new Date().toISOString(),
      dailyLog: []
    });

    if ((currentUsage.totalMessages || 0) >= config.monthlyMessageLimit) {
      return res.status(429).json({
        error: `Limite mensal de ${config.monthlyMessageLimit} mensagens do plano ${config.planTier} atingido. Ajuste o limite em Governança.`
      });
    }

    // Resolve tenant-scoped operational collections
    const orders: any[] = resolveCollection(db, tenant, "orders", snapshot.orders, []);
    const clientsList: any[] = resolveCollection(db, tenant, "clients", snapshot.clients, []);
    const parts: any[] = resolveCollection(db, tenant, "parts", snapshot.parts, []);
    const transactions: any[] = resolveCollection(db, tenant, "transactions", snapshot.transactions, []);
    const employees: any[] = resolveCollection(db, tenant, "employees", snapshot.employees, []);
    const appointments: any[] = resolveCollection(db, tenant, "appointments", snapshot.appointments, []);
    const accounts: any[] = resolveCollection(db, tenant, "accounts", snapshot.accounts, []);
    const notifications: any[] = resolveCollection(db, tenant, "notifications", snapshot.notifications, []);
    const rules: any[] = resolveCollection(db, tenant, "aurevon_rules", snapshot.rules, []);
    const motorsVehicles: any[] = resolveCollection(db, tenant, "motors_vehicles", snapshot.motorsVehicles, []);
    const motorsSales: any[] = resolveCollection(db, tenant, "motors_sales", snapshot.motorsSales, []);
    const motorsLeads: any[] = resolveCollection(db, tenant, "motors_leads", snapshot.motorsLeads, []);

    const activeDeclarations = AUREVON_TOOL_DECLARATIONS.filter((d) =>
      config.enabledTools.includes(d.name)
    );

    const toolsUsed: any[] = [];
    let pendingAction: any = null;
    let updatedNotifications: any[] | undefined;
    let updatedAppointments: any[] | undefined;
    let updatedRules: any[] | undefined;

    const executeTool = (name: string, args: Record<string, any>) => {
      const nowIso = new Date().toISOString();
      const execId = `tool-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const restrictedFinancialTools = new Set([
        "consultar_faturamento",
        "consultar_lucro",
        "consultar_despesas",
        "consultar_comissoes_equipe"
      ]);

      if (restrictedFinancialTools.has(name) && !isAdmin) {
        const denied = {
          autorizado: false,
          erro: `Acesso negado pela governança RBAC para o perfil "${authoritativeRole}". Apenas Dono ou Gerente podem consultar números financeiros ou comissões.`
        };
        toolsUsed.push({
          id: execId,
          toolName: name,
          args,
          status: "RECUSADO",
          summary: `Bloqueado por RBAC (${authoritativeRole})`,
          executedBy: username,
          timestamp: nowIso
        });
        return denied;
      }

      if (name === "consultar_faturamento") {
        const periodo = String(args.periodo || "mes");
        const origem = String(args.origem || "consolidado");

        const paidOrders = orders.filter(
          (o) => o.paymentStatus === "Pago" && o.status !== "Cancelado" && isWithinPeriod(o.updatedAt || o.createdAt, periodo)
        );
        const incomeTx = transactions.filter(
          (t) => t.type === "INCOME" && isWithinPeriod(t.date, periodo)
        );
        const oficinaReceitaOrdens = paidOrders.reduce((s, o) => s + Number(o.totalValue || 0), 0);
        const oficinaReceitaTx = incomeTx
          .filter((t) => !String(t.category || "").toLowerCase().includes("motors"))
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const faturamentoOficina = Math.max(oficinaReceitaOrdens, oficinaReceitaTx);

        const salesFiltered = motorsSales.filter((s) => isWithinPeriod(s.saleDate, periodo));
        const faturamentoMotors = salesFiltered.reduce((s, x) => s + Number(x.salePrice || 0), 0);

        const result = {
          periodo,
          origem,
          oficina: {
            faturamentoR$: Number(faturamentoOficina.toFixed(2)),
            ordensPagas: paidOrders.length,
            ticketMedioR$: paidOrders.length > 0 ? Number((faturamentoOficina / paidOrders.length).toFixed(2)) : 0
          },
          motors: {
            faturamentoR$: Number(faturamentoMotors.toFixed(2)),
            veiculosVendidos: salesFiltered.length
          },
          totalConsolidadoR$:
            origem === "oficina"
              ? Number(faturamentoOficina.toFixed(2))
              : origem === "motors"
                ? Number(faturamentoMotors.toFixed(2))
                : Number((faturamentoOficina + faturamentoMotors).toFixed(2))
        };

        toolsUsed.push({
          id: execId,
          toolName: name,
          args,
          status: "EXECUTADO",
          summary: `Faturamento (${periodo}): R$ ${result.totalConsolidadoR$.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
          executedBy: username,
          timestamp: nowIso
        });
        return result;
      }

      if (name === "consultar_lucro") {
        const periodo = String(args.periodo || "mes");
        const paidOrders = orders.filter(
          (o) => o.paymentStatus === "Pago" && o.status !== "Cancelado" && isWithinPeriod(o.updatedAt || o.createdAt, periodo === "comparativo" ? "tudo" : periodo)
        );
        const receitaOficina = paidOrders.reduce((s, o) => s + Number(o.totalValue || 0), 0);
        const custoPecasOficina = paidOrders.reduce((s, o) => {
          const itemsCost = (o.items || []).reduce((acc: number, it: any) => {
            if (it.type !== "PART") return acc;
            const part = parts.find((p) => p.id === it.partId || p.name === it.description);
            const c = Number(it.costPrice || part?.costPrice || Number(it.unitPrice || 0) * 0.6);
            return acc + c * Number(it.quantity || 1);
          }, 0);
          return s + itemsCost;
        }, 0);

        const despesasOficina = transactions
          .filter((t) => t.type === "EXPENSE" && isWithinPeriod(t.date, periodo === "comparativo" ? "tudo" : periodo))
          .reduce((s, t) => s + Number(t.amount || 0), 0);

        const lucroOficina = receitaOficina - custoPecasOficina - despesasOficina;

        const salesFiltered = motorsSales.filter((s) =>
          isWithinPeriod(s.saleDate, periodo === "comparativo" ? "tudo" : periodo)
        );
        const receitaMotors = salesFiltered.reduce((s, x) => s + Number(x.salePrice || 0), 0);
        const compraMotors = salesFiltered.reduce((s, x) => s + Number(x.purchasePrice || 0), 0);
        const despesasMotors = salesFiltered.reduce((s, x) => s + Number(x.totalExpenses || 0), 0);
        const comissoesMotors = salesFiltered.reduce((s, x) => s + Number(x.commissionValue || 0), 0);
        const lucroMotorsLiquido = receitaMotors - compraMotors - despesasMotors - comissoesMotors;

        const result = {
          periodo,
          oficina: {
            receitaR$: Number(receitaOficina.toFixed(2)),
            custoPecasR$: Number(custoPecasOficina.toFixed(2)),
            despesasOperacionaisR$: Number(despesasOficina.toFixed(2)),
            lucroLiquidoR$: Number(lucroOficina.toFixed(2))
          },
          motors: {
            vendasCount: salesFiltered.length,
            receitaVendasR$: Number(receitaMotors.toFixed(2)),
            custoAquisicaoR$: Number(compraMotors.toFixed(2)),
            despesasReformaR$: Number(despesasMotors.toFixed(2)),
            comissoesR$: Number(comissoesMotors.toFixed(2)),
            lucroRealLojaR$: Number(lucroMotorsLiquido.toFixed(2))
          },
          lucroTotalConsolidadoR$: Number((lucroOficina + lucroMotorsLiquido).toFixed(2))
        };

        toolsUsed.push({
          id: execId,
          toolName: name,
          args,
          status: "EXECUTADO",
          summary: `Lucro consolidado (${periodo}): R$ ${result.lucroTotalConsolidadoR$.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
          executedBy: username,
          timestamp: nowIso
        });
        return result;
      }

      if (name === "consultar_despesas") {
        const periodo = String(args.periodo || "mes");
        const expTx = transactions.filter((t) => t.type === "EXPENSE" && isWithinPeriod(t.date, periodo));
        const totalTx = expTx.reduce((s, t) => s + Number(t.amount || 0), 0);
        const contasPagar = accounts.filter((a) => a.kind === "PAGAR" && a.status !== "PAGO");
        const totalContasPagar = contasPagar.reduce((s, a) => s + Number(a.amount || 0), 0);

        const reformasVeiculos = motorsVehicles.flatMap((v) =>
          (v.expenses || []).map((e: any) => ({
            veiculo: `${v.brand} ${v.model} (${v.plate})`,
            categoria: e.category,
            descricao: e.description,
            valor: Number(e.amount || 0),
            data: e.date
          }))
        );
        const totalReformas = reformasVeiculos.reduce((s, r) => s + r.valor, 0);

        const result = {
          periodo,
          totalDespesasLancadasR$: Number(totalTx.toFixed(2)),
          totalContasPagarEmAbertoR$: Number(totalContasPagar.toFixed(2)),
          totalDespesasVeiculosLojaR$: Number(totalReformas.toFixed(2)),
          ultimasDespesas: expTx.slice(0, 8).map((t) => ({
            descricao: t.description,
            categoria: t.category,
            valorR$: Number(t.amount || 0),
            data: t.date
          })),
          contasPagarAbertas: contasPagar.slice(0, 8).map((a) => ({
            titulo: a.title,
            fornecedor: a.partyName,
            valorR$: Number(a.amount || 0),
            vencimento: a.dueDate,
            status: a.status
          }))
        };

        toolsUsed.push({
          id: execId,
          toolName: name,
          args,
          status: "EXECUTADO",
          summary: `Despesas: R$ ${totalTx.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} | Contas em aberto: R$ ${totalContasPagar.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
          executedBy: username,
          timestamp: nowIso
        });
        return result;
      }

      if (name === "listar_ordens_pendentes") {
        const filtro = String(args.filtro || "todas");
        const horasMin = Number(args.horas_minimas || 48);
        const closed = new Set(["Entregue", "Finalizado", "Cancelado"]);
        const activeOrders = orders.filter((o) => !closed.has(o.status));

        const enriched = activeOrders.map((o) => {
          const ref = new Date(o.updatedAt || o.createdAt).getTime();
          const horasSemMov = Number.isNaN(ref) ? 0 : Math.max(0, Math.floor((Date.now() - ref) / 3600000));
          return {
            osNumber: o.osNumber,
            cliente: o.clientName,
            veiculo: `${o.vehicleModel} (${o.vehiclePlate})`,
            status: o.status,
            box: o.boxNumber || "S/ Box",
            mecanico: o.mechanicResponsible || "A definir",
            valorR$: Number(o.totalValue || 0),
            pagamento: o.paymentStatus,
            horasSemAtualizacao: horasSemMov
          };
        });

        let filtered = enriched;
        if (filtro === "paradas") {
          filtered = enriched.filter((o) => o.horasSemAtualizacao >= horasMin);
        } else if (filtro === "aguardando_aprovacao") {
          filtered = enriched.filter(
            (o) => o.status === "Orçamento enviado" || o.status === "Aguardando aprovação" || o.status === "Orçamento"
          );
        } else if (filtro === "em_execucao") {
          filtered = enriched.filter((o) => o.status === "Em serviço" || o.status === "Em Execução");
        }

        const result = {
          filtro,
          totalAtivas: enriched.length,
          quantidadeFiltrada: filtered.length,
          ordens: filtered.slice(0, 20)
        };

        toolsUsed.push({
          id: execId,
          toolName: name,
          args,
          status: "EXECUTADO",
          summary: `${filtered.length} OS encontrada(s) (${filtro})`,
          executedBy: username,
          timestamp: nowIso
        });
        return result;
      }

      if (name === "consultar_estoque") {
        const alvo = String(args.alvo || "ambos");
        const diasMin = Number(args.dias_parado_minimo || 30);

        const pecasCriticas = parts
          .filter((p) => Number(p.stock || 0) <= Number(p.minStock || 2))
          .map((p) => ({
            nome: p.name,
            sku: p.sku,
            saldo: Number(p.stock || 0),
            minimo: Number(p.minStock || 0),
            custoR$: Number(p.costPrice || 0)
          }));

        const disponiveisLoja = motorsVehicles
          .filter((v) => v.status !== "VENDIDO")
          .map((v) => {
            const dias = Math.max(0, Math.floor((Date.now() - new Date(v.entryDate).getTime()) / 86400000));
            const despesas = (v.expenses || []).reduce((acc: number, e: any) => acc + Number(e.amount || 0), 0);
            const custoTotal = Number(v.purchasePrice || 0) + despesas;
            return {
              veiculo: `${v.brand} ${v.model} ${v.year}`,
              placa: v.plate,
              status: v.status,
              diasEmEstoque: Number.isNaN(dias) ? 0 : dias,
              compraR$: Number(v.purchasePrice || 0),
              despesasR$: Number(despesas.toFixed(2)),
              custoTotalR$: Number(custoTotal.toFixed(2)),
              precoPedidoR$: Number(v.askingPrice || 0),
              lucroEstimadoR$: Number((Number(v.askingPrice || 0) - custoTotal).toFixed(2))
            };
          })
          .sort((a, b) => b.diasEmEstoque - a.diasEmEstoque);

        const capitalImobilizado = disponiveisLoja.reduce((s, v) => s + v.custoTotalR$, 0);

        const result = {
          alvo,
          oficinaPecas:
            alvo === "veiculos_loja"
              ? undefined
              : {
                  totalItensCadastrados: parts.length,
                  itensCriticosCount: pecasCriticas.length,
                  itensCriticos: pecasCriticas.slice(0, 15)
                },
          motorsVeiculos:
            alvo === "pecas_oficina"
              ? undefined
              : {
                  totalEmEstoque: disponiveisLoja.length,
                  capitalImobilizadoR$: Number(capitalImobilizado.toFixed(2)),
                  paradosAcimaDoLimite: disponiveisLoja.filter((v) => v.diasEmEstoque >= diasMin),
                  rankingMaisAntigos: disponiveisLoja.slice(0, 10)
                }
        };

        toolsUsed.push({
          id: execId,
          toolName: name,
          args,
          status: "EXECUTADO",
          summary: `${pecasCriticas.length} peça(s) crítica(s) | ${disponiveisLoja.length} veículo(s) na loja`,
          executedBy: username,
          timestamp: nowIso
        });
        return result;
      }

      if (name === "consultar_comissoes_equipe") {
        const setor = String(args.setor || "ambos");
        const mapMec: Record<string, { nome: string; osCount: number; faturamentoR$: number; comissaoR$: number }> = {};

        for (const o of orders) {
          if (o.status === "Cancelado" || o.paymentStatus !== "Pago") continue;
          const mec = o.mechanicResponsible || o.assignedMechanics?.[0];
          if (!mec) continue;
          const emp = employees.find((e) => String(e.name || "").toLowerCase() === String(mec).toLowerCase());
          const rate = Number(emp?.commissionRate || 10) / 100;
          if (!mapMec[mec]) {
            mapMec[mec] = { nome: mec, osCount: 0, faturamentoR$: 0, comissaoR$: 0 };
          }
          mapMec[mec].osCount += 1;
          mapMec[mec].faturamentoR$ += Number(o.totalValue || 0);
          mapMec[mec].comissaoR$ += Number(o.laborValue || o.totalValue || 0) * rate;
        }

        const mapVend: Record<string, { vendedor: string; vendas: number; receitaR$: number; lucroGeradoR$: number; comissaoR$: number }> = {};
        for (const s of motorsSales) {
          const vend = s.salesperson || "Vendedor";
          if (!mapVend[vend]) {
            mapVend[vend] = { vendedor: vend, vendas: 0, receitaR$: 0, lucroGeradoR$: 0, comissaoR$: 0 };
          }
          mapVend[vend].vendas += 1;
          mapVend[vend].receitaR$ += Number(s.salePrice || 0);
          mapVend[vend].lucroGeradoR$ += Number(s.grossProfit || 0);
          mapVend[vend].comissaoR$ += Number(s.commissionValue || 0);
        }

        const result = {
          setor,
          mecanicosOficina: setor === "motors" ? undefined : Object.values(mapMec),
          vendedoresMotors: setor === "oficina" ? undefined : Object.values(mapVend)
        };

        toolsUsed.push({
          id: execId,
          toolName: name,
          args,
          status: "EXECUTADO",
          summary: `Comissões consultadas (${setor})`,
          executedBy: username,
          timestamp: nowIso
        });
        return result;
      }

      if (name === "consultar_clientes_e_cobrancas") {
        const tipo = String(args.tipo || "atrasados");
        const overdueOrders = orders
          .filter((o) => o.paymentStatus !== "Pago" && o.status !== "Cancelado" && ["Pronto", "Entregue", "Finalizado"].includes(o.status))
          .map((o) => ({
            osNumber: o.osNumber,
            cliente: o.clientName,
            telefone: o.clientPhone || "",
            veiculo: `${o.vehicleModel} (${o.vehiclePlate})`,
            valorR$: Number(o.totalValue || 0),
            statusPagamento: o.paymentStatus
          }));

        const pendingBudgets = orders
          .filter((o) => ["Orçamento enviado", "Aguardando aprovação", "Orçamento"].includes(o.status))
          .map((o) => ({
            osNumber: o.osNumber,
            cliente: o.clientName,
            veiculo: `${o.vehicleModel} (${o.vehiclePlate})`,
            valorR$: Number(o.totalValue || 0),
            atualizadoEm: o.updatedAt || o.createdAt
          }));

        const activeLeads = motorsLeads.filter((l) => l.status !== "FECHADO" && l.status !== "PERDIDO");

        const result = {
          tipo,
          totalClientesCadastrados: clientsList.length,
          cobrancasAbertas: overdueOrders.slice(0, 15),
          orcamentosPendentes: pendingBudgets.slice(0, 15),
          agendaProximos: appointments.slice(0, 12),
          leadsLoja: activeLeads.slice(0, 15)
        };

        toolsUsed.push({
          id: execId,
          toolName: name,
          args,
          status: "EXECUTADO",
          summary: `${overdueOrders.length} cobrança(s) | ${pendingBudgets.length} orçamento(s) | ${activeLeads.length} lead(s)`,
          executedBy: username,
          timestamp: nowIso
        });
        return result;
      }

      if (name === "executar_acao_sistema") {
        const acao = String(args.acao || "");
        const titulo = String(args.titulo || "Ação AUREVON AI");
        const descricao = String(args.descricao || "");
        const osNumber = args.osNumber ? String(args.osNumber) : undefined;
        const valor = typeof args.valor === "number" ? args.valor : Number(args.valor || 0);
        const novoStatus = args.novoStatus ? String(args.novoStatus) : undefined;

        const sensitiveActions = new Set([
          "ATUALIZAR_STATUS_OS",
          "APLICAR_DESCONTO_OS",
          "REGISTRAR_PAGAMENTO_OS"
        ]);

        if (sensitiveActions.has(acao)) {
          if ((acao === "APLICAR_DESCONTO_OS" || acao === "REGISTRAR_PAGAMENTO_OS") && !isAdmin) {
            toolsUsed.push({
              id: execId,
              toolName: name,
              args,
              status: "RECUSADO",
              summary: `Ação ${acao} negada para perfil ${authoritativeRole}`,
              executedBy: username,
              timestamp: nowIso
            });
            return {
              autorizado: false,
              erro: `Apenas Dono ou Gerente podem autorizar ${acao}.`
            };
          }

          pendingAction = {
            id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            actionType: acao,
            title: titulo,
            description:
              descricao ||
              `${acao} na OS #${osNumber || "N/A"}${valor ? ` • Valor R$ ${valor.toFixed(2)}` : ""}${novoStatus ? ` • Status: ${novoStatus}` : ""}`,
            payload: { acao, osNumber, valor, novoStatus, titulo, descricao },
            status: "PENDENTE",
            createdAt: nowIso
          };

          toolsUsed.push({
            id: execId,
            toolName: name,
            args,
            status: "AGUARDANDO_CONFIRMACAO",
            summary: `Ação preparada para confirmação humana: ${titulo}`,
            executedBy: username,
            timestamp: nowIso
          });

          return {
            status: "AGUARDANDO_CONFIRMACAO",
            mensagem: "Ação sensível preparada. Solicite que o usuário clique em CONFIRMAR no card abaixo da resposta para gravar no sistema.",
            pendingAction
          };
        }

        // Safe non-destructive actions execute immediately & persist
        if (acao === "CRIAR_NOTIFICACAO") {
          const newNotif = {
            id: `notif-ai-${Date.now()}`,
            title: titulo,
            message: descricao || "Alerta criado pelo AUREVON AI.",
            category: "SISTEMA",
            severity: "INFO",
            relatedPath: "/aurevon-ai",
            readBy: [],
            createdAt: nowIso
          };
          updatedNotifications = [newNotif, ...notifications].slice(0, 150);
          persistTenantKey(db, tenant, "notifications", updatedNotifications);
          void enqueueAndSendPush({
            tenantId: tenant,
            title: titulo,
            body: descricao || "Alerta criado pelo AUREVON AI.",
            notificationType: "SISTEMA",
            targetUrl: "/#/aurevon-ai",
            dedupKey: `ai-notif-${titulo.toLowerCase().slice(0, 32)}`,
            cooldownMinutes: 5
          });
        } else if (acao === "CRIAR_LEMBRETE_AGENDA") {
          const newAppt = {
            id: `appt-ai-${Date.now()}`,
            clientId: "interno",
            clientName: titulo,
            vehiclePlate: osNumber || "AUREVON",
            serviceType: descricao || "Lembrete agendado pela IA",
            date: nowIso.slice(0, 10),
            time: "09:00",
            status: "Confirmado",
            attemptsCount: 0,
            notes: `Criado via AUREVON AI por ${username}`
          };
          updatedAppointments = [...appointments, newAppt];
          persistTenantKey(db, tenant, "appointments", updatedAppointments);
        } else if (acao === "CRIAR_REGRA_MONITORAMENTO") {
          const newRule = {
            id: `rule-ai-${Date.now()}`,
            name: titulo,
            description: descricao || "Regra criada via assistente AUREVON AI.",
            trigger: "OS_PARADA_HORAS",
            thresholdValue: valor > 0 ? valor : 24,
            cooldownHours: 12,
            priority: "WARNING",
            targetRoles: ["Dono", "Gerente"],
            actionType: "NOTIFICAR_E_PUSH",
            active: true,
            lastAlertedKeys: {},
            createdAt: nowIso
          };
          updatedRules = [newRule, ...rules];
          persistTenantKey(db, tenant, "aurevon_rules", updatedRules);
        }

        const logs = resolveCollection<any[]>(db, tenant, "admin_logs", undefined, []);
        persistTenantKey(db, tenant, "admin_logs", [
          {
            id: `log-ai-${Date.now()}`,
            timestamp: nowIso,
            user: `${username} (via AUREVON AI)`,
            action: acao,
            target: titulo,
            details: descricao
          },
          ...logs
        ].slice(0, 400));

        toolsUsed.push({
          id: execId,
          toolName: name,
          args,
          status: "EXECUTADO",
          summary: `${acao}: ${titulo}`,
          executedBy: username,
          timestamp: nowIso
        });

        return { status: "EXECUTADO", acao, titulo };
      }

      return { erro: `Ferramenta desconhecida: ${name}` };
    };

    const systemInstruction = `Você é o ${config.assistantName} (Nível 3 — Assistente Operacional da AUREVON Technology), operando exclusivamente para o tenant "${config.companyDisplayName}" (segmento: ${config.segment}, plano: ${config.planTier}).
Usuário atual: ${username} | Perfil: ${authoritativeRole}.
Personalidade configurada: ${config.personality}.
${config.customInstructions ? `Instruções adicionais do dono: ${config.customInstructions}` : ""}

REGRAS INVIOLÁVEIS:
1. NUNCA invente números, preços, vendas, lucros, comissões, prazos ou quantidade de estoque. Sempre chame as ferramentas reais disponíveis antes de afirmar qualquer dado do negócio.
2. Respeite o perfil do usuário (${authoritativeRole}). Se uma ferramenta retornar autorizado=false por RBAC, informe com educação que apenas Diretoria/Gerência possui acesso.
3. Para alterações em ordens de serviço, descontos ou pagamentos, use executar_acao_sistema e informe claramente quando a ação ficou aguardando confirmação humana na tela.
4. Responda em Português do Brasil, de forma clara, objetiva, estruturada com tópicos curtos e valores formatados em R$ (pt-BR).`;

    const isVercelRuntime = Boolean(process.env.VERCEL);
    const rawHistory = (Array.isArray(history) ? history : [])
      .slice(isVercelRuntime ? -6 : -8)
      .filter((m: any) => m && m.content);
    // Avoid sending the current user message twice when the client appends it before calling /chat
    if (
      rawHistory.length > 0 &&
      rawHistory[rawHistory.length - 1].role !== "assistant" &&
      String(rawHistory[rawHistory.length - 1].content).trim() === message.trim()
    ) {
      rawHistory.pop();
    }
    const geminiHistory = rawHistory.map((m: any) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: String(m.content) }]
    }));

    const contents: any[] = [
      ...geminiHistory,
      { role: "user", parts: [{ text: message }] }
    ];

    let finalReply = "";
    let totalTokensUsed = 0;
    let activeModelUsed = buildGeminiModelPlan()[0];
    const maxRounds = isVercelRuntime ? 2 : 4;

    for (let round = 0; round < maxRounds; round++) {
      if (isVercelRuntime && round > 0 && Date.now() - startedAt > 7800) {
        break;
      }
      const { response, modelUsed } = await generateWithGeminiResilient({
        preferredModel: activeModelUsed,
        contents,
        config: {
          systemInstruction,
          tools: activeDeclarations.length > 0 ? [{ functionDeclarations: activeDeclarations }] : undefined
        }
      });
      activeModelUsed = modelUsed;

      if (response.usageMetadata?.totalTokenCount) {
        totalTokensUsed += response.usageMetadata.totalTokenCount;
      }

      const calls = response.functionCalls;
      if (!calls || calls.length === 0) {
        finalReply = (response.text || "").trim();
        break;
      }

      if (response.candidates?.[0]?.content) {
        contents.push(response.candidates[0].content);
      }

      const responseParts: any[] = [];
      for (const call of calls) {
        const callName = call.name || "";
        const callArgs = (call.args || {}) as Record<string, any>;
        const rawResult = executeTool(callName, callArgs);
        const cleanResult = JSON.parse(JSON.stringify(rawResult));
        responseParts.push({
          functionResponse: {
            id: call.id,
            name: callName,
            response: { result: cleanResult }
          }
        });
      }
      contents.push({ role: "user", parts: responseParts });
    }

    if (!finalReply) {
      finalReply = "Consulta concluída nos dados operacionais. Caso precise de outro recorte, informe o período ou setor desejado.";
    }

    if (totalTokensUsed === 0) {
      totalTokensUsed = Math.ceil((message.length + finalReply.length) / 3) + toolsUsed.length * 180;
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    const prevLog = Array.isArray(currentUsage.dailyLog) ? [...currentUsage.dailyLog] : [];
    const existingDayIdx = prevLog.findIndex((d: any) => d.date === todayKey);
    if (existingDayIdx >= 0) {
      prevLog[existingDayIdx] = {
        date: todayKey,
        messages: Number(prevLog[existingDayIdx].messages || 0) + 1,
        toolCalls: Number(prevLog[existingDayIdx].toolCalls || 0) + toolsUsed.length,
        tokens: Number(prevLog[existingDayIdx].tokens || 0) + totalTokensUsed
      };
    } else {
      prevLog.push({ date: todayKey, messages: 1, toolCalls: toolsUsed.length, tokens: totalTokensUsed });
    }

    const usageUpdate = {
      totalMessages: Number(currentUsage.totalMessages || 0) + 1,
      totalToolCalls: Number(currentUsage.totalToolCalls || 0) + toolsUsed.length,
      totalTokensEstimated: Number(currentUsage.totalTokensEstimated || 0) + totalTokensUsed,
      totalErrors: Number(currentUsage.totalErrors || 0),
      estimatedCostBrl: Number(
        (Number(currentUsage.estimatedCostBrl || 0) + (totalTokensUsed / 1000) * 0.0045).toFixed(4)
      ),
      lastResetAt: currentUsage.lastResetAt || new Date().toISOString(),
      dailyLog: prevLog.slice(-30)
    };
    persistTenantKey(db, tenant, "aurevon_usage", usageUpdate);

    res.json({
      reply: finalReply,
      toolsUsed,
      pendingAction,
      usageUpdate,
      updatedNotifications,
      updatedAppointments,
      updatedRules,
      model: activeModelUsed,
      elapsedMs: Date.now() - startedAt
    });
  } catch (error: any) {
    console.error("AUREVON AI Chat Error:", error);
    res.status(500).json({ error: formatGeminiError(error) });
  }
});

app.post("/api/aurevon/confirm-action", authMw.requireOrgContext, async (req: AuthenticatedRequest, res) => {
  try {
    const {
      approved,
      pendingAction,
      snapshotOrders
    } = req.body || {};

    if (!pendingAction || !pendingAction.payload) {
      return res.status(400).json({ error: "Ação pendente inválida." });
    }

    const tenant = req.auth!.organizationId!;
    const username = req.auth!.displayName;
    const authoritativeRole = req.auth!.role;
    const db = {};
    const isAdmin = isServerAdminRole(authoritativeRole);
    const nowIso = new Date().toISOString();

    if (!approved) {
      const logs = resolveCollection<any[]>(db, tenant, "admin_logs", undefined, []);
      persistTenantKey(db, tenant, "admin_logs", [
        {
          id: `log-ai-rej-${Date.now()}`,
          timestamp: nowIso,
          user: username,
          action: "ACAO_IA_RECUSADA",
          target: pendingAction.title || pendingAction.actionType,
          details: "Usuário recusou a execução sugerida pelo AUREVON AI."
        },
        ...logs
      ].slice(0, 400));

      return res.json({
        success: true,
        status: "RECUSADO",
        message: "Ação recusada e registrada em auditoria sem alterar os dados."
      });
    }

    const { acao, osNumber, valor, novoStatus } = pendingAction.payload;
    if ((acao === "APLICAR_DESCONTO_OS" || acao === "REGISTRAR_PAGAMENTO_OS") && !isAdmin) {
      return res.status(403).json({
        error: `Acesso negado: perfil "${authoritativeRole}" não pode confirmar alterações financeiras.`
      });
    }

    const orders: any[] = resolveCollection(db, tenant, "orders", snapshotOrders, []);
    const cleanNum = String(osNumber || "").replace(/^#/, "").trim();
    const idx = orders.findIndex((o) => String(o.osNumber || "").replace(/^#/, "").trim() === cleanNum);
    if (idx < 0) {
      return res.status(404).json({ error: `Ordem de Serviço #${osNumber || ""} não encontrada.` });
    }

    const targetOrder = { ...orders[idx] };
    let auditDetail = "";

    if (acao === "ATUALIZAR_STATUS_OS" && novoStatus) {
      const prev = targetOrder.status;
      targetOrder.status = novoStatus;
      targetOrder.updatedAt = nowIso;
      auditDetail = `Status OS #${targetOrder.osNumber}: "${prev}" -> "${novoStatus}"`;
    } else if (acao === "APLICAR_DESCONTO_OS" && valor > 0) {
      const currentTotal = Number(targetOrder.totalValue || 0);
      const nextDiscount = Number(targetOrder.discount || 0) + Number(valor);
      targetOrder.discount = nextDiscount;
      targetOrder.totalValue = Math.max(0, currentTotal - Number(valor));
      targetOrder.updatedAt = nowIso;
      auditDetail = `Desconto de R$ ${Number(valor).toFixed(2)} aplicado na OS #${targetOrder.osNumber}. Novo total: R$ ${targetOrder.totalValue.toFixed(2)}`;
    } else if (acao === "REGISTRAR_PAGAMENTO_OS") {
      targetOrder.paymentStatus = "Pago";
      targetOrder.updatedAt = nowIso;
      auditDetail = `Pagamento confirmado na OS #${targetOrder.osNumber} (R$ ${Number(targetOrder.totalValue || 0).toFixed(2)})`;
    } else {
      return res.status(400).json({ error: "Parâmetros insuficientes para executar a ação confirmada." });
    }

    targetOrder.timeline = [
      ...(targetOrder.timeline || []),
      {
        id: `tl-ai-${Date.now()}`,
        action: `AUREVON AI (${acao})`,
        description: auditDetail,
        user: `${username} (Confirmado)`,
        role: authoritativeRole,
        timestamp: nowIso
      }
    ];

    const updatedOrders = [...orders];
    updatedOrders[idx] = targetOrder;
    persistTenantKey(db, tenant, "orders", updatedOrders);

    const logs = resolveCollection<any[]>(db, tenant, "admin_logs", undefined, []);
    persistTenantKey(db, tenant, "admin_logs", [
      {
        id: `log-ai-ok-${Date.now()}`,
        timestamp: nowIso,
        user: username,
        action: `ACAO_IA_CONFIRMADA:${acao}`,
        target: `OS #${targetOrder.osNumber}`,
        details: auditDetail
      },
      ...logs
    ].slice(0, 400));

    res.json({
      success: true,
      status: "CONFIRMADO",
      message: auditDetail,
      updatedOrders
    });
  } catch (error: any) {
    console.error("AUREVON Confirm Action Error:", error);
    res.status(500).json({ error: error.message || "Erro ao confirmar ação." });
  }
});

// ============================================================
// AUREVON AI — REAL MOBILE WEB PUSH & FCM SERVICE
// ============================================================

type PushCategory =
  | "PATIO"
  | "FINANCEIRO"
  | "ESTOQUE"
  | "QUALIDADE"
  | "MECANICO"
  | "RESUMO_DIARIO"
  | "SISTEMA";

type PushDeliveryState =
  | "ENFILEIRADA"
  | "ACEITA_PROVEDOR_PUSH"
  | "CONFIRMADA_SW"
  | "ABERTA_PELO_USUARIO"
  | "TOKEN_INVALIDO"
  | "FALHA";

interface StoredPushDevice {
  id: string;
  tenant_id: string;
  user_id: string;
  user_name?: string;
  user_role: string;
  device_name: string;
  platform: "android" | "ios" | "desktop" | "unknown";
  channel: "WEB_PUSH" | "FCM_WEB" | "PWA_MOBILE";
  push_subscription?: {
    endpoint: string;
    expirationTime?: number | null;
    keys: {
      p256dh: string;
      auth: string;
    };
  };
  fcm_token?: string;
  endpoint_preview: string;
  is_active: boolean;
  created_at: string;
  last_used_at?: string;
}

interface StoredPushLog {
  id: string;
  tenant_id: string;
  user_id: string;
  device_id?: string;
  device_name?: string;
  notification_title: string;
  notification_body: string;
  notification_type: PushCategory;
  target_url: string;
  delivery_status: PushDeliveryState;
  provider?: "WEB_PUSH_FCM" | "FCM_ADMIN" | "NENHUM";
  provider_status_code?: number;
  attempts: number;
  error_message?: string;
  dedup_key?: string;
  created_at: string;
  delivered_at?: string;
}

interface StoredNotificationPref {
  id: string;
  tenant_id: string;
  user_id: string;
  notification_type: PushCategory;
  push_enabled: boolean;
  updated_at: string;
}

const PUSH_CATEGORIES: PushCategory[] = [
  "PATIO",
  "FINANCEIRO",
  "ESTOQUE",
  "QUALIDADE",
  "MECANICO",
  "RESUMO_DIARIO",
  "SISTEMA"
];

let cachedVapidConfig: { publicKey: string; privateKey: string; subject: string } | null = null;

function getOrInitVapidConfig() {
  if (cachedVapidConfig) return cachedVapidConfig;

  const clean = (v?: string) => String(v || "").trim().replace(/^["']|["']$/g, "").trim();
  const envPub = clean(process.env.VAPID_PUBLIC_KEY);
  const envPriv = clean(process.env.VAPID_PRIVATE_KEY);
  let subject = clean(process.env.VAPID_SUBJECT) || "mailto:contato@aurevon.tech";
  if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) {
    subject = subject.includes("@") ? `mailto:${subject}` : "mailto:contato@aurevon.tech";
  }

  if (envPub && envPriv) {
    try {
      webpush.setVapidDetails(subject, envPub, envPriv);
      cachedVapidConfig = { publicKey: envPub, privateKey: envPriv, subject };
      return cachedVapidConfig;
    } catch (vapidErr) {
      console.warn("Invalid VAPID_* env keys ignored; falling back to ephemeral in-memory keys:", vapidErr);
    }
  }

  // Generate ephemeral VAPID keys ONLY in memory (never persisted inside JSON files)
  const generated = webpush.generateVAPIDKeys();
  console.warn("[AUREVON Push] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY ausentes; usando par temporário em memória.");
  webpush.setVapidDetails(subject, generated.publicKey, generated.privateKey);
  cachedVapidConfig = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject
  };
  return cachedVapidConfig;
}

function maskEndpoint(endpoint?: string, fcmToken?: string): string {
  if (endpoint) {
    try {
      const u = new URL(endpoint);
      const tail = endpoint.slice(-10);
      return `${u.hostname}/...${tail}`;
    } catch {
      return `endpoint/...${endpoint.slice(-8)}`;
    }
  }
  if (fcmToken) {
    return `fcm:...${fcmToken.slice(-10)}`;
  }
  return "sem-endpoint";
}

function sanitizeDeviceForClient(d: StoredPushDevice) {
  return {
    id: d.id,
    tenant_id: d.tenant_id,
    user_id: d.user_id,
    user_name: d.user_name || d.user_id,
    user_role: d.user_role,
    device_name: d.device_name,
    platform: d.platform,
    channel: d.channel,
    endpoint_preview: d.endpoint_preview || maskEndpoint(d.push_subscription?.endpoint, d.fcm_token),
    has_fcm_token: Boolean(d.fcm_token),
    is_active: d.is_active,
    created_at: d.created_at,
    last_used_at: d.last_used_at
  };
}

function getPushDevices(db: Record<string, any>): StoredPushDevice[] {
  return Array.isArray(db["_aurevon_push_devices"]) ? db["_aurevon_push_devices"] : [];
}

function savePushDevices(db: Record<string, any>, devices: StoredPushDevice[]) {
  db["_aurevon_push_devices"] = devices;
  writePushDb(db);
}

function getPushLogs(db: Record<string, any>): StoredPushLog[] {
  return Array.isArray(db["_aurevon_push_logs"]) ? db["_aurevon_push_logs"] : [];
}

function savePushLogs(db: Record<string, any>, logs: StoredPushLog[]) {
  db["_aurevon_push_logs"] = logs.slice(0, 250);
  writePushDb(db);
}

function getPushPreferences(db: Record<string, any>): StoredNotificationPref[] {
  return Array.isArray(db["_aurevon_push_preferences"]) ? db["_aurevon_push_preferences"] : [];
}

function savePushPreferences(db: Record<string, any>, prefs: StoredNotificationPref[]) {
  db["_aurevon_push_preferences"] = prefs;
  writePushDb(db);
}

function isUserPushCategoryEnabled(
  prefs: StoredNotificationPref[],
  tenantId: string,
  userId: string,
  category: PushCategory
): boolean {
  const match = prefs.find(
    (p) =>
      p.tenant_id === tenantId &&
      p.user_id.toLowerCase() === userId.toLowerCase() &&
      p.notification_type === category
  );
  return match ? Boolean(match.push_enabled) : true;
}

async function sendViaFcmIfConfigured(
  fcmToken: string,
  payload: { title: string; body: string; url: string; logId: string; category: string }
): Promise<{ ok: boolean; statusCode?: number; invalidToken?: boolean; error?: string }> {
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (saRaw) {
    try {
      const sa = JSON.parse(saRaw);
      const nowSec = Math.floor(Date.now() / 1000);
      const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
      const claim = Buffer.from(
        JSON.stringify({
          iss: sa.client_email,
          scope: "https://www.googleapis.com/auth/firebase.messaging",
          aud: "https://oauth2.googleapis.com/token",
          iat: nowSec,
          exp: nowSec + 3600
        })
      ).toString("base64url");
      const signer = crypto.createSign("RSA-SHA256");
      signer.update(`${header}.${claim}`);
      const sig = signer.sign(sa.private_key, "base64url");
      const assertion = `${header}.${claim}.${sig}`;

      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(assertion)}`
      });
      const tokenJson: any = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson.access_token) {
        return { ok: false, statusCode: tokenRes.status, error: tokenJson.error_description || "Falha OAuth2 FCM" };
      }

      const fcmRes = await fetch(
        `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenJson.access_token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: {
              token: fcmToken,
              notification: {
                title: payload.title,
                body: payload.body
              },
              data: {
                url: payload.url,
                logId: payload.logId,
                category: payload.category
              },
              webpush: {
                fcm_options: {
                  link: payload.url
                }
              }
            }
          })
        }
      );

      if (fcmRes.ok) {
        return { ok: true, statusCode: fcmRes.status };
      }
      const errBody = await fcmRes.text();
      const invalid = fcmRes.status === 404 || errBody.includes("UNREGISTERED");
      return { ok: false, statusCode: fcmRes.status, invalidToken: invalid, error: errBody.slice(0, 220) };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Erro FCM HTTP v1" };
    }
  }

  const legacyKey = process.env.FIREBASE_SERVER_KEY;
  if (legacyKey) {
    try {
      const legacyRes = await fetch("https://fcm.googleapis.com/fcm/send", {
        method: "POST",
        headers: {
          Authorization: `key=${legacyKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          to: fcmToken,
          notification: {
            title: payload.title,
            body: payload.body,
            icon: "/pwa-192x192.png",
            click_action: payload.url
          },
          data: {
            url: payload.url,
            logId: payload.logId,
            category: payload.category
          }
        })
      });
      const json: any = await legacyRes.json().catch(() => ({}));
      const resultItem = Array.isArray(json.results) ? json.results[0] : null;
      if (legacyRes.ok && (!resultItem || !resultItem.error)) {
        return { ok: true, statusCode: legacyRes.status };
      }
      const errName = resultItem?.error || `HTTP ${legacyRes.status}`;
      const invalid = errName === "NotRegistered" || errName === "InvalidRegistration";
      return { ok: false, statusCode: legacyRes.status, invalidToken: invalid, error: errName };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Erro FCM legacy" };
    }
  }

  return {
    ok: false,
    error: "Nenhuma inscrição Web Push VAPID encontrada e FIREBASE_SERVICE_ACCOUNT_JSON não configurado no servidor."
  };
}

async function deliverSinglePushLog(logId: string) {
  const db = readPushDb();
  const logs = getPushLogs(db);
  const logIdx = logs.findIndex((l) => l.id === logId);
  if (logIdx < 0) return;

  const logEntry = logs[logIdx];
  const devices = getPushDevices(db);
  const devIdx = devices.findIndex((d) => d.id === logEntry.device_id);
  const device = devIdx >= 0 ? devices[devIdx] : undefined;

  if (!device || !device.is_active) {
    logs[logIdx] = {
      ...logEntry,
      delivery_status: "TOKEN_INVALIDO",
      error_message: "Dispositivo inativo ou removido antes do disparo."
    };
    savePushLogs(db, logs);
    return;
  }

  getOrInitVapidConfig();

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const nowIso = new Date().toISOString();
    try {
      if (device.push_subscription?.endpoint && device.push_subscription?.keys?.p256dh) {
        const pushPayload = JSON.stringify({
          title: logEntry.notification_title,
          body: logEntry.notification_body,
          icon: "/pwa-192x192.png",
          badge: "/pwa-badge-96x96.png",
          tag: `aurevon-${logEntry.notification_type}-${logEntry.dedup_key || logEntry.id}`,
          url: logEntry.target_url,
          logId: logEntry.id,
          category: logEntry.notification_type,
          data: {
            url: logEntry.target_url,
            logId: logEntry.id,
            category: logEntry.notification_type
          }
        });

        const response = await webpush.sendNotification(device.push_subscription, pushPayload, {
          TTL: 86400,
          urgency: logEntry.notification_type === "FINANCEIRO" || logEntry.notification_type === "PATIO" ? "high" : "normal"
        });

        const freshDb = readPushDb();
        const freshLogs = getPushLogs(freshDb);
        const targetIdx = freshLogs.findIndex((l) => l.id === logId);
        if (targetIdx >= 0 && freshLogs[targetIdx].delivery_status === "ENFILEIRADA") {
          freshLogs[targetIdx] = {
            ...freshLogs[targetIdx],
            delivery_status: "ACEITA_PROVEDOR_PUSH",
            provider: "WEB_PUSH_FCM",
            provider_status_code: response.statusCode || 201,
            attempts: attempt,
            error_message: undefined
          };
          savePushLogs(freshDb, freshLogs);
        }

        const freshDevices = getPushDevices(freshDb);
        const fDevIdx = freshDevices.findIndex((d) => d.id === device.id);
        if (fDevIdx >= 0) {
          freshDevices[fDevIdx] = { ...freshDevices[fDevIdx], last_used_at: nowIso };
          savePushDevices(freshDb, freshDevices);
        }
        return;
      }

      if (device.fcm_token) {
        const fcmResult = await sendViaFcmIfConfigured(device.fcm_token, {
          title: logEntry.notification_title,
          body: logEntry.notification_body,
          url: logEntry.target_url,
          logId: logEntry.id,
          category: logEntry.notification_type
        });

        const freshDb = readPushDb();
        const freshLogs = getPushLogs(freshDb);
        const targetIdx = freshLogs.findIndex((l) => l.id === logId);
        if (fcmResult.ok) {
          if (targetIdx >= 0) {
            freshLogs[targetIdx] = {
              ...freshLogs[targetIdx],
              delivery_status: "ACEITA_PROVEDOR_PUSH",
              provider: "FCM_ADMIN",
              provider_status_code: fcmResult.statusCode || 200,
              attempts: attempt
            };
            savePushLogs(freshDb, freshLogs);
          }
          const freshDevices = getPushDevices(freshDb);
          const fDevIdx = freshDevices.findIndex((d) => d.id === device.id);
          if (fDevIdx >= 0) {
            freshDevices[fDevIdx] = { ...freshDevices[fDevIdx], last_used_at: nowIso };
            savePushDevices(freshDb, freshDevices);
          }
          return;
        }

        if (fcmResult.invalidToken) {
          const freshDevices = getPushDevices(freshDb);
          const fDevIdx = freshDevices.findIndex((d) => d.id === device.id);
          if (fDevIdx >= 0) {
            freshDevices[fDevIdx] = { ...freshDevices[fDevIdx], is_active: false };
            savePushDevices(freshDb, freshDevices);
          }
          if (targetIdx >= 0) {
            freshLogs[targetIdx] = {
              ...freshLogs[targetIdx],
              delivery_status: "TOKEN_INVALIDO",
              provider: "FCM_ADMIN",
              provider_status_code: fcmResult.statusCode,
              attempts: attempt,
              error_message: fcmResult.error
            };
            savePushLogs(freshDb, freshLogs);
          }
          return;
        }

        throw new Error(fcmResult.error || "Falha no provedor FCM");
      }

      throw new Error("Dispositivo sem inscrição Web Push ou token FCM válido.");
    } catch (err: any) {
      const statusCode = Number(err?.statusCode || err?.status || 0) || undefined;
      const isGone = statusCode === 404 || statusCode === 410;
      const isTransient = !isGone && (statusCode === 429 || (statusCode && statusCode >= 500) || !statusCode);

      if (isGone) {
        const freshDb = readPushDb();
        const freshDevices = getPushDevices(freshDb);
        const fDevIdx = freshDevices.findIndex((d) => d.id === device.id);
        if (fDevIdx >= 0) {
          freshDevices[fDevIdx] = { ...freshDevices[fDevIdx], is_active: false };
          savePushDevices(freshDb, freshDevices);
        }
        const freshLogs = getPushLogs(freshDb);
        const targetIdx = freshLogs.findIndex((l) => l.id === logId);
        if (targetIdx >= 0) {
          freshLogs[targetIdx] = {
            ...freshLogs[targetIdx],
            delivery_status: "TOKEN_INVALIDO",
            provider: "WEB_PUSH_FCM",
            provider_status_code: statusCode,
            attempts: attempt,
            error_message: "Inscrição expirada ou revogada pelo aparelho (HTTP 404/410)."
          };
          savePushLogs(freshDb, freshLogs);
        }
        return;
      }

      if (isTransient && attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
        continue;
      }

      const freshDb = readPushDb();
      const freshLogs = getPushLogs(freshDb);
      const targetIdx = freshLogs.findIndex((l) => l.id === logId);
      if (targetIdx >= 0) {
        freshLogs[targetIdx] = {
          ...freshLogs[targetIdx],
          delivery_status: "FALHA",
          provider: device.push_subscription ? "WEB_PUSH_FCM" : "FCM_ADMIN",
          provider_status_code: statusCode,
          attempts: attempt,
          error_message: String(err?.body || err?.message || "Falha ao enviar push ao provedor.")
        };
        savePushLogs(freshDb, freshLogs);
      }
      return;
    }
  }
}

async function enqueueAndSendPush(params: {
  tenantId: string;
  userId?: string;
  targetDeviceId?: string;
  targetRoles?: string[];
  title: string;
  body: string;
  notificationType: PushCategory;
  targetUrl?: string;
  dedupKey?: string;
  cooldownMinutes?: number;
  ignorePreferences?: boolean;
}) {
  const tenantId = sanitizeTenantId(params.tenantId);
  if (!tenantId || isOrgSuspended(tenantId)) {
    return { enqueued: 0, skippedDedup: 0, logs: [] };
  }
  const db = readPushDb();
  const devices = getPushDevices(db);
  const prefs = getPushPreferences(db);
  const existingLogs = getPushLogs(db);
  const nowMs = Date.now();
  const nowIso = new Date().toISOString();
  const targetUrl = params.targetUrl || "/#/aurevon-ai";
  const cooldownMs = Math.max(0, Number(params.cooldownMinutes || 0)) * 60000;

  let eligible = devices.filter((d) => d.tenant_id === tenantId && d.is_active);
  if (params.targetDeviceId) {
    eligible = eligible.filter((d) => d.id === params.targetDeviceId);
  }
  if (params.userId) {
    const uid = params.userId.toLowerCase();
    eligible = eligible.filter((d) => d.user_id.toLowerCase() === uid);
  }
  if (Array.isArray(params.targetRoles) && params.targetRoles.length > 0) {
    const allowed = new Set(params.targetRoles.map((r) => r.toLowerCase()));
    eligible = eligible.filter((d) => allowed.has(String(d.user_role || "").toLowerCase()));
  }
  if (!params.ignorePreferences) {
    eligible = eligible.filter((d) =>
      isUserPushCategoryEnabled(prefs, tenantId, d.user_id, params.notificationType)
    );
  }

  if (eligible.length === 0) {
    const noDeviceLog: StoredPushLog = {
      id: `push-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenant_id: tenantId,
      user_id: params.userId || "sistema",
      notification_title: params.title,
      notification_body: params.body,
      notification_type: params.notificationType,
      target_url: targetUrl,
      delivery_status: "FALHA",
      provider: "NENHUM",
      attempts: 0,
      error_message: "Nenhum aparelho ativo com esta categoria habilitada foi encontrado.",
      dedup_key: params.dedupKey,
      created_at: nowIso
    };
    savePushLogs(db, [noDeviceLog, ...existingLogs]);
    return { enqueued: 0, skippedDedup: 0, logs: [noDeviceLog] };
  }

  const newLogs: StoredPushLog[] = [];
  let skippedDedup = 0;

  for (const dev of eligible) {
    if (params.dedupKey && cooldownMs > 0) {
      const recentlySent = existingLogs.find(
        (l) =>
          l.tenant_id === tenantId &&
          l.device_id === dev.id &&
          l.dedup_key === params.dedupKey &&
          l.delivery_status !== "FALHA" &&
          l.delivery_status !== "TOKEN_INVALIDO" &&
          nowMs - new Date(l.created_at).getTime() < cooldownMs
      );
      if (recentlySent) {
        skippedDedup++;
        continue;
      }
    }

    const logItem: StoredPushLog = {
      id: `push-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tenant_id: tenantId,
      user_id: dev.user_id,
      device_id: dev.id,
      device_name: dev.device_name,
      notification_title: params.title,
      notification_body: params.body,
      notification_type: params.notificationType,
      target_url: targetUrl,
      delivery_status: "ENFILEIRADA",
      attempts: 0,
      dedup_key: params.dedupKey,
      created_at: nowIso
    };
    newLogs.push(logItem);
  }

  if (newLogs.length > 0) {
    savePushLogs(db, [...newLogs, ...existingLogs]);
    await Promise.all(newLogs.map((item) => deliverSinglePushLog(item.id)));
  }

  const latestLogs = getPushLogs(readPushDb()).filter((l) => newLogs.some((n) => n.id === l.id));
  return { enqueued: newLogs.length, skippedDedup, logs: latestLogs };
}

// Public VAPID key endpoint (NEVER exposes privateKey)
app.get("/api/push/public-key", (req, res) => {
  try {
    const cfg = getOrInitVapidConfig();
    res.json({
      publicKey: cfg.publicKey,
      vapidSubject: cfg.subject,
      fcmWebConfigured: Boolean(process.env.VITE_FIREBASE_VAPID_KEY),
      fcmServerConfigured: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVER_KEY)
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Erro ao obter chave pública Web Push." });
  }
});

// List registered physical devices (strictly authenticated & org-scoped; redacted)
app.get("/api/push/devices", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  const tenantId = req.auth!.organizationId!;
  const userId = req.auth!.username;
  const isAdmin = isServerAdminRole(req.auth!.role);
  const db = readPushDb();

  let list = getPushDevices(db).filter((d) => d.tenant_id === tenantId);
  if (!isAdmin) {
    list = list.filter((d) => d.user_id.toLowerCase() === userId.toLowerCase());
  }
  res.json(list.map(sanitizeDeviceForClient));
});

// Register or refresh a physical device subscription (strictly org-scoped)
app.post("/api/push/register", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  try {
    const {
      device_name = "Dispositivo",
      platform = "unknown",
      channel = "WEB_PUSH",
      push_subscription,
      fcm_token
    } = req.body || {};

    if (!push_subscription?.endpoint && !fcm_token) {
      return res.status(400).json({
        error: "É necessário fornecer push_subscription (Web Push) ou fcm_token válido."
      });
    }

    const tenantId = req.auth!.organizationId!;
    const cleanUserId = req.auth!.username;
    const authoritativeRole = req.auth!.role;
    const db = readPushDb();
    const devices = getPushDevices(db);
    const nowIso = new Date().toISOString();
    const endpointStr = push_subscription?.endpoint ? String(push_subscription.endpoint) : "";

    const existingIdx = devices.findIndex(
      (d) =>
        d.tenant_id === tenantId &&
        ((endpointStr && d.push_subscription?.endpoint === endpointStr) ||
          (fcm_token && d.fcm_token === String(fcm_token)) ||
          (d.user_id.toLowerCase() === cleanUserId.toLowerCase() && d.device_name === device_name))
    );

    const record: StoredPushDevice = {
      id: existingIdx >= 0 ? devices[existingIdx].id : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenant_id: tenantId,
      user_id: cleanUserId,
      user_name: req.auth!.displayName,
      user_role: authoritativeRole,
      device_name: String(device_name).slice(0, 80),
      platform: ["android", "ios", "desktop"].includes(platform) ? platform : "unknown",
      channel: ["WEB_PUSH", "FCM_WEB", "PWA_MOBILE"].includes(channel) ? channel : "WEB_PUSH",
      push_subscription: push_subscription?.endpoint
        ? {
            endpoint: String(push_subscription.endpoint),
            expirationTime: push_subscription.expirationTime ?? null,
            keys: {
              p256dh: String(push_subscription.keys?.p256dh || ""),
              auth: String(push_subscription.keys?.auth || "")
            }
          }
        : existingIdx >= 0
          ? devices[existingIdx].push_subscription
          : undefined,
      fcm_token: fcm_token
        ? String(fcm_token)
        : existingIdx >= 0
          ? devices[existingIdx].fcm_token
          : undefined,
      endpoint_preview: maskEndpoint(endpointStr || devices[existingIdx]?.push_subscription?.endpoint, fcm_token),
      is_active: true,
      created_at: existingIdx >= 0 ? devices[existingIdx].created_at : nowIso,
      last_used_at: nowIso
    };

    const nextDevices =
      existingIdx >= 0
        ? devices.map((d, idx) => (idx === existingIdx ? record : d))
        : [record, ...devices];
    savePushDevices(db, nextDevices);

    res.json({
      success: true,
      device: sanitizeDeviceForClient(record)
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Erro ao registrar dispositivo push." });
  }
});

app.patch("/api/push/devices/:id", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const tenantId = req.auth!.organizationId!;
  const db = readPushDb();
  const devices = getPushDevices(db);
  const idx = devices.findIndex((d) => d.id === id && d.tenant_id === tenantId);
  if (idx < 0) {
    return res.status(404).json({ error: "Dispositivo não encontrado nesta oficina." });
  }
  const updated: StoredPushDevice = {
    ...devices[idx],
    is_active: typeof req.body?.is_active === "boolean" ? req.body.is_active : !devices[idx].is_active,
    device_name: typeof req.body?.device_name === "string" && req.body.device_name.trim()
      ? req.body.device_name.trim().slice(0, 80)
      : devices[idx].device_name
  };
  devices[idx] = updated;
  savePushDevices(db, devices);
  res.json({ success: true, device: sanitizeDeviceForClient(updated) });
});

app.delete("/api/push/devices/:id", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const tenantId = req.auth!.organizationId!;
  const db = readPushDb();
  const devices = getPushDevices(db);
  const exists = devices.some((d) => d.id === id && d.tenant_id === tenantId);
  if (!exists) {
    return res.status(404).json({ error: "Dispositivo não encontrado." });
  }
  const next = devices.filter((d) => !(d.id === id && d.tenant_id === tenantId));
  savePushDevices(db, next);
  res.json({ success: true });
});

// Notification preferences per user & category (strictly org-scoped)
app.get("/api/push/preferences", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  const tenantId = req.auth!.organizationId!;
  const userId = req.auth!.username;
  const db = readPushDb();
  const prefs = getPushPreferences(db);
  const nowIso = new Date().toISOString();

  const resolved: StoredNotificationPref[] = PUSH_CATEGORIES.map((cat) => {
    const found = prefs.find(
      (p) =>
        p.tenant_id === tenantId &&
        p.user_id.toLowerCase() === userId.toLowerCase() &&
        p.notification_type === cat
    );
    return (
      found || {
        id: `pref-${tenantId}-${userId}-${cat}`,
        tenant_id: tenantId,
        user_id: userId,
        notification_type: cat,
        push_enabled: true,
        updated_at: nowIso
      }
    );
  });

  res.json(resolved);
});

app.post("/api/push/preferences", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  const { notification_type, push_enabled } = req.body || {};

  if (!PUSH_CATEGORIES.includes(notification_type)) {
    return res.status(400).json({ error: "Categoria de notificação inválida." });
  }

  const tenantId = req.auth!.organizationId!;
  const cleanUser = req.auth!.username;
  const db = readPushDb();
  const prefs = getPushPreferences(db);
  const nowIso = new Date().toISOString();

  const idx = prefs.findIndex(
    (p) =>
      p.tenant_id === tenantId &&
      p.user_id.toLowerCase() === cleanUser.toLowerCase() &&
      p.notification_type === notification_type
  );

  const item: StoredNotificationPref = {
    id: idx >= 0 ? prefs[idx].id : `pref-${Date.now()}-${notification_type}`,
    tenant_id: tenantId,
    user_id: cleanUser,
    notification_type,
    push_enabled: Boolean(push_enabled),
    updated_at: nowIso
  };

  if (idx >= 0) {
    prefs[idx] = item;
  } else {
    prefs.push(item);
  }
  savePushPreferences(db, prefs);
  res.json({ success: true, preference: item });
});

// Delivery logs history (strictly org-scoped)
app.get("/api/push/logs", authMw.requireOrgContext, (req: AuthenticatedRequest, res) => {
  const tenantId = req.auth!.organizationId!;
  const db = readPushDb();
  const logs = getPushLogs(db).filter((l) => l.tenant_id === tenantId);
  res.json(logs.slice(0, 80));
});

// Real Push Dispatch Endpoint (strictly org-scoped)
app.post("/api/push/send", authMw.requireOrgContext, async (req: AuthenticatedRequest, res) => {
  try {
    const {
      user_id,
      target_device_id,
      target_roles,
      title,
      body,
      notification_type = "SISTEMA",
      target_url = "/#/aurevon-ai",
      dedup_key,
      cooldown_minutes = 0,
      ignore_preferences = false,
      delay_seconds = 0
    } = req.body || {};

    if (!title || !body) {
      return res.status(400).json({ error: "Título e mensagem são obrigatórios para enviar notificação push." });
    }

    const tenantId = req.auth!.organizationId!;
    const delayMs = Math.min(15, Math.max(0, Number(delay_seconds || 0))) * 1000;
    const category: PushCategory = PUSH_CATEGORIES.includes(notification_type)
      ? notification_type
      : "SISTEMA";

    if (delayMs > 0) {
      setTimeout(() => {
        void enqueueAndSendPush({
          tenantId,
          userId: user_id,
          targetDeviceId: target_device_id,
          targetRoles: target_roles,
          title: String(title),
          body: String(body),
          notificationType: category,
          targetUrl: String(target_url),
          dedupKey: dedup_key ? String(dedup_key) : undefined,
          cooldownMinutes: Number(cooldown_minutes || 0),
          ignorePreferences: Boolean(ignore_preferences)
        });
      }, delayMs);

      return res.json({
        success: true,
        scheduled: true,
        delaySeconds: delayMs / 1000,
        message: `Notificação agendada para disparo em ${delayMs / 1000}s.`
      });
    }

    const result = await enqueueAndSendPush({
      tenantId,
      userId: user_id,
      targetDeviceId: target_device_id,
      targetRoles: target_roles,
      title: String(title),
      body: String(body),
      notificationType: category,
      targetUrl: String(target_url),
      dedupKey: dedup_key ? String(dedup_key) : undefined,
      cooldownMinutes: Number(cooldown_minutes || 0),
      ignorePreferences: Boolean(ignore_preferences)
    });

    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Erro ao enviar notificação push." });
  }
});

// Dedicated Test Push Endpoint (strictly org-scoped)
app.post("/api/push/test", authMw.requireOrgContext, async (req: AuthenticatedRequest, res) => {
  try {
    const {
      user_id,
      device_id,
      delay_seconds = 0,
      preset = "TESTE"
    } = req.body || {};

    const presets: Record<string, { title: string; body: string; category: PushCategory; url: string }> = {
      TESTE: {
        title: "AUREVON AI · Push Ativo no Aparelho",
        body: "Notificação push real entregue via Service Worker em segundo plano.",
        category: "SISTEMA",
        url: "/#/aurevon-ai"
      },
      OS_ATRASADA: {
        title: "AUREVON AI · Ordem de Serviço Atrasada",
        body: "Uma ordem de serviço está há mais de 48h sem atualização no pátio.",
        category: "PATIO",
        url: "/#/patio"
      },
      FINANCEIRO: {
        title: "AUREVON AI · Novo Alerta Financeiro",
        body: "Foram identificados pagamentos pendentes exigindo cobrança.",
        category: "FINANCEIRO",
        url: "/#/billing"
      }
    };

    const tenantId = req.auth!.organizationId!;
    const chosen = presets[preset] || presets.TESTE;
    const delayMs = Math.min(15, Math.max(0, Number(delay_seconds || 0))) * 1000;

    if (delayMs > 0) {
      setTimeout(() => {
        void enqueueAndSendPush({
          tenantId,
          userId: user_id,
          targetDeviceId: device_id,
          title: chosen.title,
          body: chosen.body,
          notificationType: chosen.category,
          targetUrl: chosen.url,
          ignorePreferences: true
        });
      }, delayMs);
      return res.json({
        success: true,
        scheduled: true,
        delaySeconds: delayMs / 1000
      });
    }

    const result = await enqueueAndSendPush({
      tenantId,
      userId: user_id,
      targetDeviceId: device_id,
      title: chosen.title,
      body: chosen.body,
      notificationType: chosen.category,
      targetUrl: chosen.url,
      ignorePreferences: true
    });
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Erro ao disparar push de teste." });
  }
});

// Daily Executive Summary Push Endpoint (strictly org-scoped)
app.post("/api/push/daily-summary", authMw.requireOrgAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const tenantId = req.auth!.organizationId!;
    const orders: any[] = getOrgCollection(tenantId, "orders", []);
    const motorsSales: any[] = getOrgCollection(tenantId, "motors_sales", []);
    const todayPrefix = new Date().toISOString().slice(0, 10);

    const paidTodayOrders = orders.filter(
      (o) =>
        o.paymentStatus === "Pago" &&
        o.status !== "Cancelado" &&
        String(o.updatedAt || o.createdAt || "").startsWith(todayPrefix)
    );
    const workshopToday = paidTodayOrders.reduce((sum, o) => sum + Number(o.totalValue || 0), 0);
    const salesToday = motorsSales.filter((s) => String(s.saleDate || "").startsWith(todayPrefix));
    const motorsToday = salesToday.reduce((sum, s) => sum + Number(s.salePrice || 0), 0);
    const totalToday = workshopToday + motorsToday;
    const activeOrdersCount = orders.filter(
      (o) => !["Entregue", "Finalizado", "Cancelado"].includes(o.status)
    ).length;

    const title = "AUREVON AI · Resumo Diário Disponível";
    const body =
      totalToday > 0
        ? `Sua empresa faturou R$ ${totalToday.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} hoje • ${activeOrdersCount} OS ativas no pátio.`
        : `Operação monitorada: ${activeOrdersCount} OS ativas no pátio hoje. Abra para acompanhar a fila e orçamentos.`;

    const result = await enqueueAndSendPush({
      tenantId,
      targetRoles: ["Dono", "Gerente"],
      title,
      body,
      notificationType: "RESUMO_DIARIO",
      targetUrl: "/#/dashboard"
    });

    res.json({ success: true, totalToday, activeOrdersCount, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Erro ao enviar resumo diário push." });
  }
});

// Service Worker ACK lifecycle (validates logId only; no tenant data returned)
app.post("/api/push/ack", (req, res) => {
  const { logId, event } = req.body || {};
  if (!logId || !event) {
    return res.status(400).json({ error: "logId e event são obrigatórios." });
  }
  const db = readPushDb();
  const logs = getPushLogs(db);
  const idx = logs.findIndex((l) => l.id === logId);
  if (idx < 0) {
    return res.json({ success: true, found: false });
  }

  const nowIso = new Date().toISOString();
  if (event === "RECEIVED_BY_SW" && logs[idx].delivery_status !== "ABERTA_PELO_USUARIO") {
    logs[idx] = {
      ...logs[idx],
      delivery_status: "CONFIRMADA_SW",
      delivered_at: logs[idx].delivered_at || nowIso
    };
  } else if (event === "CLICKED_BY_USER") {
    logs[idx] = {
      ...logs[idx],
      delivery_status: "ABERTA_PELO_USUARIO",
      delivered_at: nowIso
    };
  }
  savePushLogs(db, logs);
  res.json({ success: true, found: true, status: logs[idx].delivery_status });
});

// Deterministic Server-Side Background Monitoring Scheduler (strictly scoped by active orgs)
function runServerPushMonitorCycle() {
  try {
    const pushDb = readPushDb();
    const devices = getPushDevices(pushDb).filter((d) => d.is_active);
    if (devices.length === 0) return;

    const validActiveOrgs = new Set(getActiveOrganizationIds());
    const activeTenants = Array.from(
      new Set(devices.map((d) => d.tenant_id).filter((id) => validActiveOrgs.has(id)))
    );
    for (const tenantId of activeTenants) {
      const orders: any[] = getOrgCollection(tenantId, "orders", []);
      const parts: any[] = getOrgCollection(tenantId, "parts", []);
      const motorsVehicles: any[] = getOrgCollection(tenantId, "motors_vehicles", []);
      const closed = new Set(["Entregue", "Finalizado", "Cancelado"]);

      // 1. OS stalled >= 48h
      const stalled = orders.filter((o) => {
        if (closed.has(o.status)) return false;
        const ref = new Date(o.updatedAt || o.createdAt || 0).getTime();
        return ref > 0 && Date.now() - ref >= 48 * 3600000;
      });
      if (stalled.length > 0) {
        const first = stalled[0];
        void enqueueAndSendPush({
          tenantId,
          title: `AUREVON AI · ${stalled.length} OS parada(s) no pátio`,
          body: `OS #${first.osNumber} (${first.vehicleModel} · ${first.vehiclePlate}) sem atualização há +48h.`,
          notificationType: "PATIO",
          targetUrl: "/#/patio",
          dedupKey: `srv-stalled-${stalled.length}`,
          cooldownMinutes: 360
        });
      }

      // 2. Pending overdue payments
      const pendingPay = orders.filter(
        (o) => o.paymentStatus !== "Pago" && ["Pronto", "Entregue", "Finalizado"].includes(o.status)
      );
      if (pendingPay.length > 0) {
        void enqueueAndSendPush({
          tenantId,
          targetRoles: ["Dono", "Gerente"],
          title: "AUREVON AI · Alerta Financeiro",
          body: `Foram identificados ${pendingPay.length} pagamento(s) pendente(s) em ordens concluídas.`,
          notificationType: "FINANCEIRO",
          targetUrl: "/#/billing",
          dedupKey: `srv-pending-pay-${pendingPay.length}`,
          cooldownMinutes: 360
        });
      }

      // 3. Critical inventory
      const lowParts = parts.filter((p) => Number(p.stock || 0) <= Number(p.minStock || 2));
      if (lowParts.length > 0) {
        void enqueueAndSendPush({
          tenantId,
          title: "AUREVON AI · Estoque Crítico",
          body: `${lowParts.length} peça(s) atingiram o nível mínimo (ex.: ${lowParts[0].name}).`,
          notificationType: "ESTOQUE",
          targetUrl: "/#/inventory",
          dedupKey: `srv-low-stock-${lowParts.length}`,
          cooldownMinutes: 360
        });
      }

      // 4. Stalled dealership vehicles > 45 days
      const stalledVeh = motorsVehicles.filter((v) => {
        if (v.status === "VENDIDO" || !v.entryDate) return false;
        const days = Math.floor((Date.now() - new Date(v.entryDate).getTime()) / 86400000);
        return days >= 45;
      });
      if (stalledVeh.length > 0) {
        void enqueueAndSendPush({
          tenantId,
          targetRoles: ["Dono", "Gerente"],
          title: "AUREVON AI · Veículo Parado na Loja",
          body: `${stalledVeh[0].brand} ${stalledVeh[0].model} (${stalledVeh[0].plate}) com +45 dias em estoque.`,
          notificationType: "FINANCEIRO",
          targetUrl: "/#/motors",
          dedupKey: `srv-motors-${stalledVeh.length}`,
          cooldownMinutes: 720
        });
      }
    }
  } catch (err) {
    console.warn("Server push monitor sweep warning:", err);
  }
}

// Ensure unmatched /api routes and API errors always return JSON (never HTML fallback)
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Endpoint /api não encontrado." });
});

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (req.path.startsWith("/api")) {
    console.error("Unhandled API error:", err);
    return res.status(Number(err?.status) || 500).json({ error: formatGeminiError(err) });
  }
  return next(err);
});

async function startServer() {
  getOrInitVapidConfig();
  loadSaasDb();
  await hydrateSaasDbFromSupabase();
  if (!process.env.VERCEL) {
    setInterval(runServerPushMonitorCycle, 300000);
  }
  // Vite middleware for development (opaque specifier avoids Vercel NFT bundling devDependencies)
  if (process.env.NODE_ENV !== "production" && !process.env.VERCEL) {
    const vitePkg = ["v", "i", "t", "e"].join("");
    const { createServer: createViteServer } = await import(vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.get("/@vite/client", async (req, res, next) => {
      try {
        const transformed = await vite.transformRequest("/@vite/client");
        if (!transformed?.code) return next();
        const patched = transformed.code
          .replace(
            /transport\.connect\s*\(\s*createHMRHandler\s*\(\s*handleMessage\s*\)\s*\)\s*;?/g,
            "/* HMR disabled: WebSocket connect skipped */"
          )
          .replace(
            /throw new Error\(["']send was called before connect["']\)\s*;?/g,
            "return;"
          )
          .replace(
            /throw new Error\(["']invoke was called before connect["']\)\s*;?/g,
            "return undefined;"
          );
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        return res.send(patched);
      } catch {
        return next();
      }
    });
    app.use(vite.middlewares);
  } else if (process.env.NODE_ENV === "production" && !process.env.VERCEL) {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  if (!process.env.VERCEL) {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://0.0.0.0:${PORT}`);
    });
  }
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error("Critical error starting server:", err);
  });
}

export { app, ensureSaasDbReady, flushPendingDatabaseWrites, getOrInitVapidConfig };
export default app;
