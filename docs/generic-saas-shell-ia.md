# Generic SaaS shell — configurable workspace IA

Status: proposed
Implementation: `docs/generic-saas-shell-ia-plan.md` — locked decisions,
phases, and progress.
Purpose: a reusable information architecture for any SaaS generated from the
shell. The q-key plan (`docs/workspace-ia-implementation-plan.md`) is one
template of this model, not the model itself.
Audience: shell generator authors, template authors, and app teams configuring a
new SaaS.

---

## 1. Goals and non-goals

### Goals

- Describe a SaaS workspace as a **configurable hierarchy of scopes** plus
  **modules** attached to those scopes.
- Let a new app choose its layer count, labels, URL depth, navigation, and
  landing-page composition at creation time.
- Keep one source of truth for sidebar, breadcrumbs, routes, landing cards,
  settings, badges, and permissions.
- Support simple apps (`organisation > workspace`) and richer apps
  (`organisation > team > project > resource`) without rewriting the shell.
- Make the creation experience usable as a **form**, with **YAML** as the
  import/export and review format.

### Non-goals

- Domain logic for any particular SaaS.
- Runtime-editable hierarchy. Route shapes, tables, and permissions depend on the
  hierarchy, so structural changes require a rebuild or migration.
- A universal data model for every domain. Modules own their domain tables.

---

## 2. Core model

Four concepts:

| Concept | Definition | Examples |
| --- | --- | --- |
| **Scope** | A node in the workspace hierarchy. Every screen belongs to one scope. | Organisation, Team, Project, Site, Workspace |
| **Layer** | A configured level in the hierarchy. | `organization`, `project`, `site` |
| **Module** | A feature attached to a scope. | Content, Review, Plan, Members, Billing |
| **Section** | A route inside a module. | `content/review`, `plan/marketing` |

Rules:

1. There is exactly **one tenant root** (organisation or account).
2. There are **1–5 layers**; 2–4 is the practical recommendation.
3. The **resource layer** is the unit of day-to-day work (site, project,
   customer, board). Containers above it group resources.
4. A module declares one **scope layer** and one or more routes.
5. A route is always resolved to a scope context. No module renders without a
   scope.
6. Container layers may be **derived** from the resource layer, so a resource can
   keep a flat URL while still appearing in the breadcrumb.

Recommended language:

```text
Organisation > Project > Site > Section
```

The same model with different labels:

```text
Organisation > Team > Project > Board
Organisation > Pipeline > Account > Deal
Organisation > Workspace > Record
```

---

## 3. Configurable hierarchy

### 3.1 Layer properties

| Property | Values | Meaning |
| --- | --- | --- |
| `key` | string | Stable identifier used in config and code |
| `label` / `plural` | string | UI labels |
| `route` | string | URL segment when the layer is in the path |
| `role` | `tenant` / `container` / `resource` | Position in the model |
| `parent` | layer key / null | Parent layer |
| `path` | `segment` / `derived` / `hidden` | How the layer appears in URLs |
| `create` | `user` / `admin` / `system` | Who can create instances |
| `singleton` | boolean | Auto-create one default instance per parent/org |
| `switcher` | boolean | Show a switcher menu in the breadcrumb |
| `breadcrumb` | `always` / `when-multiple` / `never` | Visibility rule |
| `archive` | `cascade` / `restrict` / `none` | Child behavior on archive |
| `urlParam` | string | Route parameter name (`siteId`, `projectId`) |
| `icon` | string | Optional icon key |

### 3.2 URL participation

This is the most important knob. Three modes:

- **`segment`**: the layer appears in the URL.
  `/orgs/acme/projects/q4/sites/docs/content`
- **`derived`**: the layer is inferred from a child and omitted from the URL.
  `/sites/docs/content` with the project derived from the site.
- **`hidden`**: the layer is context only, never in the URL. Useful for a
  singleton organisation or personal workspace.

A layer with `path: derived` must declare `derivedFrom` (the child layer that
uniquely determines it). Derived layers still render in the breadcrumb.

Rules:

- The tenant root is usually `hidden` in single-tenant mode and `segment` in
  multi-tenant mode.
- Container layers are `segment` when they contain multiple resource types, and
  `derived` when resources belong to exactly one container.
- The resource layer is `segment` by default.
- Do not mix `derived` with many-to-many parentage. A resource has one parent.

### 3.3 Singleton and default instances

- Every tenant gets a default instance for every `singleton` layer.
- A singleton layer cannot be created or deleted by users.
- If a layer has exactly one instance, the UI may still show it but should label
  it "Default <layer>" and not pretend it is a switchable choice.
