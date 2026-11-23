import { Writable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import type { FastifyServerOptions } from "fastify";
import { buildApp } from "../src/app.js";
import { createMemoryRepositories } from "../src/repositories/memoryRepositories.js";

const output = vi.hoisted(() => [] as string[]);

vi.mock("fastify", async importOriginal => {
  const original = await importOriginal<typeof import("fastify")>();
  return {
    ...original,
    default: (options: FastifyServerOptions) => original.default({
      ...options,
      logger: typeof options.logger === "object" ? {
        ...options.logger,
        stream: new Writable({
          write(chunk, _encoding, callback) {
            output.push(chunk.toString());
            callback();
          }
        })
      } : options.logger
    })
  };
});

describe("logs de produção", () => {
  it("mantém diagnóstico por rota sem dados de query, headers, corpo ou rota desconhecida", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EMAIL_PROVEDOR", "disabled");
    const repositories = createMemoryRepositories();
    vi.spyOn(repositories.legalSpecialties, "listActive")
      .mockRejectedValue(new Error("provider rejected synthetic-private-upstream"));
    const app = await buildApp(repositories);
    try {
      await app.inject({
        method: "GET",
        url: "/health?email=private-log-fixture%40example.test&lat=12.34567",
        headers: { authorization: "Bearer synthetic-private-token" }
      });
      await app.inject({
        method: "POST",
        url: "/unknown-private-path?token=synthetic-private-query",
        payload: { message: "synthetic-private-body" }
      });
      await app.inject({ method: "GET", url: "/v1/areas" });
      const text = output.join("");
      expect(text).not.toMatch(/private-log-fixture|12\.34567|synthetic-private|unknown-private-path/);
      expect(text).toContain('"method":"GET"');
      expect(text).toContain('"url":"/health"');
      expect(text).toContain('"reqId":');
      expect(text).toContain('"statusCode":200');
      expect(text).toContain('"statusCode":404');
      expect(text).toContain('"statusCode":500');
      expect(text).toContain('"msg":"request failed"');
    } finally {
      await app.close();
      vi.unstubAllEnvs();
    }
  });
});
