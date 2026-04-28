import type { Page } from "puppeteer";
import { jitter } from "../utils.ts";
import { ACCOUNT_REGEX, NAV_TIMEOUT_MS } from "./labels.ts";

async function isLoggedIn(page: Page): Promise<boolean> {
  // Cookies: most reliable, language-independent.
  const cookies = await page.cookies("https://www.google.com");
  const names = new Set(cookies.map((c) => c.name));

  if (names.has("SID") && (names.has("SAPISID") || names.has("__Secure-1PSID"))) {
    return true;
  }

  // DOM fallback.
  return page.evaluate((accountSrc: string) => {
    const re = new RegExp(accountSrc);
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>("a[aria-label], button[aria-label], [aria-label][role='button']"),
    );

    return candidates.some((el) => re.test(el.getAttribute("aria-label") ?? ""));
  }, ACCOUNT_REGEX.source);
}

export async function ensureLoggedIn(page: Page): Promise<void> {
  await page.goto("https://www.google.com/maps", { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });
  console.log("[gmaps] checking login...");

  if (await isLoggedIn(page)) {
    console.log("[gmaps] logged in (cookie/DOM signal detected)");

    return;
  }

  console.log("[gmaps] not logged in.");
  console.log("[gmaps] Sign in to Google in the open browser window.");
  console.log("[gmaps] Tip: if the Google login page says 'this browser may not be secure', try signing in at https://accounts.google.com/ in a tab on the SAME window.");
  console.log("[gmaps] Polling cookies every 5s...");

  while (true) {
    await jitter(5000, 5000);

    const ok = await isLoggedIn(page).catch(() => false);

    if (ok) {
      console.log("[gmaps] logged in");

      return;
    }
  }
}
