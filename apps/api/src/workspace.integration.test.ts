import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { createApp } from "./app.js";
import { prisma } from "./infrastructure/prisma.js";

describe.skipIf(process.env.RUN_DB_INTEGRATION !== "1")(
  "workspace isolation",
  () => {
    let server: Server;
    let base: string;
    const emails: string[] = [];
    beforeAll(async () => {
      server = createServer(createApp());
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("No test address");
      base = "http://127.0.0.1:" + address.port + "/api/v1";
    });
    afterAll(async () => {
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await prisma.$disconnect();
    });
    async function request(
      path: string,
      method = "GET",
      token = "",
      body?: object,
    ) {
      return fetch(base + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    }
    async function account() {
      const email = randomUUID() + "@example.com";
      emails.push(email);
      const password = "Integration-test-123!";
      expect(
        (
          await request("/auth/register", "POST", "", {
            email,
            password,
            displayName: "Test User",
          })
        ).status,
      ).toBe(201);
      const login = await request("/auth/login", "POST", "", {
        email,
        password,
      });
      expect(login.status).toBe(200);
      return z
        .object({ data: z.object({ accessToken: z.string() }) })
        .parse(await login.json()).data.accessToken;
    }
    it("requires auth and isolates installations and execution permissions", async () => {
      expect((await request("/workspace/installations")).status).toBe(401);
      const a = await account(),
        b = await account();
      expect(
        (await request("/workspace/installations/datapilot", "PUT", a)).status,
      ).toBe(200);
      expect(
        z
          .object({ data: z.object({ installations: z.array(z.unknown()) }) })
          .parse(
            await (await request("/workspace/installations", "GET", b)).json(),
          ).data.installations,
      ).toEqual([]);
      expect(
        (
          await request("/workspace/executions", "POST", b, {
            agentId: "datapilot",
            input: "x\n1",
          })
        ).status,
      ).toBe(403);
      expect(
        (await request("/workspace/installations/datapilot", "DELETE", b))
          .status,
      ).toBe(204);
      expect(
        z
          .object({ data: z.object({ installations: z.array(z.unknown()) }) })
          .parse(
            await (await request("/workspace/installations", "GET", a)).json(),
          ).data.installations,
      ).toHaveLength(1);
    });
    it("executes all three builtins with mocked free sources and local model", async () => {
      const liveFetch = globalThis.fetch;
      vi.stubGlobal(
        "fetch",
        async (url: string | URL, options?: RequestInit) => {
          const target = String(url);
          const respond = (value: unknown) =>
            new Response(JSON.stringify(value), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          if (target === "http://127.0.0.1:11434/api/tags") {
            return respond({ models: [{ name: "qwen3:4b" }] });
          }
          if (target.startsWith("http://127.0.0.1:11434/api/chat")) {
            const body = JSON.parse(String(options?.body));
            const agentId = JSON.parse(body.messages[1].content).agentId;
            const evidence = JSON.parse(body.messages[1].content).evidence;
            const answer =
              agentId === "codepilot"
                ? { analysis: "Reviewed one file.", findings: [] }
                : agentId === "researchpilot"
                  ? {
                      analysis: "Analysis based only on supplied evidence.",
                      citations: [evidence.papers[0].url],
                    }
                  : { analysis: "Analysis based only on supplied evidence." };
            return respond({ message: { content: JSON.stringify(answer) } });
          }
          if (target.startsWith("https://api.github.com/")) {
            return respond(
              target.includes("/files")
                ? [{ filename: "src/a.ts", patch: "+export const a = 1;" }]
                : { title: "Example PR", changed_files: 1 },
            );
          }
          if (target.startsWith("https://api.crossref.org/")) {
            return respond({
              message: {
                items: [
                  {
                    DOI: "10.5555/example",
                    title: ["Example paper"],
                    published: { "date-parts": [[2025]] },
                  },
                ],
              },
            });
          }
          if (target.startsWith("https://en.wikipedia.org/")) {
            return respond({
              query: {
                search: [
                  { title: "Example", pageid: 42, snippet: "Reference entry" },
                ],
              },
            });
          }
          if (target.startsWith("https://export.arxiv.org/")) {
            return new Response(
              "<feed><entry><id>https://arxiv.org/abs/2512.12345</id><title>Example</title><published>2025-12-01</published><summary>Study abstract.</summary></entry></feed>",
            );
          }
          return liveFetch(url, options);
        },
      );
      try {
        const user = await account();
        const readiness = z
          .object({
            data: z.object({
              reachable: z.boolean(),
              installed: z.boolean(),
            }),
          })
          .parse(
            await (await request("/workspace/ollama", "GET", user)).json(),
          ).data;
        expect(readiness).toEqual({ reachable: true, installed: true });
        for (const [agentId, input] of [
          ["datapilot", "x,y\n1,4\n3,5"],
          ["codepilot", "https://github.com/example/repo/pull/1"],
          ["researchpilot", "agent verification"],
        ]) {
          expect(
            (await request("/workspace/installations/" + agentId, "PUT", user))
              .status,
          ).toBe(200);
          const response = await request(
            "/workspace/executions",
            "POST",
            user,
            { agentId, input },
          );
          expect(response.status).toBe(200);
          const run = z
            .object({
              data: z.object({
                run: z.object({ status: z.string(), output: z.string() }),
              }),
            })
            .parse(await response.json()).data.run;
          expect(run.status).toBe("SUCCEEDED");
          const result = JSON.parse(run.output);
          expect(result.analysis).toMatch(/evidence|Reviewed/);
          if (agentId === "datapilot") expect(result.evidence.rows).toBe(2);
          if (agentId === "codepilot") expect(result.findings).toEqual([]);
          if (agentId === "researchpilot") {
            expect(result.evidence.papers).toHaveLength(1);
            expect(result.citations).toEqual([result.evidence.papers[0].url]);
          }
        }
        const runs = z
          .object({
            data: z.object({
              runs: z.array(z.object({ id: z.string(), status: z.string() })),
            }),
          })
          .parse(
            await (await request("/workspace/executions", "GET", user)).json(),
          ).data.runs;
        expect(runs.filter((run) => run.status === "SUCCEEDED")).toHaveLength(
          3,
        );
        const details = z
          .object({
            data: z.object({
              run: z.object({
                id: z.string(),
                events: z.array(z.object({ phase: z.string() })),
              }),
            }),
          })
          .parse(
            await (
              await request("/workspace/executions/" + runs[0]?.id, "GET", user)
            ).json(),
          ).data.run;
        expect(details.events.map((event) => event.phase)).toEqual([
          "STARTED",
          "EVIDENCE_COLLECTED",
          "MODEL_REQUESTED",
          "SUCCEEDED",
        ]);
        const outsider = await account();
        expect(
          (
            await request(
              "/workspace/executions/" + details.id,
              "GET",
              outsider,
            )
          ).status,
        ).toBe(404);
        expect(
          (await request("/workspace/executions/" + details.id, "GET")).status,
        ).toBe(401);
      } finally {
        vi.unstubAllGlobals();
      }
    });
  },
);
