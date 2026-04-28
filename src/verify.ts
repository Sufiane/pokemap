import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import type { Browser, Page } from "puppeteer";
import { adoptInitialPage, launchBrowser, setupPage } from "./browser.ts";
import { FlowError, verifyOne } from "./gmaps-flow.ts";
import { loadProgress, saveProgress } from "./state.ts";
import type { Manhole, Progress } from "./types.ts";
import { jitter } from "./utils.ts";

const MIN_DELAY_MS = 6_000;
const MAX_DELAY_MS = 14_000;

interface VerifyOptions {
  limit: number | null;
  listName: string;
  rollback: boolean;
}

interface VerifySummary {
  saved: number;
  notSaved: string[];
  listMissing: string[];
  errors: { manhole_no: string; reason: string }[];
}

// ────────────────────────────────────────────────────────────────────────────
// Pure utilities
// ────────────────────────────────────────────────────────────────────────────

function parsePositiveInt(raw: string | undefined, flag: string): number | null {
  if (raw === undefined) {
    return null;
  }

  const n = Number(raw);

  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`${flag} must be a positive number, got ${raw}`);
  }

  return n;
}

function parseOptions(): VerifyOptions {
  const { values } = parseArgs({
    options: {
      limit: { type: "string" },
      "list-name": { type: "string", default: "pokemon manhole covers" },
      "no-rollback": { type: "boolean", default: false },
    },
  });

  return {
    limit: parsePositiveInt(values.limit, "--limit"),
    listName: values["list-name"] ?? "pokemon manhole covers",
    rollback: !values["no-rollback"],
  };
}

function buildQueue(manholes: Manhole[], progress: Progress, opts: VerifyOptions): Manhole[] {
  const byNo = new Map(manholes.map((m) => [m.manhole_no, m]));
  let queue = progress.done.flatMap((no) => {
    const m = byNo.get(no);

    return m ? [m] : [];
  });

  if (opts.limit !== null) {
    queue = queue.slice(0, opts.limit);
  }

  return queue;
}

function emptySummary(): VerifySummary {
  return { saved: 0, notSaved: [], listMissing: [], errors: [] };
}

// ────────────────────────────────────────────────────────────────────────────
// Rollback persistence
// ────────────────────────────────────────────────────────────────────────────

async function rollbackStaleEntries(progress: Progress, summary: VerifySummary, opts: VerifyOptions): Promise<void> {
  if (!opts.rollback) {
    return;
  }

  const stale = new Set([...summary.notSaved, ...summary.listMissing]);

  if (stale.size === 0) {
    return;
  }

  progress.done = progress.done.filter((no) => !stale.has(no));
  await saveProgress(progress);
}

// ────────────────────────────────────────────────────────────────────────────
// Loop body
// ────────────────────────────────────────────────────────────────────────────

async function verifyManhole(page: Page, m: Manhole, opts: VerifyOptions, label: string, summary: VerifySummary): Promise<void> {
  try {
    const state = await verifyOne(page, m, opts.listName);

    if (state === "saved") {
      summary.saved++;
      console.log(`${label} — OK (saved)`);

      return;
    }

    if (state === "not-saved") {
      summary.notSaved.push(m.manhole_no);
      console.warn(`${label} — STALE (in progress.done but NOT in list)`);

      return;
    }

    summary.listMissing.push(m.manhole_no);
    console.warn(`${label} — list "${opts.listName}" not found at all`);
  } catch (e) {
    const reason = e instanceof FlowError ? e.reason : String(e);

    summary.errors.push({ manhole_no: m.manhole_no, reason });
    console.warn(`${label} — VERIFY FAILED: ${reason}`);
  }
}

async function runVerify(page: Page, queue: Manhole[], opts: VerifyOptions, progress: Progress): Promise<VerifySummary> {
  const summary = emptySummary();
  let i = 0;

  for (const m of queue) {
    i++;

    const label = `[${i}/${queue.length}] #${m.manhole_no} ${m.name}`;

    await verifyManhole(page, m, opts, label, summary);

    if (i % 25 === 0) {
      await rollbackStaleEntries(progress, summary, opts);
    }

    if (i < queue.length) {
      await jitter(MIN_DELAY_MS, MAX_DELAY_MS);
    }
  }

  await rollbackStaleEntries(progress, summary, opts);

  return summary;
}

function printSummary(summary: VerifySummary, opts: VerifyOptions): void {
  console.log("");
  console.log("=".repeat(60));
  console.log(`[verify] confirmed saved:        ${summary.saved}`);
  console.log(`[verify] stale (rolled back):    ${summary.notSaved.length}`);
  console.log(`[verify] list missing:           ${summary.listMissing.length}`);
  console.log(`[verify] errors:                 ${summary.errors.length}`);

  if (summary.notSaved.length > 0) {
    console.log("");
    console.log("[verify] manhole_nos rolled back from progress.done:");
    console.log("  " + summary.notSaved.join(", "));
    console.log("");
    console.log("Run `npm run push -- --resume` to re-save them.");
  }

  if (!opts.rollback && summary.notSaved.length > 0) {
    console.log("[verify] (--no-rollback was set; progress.json untouched)");
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Entry
// ────────────────────────────────────────────────────────────────────────────

function registerSigintHandler(progress: Progress, summary: VerifySummary, opts: VerifyOptions, browser: Browser): void {
  process.on("SIGINT", () => {
    void rollbackStaleEntries(progress, summary, opts)
      .then(() => browser.close())
      .then(() => process.exit(0));
  });
}

async function main(): Promise<void> {
  const opts = parseOptions();

  console.log("[verify] options:", opts);

  const manholes = JSON.parse(await readFile("data/manholes.json", "utf8")) as Manhole[];
  const progress = await loadProgress();
  const queue = buildQueue(manholes, progress, opts);

  console.log(`[verify] checking ${queue.length} entries marked done in progress.json`);

  if (queue.length === 0) {
    console.log("[verify] nothing to verify");

    return;
  }

  const browser = await launchBrowser();
  const summary = emptySummary();

  registerSigintHandler(progress, summary, opts, browser);

  try {
    const page = await adoptInitialPage(browser, "verify");

    await setupPage(page);

    const result = await runVerify(page, queue, opts, progress);

    summary.saved = result.saved;
    summary.notSaved = result.notSaved;
    summary.listMissing = result.listMissing;
    summary.errors = result.errors;

    printSummary(summary, opts);
  } finally {
    await browser.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error("[verify] fatal:", err);
  process.exit(1);
});
