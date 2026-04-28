import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "puppeteer";
import { DEBUG_DIR } from "./labels.ts";

export async function dumpDebug(page: Page, tag: string): Promise<void> {
  try {
    await mkdir(DEBUG_DIR, { recursive: true });

    const path = join(DEBUG_DIR, `${tag}-${Date.now()}.png`);

    await page.screenshot({ path: path as `${string}.png`, fullPage: false });
    console.log(`[gmaps] debug screenshot: ${path}`);
  } catch (e) {
    console.warn("[gmaps] could not save debug screenshot:", e);
  }
}

export async function dumpMatchingElements(page: Page, needle: string, tag: string): Promise<void> {
  try {
    const items = await page.evaluate((n: string) => {
      const h = window.__pokemap;

      function summary(el: HTMLElement): string {
        const role = el.getAttribute("role") ?? "";
        const aria = el.getAttribute("aria-label") ?? "";
        const id = el.getAttribute("id") ?? "";
        const cls = (el.getAttribute("class") ?? "").slice(0, 60);

        return `<${el.tagName.toLowerCase()}${role ? ` role="${role}"` : ""}${id ? ` id="${id}"` : ""}${aria ? ` aria="${aria.slice(0, 40)}"` : ""}${cls ? ` class="${cls}"` : ""}>`;
      }

      const all = Array.from(document.querySelectorAll<HTMLElement>("*")).filter(h.isVisible);
      const results: { self: string; text: string; parents: string[] }[] = [];

      for (const el of all) {
        const txt = h.getText(el);

        if (!txt.startsWith(n)) {
          continue;
        }

        if (txt.length > 200) {
          continue;
        }

        const parents: string[] = [];
        let p: HTMLElement | null = el.parentElement;
        let depth = 0;

        while (p && depth < 5) {
          parents.push(summary(p));
          p = p.parentElement;
          depth++;
        }

        results.push({ self: summary(el), text: txt.slice(0, 100), parents });

        if (results.length >= 30) {
          break;
        }
      }

      return results;
    }, needle);

    console.log(`[gmaps] elements matching "${needle}" (${tag}) — ${items.length}:`);

    for (const it of items) {
      console.log(`  ${it.self}  text="${it.text}"`);

      for (const p of it.parents) {
        console.log(`    parent: ${p}`);
      }
    }
  } catch (e) {
    console.warn("[gmaps] dumpMatchingElements failed:", e);
  }
}

export async function dumpVisibleClickables(page: Page, tag: string): Promise<void> {
  try {
    const items = await page.evaluate(() => {
      const h = window.__pokemap;
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>(
          "button, [role='button'], [role='menuitem'], [role='menuitemcheckbox'], [role='option']",
        ),
      );

      return nodes
        .filter(h.isVisible)
        .slice(0, 80)
        .map((n) => ({
          tag: n.tagName.toLowerCase(),
          role: n.getAttribute("role") ?? "",
          aria: n.getAttribute("aria-label") ?? "",
          dataValue: n.getAttribute("data-value") ?? "",
          text: h.getText(n).slice(0, 80),
        }));
    });

    console.log(`[gmaps] DOM dump (${tag}) — ${items.length} visible clickables:`);

    for (const it of items) {
      console.log(
        `  <${it.tag}${it.role ? ` role="${it.role}"` : ""}${it.aria ? ` aria="${it.aria}"` : ""}${it.dataValue ? ` data-value="${it.dataValue}"` : ""}> "${it.text}"`,
      );
    }
  } catch (e) {
    console.warn("[gmaps] DOM dump failed:", e);
  }
}
