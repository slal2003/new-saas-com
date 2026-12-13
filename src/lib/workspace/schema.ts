import { z } from "zod";
import { WORKSPACE_PRESETS } from "./presets";
import { validateWorkspace, WorkspaceConfigError } from "./resolve";
import {
  WORKSPACE_VERSION,
  type WorkspaceConfig,
  type WorkspaceIssue,
  type WorkspacePresetId,
} from "./types";

const KEY_PATTERN = /^[a-z][a-z0-9-]*$/;
const ROUTE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PATH_PATTERN = /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/;

const layerSchema = z.strictObject({
  key: z.string().regex(KEY_PATTERN, "Use lowercase letters, numbers, and hyphens."),
  label: z.string().trim().min(1, "Add a label."),
  plural: z.string().trim().min(1, "Add a plural label."),
  route: z.string().regex(ROUTE_PATTERN, "Use a lowercase URL segment."),
  role: z.enum(["tenant", "container", "resource"]),
  parent: z.string().nullable(),
  path: z.enum(["segment", "derived", "hidden"]),
  derivedFrom: z.string().optional(),
  urlParam: z.string().regex(/^[a-z][A-Za-z0-9]*$/, "Use a camelCase route parameter.").optional(),
  singleton: z.boolean(),
  switcher: z.boolean(),
  breadcrumb: z.enum(["always", "when-multiple", "never"]),
  create: z.enum(["user", "admin", "system"]),
  archive: z.enum(["cascade", "restrict", "none"]),
  icon: z.string().optional(),
});

const sectionSchema = z.strictObject({
  key: z.string().regex(KEY_PATTERN, "Use lowercase letters, numbers, and hyphens."),
  label: z.string().trim().min(1, "Add a label."),
  path: z.string().regex(PATH_PATTERN, "Use an absolute path such as /content/review."),
  badge: z.string().optional(),
});

const moduleSchema = z.strictObject({
  key: z.string().regex(KEY_PATTERN, "Use lowercase letters, numbers, and hyphens."),
  label: z.string().trim().min(1, "Add a label."),
  scope: z.string().regex(/^[a-z][a-z0-9-]*$/, "Use a layer key or account."),
  sections: z.array(sectionSchema).optional(),
  landing: z
    .strictObject({
      card: z.boolean().optional(),
      metrics: z.array(z.string()).optional(),
    })
    .optional(),
  settings: z.boolean().optional(),
  badges: z.array(z.string()).optional(),
});

const navGroupSchema = z.strictObject({
  key: z.string().regex(KEY_PATTERN, "Use lowercase letters, numbers, and hyphens."),
  label: z.string().trim().min(1, "Add a label."),
  items: z.array(z.string()),
});

export const workspaceInputSchema = z
  .strictObject({
    version: z.literal(WORKSPACE_VERSION).default(WORKSPACE_VERSION),
    preset: z
      .enum(["minimal", "content-studio"] as [WorkspacePresetId, ...WorkspacePresetId[]])
      .default("minimal"),
    hierarchy: z.array(layerSchema).optional(),
    navigation: z.strictObject({ groups: z.array(navGroupSchema) }).optional(),
    modules: z.array(moduleSchema).optional(),
  })
  .default({ version: WORKSPACE_VERSION, preset: "minimal" });

export type WorkspaceInput = z.infer<typeof workspaceInputSchema>;

function formatWorkspaceIssues(error: z.ZodError): WorkspaceIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));
}

export function expandWorkspace(input: WorkspaceInput): WorkspaceConfig {
  const preset = WORKSPACE_PRESETS[input.preset];
  return {
    version: WORKSPACE_VERSION,
    preset: input.preset,
    hierarchy: input.hierarchy ?? preset.hierarchy,
    navigation: input.navigation ?? preset.navigation,
    modules: input.modules ?? preset.modules,
  };
}

export function normalizeWorkspace(input: unknown): WorkspaceConfig {
  const parsed = workspaceInputSchema.parse(input);
  const config = expandWorkspace(parsed);
  const issues = validateWorkspace(config);
  if (issues.length > 0) throw new WorkspaceConfigError(issues);
  return config;
}

export function safeNormalizeWorkspace(
  input: unknown,
):
  | { success: true; data: WorkspaceConfig; issues: [] }
  | { success: false; data: null; issues: WorkspaceIssue[] } {
  const parsed = workspaceInputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, data: null, issues: formatWorkspaceIssues(parsed.error) };
  }
  const config = expandWorkspace(parsed.data);
  const issues = validateWorkspace(config);
  if (issues.length > 0) {
    return { success: false, data: null, issues };
  }
  return { success: true, data: config, issues: [] };
}
