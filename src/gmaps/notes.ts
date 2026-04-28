import type { Page } from "puppeteer";
import type { Manhole } from "../types.ts";
import { jitter } from "../utils.ts";
import { clickByText } from "./clickers.ts";

function buildNote(m: Manhole): string {
  const pokemons = m.pokemon_list.map((p) => p.name).join(", ");
  const url = `https://local.pokemon.jp/en/manhole/desc/${m.manhole_no}/?is_modal=1`;

  return `${m.name} (${m.pref_name}/${m.city}) — ${pokemons} — ${url}`;
}

export async function maybeAddNote(page: Page, m: Manhole): Promise<void> {
  try {
    await clickByText(page, "Add note", 4_000);
    await jitter(400, 800);
    await page.keyboard.type(buildNote(m), { delay: 15 });
    await jitter(400, 800);
    await clickByText(page, "Done", 4_000).catch(() => {});
  } catch {
    // notes are best-effort
  }
}