- If a non-singleton layer has one instance, show a "New <layer>" action in its
  menu.

### 3.4 Example hierarchies

| Template | Hierarchy | URL mode |
| --- | --- | --- |
| Content studio | Organisation > Project > Site | Org hidden, project derived, site segment |
| Project tracker | Organisation > Team > Project > Board | Team derived, project segment, board segment |
| CRM | Organisation > Pipeline > Account > Deal | Pipeline segment, account segment, deal segment |
| Minimal | Organisation > Workspace | Org hidden, workspace segment |

---

## 4. Navigation

### 4.1 Global navigation

Global navigation contains account-level destinations only:

- Home / overview
- Top-level container list (Projects, Teams, Pipelines)
- Resource list (Sites, Accounts, Boards)
- Cross-scope content or work queue
- Integrations
- Settings

Grouping is configurable:

```yaml
navigation:
  groups:
    - key: workspace
      label: Workspace
      items: [home, projects, sites]
    - key: work
      label: Work
      items: [content, review]
    - key: connect
      label: Connect
      items: [integrations]
    - key: account
      label: Account
      items: [settings]
```

Rules:

- A global item points to an account-scope route.
- Container and resource lists are global even when they also appear inside a
  project/team.
- "Create <resource>" is a primary action on the resource list, not a separate
  sidebar item.
- Cross-scope queues (review, approvals, activity) get a global home when they
  are useful across resources.

### 4.2 Scope navigation

When a scope is selected, the shell shows:

1. Breadcrumb.
2. Permanent overview strip for that scope.
3. Section navigation for modules attached to that scope.
4. Module content.

Section navigation is derived from the module manifest and grouped by
`navigation.group`. It is a compact pill row or a menu; the breadcrumb is the
canonical switcher.

### 4.3 Breadcrumb

Format:

```text
Account ▾ / Organisation ▾ / <Container> ▾ / <Resource> ▾ / Section ▾ / Subsection ▾
```

Algorithm:

1. Match the route to a module and a scope chain.
2. Resolve each visible layer instance from route params or derived context.
3. Render a crumb per layer.
   - Menu when `switcher: true` and siblings exist.
   - Menu items: siblings, "All <plural>", "Create <singular>", "Settings".
   - Selecting a sibling stays on the same module/section when it exists;
     otherwise go to the sibling landing.
4. Render the module crumb with a menu of sibling modules for the scope.
5. Render a subsection crumb when the module has multiple sections.
6. Hide layers configured as `breadcrumb: never` or `when-multiple` with one
   instance.
7. On mobile, collapse account + organisation + derived containers into one
   context button; keep resource and section visible.

Crumb behavior is uniform:

- A crumb with more than one destination is a menu button with
  `aria-haspopup="menu"`, `aria-expanded`, outside-click close, and Escape.
- A crumb with one destination is text.
- The current crumb is `aria-current="page"`.

### 4.4 Switchers

- **Organisation switcher** appears only in multi-organisation accounts.
- **Container switcher** lists siblings under the same parent.
- **Resource switcher** lists siblings under the same container, plus "All".
- Every switcher includes a create action when the layer allows creation.
- Switching never silently changes more than one level. Selecting a project
  goes to the project landing; selecting a site goes to the same section of that
  site when possible.

---

## 5. Scope surface

### 5.1 Permanent overview strip

Every scope route shows a compact strip containing:

- Scope name, type, status.
- One or two readiness signals (connected, configured, archived).
- Counts contributed by modules (for example records, pending review, errors).
- Primary action (Create) and secondary actions (Review, Plan/Settings).
- A link to the scope's settings.

The strip is part of the scope shell, not each page, so it stays consistent.

### 5.2 Scope landing

The landing page is composed from config:

- Metric tiles contributed by modules.
- Module cards grouped by navigation group.
- A readiness row for modules that cannot run yet ("Needs connection",
  "No strategy").
- Recent activity.
- A "View all" link per group.

A card has: label, description, icon, status badge, and primary route. The
landing shows at most three rows per group; the rest live behind "View all".

### 5.3 Sections

A module can declare multiple sections:

```yaml
- key: content
  scope: site
  sections:
    - key: library
      label: Library
      path: /content
    - key: review
      label: Review queue
      path: /content/review
      badge: pending-review
    - key: published
      label: Published
      path: /content/published
```

The first section is the module's default route. Section labels and order are
configurable.

### 5.4 Settings

