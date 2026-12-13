# Generic SaaS shell — implementation plan

Status: proposed
Source: `docs/generic-saas-shell-ia.md`
Scope: `src/lib/workspace/`, `src/lib/spec/`, `src/lib/scaffold/`,
`src/components/intake/`, `templates/v0/base/**`

**Target:** the shell that is **generated into new SaaS projects**, not this
tool's own dashboard. `src/app/(app)/dashboard/**` and `convex/projects.ts`
stay as they are; tool-side changes exist only to define, preview, and render
the generated app's workspace.
Related: `docs/01-architecture.md`, `docs/02-project-spec.md`,
`docs/09-shell-improvements.md`, `docs/IA_workspace.md`,
`docs/workspace_layout.md`

---

## 0. Decisions this plan locks in

These are the open decisions from the source doc, resolved for this repo. Each
is recorded here so implementation does not drift.

| # | Decision | Rationale |
| --- | --- | --- |
| 1 | `workspace:` is an **optional section of `project.yaml`**, not a second `app.config.yaml`. | `AGENTS.md`: the spec schema is one shared module. Two canonical configs double the validator and the diff surface. |
| 2 | YAML is **authoring only**. The renderer emits `src/workspace/config.json`; the generated app reads JSON/typed TS. | No YAML parser or runtime schema validation in production code. |
| 3 | **One catch-all route** `/dashboard/[...scope]` plus static `/dashboard` and `/dashboard/settings`. | Works for 2–4 layers, testable as a pure resolver, avoids JSX codegen. Revisit only if per-scope layouts are needed. |
| 4 | Hierarchy uses a generic `spaces` table; domain tables are typed and carry denormalized scope ids. | Matches the source doc’s recommendation and Convex’s typed strengths. |
| 5 | Records carry `orgId`, `containerId`, `resourceId`, and `ancestorIds[]`. | Avoids parent walks on every read; enables `by_scope` indexes. |
| 6 | Resources have **exactly one parent**. | Makes `path: derived` sound. Multi-parent membership is a later, explicit model change. |
| 7 | Permissions ship as a `can()` interface with an **owner-only** implementation. Memberships, invitations, and role editing are a `teams` feature module. | Base stays minimal; `docs/09-shell-improvements.md` lists teams as optional. |
| 8 | Layer count is **2–4 supported, 5 hard maximum**. | Depth beyond 4 is untested in navigation and mobile; fail validation above 5. |
| 9 | Route params use **immutable ids**; slugs are display labels. | The source doc’s own recommendation; avoids rename redirects. |
| 10 | The workspace runtime (`types.ts`, `resolve.ts`) lives in `templates/v0/base/src/workspace/`; the tool re-exports it. Only presets and the zod schema are tool-side. | One implementation for the intake preview and the generated app, with no copy step. |

Two registries, named differently:

- **Feature modules** (`src/lib/spec/modules.ts`) — opt-in, gate template
  paths and env vars (`blog`, `email`, `analytics`, `ai`).
- **Workspace modules** (`src/lib/workspace/modules.ts`) — always-present shell
  contributions (nav, landing cards, sections, settings panels, badges).

---

## 1. Phase 0 — Contract and docs

Deliverables:

1. Update `docs/generic-saas-shell-ia.md` with decisions 1–10 above; add the
   workspace config shape as it will actually be embedded in `project.yaml`.
2. Mark it canonical. Fold `docs/workspace_layout.md` and
   `docs/IA_workspace.md` into it as the **content-studio template annex**;
   leave redirects/stubs in the old files.
3. Document the feature-module vs workspace-module distinction in
   `docs/04-conventions.md` and `src/lib/spec/modules.ts`.

Acceptance: no decision from the source doc’s §15 is still open; the three IA
docs do not contradict each other.

---

## 2. Phase 1 — Workspace schema and resolver (pure)

New files:

| File | Purpose |
| --- | --- |
| `src/lib/workspace/schema.ts` | zod schema: layers, navigation groups, modules, sections, permissions; defaults; readable path errors. |
| `src/lib/workspace/resolve.ts` | `resolveWorkspace(): WorkspacePlan` — layers in order, canonical routes, nav groups, module placements, breadcrumb chain, landing contributions. No React, no Next imports. |
| `src/lib/workspace/types.ts` | Shared types (`WorkspaceConfig`, `WorkspacePlan`, `ScopeChain`, `ModuleContribution`). |
| `src/lib/workspace/templates.ts` | `minimal` and `content-studio` presets as valid configs. |
| `src/lib/workspace/schema.test.ts`, `resolve.test.ts` | Validation and snapshot contract tests. |

Changed files:

