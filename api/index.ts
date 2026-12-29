import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(import.meta.url);

interface ServerBundle {
  app?: any;
  default?: any;
  ensureSaasDbReady?: () => Promise<any>;
  flushPendingDatabaseWrites?: () => Promise<boolean>;
  getOrInitVapidConfig?: () => any;
}

let cachedBundle: ServerBundle | null = null;

function loadServerBundle(): ServerBundle {
  if (cachedBundle) return cachedBundle;
  const candidates = [
    path.resolve(process.cwd(), "dist", "server.cjs"),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "dist", "server.cjs")
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cachedBundle = require(candidate) as ServerBundle;
      return cachedBundle;
    }
  }
  throw new Error(
    "Backend bundle (dist/server.cjs) não encontrado. Verifique se o Build Command na Vercel está configurado como 'npm run build'."
  );
}

export default async function handler(req: any, res: any) {
  try {
    const bundle = loadServerBundle();
    const app = bundle.app || bundle.default;
    if (!app) {
      throw new Error("Aplicação Express não encontrada no bundle do servidor.");
    }
    try {
      bundle.getOrInitVapidConfig?.();
    } catch {
      // Push notifications remain optional if VAPID env vars are absent
    }
    if (typeof bundle.ensureSaasDbReady === "function") {
      await bundle.ensureSaasDbReady().catch((err) => {
        console.error("[AUREVON Vercel] Falha ao hidratar banco na inicialização:", err?.message || err);
      });
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      res.once("finish", done);
      res.once("close", done);
      try {
        app(req, res);
      } catch (err: any) {
        console.error("[AUREVON Vercel] Erro ao processar rota:", err?.message || err);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ error: "Erro interno ao processar requisição no servidor." }));
        }
        done();
      }
    });
    if (typeof bundle.flushPendingDatabaseWrites === "function") {
      await bundle.flushPendingDatabaseWrites().catch(() => false);
    }
  } catch (err: any) {
    console.error("[AUREVON Vercel] Falha fatal ao iniciar API:", err?.message || err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(
        JSON.stringify({
          error: err?.message || "Erro interno ao inicializar o servidor API."
        })
      );
    }
  }
}