Settings are scoped:

- **Account settings**: profile, organisation, members, billing, integrations.
- **Container settings**: name, defaults, members, danger zone.
- **Resource settings**: connection/credentials, domain defaults, archive.

Settings panels are module contributions. The shell renders a settings layout
with a section menu; modules add panels. Settings resolve in this order:
resource override → container default → organisation default → platform default.

---

## 6. Module manifest

A module is the unit of feature composition.

| Property | Meaning |
| --- | --- |
| `key` | Stable identifier |
| `label` / `plural` | UI labels |
| `scope` | Layer key or `account` |
| `group` | Navigation group |
| `sections` | Routes and labels |
| `landing` | Whether the module contributes a card and metrics |
| `settings` | Settings panels contributed |
| `badges` | Counters exposed to nav/breadcrumb |
| `permissions` | Read/write/admin actions |
| `capabilities` | Optional feature flags |
| `search` | Whether the module contributes search results |
| `audit` | Whether actions are audited |

Module library for a content-style SaaS:

| Module | Scope | Purpose |
| --- | --- | --- |
| Home | account | Usage, stats, recent activity |
| Projects | account | Container list |
| Sites | account | Resource list |
| Content | resource | Library, review, published |
| Create | resource | Draft/cluster/plan generation |
| Plan | resource | Strategy and marketing plan |
| Research | resource | Evidence, opportunities, briefs |
| Health | resource | Link health and quality checks |
| Activity | resource | Runs and audit trail |
| Integrations | account | External connections |
| Settings | account/resource | Scoped configuration |

Module library for a project tracker: Home, Teams, Projects, Boards, Tasks,
Backlog, Reports, Members, Settings.

The generator should treat modules as **contributions**, not hardcoded pages.
A module can be enabled, disabled, renamed, or moved between scope layers when
the layer contract allows it.

---

## 7. Permissions and scoping

### 7.1 Roles

Default roles:

| Role | Typical access |
| --- | --- |
| `owner` | Everything, including billing and deletion |
| `admin` | Manage members, settings, all modules |
| `editor` | Create and edit module records |
| `viewer` | Read-only |

Roles are organisation-level by default. Optional `spaceMemberships` allow
per-container overrides for agencies and client work.

### 7.2 Permission resolution

```text
can(user, action, scope) =
  organisation role grants action
  OR container membership grants action
  OR resource membership grants action
```

Rules:

- Default deny.
- Every module declares `read`, `write`, and `admin` actions.
- Route loaders check permission before rendering, not only buttons.
- Settings inheritance and permission inheritance are separate: a viewer can
  read project defaults but cannot change them.
- Archive/delete require `admin` on the scope and follow the layer's `archive`
  policy.

### 7.3 Scoping

- Every domain record carries `orgId` and the resource `scopeId`.
- Container and tenant IDs are denormalized when queries need them.
- Every query filters by the caller's accessible organisation and scope.
- No module may query across scopes without an explicit permission check.

---

## 8. Data model

### 8.1 Platform tables

| Table | Purpose |
| --- | --- |
| `organizations` | Tenant root: name, slug, plan, createdBy, archivedAt |
| `memberships` | `orgId`, `userId`, `role` |
| `spaces` | Generic hierarchy node: `orgId`, `parentId`, `type`, `key`, `name`, `metadata`, `position`, `archivedAt` |
| `spaceMemberships` | Optional per-container role overrides |
| `invitations` | Pending invitations |
| `settings` | Scoped key/value overrides: `scopeType`, `scopeId`, `key`, `value` |
| `auditEvents` | Actor, action, scope, target, timestamp |
| `featureFlags` | Optional per-org or per-scope flags |

`spaces` is the recommended generic hierarchy table:

```text
spaces
  _id
  orgId
  parentId        // null for the tenant root's first container
  type            // "project", "site", "team", ...
  key             // mutable display slug
  name
  metadata        // module-specific fields
  position
  archivedAt
```

Indexes:

- `by_org_type`
- `by_parent`
- `by_org_type_slug` (uniqueness per parent/type if slugs are used)
- `by_org_archived`

### 8.2 Domain tables

Modules own their tables. A content module might use `contentItems`; a CRM might
use `deals`. Every domain table references:

- `orgId`
- `scopeId` (the resource node)
- `createdBy`
- timestamps

If a module needs container-level aggregation, add `containerId` or resolve it
through `spaces.parentId`.

### 8.3 Typed tables vs generic spaces

Two valid strategies:

