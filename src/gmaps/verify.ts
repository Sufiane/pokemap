import type { Page } from "puppeteer";
import type { Manhole } from "../types.ts";
import { jitter } from "../utils.ts";
import { FlowError, isContextDestroyed } from "./labels.ts";
import { clickSaveButton, navigateToPlace } from "./save.ts";

type VerifyState = "saved" | "not-saved" | "list-missing" | "not-open";

async function readSavedState(page: Page, listName: string): Promise<VerifyState> {
  return page.evaluate((needle: string): VerifyState => {
    const h = window.__pokemap;
    const dropdown = h.findSaveDropdown();

    if (!dropdown) {
      return "not-open";
    }

    const match = h.findSmallestStartingWith(dropdown, needle);

    if (!match) {
      return "list-missing";
    }

    return h.getCheckedAttr(match) === "true" ? "saved" : "not-saved";
  }, listName);
}

async function awaitVerifyState(page: Page, listName: string, timeoutMs: number): Promise<VerifyState> {
  const start = Date.now();
  let result: VerifyState = "not-open";

  while (Date.now() - start < timeoutMs) {
    try {
      result = await readSavedState(page, listName);
    } catch (e) {
      if (!isContextDestroyed(e)) {
        throw e;
      }
    }

    if (result !== "not-open") {
      return result;
    }

    await jitter(250, 450);
  }

  return "not-open";
}

export async function verifyOne(
  page: Page,
  m: Manhole,
  listName: string,
): Promise<"saved" | "not-saved" | "list-missing"> {
  await navigateToPlace(page, m);
  await clickSaveButton(page);

  const result = await awaitVerifyState(page, listName, 12_000);

  // Always close the dropdown — never mutate state.
  await page.keyboard.press("Escape").catch(() => {});
  await jitter(300, 600);

  if (result === "not-open") {
    throw new FlowError("save-menu-never-opened", "save dropdown never rendered during verify");
  }

  return result;
}
