import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
          .parse(await (await request("/workspace/installations", "GET", b)).json(),).data.installations,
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
          .parse(await (await request("/workspace/installations", "GET", a)).json(),).data.installations,
      ).toHaveLength(1);
    });
  },
);