| Strategy | When to use | Trade-off |
| --- | --- | --- |
| Generic `spaces` | Shell generator, arbitrary layers, fast iteration | Less type safety; joins to resolve labels |
| Generated typed tables per layer | Generated app with known layers | Strong types; schema migration when layers change |

Recommendation: use `spaces` for the platform hierarchy, and generate typed
domain tables for modules. This keeps the hierarchy flexible while module code
stays typed.

### 8.4 Identifiers in URLs

- Prefer immutable **IDs** in route params (`/sites/[siteId]`) and display slugs
  as labels.
- Mutable slugs in URLs require redirects on rename.
- If pretty URLs are a product requirement, keep the slug immutable after
  creation and store redirects for renames.

---

## 9. Configuration format

### 9.1 Full example — content studio

```yaml
version: 1

app:
  name: Acme Content Studio
  slug: acme-studio
  theme:
    accent: "#17130f"
    background: "#f5f1e8"

hierarchy:
  - key: organization
    label: Organisation
    plural: Organisations
    route: org
    role: tenant
    parent: null
    path: hidden
    singleton: true
    switcher: false
    breadcrumb: always
    create: system
    archive: restrict

  - key: project
    label: Project
    plural: Projects
    route: projects
    role: container
    parent: organization
    path: derived
    derivedFrom: site
    singleton: false
    switcher: true
    breadcrumb: always
    create: user
    archive: restrict

  - key: site
    label: Site
    plural: Sites
    route: sites
    role: resource
    parent: project
    path: segment
    urlParam: siteId
    singleton: false
    switcher: true
    breadcrumb: always
    create: user
    archive: cascade

branding:
  logo: /logo.svg
  supportEmail: support@example.com

navigation:
  groups:
    - key: workspace
      label: Workspace
      items: [home, projects, sites]
    - key: content
      label: Content
      items: [content, review]
    - key: connect
      label: Connect
      items: [integrations]
    - key: account
      label: Account
      items: [settings]

modules:
  - key: home
    label: Home
    scope: organization
    group: workspace
    landing:
      metrics: [sites, records, pendingReview]
  - key: projects
    label: Projects
    scope: organization
    group: workspace
    landing:
      card: true
  - key: sites
    label: Sites
    scope: organization
    group: workspace
    landing:
      card: true
  - key: content
    label: Content
    scope: site
    group: content
    landing:
      card: true
      metrics: [records, pendingReview, published]
    sections:
      - key: library
        label: Library
        path: /content
      - key: review
        label: Review queue
        path: /content/review
        badge: pendingReview
      - key: published
        label: Published
        path: /content/published
  - key: create
    label: Create
    scope: site
    group: workspace
    sections:
      - key: create
        label: Create
        path: /create
  - key: plan
    label: Plan
    scope: site
    group: workspace
    sections:
      - key: strategy
        label: Strategy
        path: /plan/strategy
      - key: marketing
        label: Marketing plan
        path: /plan/marketing
  - key: research
    label: Research
    scope: site
    group: workspace
    sections:
      - key: research
        label: Research
        path: /research
  - key: health
    label: Health
    scope: site
    group: workspace
    sections:
      - key: health
        label: Health
        path: /health
  - key: activity
    label: Activity
    scope: site
    group: workspace
    sections:
      - key: activity
        label: Activity
        path: /activity
  - key: integrations
    label: Integrations
    scope: organization
    group: connect
  - key: settings
    label: Settings
    scope: site
    group: account
    sections:
      - key: connection
        label: Connection
        path: /settings/connection
      - key: editorial
        label: Editorial profile
        path: /settings/editorial
      - key: defaults
        label: Defaults
        path: /settings/defaults

permissions:
  roles:
    owner:
      all: true
    admin:
      modules: ["*"]
      actions: [manageMembers, manageSettings, archive]
    editor:
      modules: [content, create, plan, research]
      actions: [read, create, edit]
    viewer:
      modules: [content, plan]
      actions: [read]
```

### 9.2 Minimal example — flat SaaS

```yaml
version: 1

app:
  name: Simple Tracker
  slug: simple-tracker

hierarchy:
  - key: organization
    label: Account
    plural: Accounts
    route: org
    role: tenant
    parent: null
    path: hidden
    singleton: true
    breadcrumb: never
  - key: workspace
    label: Workspace
    plural: Workspaces
    route: workspaces
    role: resource
    parent: organization
    path: segment
    urlParam: workspaceId
    switcher: true
    breadcrumb: always
    create: user

navigation:
  groups:
    - key: workspace
      label: Workspace
      items: [home, workspaces, records]
    - key: account
      label: Account
      items: [settings]

modules:
  - key: home
    label: Home
    scope: organization
    group: workspace
  - key: workspaces
    label: Workspaces
    scope: organization
    group: workspace
  - key: records
    label: Records
    scope: workspace
    group: workspace
  - key: settings
    label: Settings
    scope: workspace
    group: account
```

