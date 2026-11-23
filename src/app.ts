import { registerAdminDashboardRoutes } from "./modules/adminDashboard/routes.js";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify, { LogController, type FastifyRequest } from "fastify";
import { loadEnv, resolveCorsOrigins } from "./config/env.js";
import { registerAdminLawyerRoutes } from "./modules/adminLawyers/routes.js";
import { registerAdminOperationRoutes } from "./modules/adminOperations/routes.js";
import { registerAreaRoutes } from "./modules/areas/routes.js";
import { registerAuthRoutes } from "./modules/auth/routes.js";
import { registerHealthRoutes } from "./modules/health/routes.js";
import { registerGeographyRoutes } from "./modules/geography/routes.js";
import { registerLawyerProfileRoutes } from "./modules/lawyerProfiles/routes.js";
import { registerMatchRoutes } from "./modules/match/routes.js";
import { registerSpec008Routes } from "./modules/spec008/routes.js";
import { registerAccountDeletionRoutes } from "./modules/privacy/accountDeletionRoutes.js";
import { createRepositories } from "./repositories/index.js";
import type { Repositories } from "./repositories/types.js";

const productionLogger = {
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "req.headers['set-cookie']",
      "req.body.password",
      "req.body.newPassword",
      "req.body.token",
      "req.body.tokenHash",
      "req.body.token_hash",
      "req.body.confirmPassword",
      "req.body.email",
      "req.body.access_token",
      "req.body.refresh_token",
      "req.body.message",
      "req.body.lat",
      "req.body.lng",
      "req.body.accuracyM",
      "req.body.location",
      "req.body.client_location",
      "req.body.officeManualLocation",
      "res.headers['set-cookie']"
    ],
    censor: "[REDACTED]"
  }
};

function requestLogFields(request: FastifyRequest) {
  return { method: request.method, url: request.routeOptions.url ?? "[unmatched]" };
}

export async function buildApp(repositoriesOverride?: Repositories) {
  const env = loadEnv();
  const repositories = repositoriesOverride ?? createRepositories(env);
  const isProduction = env.NODE_ENV === "production";
  const app = Fastify({
    bodyLimit: 4_000_000,
    logger: isProduction ? productionLogger : false,
    // Fastify's default 404 and error log messages may contain raw request data.
    logController: isProduction ? new LogController({ disableRequestLogging: true }) : undefined
  });

  if (isProduction) {
    app.addHook("onRequest", async request => {
      request.log.info({ req: requestLogFields(request) }, "incoming request");
    });
    app.addHook("onResponse", async (request, reply) => {
      const fields = {
        req: requestLogFields(request),
        res: { statusCode: reply.statusCode },
        responseTime: reply.elapsedTime
      };
      if (reply.statusCode >= 500) {
        request.log.error(fields, "request failed");
      } else {
        request.log.info(fields, "request completed");
      }
    });
  }

  await app.register(cors, {
    origin: resolveCorsOrigins(env.CORS_ORIGINS)
  });
  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute"
  });

  await registerHealthRoutes(app);

  await app.register(async (v1) => {
    await registerAreaRoutes(v1, repositories.legalSpecialties);
    await registerGeographyRoutes(v1, env, repositories);
    await registerAuthRoutes(v1, env, repositories);
    await registerAccountDeletionRoutes(v1, env, repositories);
    await registerMatchRoutes(v1, env, repositories);
    await registerLawyerProfileRoutes(v1, env, repositories);
    await registerSpec008Routes(v1, env, repositories);
    await registerAdminLawyerRoutes(v1, env, repositories);
    await registerAdminOperationRoutes(v1, env, repositories);
    await registerAdminDashboardRoutes(v1, env, repositories);
  }, { prefix: env.API_BASE_PATH });

  return app;
}
