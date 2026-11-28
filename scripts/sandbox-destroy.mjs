#!/usr/bin/env node
/**
 * Destroy a new-saas test sandbox created in Dokploy.
 *
 *   node scripts/sandbox-destroy.mjs ~/.config/dokploy/sandboxes/sbx-<hex>.json
 *        [--yes] [--keep-repo] [--keep-volumes]
 *
 * Dry run by default: prints every resource it would delete.
 *
 * A sandbox uses hosts under *.apps.appsai.eu, so there are no per-app DNS
 * records to clean up. This script removes:
 *   - the Dokploy domains (app + convex hosts)
 *   - the Dokploy application
 *   - the Dokploy compose stack (containers; volumes too unless --keep-volumes)
 *   - the GitHub repo (unless --keep-repo)
 *
 * It refuses to run unless the state file is marked `"sandbox": true`.
 *
 * Auth: DOKPLOY_URL (default https://dok.appsai.eu) and DOKPLOY_API_KEY, or
 * ~/.config/dokploy/key. `gh` must be authenticated for the repo deletion.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const yes = args.includes("--yes");
const keepRepo = args.includes("--keep-repo");
const keepVolumes = args.includes("--keep-volumes");
const stateArg = args.find((arg) => !arg.startsWith("--"));

if (!stateArg) {
  console.error(
    "Usage: node scripts/sandbox-destroy.mjs <state.json> [--yes] [--keep-repo] [--keep-volumes]",
  );
  process.exit(1);
}

const statePath = resolve(stateArg.replace(/^~(?=$|\/)/, homedir()));
if (!existsSync(statePath)) {
  console.error(`State file not found: ${statePath}`);
  process.exit(1);
}
const state = JSON.parse(readFileSync(statePath, "utf8"));
if (state.sandbox !== true) {
  console.error("Refusing to run: state file is not marked \"sandbox\": true.");
  process.exit(1);
}
for (const field of ["hex", "slug"]) {
  if (typeof state[field] !== "string" || !state[field]) {
    console.error(`Refusing to run: state is missing "${field}".`);
    process.exit(1);
  }
}
// Dokploy generates random service names, so only the repo/slug are checked.
if (state.repo && !String(state.repo).includes(state.hex)) {
  console.error(`Refusing to run: repo "${state.repo}" does not contain the sandbox id.`);
  process.exit(1);
}
if (state.slug && !String(state.slug).includes(state.hex)) {
  console.error(`Refusing to run: slug "${state.slug}" does not contain the sandbox id.`);
  process.exit(1);
}

const BASE = (process.env.DOKPLOY_URL ?? "https://dok.appsai.eu").replace(/\/api\/?$/, "") + "/api";
const KEY =
  process.env.DOKPLOY_API_KEY ??
  readFileSync(`${homedir()}/.config/dokploy/key`, "utf8").trim();

async function api(path, body) {
  const res = await fetch(BASE + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-api-key": KEY, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text };
}

const plan = [];

if (state.applicationId) {
  const domains = (await api(`/domain.byApplicationId?applicationId=${state.applicationId}`)).json ?? [];
  for (const domain of domains) plan.push(["domain", domain.host, domain.domainId]);
  plan.push(["application", state.appName ?? state.slug, state.applicationId]);
}
if (state.composeId) {
  const domains = (await api(`/domain.byComposeId?composeId=${state.composeId}`)).json ?? [];
  for (const domain of domains) plan.push(["domain", domain.host, domain.domainId]);
  plan.push([
    "compose",
    state.composeAppName ?? `sbx-${state.hex}-convex`,
    state.composeId,
    keepVolumes ? "volumes kept" : "volumes deleted",
  ]);
}
if (state.repo && !keepRepo) plan.push(["github repo", state.repo]);

if (plan.length === 0) {
  console.log("Nothing to delete (state has no application, compose, or repo).");
  process.exit(0);
}

console.log(`Sandbox sbx-${state.hex} (${state.slug})`);
for (const [kind, name, id, note] of plan) {
  console.log(`  - ${kind.padEnd(12)} ${name ?? ""}${id ? `  (${id})` : ""}${note ? `  [${note}]` : ""}`);
}

if (!yes) {
  console.log("\nDry run. Re-run with --yes to delete.");
  process.exit(0);
}

for (const [kind, name, id] of plan) {
  if (kind === "domain") {
    const result = await api("/domain.delete", { domainId: id });
    console.log(`domain ${name}: ${result.status === 200 ? "deleted" : result.text.slice(0, 200)}`);
  } else if (kind === "application") {
    const result = await api("/application.delete", { applicationId: id });
    console.log(`application: ${result.status === 200 ? "deleted" : result.text.slice(0, 200)}`);
  } else if (kind === "compose") {
    const result = await api("/compose.delete", { composeId: id, deleteVolumes: !keepVolumes });
    console.log(`compose: ${result.status === 200 ? "deleted" : result.text.slice(0, 200)}`);
  }
}

if (state.repo && !keepRepo) {
  try {
    execFileSync("gh", ["repo", "delete", state.repo, "--yes"], { stdio: "inherit" });
  } catch {
    console.error(`Could not delete GitHub repo ${state.repo}; delete it manually.`);
  }
}

renameSync(statePath, `${statePath}.destroyed-${Date.now()}`);
console.log(`\nDone. State file renamed; admin key left at its configured path.`);