| File | Change |
| --- | --- |
| `src/lib/spec/schema.ts` | Add optional `workspace` with a default derived from `structure`/audience. Existing specs must validate unchanged. |
| `src/lib/spec/yaml.ts` | Serialize `workspace` only when non-default. |
| `src/lib/spec/plan.ts` | Include `workspace` in `ProjectPlan`; expose resolved routes and modules to the intake preview. |

Validation rules to implement (from source doc §9.3, adapted):

- Exactly one `role: tenant` at the root; 2–5 layers.
- Parent chain acyclic; every parent exists.
- `path: derived` requires `derivedFrom` and a single-parent child.
- `singleton` only on tenant/container layers.
- Reserved route segments blocked: `api`, `settings`, `new`, `invite`, `auth`,
  `sign-in`, `setup`.
- Module `scope` references a layer or `account`; module and section keys unique.
- At least one landing module per layer that has a landing route.

Acceptance: `minimal` and `content-studio` validate; invalid fixtures fail with
a path (`hierarchy[1].parent`); resolver snapshots are stable; `npm run test`
passes.

---

## 3. Phase 2 — Runtime primitives in the template

Files under `templates/v0/base/`.

### 3.1 Convex platform tables

`convex/schema.ts`:

- `organizations` — name, slug, plan, createdBy, archivedAt.
- `memberships` — `orgId`, `userId`, `role`.
- `spaces` — `orgId`, `parentId`, `type`, `key`, `name`, `metadata`,
  `position`, `archivedAt`.
- `spaceMemberships` and `invitations` ship with the `teams` feature module,
  not before; the base only needs one owner membership per organisation.
- `settings` — `scopeType`, `scopeId`, `key`, `value`.
- `auditEvents` — actor, action, scope, target, timestamp.

Indexes: `by_org_type`, `by_parent`, `by_org_type_key`, `by_org_archived`,
`by_scope` on every domain table. Uniqueness of `(orgId, parentId, type, key)`
is enforced in the mutation, not by the index.

### 3.2 Scope functions

- `convex/lib/scope.ts` — `requireOrg`, `getScopeChain(orgId, spaceId)`,
  `assertScopeAccess(ctx, spaceId)`, `bootstrapDefaultOrg(ctx, userId)`.
- `convex/spaces.ts` — `listByParent` (bounded `.take()`), `get`, `getChain`,
  `create` (validates parent type and slug), `archive` (respects
  `cascade`/`restrict`), `settings` get/set.
- First sign-in (or first dashboard load in real mode) creates the default
  organisation and the owner membership. Singleton spaces, when a preset adds
  one, are created by the module that owns them. Demo fixtures mirror the same
  shape.

### 3.3 Client shell

| File | Responsibility |
| --- | --- |
| `src/workspace/config.ts` | Imports generated `config.json`, exports typed `WorkspaceConfig`. |
| `src/workspace/resolve.ts` | Copy of the tool resolver (synthetic file at render time). |
| `src/workspace/modules.tsx` | Module key → component map, typed with `satisfies`. |
| `src/components/scope/scope-shell.tsx` | Breadcrumb + overview strip + section nav + children; not remounted between sections. |
| `src/components/scope/breadcrumb.tsx` | One `CrumbMenu`; menu only when >1 destination; `aria-current`, outside click, Escape. |
| `src/components/scope/scope-landing.tsx` | Metric tiles + module cards grouped by nav group + readiness rows. |
| `src/components/scope/scope-switcher.tsx` | Siblings, “All <plural>”, “Create <singular>”, Settings. |

`components/dashboard-shell.tsx` stops using the hardcoded `NAV_ITEMS` and
renders `navigation.groups` from config, preserving the mobile bottom nav.

Routes:

- `src/app/dashboard/page.tsx` — account landing.
- `src/app/dashboard/[...scope]/page.tsx` — resolves the chain; renders
  `ScopeShell` + the module component; 404 on an unresolvable chain.
- `src/app/dashboard/settings/page.tsx` — account settings.

Acceptance: the `minimal` template renders end to end; sidebar, breadcrumb, and
landing match config for every scope; generated app passes typecheck, build, and
tests; no query reads across scopes without an explicit filter.

---

## 4. Phase 3 — Workspace modules as contributions

- `src/lib/workspace/modules.ts` — descriptors: `key`, `label`, `scope`,
  `group`, `sections`, `landing`, `settings`, `badges`, `permissions`,
  `capabilities`.
- Contribution points: landing card, metric provider, badge provider, settings
  panel, search provider. The shell collects them; modules never render the
  strip or nav themselves.
- First modules: `home`, `projects`, `sites`, `settings`, `activity`.
- Content-studio modules (`content`, `create`, `plan`, `research`, `health`)
  live under a `content-studio` preset and ship as a feature module that gates
  their folders.

Acceptance: renaming or hiding a module requires config only; no label or route
is hardcoded in shell components.

---

## 5. Phase 4 — Renderer integration

