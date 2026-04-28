import type { Page } from "puppeteer";
import { jitter } from "../utils.ts";
import { type ClickAttempt, clickByAriaLabel, clickByText, tryClickAny } from "./clickers.ts";
import { dumpDebug, dumpVisibleClickables } from "./diagnostics.ts";
import { CREATE_LABELS, CREATE_REGEX, FlowError, NEW_LIST_LABELS, NEW_LIST_REGEX } from "./labels.ts";

function newListAttempts(page: Page): ClickAttempt[] {
  const byText: ClickAttempt[] = NEW_LIST_LABELS.map((label) => ({
    label: `text="${label}"`,
    fn: () => clickByText(page, label, 4_000),
  }));

  return [
    ...byText,
    {
      label: `aria matches ${NEW_LIST_REGEX}`,
      fn: () => clickByAriaLabel(page, NEW_LIST_REGEX, 4_000),
    },
  ];
}

function createSubmitAttempts(page: Page): ClickAttempt[] {
  const byText: ClickAttempt[] = CREATE_LABELS.map((label) => ({
    label: `text="${label}"`,
    fn: () => clickByText(page, label, 4_000),
  }));

  return [
    ...byText,
    {
      label: `aria matches ${CREATE_REGEX}`,
      fn: () => clickByAriaLabel(page, CREATE_REGEX, 4_000),
    },
  ];
}

async function clickNewListEntry(page: Page): Promise<void> {
  try {
    await tryClickAny(page, newListAttempts(page), "new-list-not-found");
  } catch (e) {
    await dumpVisibleClickables(page, "new-list-not-found");
    await dumpDebug(page, "new-list-not-found");

    throw e;
  }
}

async function typeListName(page: Page, listName: string): Promise<void> {
  let input;

  try {
    input = await page.waitForSelector(
      "input[type='text']:not([aria-hidden='true']), textarea:not([aria-hidden='true'])",
      { timeout: 8_000 },
    );
  } catch {
    await dumpDebug(page, "list-create-input-missing");

    throw new FlowError("list-create-input-missing", "no text input appeared after clicking New list");
  }

  if (!input) {
    await dumpDebug(page, "list-create-input-missing");

    throw new FlowError("list-create-input-missing");
  }

  await input.click({ clickCount: 3 }).catch(() => {});
  await input.type(listName, { delay: 60 });
  await jitter(500, 1000);
}

async function submitCreateDialog(page: Page): Promise<void> {
  try {
    await tryClickAny(page, createSubmitAttempts(page), "list-create-submit-not-found");
  } catch (e) {
    await dumpDebug(page, "list-create-submit-not-found");

    throw e;
  }
}

export async function createListFromOpenMenu(page: Page, listName: string): Promise<void> {
  console.log(`[gmaps] list "${listName}" not found in save menu — creating via "New list"...`);

  await clickNewListEntry(page);
  await jitter(800, 1500);
  await typeListName(page, listName);
  await submitCreateDialog(page);
  await jitter(1500, 2500);

  console.log(`[gmaps] list "${listName}" created`);
}
