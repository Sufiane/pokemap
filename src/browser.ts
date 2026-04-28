import { resolve } from "node:path";
import type { Browser, Page } from "puppeteer";
import puppeteerExtra from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import { installBrowserHelpers } from "./browser-helpers.ts";
import { ensureLoggedIn } from "./gmaps-flow.ts";

// puppeteer-extra doesn't ship perfect types; cast once here so every consumer
// gets a properly-typed launch() without repeating the cast.
const puppeteer = puppeteerExtra as unknown as typeof import("puppeteer-extra").default & {
  use: (plugin: unknown) => unknown;
  launch: typeof import("puppeteer").default.launch;
};

puppeteer.use(StealthPlugin());

export const PROFILE_DIR = resolve(".puppeteer-profile");

export async function launchBrowser(): Promise<Browser> {
  return (await puppeteer.launch({
    headless: false,
    userDataDir: PROFILE_DIR,
    defaultViewport: { width: 1280, height: 900 },
    args: [
      "--lang=en-US,en",
      "--disable-blink-features=AutomationControlled",
      "--no-default-browser-check",
      "--no-first-run",
      "--disable-session-crashed-bubble",
      "--hide-crash-restore-bubble",
    ],
    ignoreDefaultArgs: ["--enable-automation", "--restore-last-session"],
  })) as Browser;
}

export async function setupPage(p: Page): Promise<void> {
  await p.setExtraHTTPHeaders({ "Accept-Language": "en-US,en;q=0.9" });
  await installBrowserHelpers(p);
  await ensureLoggedIn(p);
}

// Closes any extra tabs that were open from a previous session and returns the
// single surviving page. Pass `tag` for the caller-specific log prefix.
export async function adoptInitialPage(browser: Browser, tag = "browser"): Promise<Page> {
  const allPages = await browser.pages();
  const page = allPages[0] ?? (await browser.newPage());

  for (const extra of allPages.slice(1)) {
    await extra.close().catch(() => {});
  }

  const closed = Math.max(0, allPages.length - 1);

  if (closed > 0) {
    console.log(`[${tag}] closed ${closed} leftover tab(s)`);
  }

  return page;
}

export async function isPageHealthy(p: Page): Promise<boolean> {
  if (p.isClosed()) {
    return false;
  }

  try {
    await p.evaluate(() => 1);

    return true;
  } catch {
    return false;
  }
}

export async function recreatePage(browser: Browser, prev: Page, tag = "browser"): Promise<Page> {
  console.warn(`[${tag}] recreating page after frame detach...`);

  try {
    await prev.close();
  } catch {
    /* ignore */
  }

  const fresh = await browser.newPage();

  await setupPage(fresh);

  return fresh;
}