- `src/lib/scaffold/render.ts`:
  - `buildWorkspaceConfig(plan)` → writes `src/workspace/config.json`.
  - Copy `src/lib/workspace/resolve.ts` and `types.ts` into
    `src/workspace/` as synthetic files (like `.env.example` / `SETUP.md`).
  - Reject leftover `{{workspace.*}}` tokens as today.
- `src/lib/spec/modules.ts`: add a `content-studio` feature module with its
  path prefixes; document that workspace modules are not feature modules.
- `templates/v0/template.json` + `src/lib/template.ts`: bump to `0.3.0`.
- Tests: `render.test.ts` snapshots the workspace config and lock checksum;
  assert existing specs produce byte-identical output except the new config.

Acceptance: same spec → same bytes; `npm run typecheck`, `npm run test`,
`npm run build` pass in the tool; a generated project builds.

---

## 6. Phase 5 — Creation experience

`src/components/intake/intake-form.tsx` gains a **Workspace** step:

1. Template: minimal, content studio, blank.
2. Layer builder (2–4): label, plural, route, role, parent, URL mode,
   singleton, switcher, breadcrumb visibility, create/archive policy.
3. Modules: pick from the library, assign scope and nav group, toggle sections.
4. Review: live sidebar/breadcrumb/landing preview rendered by the shared
   resolver; generated YAML diff.
5. Change classification: safe (labels/order/theme) vs regenerate (sections,
   nav groups) vs migrate (layers/routes/depth), mirroring source doc §9.4.

YAML import/export uses the same schema; errors carry paths and populate the
form. Invalid shapes are blocked inline — the wizard cannot emit a config the
resolver rejects.

Acceptance: a non-developer can pick a template, rename layers, reorder nav, and
generate a valid app; structural changes are explained before generation.

---

## 7. Phase 6 — Hardening

- Contract snapshot tests: routes, nav, breadcrumbs, landing cards per preset.
- Permission tests for the owner-only matrix (and a `teams` stub test).
- Accessibility: crumb menus, switchers, mobile collapse.
- Redirect map for renames and for the legacy `?tab=` style routes in the
  content-studio preset.
- Update `SETUP.md` generation and `AGENTS.md` in the template with the scope
  model and the “modules are contributions” rule.
- Verify a fresh generated app end to end; this repo’s own dashboard is not
  migrated.

Acceptance: source doc §14 criteria hold; mobile exposes the same destinations
as desktop; generated projects remain deterministic.

---

## 8. Explicitly out of scope

- Changing this tool's own workspace IA (`src/app/(app)/dashboard/**`,
  `convex/projects.ts`, `convex/schema.ts`). The new hierarchy is generated
  into customer projects; the tool keeps its current project list.
- Generated typed tables per layer (only the generic `spaces` table ships).
- Multi-organisation switching, invitations, and role editing.
- Schema-per-tenant deployments.
- The project-tracker and CRM module libraries (the model supports them; they
  are not built).
- Runtime reconfiguration of route depth (requires rebuild or migration by
  design).

---

## 9. Progress

Branch: `feat/generic-saas-shell` (merged as #4), then
`feat/workspace-scope-switchers`.

Done:

- **Phase 0 — complete.** Decisions are recorded in §0; the conventions entry
  lives in `docs/04-conventions.md`. The two earlier IA drafts
  (`workspace_layout.md`, `IA_workspace.md`) were never tracked in git, so this
  pair (`generic-saas-shell-ia.md` + this plan) is canonical.
- **Phase 1 — complete.** `workspace:` in `project.yaml`; zod input schema;
  `minimal` and `content-studio` presets; validator with path errors; resolver
  (routes, nav, breadcrumbs, landing routes); concrete path matcher;
  spec/YAML/plan wiring.
- **Phase 2 — partial.** Platform tables (`organizations`, `memberships`,
  `spaces`, `settings`, `auditEvents`); `convex/spaces.ts`
  (`ensureDefault`, `listByType`, `get`, `getChain`, `listSiblings`, `create`,
  `archive`); `convex/lib/scope.ts`; config-driven sidebar; breadcrumb with
  scope switchers and real names; overview strip; section nav; landing cards;
  `Home`, collection, settings, and placeholder modules;
  `/dashboard/[...scope]` catch-all; `/dashboard` account home; fixtures chain
  for demo mode.
- **Phase 4 — partial.** The renderer emits `src/workspace/config.json`; the
  runtime files ship from the template. A rendered `project.yaml` typechecks as
  a generated app.

Next:

1. Phase 2: scoped settings panels (`convex/settings.ts` get/set with
   inheritance) and server-side scope loading.
2. Phase 3: the content-studio module set behind its feature module.
3. Phase 5: the intake Workspace step and YAML diff.
4. Phase 6: contract snapshots, permission matrix, a11y and mobile checks.
