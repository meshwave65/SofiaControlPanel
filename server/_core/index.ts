import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter, runSofiaSystemMissionBootstrap } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { creditMonitoringHandler } from "../handlers/creditMonitoringHandler";
import publicRouter from "../publicEndpoints";
import dispatchRouter from "../dispatchEndpoint";
import { startHeartbeatSystem } from "../heartbeat";

async function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    // Inicia o sistema de monitoramento em background
    startHeartbeatSystem().catch(err => console.error("[Heartbeat] Falha ao iniciar:", err));

    // Explicit control-plane flag enables a single idempotent system mission bootstrap.
    if (process.env.SOFIA_SYSTEM_BOOTSTRAP_MISSION === "audit-history-v1") {
      if (!process.env.SOFIA_SYSTEM_API_KEY || process.env.SOFIA_SYSTEM_API_KEY.length < 32) {
        console.error("[SystemMissionBootstrap] Bloqueado: chave sistêmica ausente ou inválida.");
      } else {
        runSofiaSystemMissionBootstrap()
          .then(result => console.log("[SystemMissionBootstrap] Resultado:", JSON.stringify({
            alreadyExists: result.alreadyExists,
            id: result.id,
            missionKey: result.missionKey,
            trState: "VALIDATED",
            dispatchStatus: "dispatchStatus" in result ? result.dispatchStatus : undefined,
          })))
          .catch(error => console.error("[SystemMissionBootstrap] Falha:", error));
      }
    }
  });
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  console.log("====================================================");
  console.log("🚀 SOFIA CONTROL PANEL - PRODUCTION STARTING");
  // Atualizar a versão e o mês/ano deste identificador a cada release do SCP.
  console.log("📅 VERSION: Novembro 2026 - v1.3");
  console.log(`🌐 NODE_ENV: ${process.env.NODE_ENV}`);
  console.log("====================================================");
  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  // Scheduled/Heartbeat endpoints (must be before tRPC)
  app.post("/api/scheduled/creditMonitoring", creditMonitoringHandler);

  // Public API for external agents
  app.use("/api/public", publicRouter);

  // Authenticated internal callback invoked by the Supabase task trigger.
  app.use("/api/internal", dispatchRouter);

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    // Inicia o sistema de monitoramento em background
    startHeartbeatSystem().catch(err => console.error("[Heartbeat] Falha ao iniciar:", err));
  });
}

startServer().catch(console.error);
