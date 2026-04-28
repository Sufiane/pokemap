import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import type { Browser, Page } from "puppeteer";
import { adoptInitialPage, isPageHealthy, launchBrowser, recreatePage, setupPage } from "./browser.ts";
import { FlowError, saveOne } from "./gmaps-flow.ts";
import { isDone, loadProgress, markDone, markFailed, saveProgress } from "./state.ts";
import type { Manhole, Progress, PushOptions } from "./types.ts";
import { jitter } from "./utils.ts";

const MIN_DELAY_MS = 10_000;
const MAX_DELAY_MS = 30_000;
const LONG_BREAK_EVERY = 25;
const LONG_BREAK_MIN_MS = 60_000;
const LONG_BREAK_MAX_MS = 120_000;
const PER_MANHOLE_RETRY_COUNT = 2;

const TRANSIENT_RE =
  /detached Frame|Frame got detached|Session closed|Target closed|Execution context was destroyed|Cannot find context|Navigation failed|Protocol error/i;

// ────────────────────────────────────────────────────────────────────────────
// Pure utilities
// ────────────────────────────────────────────────────────────────────────────

function isTransient(e: unknown): boolean {
  return TRANSIENT_RE.test(String(e));
}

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

function parseOptions(): PushOptions {
  const { values } = parseArgs({
    options: {
      limit: { type: "string" },
      resume: { type: "boolean", default: false },
      "list-name": { type: "string", default: "pokemon manhole covers" },
      "with-notes": { type: "boolean", default: false },
    },
  });

  return {
    limit: parsePositiveInt(values.limit, "--limit"),
    resume: Boolean(values.resume),
    listName: values["list-name"] ?? "pokemon manhole covers",
    withNotes: Boolean(values["with-notes"]),
  };
}

function buildQueue(manholes: Manhole[], progress: Progress, opts: PushOptions): Manhole[] {
  let queue = manholes;

  if (opts.resume) {
    queue = queue.filter((m) => !isDone(progress, m.manhole_no));
  }

  if (opts.limit !== null) {
    queue = queue.slice(0, opts.limit);
  }

  return queue;
}

// ────────────────────────────────────────────────────────────────────────────
// Page lifecycle helpers
// ────────────────────────────────────────────────────────────────────────────

async function parkPage(page: Page): Promise<void> {
  // Park on about:blank so Chromium has no reason to GC the Maps frame
  // resources during a long sleep.
  try {
    await page.goto("about:blank", { waitUntil: "domcontentloaded", timeout: 10_000 });
  } catch {
    /* page may be unhealthy — health check on next iteration handles it */
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Save loop
// ────────────────────────────────────────────────────────────────────────────

interface SaveAttemptResult {
  ok: boolean;
  err: unknown;
  page: Page;
}

async function attemptSave(
  browser: Browser,
  page: Page,
  m: Manhole,
  opts: PushOptions,
  label: string,
): Promise<SaveAttemptResult> {
  let current = page;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= PER_MANHOLE_RETRY_COUNT; attempt++) {
    try {
      if (attempt === 0) {
        console.log(`${label} — saving...`);
      } else {
        console.log(`${label} — retry ${attempt}/${PER_MANHOLE_RETRY_COUNT}...`);
      }

      if (!(await isPageHealthy(current))) {
        current = await recreatePage(browser, current, "push");
      }

      await saveOne(current, m, opts.listName, opts.withNotes);

      return { ok: true, err: undefined, page: current };
    } catch (e) {
      lastErr = e;

      if (!isTransient(e) || attempt === PER_MANHOLE_RETRY_COUNT) {
        break;
      }

      console.warn(`${label} — transient error: ${String(e).slice(0, 120)} — recovering and retrying...`);
      current = await recreatePage(browser, current, "push");
      await jitter(2000, 4000);
    }
  }

  return { ok: false, err: lastErr, page: current };
}

async function recordOutcome(
  progress: Progress,
  m: Manhole,
  label: string,
  result: SaveAttemptResult,
): Promise<void> {
  if (result.ok) {
    markDone(progress, m.manhole_no);
    await saveProgress(progress);
    console.log(`${label} — done`);

    return;
  }

  const err = result.err;
  const reason = err instanceof FlowError ? err.reason : String(err);
  const detail = err instanceof Error ? err.message : String(err);

  markFailed(progress, m.manhole_no, reason);
  await saveProgress(progress);
  console.warn(`${label} — FAILED: ${reason}`);

  if (detail && detail !== reason) {
    console.warn(`  detail: ${detail}`);
  }
}

async function pauseBetweenSaves(page: Page, i: number, total: number): Promise<void> {
  if (i >= total) {
    return;
  }

  if (i % LONG_BREAK_EVERY === 0) {
    console.log(`[push] long break (${LONG_BREAK_MIN_MS / 1000}-${LONG_BREAK_MAX_MS / 1000}s)`);
    await parkPage(page);
    await jitter(LONG_BREAK_MIN_MS, LONG_BREAK_MAX_MS);

    return;
  }

  await jitter(MIN_DELAY_MS, MAX_DELAY_MS);
}

async function handleInterstitial(err: unknown): Promise<void> {
  if (err instanceof FlowError && err.reason === "interstitial") {
    console.warn("[push] interstitial detected — pausing 5 minutes for you to resolve it manually");
    await jitter(300_000, 300_000);
  }
}

async function runQueue(browser: Browser, initialPage: Page, queue: Manhole[], progress: Progress, opts: PushOptions): Promise<void> {
  let page = initialPage;
  let i = 0;

  for (const m of queue) {
    i++;

    const label = `[${i}/${queue.length}] #${m.manhole_no} ${m.name} (${m.pref_name})`;
    const result = await attemptSave(browser, page, m, opts, label);

    page = result.page;

    await recordOutcome(progress, m, label, result);
    await handleInterstitial(result.err);
    await pauseBetweenSaves(page, i, queue.length);
  }

  console.log(`[push] complete. done=${progress.done.length} failed=${progress.failed.length}`);
}

// ────────────────────────────────────────────────────────────────────────────
// Entry
// ────────────────────────────────────────────────────────────────────────────

function registerSigintHandler(progress: Progress, browser: Browser): void {
  const stop = async (): Promise<void> => {
    console.log("\n[push] flushing progress and closing browser...");
    await saveProgress(progress);
    await browser.close().catch(() => {});
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void stop();
  });
}

async function main(): Promise<void> {
  const opts = parseOptions();

  console.log("[push] options:", opts);

  const manholes = JSON.parse(await readFile("data/manholes.json", "utf8")) as Manhole[];
  const progress = await loadProgress();
  const queue = buildQueue(manholes, progress, opts);

  console.log(`[push] queue: ${queue.length} of ${manholes.length} (${progress.done.length} already done)`);

  if (queue.length === 0) {
    console.log("[push] nothing to do");

    return;
  }

  const browser = await launchBrowser();

  registerSigintHandler(progress, browser);

  try {
    const page = await adoptInitialPage(browser, "push");

    await setupPage(page);
    await runQueue(browser, page, queue, progress, opts);
  } finally {
    await saveProgress(progress);
    await browser.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error("[push] fatal:", err);
  process.exit(1);
});
