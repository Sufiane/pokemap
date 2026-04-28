import type { Page } from "puppeteer";
import { jitter } from "../utils.ts";
import { FlowError, isContextDestroyed } from "./labels.ts";

export interface ClickOptions {
  ariaRegex?: RegExp;
  dataValue?: string;
  text?: string;
  containerSel?: string;
}

export interface ClickAttempt {
  label: string;
  fn: () => Promise<void>;
}

export async function clickAction(page: Page, options: ClickOptions, timeoutMs: number, errReason: string): Promise<void> {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    let clicked = false;

    try {
      clicked = await page.evaluate(
        (ariaSrc, dataValue, text, containerSel) => {
          const h = window.__pokemap;
          const root: Document | HTMLElement =
            (containerSel && (document.querySelector(containerSel) as HTMLElement | null)) || document;
          const nodes = Array.from(
            root.querySelectorAll<HTMLElement>(
              "button, [role='button'], [role='menuitem'], [role='menuitemcheckbox'], [role='option'], a, li",
            ),
          );
          const re = ariaSrc ? new RegExp(ariaSrc) : null;

          for (const n of nodes) {
            if (!h.isVisible(n)) {
              continue;
            }

            const aria = n.getAttribute("aria-label") ?? "";
            const dv = n.getAttribute("data-value") ?? "";
            const txt = h.getText(n);

            if (re && re.test(aria)) {
              n.click();

              return true;
            }

            if (dataValue && dv === dataValue) {
              n.click();

              return true;
            }

            if (text && (txt === text || aria === text || txt.includes(text) || aria.includes(text))) {
              n.click();

              return true;
            }
          }

          return false;
        },
        options.ariaRegex?.source ?? null,
        options.dataValue ?? null,
        options.text ?? null,
        options.containerSel ?? null,
      );
    } catch (e) {
      if (!isContextDestroyed(e)) {
        throw e;
      }
    }

    if (clicked) {
      return;
    }

    await jitter(200, 400);
  }

  throw new FlowError(errReason, `clickAction(${JSON.stringify(options)}) timed out after ${timeoutMs}ms`);
}

export function clickByAriaLabel(page: Page, regex: RegExp, timeoutMs: number): Promise<void> {
  return clickAction(page, { ariaRegex: regex }, timeoutMs, "selector-not-found");
}

export function clickByText(page: Page, text: string, timeoutMs: number): Promise<void> {
  return clickAction(page, { text }, timeoutMs, "list-row-not-found");
}

export async function tryClickAny(page: Page, attempts: ClickAttempt[], errReason: string): Promise<void> {
  const failures: string[] = [];

  for (const a of attempts) {
    try {
      await a.fn();
      console.log(`[gmaps] clicked: ${a.label}`);

      return;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);

      failures.push(`${a.label}: ${msg}`);
    }
  }

  throw new FlowError(errReason, `all click attempts failed:\n  - ${failures.join("\n  - ")}`);
}
