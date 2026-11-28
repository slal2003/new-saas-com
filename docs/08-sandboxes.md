# Test sandboxes — creating a SaaS without a custom domain

Goal: exercise the full generate → deploy loop without buying or configuring a
domain per test. Tested live with `sbx-4aea45`.

## Host convention

| Component | Host |
| --- | --- |
| App | `<slug>-<hex>.apps.appsai.eu` |
| Convex API | `<slug>-<hex>-convex.apps.appsai.eu` (3210) |
| Convex HTTP actions | `<slug>-<hex>-site.apps.appsai.eu` (3211) |
| Convex dashboard | `<slug>-<hex>-dashboard.apps.appsai.eu` (6791) |

One-time DNS: `*.apps.appsai.eu` A record → the deploy server, **DNS only**.

Why this pattern: each host is one label below `apps.appsai.eu`, so it is *not*
covered by the `*.appsai.eu` Cloudflare Origin certificate and Traefik issues a
per-host Let's Encrypt certificate. There are **no per-sandbox DNS records** to
create or clean up.

`<slug>` is `slugify(spec.name)` (≤ 48 chars); `<hex>` is 6 random hex chars, so
a sandbox can never collide with production.

## Isolation

All sandbox services live in the Dokploy project **`sandboxes`**, separate from
the production `new-saas` project. The project stays around; individual services
are destroyed per test.

## Create (current manual flow)

1. **Generate** with a domain-less-ish spec (the sandbox host is the domain):

   ```bash
   npx tsx scripts/generate.mts --spec sandbox.yaml --out <dir> --force
   ```

   Use `payments: none`, `templateVersion: 0.1.1`, and the app host above as
   `domain`.

2. **Repo** (private, one per sandbox):

   ```bash
   gh repo create saas-sbx-<hex> --private --source <dir> --remote origin --push
   ```

3. **Convex compose** in Dokploy:
   - `compose.create`, then `compose.update` with **`sourceType: "raw"`** plus the
     rendered `templates/v0/base/infra/convex/docker-compose.yml`. The API
     defaults new composes to `github`, which fails with "Github Provider not
     found".
   - Env: `INSTANCE_NAME=<slug>`, `POSTGRES_DB=<slug with _ instead of ->`,
     `POSTGRES_URL` without a database name, a 32-byte `INSTANCE_SECRET`,
     `CONVEX_CLOUD_ORIGIN`/`CONVEX_SITE_ORIGIN`, `NEXT_PUBLIC_DEPLOYMENT_URL`.
   - Create the three domains with **`certificateType: "letsencrypt"`**, then
     deploy.
   - Admin key (over SSH to the deploy server):
     `docker exec <composeAppName>-backend-1 sh -c 'cd /convex && ./generate_admin_key.sh'`
     then, from the generated app directory:

     ```bash
     CONVEX_SELF_HOSTED_URL=https://<convex host> \
     CONVEX_SELF_HOSTED_ADMIN_KEY='<key>' npx convex deploy
     npx convex env set SITE_URL https://<app host>
     ```

4. **App** in Dokploy: GitHub repo / `main` / Dockerfile build, then
   - env **and build args** for every `NEXT_PUBLIC_*` value (build args are
     required: `.dockerignore` excludes `.env` from the build context);
   - domain `<app host>:3000` with `certificateType: "letsencrypt"`;
   - deploy and wait for `done`.

5. **Record state** at `~/.config/dokploy/sandboxes/sbx-<hex>.json` with
   `"sandbox": true` plus the application/compose IDs, app/compose names, repo,
   hosts, and project/environment IDs. Keep the Convex admin key next to it.

## Tear down

```bash
# dry run: lists every resource
node scripts/sandbox-destroy.mjs ~/.config/dokploy/sandboxes/sbx-<hex>.json

# delete
node scripts/sandbox-destroy.mjs ~/.config/dokploy/sandboxes/sbx-<hex>.json --yes
```

It deletes the app and Convex domains, the application, the compose stack
(including volumes), and the GitHub repo. Use `--keep-volumes` / `--keep-repo` to
retain either. No DNS cleanup is needed. The state file is renamed
`*.destroyed-<timestamp>`.

Guards: it refuses to run unless the state file is marked `"sandbox": true` and
the slug/repo contain the sandbox id.

## Roadmap

- `scripts/sandbox-create.mjs` (or a `new-saas sandbox` CLI) to automate steps
  1–5, including the raw-compose fix and the Convex function deploy.
- `--no-convex` fast path: app-only sandbox that boots `/setup` (UI smoke test).
- TTL cleanup: a scheduled destroy of sandboxes older than N days.
- Quotas/limits per sandbox, and deleting the Dokploy project when empty.
- Optionally reuse one sandbox repo with per-test branches instead of one repo
  per test.
