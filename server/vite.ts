import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { type Server } from "http";
import { nanoid } from "nanoid";

// ESM(dev)/TSX と CJS(esbuild prod) の両方で動作するディレクトリ解決
const moduleDir = (() => {
  try {
    if (typeof __dirname === "string" && __dirname) return __dirname;
  } catch {}
  try {
    if (typeof __filename === "string" && __filename)
      return path.dirname(__filename);
  } catch {}
  try {
    // import.meta.url は CJS では空になる可能性があるため、try/catch で安全にフォールバック
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore - CJS では import.meta が型定義されない
    if (typeof import.meta !== "undefined" && import.meta?.url)
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore - 同上
      return path.dirname(fileURLToPath(import.meta.url));
  } catch {}
  return process.cwd();
})();

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

export async function setupVite(app: Express, server: Server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const { createServer: createViteServer, createLogger } = await import("vite");
  const viteLogger = createLogger();

  const configFile = path.resolve(moduleDir, "..", "vite.config.ts");
  const vite = await createViteServer({
    configFile,
    customLogger: {
      ...viteLogger,
      error: (msg, options) => {
        viteLogger.error(msg, options);
        process.exit(1);
      },
    },
    server: serverOptions,
    appType: "custom",
  });

  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(
        moduleDir,
        "..",
        "client",
        "index.html",
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`,
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

export function serveStatic(app: Express) {
  const distPath = path.resolve(moduleDir, "public");
  const requestedBasePath = process.env.APP_BASE_PATH ?? "/";
  const basePath = (() => {
    const p = (requestedBasePath || "/").trim();
    if (p === "/") return "/";
    const noEdgeSlashes = p.replace(/^\/+|\/+$/g, "");
    return `/${noEdgeSlashes}/`;
  })();

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  if (basePath === "/") {
    app.use(express.static(distPath));
    app.use("*", (_req, res) => {
      res.sendFile(path.resolve(distPath, "index.html"));
    });
    return;
  }

  // Serve under subpath (e.g., /SCAJ2025/)
  app.use(basePath, express.static(distPath));

  // SPA fallback only within the base path
  app.use(basePath + "*", (_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
