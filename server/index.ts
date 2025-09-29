import express, {
  type Request,
  type Response,
  type NextFunction,
  type Express as ExpressApp,
} from "express";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { storage } from "./storage";
import { rateLimit } from "./middleware/rateLimit";

function maskContractId(id: string | null | undefined): string {
  if (!id) return "unset";
  if (id.length <= 8) return id;
  return `${id.slice(0, 4)}…${id.slice(-4)}`;
}

const SENSITIVE_KEYWORDS = [
  "password",
  "secret",
  "token",
  "credential",
  "passkey",
  "auth",
  "authorization",
  "key",
];

const DEFAULT_LOG_MAX_LENGTH = 80;
const LOG_MAX_LENGTH = (() => {
  const raw = process.env.SERVER_LOG_MAX_LENGTH ?? process.env.LOG_MAX_LENGTH;
  if (!raw) return DEFAULT_LOG_MAX_LENGTH;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return DEFAULT_LOG_MAX_LENGTH;
  if (parsed <= 0) return null;
  return parsed;
})();

function sanitizeForLog(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForLog(item));
  }

  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const lowerKey = key.toLowerCase();
      if (SENSITIVE_KEYWORDS.some((keyword) => lowerKey.includes(keyword))) {
        output[key] = "[redacted]";
        continue;
      }
      output[key] = sanitizeForLog(val);
    }
    return output;
  }

  if (typeof value === "string") {
    if (value.length > 120) {
      return `${value.slice(0, 60)}…`;
    }
    return value;
  }

  return value;
}

async function ensureSystemContracts(appInstance: ExpressApp) {
  const factoryId = process.env.PASSKEY_FACTORY_CONTRACT_ID;
  const registryId = process.env.PASSKEY_REGISTRY_CONTRACT_ID;
  const policyId = process.env.PASSKEY_POLICY_CONTRACT_ID;

  if (!factoryId || !registryId || !policyId) {
    log('PASSKEY_* contract IDs are not fully configured; skipping system_contracts sync');
    return;
  }

  const kasContractId = process.env.KAS_CONTRACT_ID ?? null;
  const sbtContractId =
    process.env.POAP_SBT_CONTRACT_ID ?? process.env.SBT_CONTRACT_ID ?? null;

  const record = await storage.upsertPasskeyContracts({
    factoryId,
    registryId,
    policyId,
    kasContractId,
    sbtContractId,
  });

  appInstance.locals.systemContracts = record;

  log(
    `passkey contracts synced (factory=${maskContractId(factoryId)}, registry=${maskContractId(
      registryId,
    )}, policy=${maskContractId(policyId)})`,
  );
}

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use('/api', rateLimit());

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        // prevent secrets or large payloads from logs, especially for passkey flows
        const isPasskey = path.startsWith('/api/passkey/');
        if (!isPasskey) {
          logLine += ` :: ${JSON.stringify(sanitizeForLog(capturedJsonResponse))}`;
        } else {
          logLine += ` :: [redacted]`;
        }
      }

      if (typeof LOG_MAX_LENGTH === 'number' && logLine.length > LOG_MAX_LENGTH) {
        const truncatedLength = Math.max(LOG_MAX_LENGTH - 1, 0);
        logLine = truncatedLength > 0 ? `${logLine.slice(0, truncatedLength)}…` : "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  await ensureSystemContracts(app);
  const server = await registerRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen(port, "0.0.0.0", () => {
    log(`serving on port ${port}`);
  });
})();
