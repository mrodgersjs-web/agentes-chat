import { expect, test } from "bun:test";
import type { ModuleContext } from "@agenteschat/modules";
import { createApp } from "../src/app";
import { CORE_MODULE_NAMES, resolveSelfhostModules } from "../src/modules";
import { createTestServer } from "./harness";

test("resolveSelfhostModules defaults to rooms, skills, and routines", () => {
  const modules = resolveSelfhostModules(undefined);
  expect(modules.map((m) => m.name)).toEqual([...CORE_MODULE_NAMES]);
  expect(modules.map((m) => m.name)).toEqual(["rooms", "skills", "routines"]);
});

test("resolveSelfhostModules supports explicit subsets, deduplication, and disabling", () => {
  expect(resolveSelfhostModules("rooms,routines").map((m) => m.name)).toEqual(["rooms", "routines"]);
  expect(resolveSelfhostModules(" skills , rooms , skills ").map((m) => m.name)).toEqual(["skills", "rooms"]);
  expect(resolveSelfhostModules("none")).toEqual([]);
  expect(resolveSelfhostModules("")).toEqual([]);
});

test("resolveSelfhostModules rejects unknown module names", () => {
  expect(() => resolveSelfhostModules("rooms,unknown-mod")).toThrow(/Unknown module "unknown-mod"/);
});

test("self-host modules report in /api/health, expose metadata routes, and pass onStart probes", async () => {
  const t = await createTestServer();
  const modules = resolveSelfhostModules(undefined);
  const ctx: ModuleContext = {
    config: t.config,
    db: t.db,
    edition: "selfhost",
    version: "0.2.0",
    adapters: t.adapters,
  };
  const app = createApp({
    edition: "selfhost",
    version: "0.2.0",
    modules,
    moduleContext: ctx,
    pingDatabase: async () => {},
  });

  for (const mod of modules) {
    await mod.onStart?.(ctx);
  }

  const health = await app.request("/api/health");
  expect(health.status).toBe(200);
  expect(await health.json()).toEqual({
    status: "ok",
    version: "0.2.0",
    edition: "selfhost",
    database: "ok",
    modules: ["rooms", "skills", "routines"],
  });

  for (const name of CORE_MODULE_NAMES) {
    const res = await app.request(`/api/modules/${name}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ module: name, status: "enabled" });
  }

  await t.close();
});
