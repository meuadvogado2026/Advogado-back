import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { createAuthPreHandler } from "../../auth/authMiddleware.js";
import type { AppEnv } from "../../config/env.js";
import { apiError } from "../../lib/httpError.js";
import type { Repositories } from "../../repositories/types.js";
import { AccountDeletionError, executeAccountDeletion, publicDeletionJob } from "./accountDeletion.js";

function failure(reply: import("fastify").FastifyReply, error: unknown) {
  const code = error instanceof AccountDeletionError ? error.code : "RETRY_REQUIRED";
  if (code === "NOT_FOUND") return reply.code(404).send(apiError("NOT_FOUND", "Solicitação não encontrada."));
  if (code === "SELF_DELETION") return reply.code(409).send(apiError("CONFLICT", "Outro administrador deve processar a exclusão desta conta."));
  if (code === "BUSY" || code === "LEASE_LOST") return reply.code(409).send(apiError("CONFLICT", "Este pedido já está em processamento. Atualize a lista antes de tentar novamente."));
  if (code === "MEDIA_REVIEW") return reply.code(409).send(apiError("CONFLICT", "Há mídia compartilhada ou de origem incerta. O pedido precisa de revisão antes da exclusão."));
  return reply.code(503).send(apiError("UPSTREAM_ERROR", "A exclusão não foi concluída. O pedido foi preservado para nova tentativa."));
}

export async function registerAccountDeletionRoutes(app: FastifyInstance, env: AppEnv, repositories: Repositories) {
  const authenticated = createAuthPreHandler(env, repositories);
  const admin = createAuthPreHandler(env, repositories, ["admin"]);
  const store = repositories.accountDeletion;
  app.post("/account-deletion-requests", {
    preHandler: authenticated,
    onRequest(request, _reply, done) {
      // Compatibility with preview APKs that declare JSON but send no body.
      // Restricted to this bodyless operation, explicit zero length, no chunked body.
      if (request.headers["content-length"] === "0" && !request.headers["transfer-encoding"]
        && request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() === "application/json") {
        delete request.headers["content-type"];
      }
      done();
    }
  }, async (request, reply) => {
    if (!store) return failure(reply, new AccountDeletionError("RETRY_REQUIRED"));
    try {
      const current = request.currentUser!;
      const { job, created } = await store.request({ profileId: current.id, name: current.name ?? "Usuário", email: current.email ?? "", role: current.role });
      return reply.code(created ? 201 : 200).send({ request: publicDeletionJob(job) });
    } catch (error) { return failure(reply, error); }
  });
  app.get("/admin/account-deletion-requests", { preHandler: admin }, async (_request, reply) => {
    if (!store) return failure(reply, new AccountDeletionError("RETRY_REQUIRED"));
    try { return { requests: (await store.list()).map(publicDeletionJob) }; }
    catch (error) { return failure(reply, error); }
  });
  app.patch("/admin/account-deletion-requests/:id", { preHandler: admin }, async (request, reply) => {
    if ((request.body as { status?: string } | undefined)?.status === "completed") {
      return reply.code(409).send(apiError("CONFLICT", "A conclusão exige executar a exclusão e verificar os dados removidos."));
    }
    const id = z.uuid().safeParse((request.params as { id: string }).id);
    const body = z.object({ status: z.literal("in_review") }).strict().safeParse(request.body);
    if (!id.success || !body.success) return reply.code(422).send(apiError("VALIDATION_ERROR", "Pedido ou status inválido."));
    if (!store) return failure(reply, new AccountDeletionError("RETRY_REQUIRED"));
    try {
      const current = await store.get(id.data);
      if (!current) throw new AccountDeletionError("NOT_FOUND");
      if (current.verifiedAt || current.leaseToken) throw new AccountDeletionError("BUSY");
      const job = await store.review(id.data);
      if (!job) throw new AccountDeletionError("BUSY");
      return { request: publicDeletionJob(job) };
    } catch (error) { return failure(reply, error); }
  });
  app.post("/admin/account-deletion-requests/:id/execute", { preHandler: admin }, async (request, reply) => {
    const id = z.uuid().safeParse((request.params as { id: string }).id);
    const body = z.object({ confirmation: z.literal("DELETE_ACCOUNT_AND_DATA") }).strict().safeParse(request.body);
    if (!id.success || !body.success) return reply.code(422).send(apiError("VALIDATION_ERROR", "Confirme explicitamente a exclusão da conta e dos dados."));
    if (env.ACCOUNT_DELETION_ENABLED !== "true") {
      return reply.code(409).send(apiError("CONFLICT", "A execução de exclusões está desativada. O pedido não foi alterado."));
    }
    if (!store) return failure(reply, new AccountDeletionError("RETRY_REQUIRED"));
    try { return { request: await executeAccountDeletion(store, id.data, request.currentUser!.id) }; }
    catch (error) { return failure(reply, error); }
  });
}