### 9.3 Validation rules

- Exactly one `role: tenant` layer, at the root.
- Layer count between 2 and 5.
- Every `parent` references an existing layer and the chain has no cycles.
- `route` segments are unique, lowercase, and do not collide with reserved
  segments (`api`, `settings`, `new`, `invite`, `auth`).
- `path: derived` requires `derivedFrom` and a child layer that has one parent.
- `singleton: true` is allowed only on tenant or container layers, not resources.
- Module keys and section keys are unique.
- Every module `scope` references an existing layer or `account`.
- A module path is unique within its scope.
- `nav.items` reference existing modules or global items.
- Badge and metric keys reference declared providers.
- Permission roles reference declared actions.
- At least one module must provide a landing page for each layer that has a
  landing route.

### 9.4 Versioning and migrations

- `version` is required. The loader rejects unknown major versions.
- Safe changes (no rebuild): labels, descriptions, order, icons, theme,
  badges, feature flags.
- Regeneration changes: module sections, navigation groups, landing cards.
- Migration changes: layer keys, route segments, layer count, `path` mode,
  permissions model. These require a migration plan and redirects.
- The creation wizard must classify a change and explain what it will do before
  generating.

---

## 10. Creation-time experience

The config can be authored two ways, but both edit the same model.

### 10.1 Form flow

1. **Template**: Content studio, project tracker, CRM, minimal, blank.
2. **App identity**: name, slug, logo, theme, support email.
3. **Hierarchy builder**:
   - Add 2–5 layers.
   - For each: label, plural, route segment, role, parent, URL mode,
     singleton, switcher, breadcrumb visibility, create policy, archive policy.
   - Live breadcrumb preview.
4. **Modules**:
   - Pick from the module library.
   - Assign each module to a scope and navigation group.
   - Choose landing cards, metrics, sections, settings panels, badges.
5. **Permissions**:
   - Start from the default role matrix.
   - Toggle module/action access per role.
6. **Review**:
   - Preview sidebar, breadcrumb, and landing page for a sample scope.
   - Show the generated YAML.
   - Download or commit `app.config.yaml`.
7. **Generate**:
   - Routes, navigation, breadcrumb, scope shell, tables, seed data, tests.

### 10.2 YAML flow

- Upload or paste YAML.
- Validate and show errors with paths (`hierarchy[1].parent`).
- Populate the form for visual editing.
- Diff against the current config before applying.

### 10.3 Guardrails

- The form must not allow a hierarchy shape the runtime cannot route.
- Structural changes show a "requires rebuild/migration" warning.
- Reserved route segments and duplicate slugs are blocked inline.
- The YAML is the canonical artifact stored in the repository; the database may
  store labels and feature flags, but not the route shape.
- The wizard never generates an app with an invalid hierarchy, even if the user
  skips the review step.

---

## 11. Runtime architecture

### 11.1 Recommended split

Use a **hybrid** approach:

- **Runtime config** for labels, navigation, breadcrumb visibility, landing
  cards, theme, badges, and feature flags.
- **Generated code** for route files, typed layer tables, and module scaffolds
  when the app is created.

This gives fast iteration on presentation without a rebuild, while keeping
routes and data access type-safe.

### 11.2 Core runtime pieces

| Piece | Responsibility |
| --- | --- |
| `loadConfig()` | Load and validate `app.config.yaml` at build time |
| `ScopeResolver` | Map route params to organisation, containers, resource, module |
| `RouteBuilder` | Generate or validate the route tree from layers and modules |
| `NavBuilder` | Build sidebar groups from config + current scope |
| `BreadcrumbBuilder` | Build crumbs, menus, and visibility from config + context |
| `ScopeShell` | Breadcrumb + overview strip + section nav + content |
| `ScopeLanding` | Metric tiles + module cards + readiness rows |
| `PermissionGate` / `can()` | Enforce module and action access |
| `SettingsResolver` | Resolve scoped settings with inheritance |
| `ModuleRegistry` | Map module keys to React components and data providers |
| `ContributionRegistry` | Collect landing cards, metrics, badges, settings, search |

### 11.3 Scope context

