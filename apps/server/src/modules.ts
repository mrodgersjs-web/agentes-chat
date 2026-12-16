import { schema } from "@agenteschat/db";
import type { AgentesModule, ModuleContext } from "@agenteschat/modules";
import type { OpenAPIHono } from "@hono/zod-openapi";

/** Core capability modules wired into the self-hosted server by default. */
export const CORE_MODULE_NAMES = ["rooms", "skills", "routines"] as const;
export type CoreModuleName = (typeof CORE_MODULE_NAMES)[number];

interface CoreModuleSpec {
  name: CoreModuleName;
  surfaces: readonly string[];
  probe: (ctx: ModuleContext) => Promise<void>;
}

const CORE_MODULE_SPECS: Record<CoreModuleName, CoreModuleSpec> = {
  rooms: {
    name: "rooms",
    surfaces: ["channels", "threads", "integration-api"],
    probe: async (ctx) => {
      await ctx.db.select({ id: schema.channels.id }).from(schema.channels).limit(1);
    },
  },
  skills: {
    name: "skills",
    surfaces: ["skills", "staging"],
    probe: async (ctx) => {
      await ctx.db.select({ id: schema.skills.id }).from(schema.skills).limit(1);
    },
  },
  routines: {
    name: "routines",
    surfaces: ["routines", "webhooks", "scheduler"],
    probe: async (ctx) => {
      await ctx.db.select({ id: schema.routines.id }).from(schema.routines).limit(1);
    },
  },
};

function createCoreModule(spec: CoreModuleSpec): AgentesModule {
  return {
    name: spec.name,
    registerRoutes(api: OpenAPIHono) {
      api.get(`/modules/${spec.name}`, (c) =>
        c.json({
          module: spec.name,
          status: "enabled",
          surfaces: spec.surfaces,
        }),
      );
    },
    async onStart(ctx: ModuleContext) {
      await spec.probe(ctx);
    },
  };
}

export const CORE_MODULES: Record<CoreModuleName, AgentesModule> = {
  rooms: createCoreModule(CORE_MODULE_SPECS.rooms),
  skills: createCoreModule(CORE_MODULE_SPECS.skills),
  routines: createCoreModule(CORE_MODULE_SPECS.routines),
};

/**
 * Resolves the self-hosted module list from `AGENTES_MODULES` (comma-separated names).
 * Unset loads all core modules (`rooms`, `skills`, `routines`); `"none"` or `""` loads none.
 */
export function resolveSelfhostModules(spec: string | undefined = process.env.AGENTES_MODULES): AgentesModule[] {
  if (spec === undefined) {
    return CORE_MODULE_NAMES.map((name) => CORE_MODULES[name]);
  }
  const trimmed = spec.trim();
  if (trimmed === "" || trimmed.toLowerCase() === "none") return [];

  const resolved: AgentesModule[] = [];
  const seen = new Set<string>();
  for (const raw of trimmed.split(",")) {
    const name = raw.trim().toLowerCase();
    if (!name || seen.has(name)) continue;
    const mod = CORE_MODULES[name as CoreModuleName];
    if (!mod) {
      throw new Error(`Unknown module "${name}". Available modules: ${CORE_MODULE_NAMES.join(", ")}`);
    }
    seen.add(name);
    resolved.push(mod);
  }
  return resolved;
}
