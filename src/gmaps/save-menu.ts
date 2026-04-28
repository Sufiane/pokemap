import type { Page } from "puppeteer";
import { jitter } from "../utils.ts";
import { dumpDebug } from "./diagnostics.ts";
import { FlowError, SAVE_LABELS, isContextDestroyed } from "./labels.ts";

export type MenuPollResult = "clicked" | "already-saved" | "absent" | "not-open";

export async function pollSaveMenuOnce(page: Page, listName: string): Promise<MenuPollResult> {
  for (let i = 0; i < 4; i++) {
    try {
      return await page.evaluate((needle: string): MenuPollResult => {
        const h = window.__pokemap;
        const dropdown = h.findSaveDropdown();

        if (!dropdown) {
          return h.isMenuOpen() ? "absent" : "not-open";
        }

        const match = h.findSmallestStartingWith(dropdown, needle);

        if (!match) {
          return "absent";
        }

        const clickable = h.findClickableAncestor(match);

        if (h.getCheckedAttr(clickable) === "true") {
          return "already-saved";
        }

        clickable.click();

        return "clicked";
      }, listName);
    } catch (e) {
      if (!isContextDestroyed(e)) {
        throw e;
      }

      await jitter(300, 600);
    }
  }

  return "not-open";
}

export async function awaitSaveMenuDecision(
  page: Page,
  listName: string,
  timeoutMs: number,
): Promise<"clicked" | "already-saved" | "absent"> {
  const start = Date.now();
  let last: MenuPollResult = "not-open";

  while (Date.now() - start < timeoutMs) {
    const state = await pollSaveMenuOnce(page, listName);

    last = state;

    if (state === "clicked" || state === "already-saved" || state === "absent") {
      return state;
    }

    await jitter(250, 450);
  }

  throw new FlowError("save-menu-never-opened", `save dropdown didn't open within ${timeoutMs}ms (last state: ${last})`);
}

export async function waitForPlacePanel(page: Page, timeoutMs: number): Promise<void> {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    try {
      const ready = await page.evaluate((labels: string[]) => {
        const h = window.__pokemap;
        const candidates = Array.from(document.querySelectorAll<HTMLElement>("button, [role='button']"));

        return candidates.some((el) => {
          if (!h.isVisible(el)) {
            return false;
          }

          const aria = el.getAttribute("aria-label") ?? "";
          const dv = el.getAttribute("data-value") ?? "";
          const txt = h.getText(el).split(" ")[0] ?? "";

          if (dv === "Save") {
            return true;
          }

          for (const l of labels) {
            if (aria.startsWith(l) || txt === l) {
              return true;
            }
          }

          return false;
        });
      }, SAVE_LABELS);

      if (ready) {
        return;
      }
    } catch (e) {
      if (!isContextDestroyed(e)) {
        throw e;
      }
    }

    await jitter(300, 600);
  }

  await dumpDebug(page, "place-panel-not-ready");

  throw new FlowError("place-panel-not-ready", `place panel never rendered a Save action in ${timeoutMs}ms`);
}