```ts
type ScopeContext = {
  organization: ScopeNode;
  ancestors: ScopeNode[];   // ordered root -> resource
  resource: ScopeNode;      // the unit of work
  module: ModuleConfig;
  section?: SectionConfig;
};
```

Every module receives the context. It never reads route params directly; the
resolver owns that.

### 11.4 Rendering rules

- The scope shell renders before module content and is not remounted between
  sections.
- The overview strip reads counts from registered metric providers, not from
  each page.
- A module declares its own loading/error/empty states.
- A module cannot render outside its declared scope. A misconfigured module
  fails validation, not at runtime.

---

## 12. Templates

| Template | Hierarchy | Modules |
| --- | --- | --- |
| Content studio | Organisation > Project > Site | Home, Projects, Sites, Content, Create, Plan, Research, Health, Activity, Integrations, Settings |
| Project tracker | Organisation > Team > Project > Board | Home, Teams, Projects, Boards, Tasks, Backlog, Reports, Members, Settings |
| CRM | Organisation > Pipeline > Account > Deal | Home, Pipelines, Accounts, Deals, Activities, Reports, Members, Settings |
| Minimal | Organisation > Workspace | Home, Workspaces, Records, Settings |

The q-key plan is the content-studio template with:
`project.path: derived`, `site.path: segment`, a review queue, a plan/research
pair, health checks, and account-level integrations.

---

## 13. Implementation phases

### P0 — Config and validation

- Define the YAML schema and TypeScript types.
- Build the validator with readable path errors.
- Ship the four templates as valid configs.
- Decide runtime vs generated routes; write the decision down.

Acceptance: every template validates; invalid configs fail with a specific
message; the same config produces the same resolved route/nav model.

### P1 — Scope runtime

- `ScopeResolver`, `RouteBuilder`, `NavBuilder`, `BreadcrumbBuilder`.
- `ScopeShell` with overview strip and section nav.
- `ScopeLanding` with metric and module cards.
- `PermissionGate` and settings resolver.

Acceptance: a minimal template runs end to end with no domain modules; the
breadcrumb and sidebar match the config for each scope.

### P2 — Generator

- Generate route files or a runtime route manifest from config.
- Generate the platform tables (`organizations`, `memberships`, `spaces`,
  `settings`, `auditEvents`).
- Generate module scaffolds and typed domain tables.
- Generate seed data and a default organisation/project/resource.

Acceptance: create a fresh app, run it, and navigate the full hierarchy without
manual route edits.

### P3 — Creation wizard

- Form for identity, hierarchy, modules, permissions, theme.
- YAML import/export and diff.
- Live sidebar/breadcrumb/landing preview.
- Change classification: safe / regenerate / migrate.

Acceptance: a non-developer can generate a valid app from a template and change
labels/order without touching code; structural changes are blocked or explained.

### P4 — Module library and hardening

- Ship the content-studio, tracker, and CRM module sets.
- Permission matrix tests for each role and scope.
- Mobile navigation and breadcrumb behavior.
- Accessibility checks for menus and switchers.
- Config contract tests: snapshots of routes, nav, breadcrumbs, landing cards.

Acceptance: all templates pass the contract and permission tests; mobile
navigation exposes the same destinations as desktop.

---

## 14. Acceptance criteria

- A new app can be described entirely by one config file plus module code.
- Changing a label, order, icon, or theme does not require a rebuild.
- Changing layers or route segments produces a migration plan.
- Every screen has a resolvable scope context.
- Sidebar, breadcrumbs, landing cards, settings, and badges come from the same
  config.
- Breadcrumb menus contain siblings, create actions, and settings where allowed.
- Permissions are enforced at the route and data layer, not only in the UI.
- A flat two-layer app and a four-layer app use the same shell primitives.
- No module hardcodes the hierarchy labels or depth.

---

## 15. Open decisions

1. **Generic `spaces` vs generated typed tables.** Recommendation: `spaces` for
   hierarchy, typed tables for module data.
2. **IDs vs slugs in URLs.** Recommendation: immutable IDs in route params,
   slugs as labels.
3. **Runtime config vs codegen.** Recommendation: hybrid; config for
   presentation, generated code for routes and typed layers.
4. **Maximum depth.** Recommendation: hard limit of five layers, warn above
   four.
5. **Module packaging.** Recommendation: a module library with contribution
   points, not generated one-off pages.
6. **Multi-tenancy.** Shared database with `orgId` for the shell default;
   schema-per-tenant is a separate deployment option.
