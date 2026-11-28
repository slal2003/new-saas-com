/**
 * new-saas local generator (v1 CLI seed).
 *
 * Renders a validated project spec into files on disk, using the same
 * deterministic renderer as the webapp (`src/lib/scaffold/render.ts`).
 * No auth, no billing: maintainer use only.
 *
 * Usage (from the repo root):
 *   npx tsx scripts/generate.mts --spec <project.yaml> [--out <dir>]
 *        [--dry-run] [--json] [--force] [--skip a.md,b.ts]
 *
 * - --out   defaults to dist/<slug>
 * - --dry-run lists the files that would be written, writes nothing
 * - --force overwrites existing files (default: skip and report)
 * - --skip  comma-separated repo-relative paths never written (for curated
 *           files kept by hand, e.g. a custom README.md)
 *
 * The spec never contains secrets; the renderer rejects secret-like keys.
 */
import { mkdir, writeFile, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import process from "node:process";
import { parse } from "yaml";
import { renderScaffold } from "../src/lib/scaffold/render";
import { safeParseProjectSpec } from "../src/lib/spec/schema";

type Args = {
  spec?: string;
  out?: string;
  dryRun: boolean;
  json: boolean;
  force: boolean;
  skip: string[];
};

function parseArgs(argv: string[]): Args {
  const args: Args = { dryRun: false, json: false, force: false, skip: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "--dry-run":
        args.dryRun = true;
        break;
      case "--json":
        args.json = true;
        break;
      case "--force":
        args.force = true;
        break;
      case "--spec":
        args.spec = argv[i + 1];
        i += 1;
        break;
      case "--out":
        args.out = argv[i + 1];
        i += 1;
        break;
      case "--skip":
        args.skip = (argv[i + 1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
        i += 1;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!args.spec) throw new Error("--spec <path to project.yaml> is required");
  return args;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const specPath = resolve(process.cwd(), args.spec);
  const raw = await import("node:fs/promises").then((fs) => fs.readFile(specPath, "utf8"));
  const input = parse(raw);

  const parsed = safeParseProjectSpec(input);
  if (!parsed.success) {
    const issues = parsed.issues.map((i) => `  ${i.path}: ${i.message}`).join("\n");
    if (args.json) {
      console.log(JSON.stringify({ ok: false, issues: parsed.issues }));
    } else {
      console.error(`Invalid project spec (${specPath}):\n${issues}`);
    }
    process.exit(1);
  }

  const rendered = await renderScaffold(parsed.data);
  const outDir = args.out
    ? isAbsolute(args.out)
      ? args.out
      : resolve(process.cwd(), args.out)
    : join(process.cwd(), "dist", rendered.slug);

  const written: string[] = [];
  const skipped: string[] = [];
  const kept: string[] = [];

  for (const [path, content] of Object.entries(rendered.files)) {
    if (args.skip.includes(path)) {
      kept.push(path);
      continue;
    }
    const target = join(outDir, path);
    if (!args.force && (await exists(target))) {
      skipped.push(path);
      continue;
    }
    if (!args.dryRun) {
      const lastSlash = target.lastIndexOf("/");
      if (lastSlash > 0) await mkdir(target.slice(0, lastSlash), { recursive: true });
      await writeFile(target, content);
    }
    written.push(path);
  }

  const summary = {
    ok: true,
    slug: rendered.slug,
    outDir,
    dryRun: args.dryRun,
    files: Object.keys(rendered.files).length,
    written,
    skippedExisting: skipped,
    skippedByFlag: kept,
    lock: {
      template: rendered.lock.template,
      checksum: rendered.lock.checksum,
    },
    envVars: rendered.plan.envVars.map((v) => v.name),
  };

  if (args.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`Rendered ${summary.slug} (template ${rendered.lock.template.id} v${rendered.lock.template.version})`);
    console.log(`  out:      ${outDir}${args.dryRun ? " (dry-run, nothing written)" : ""}`);
    console.log(`  written:  ${written.length}/${summary.files}`);
    if (skipped.length > 0) console.log(`  existing: ${skipped.join(", ")}`);
    if (kept.length > 0) console.log(`  kept:     ${kept.join(", ")}`);
    console.log(`  checksum: ${rendered.lock.checksum}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
