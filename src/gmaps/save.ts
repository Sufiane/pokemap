import type { Page } from "puppeteer";
import type { Manhole } from "../types.ts";
import { jitter } from "../utils.ts";
import { clickAction } from "./clickers.ts";
import { dumpMatchingElements, dumpVisibleClickables } from "./diagnostics.ts";
import { FlowError, NAV_TIMEOUT_MS, SAVE_BUTTON_TIMEOUT_MS, SAVE_LABEL_REGEX } from "./labels.ts";
import { createListFromOpenMenu } from "./list-create.ts";
import { maybeAddNote } from "./notes.ts";
import { awaitSaveMenuDecision, waitForPlacePanel } from "./save-menu.ts";

export async function detectInterstitial(page: Page): Promise<boolean> {
  const url = page.url();

  if (url.includes("/sorry/") || url.includes("consent.google.com")) {
    return true;
  }

  const text = await page
    .evaluate(() => document.body?.innerText?.slice(0, 500) ?? "")
    .catch(() => "");

  return /unusual traffic|not a robot/i.test(text);
}

function placeUrl(m: Manhole): string {
  return `https://www.google.com/maps/?q=${m.lat},${m.lng}&hl=en`;
}

export async function navigateToPlace(page: Page, m: Manhole): Promise<void> {
  await page.goto(placeUrl(m), { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });

  if (await detectInterstitial(page)) {
    throw new FlowError("interstitial", "Google interstitial detected — solve it manually then resume");
  }
}

export async function clickSaveButton(page: Page): Promise<void> {
  await waitForPlacePanel(page, SAVE_BUTTON_TIMEOUT_MS);
  await jitter(500, 1000);
  await clickAction(
    page,
    { ariaRegex: SAVE_LABEL_REGEX, dataValue: "Save" },
    SAVE_BUTTON_TIMEOUT_MS,
    "selector-not-found",
  );
  await jitter(700, 1300);
}

export async function saveOne(page: Page, m: Manhole, listName: string, withNotes: boolean): Promise<void> {
  await navigateToPlace(page, m);
  await clickSaveButton(page);

  let decision: "clicked" | "already-saved" | "absent";

  try {
    decision = await awaitSaveMenuDecision(page, listName, 12_000);
  } catch (e) {
    await dumpVisibleClickables(page, "save-menu-never-opened");
    await dumpMatchingElements(page, listName, "save-menu-never-opened");

    throw e;
  }

  if (decision === "already-saved") {
    console.log(`[gmaps] place already in "${listName}" — skipping`);
    await page.keyboard.press("Escape").catch(() => {});
    await jitter(400, 800);

    return;
  }

  if (decision === "clicked") {
    console.log(`[gmaps] list "${listName}" found in menu — clicked it`);
    await jitter(800, 1500);
  } else {
    console.log(`[gmaps] list "${listName}" NOT in menu — will create`);
    await dumpMatchingElements(page, listName, "list-missing-creating");
    await dumpVisibleClickables(page, "list-missing-creating");
    await createListFromOpenMenu(page, listName);
  }

  if (withNotes) {
    await maybeAddNote(page, m);
  }

  await page.keyboard.press("Escape").catch(() => {});
}
