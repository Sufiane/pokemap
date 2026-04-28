import { readFile, writeFile } from "node:fs/promises";
import type { Manhole } from "./types.ts";

const IN = "data/manholes.json";
const OUT = "data/pokemon-manhole-covers.kml";
const DOC_NAME = "pokemon manhole covers";

const XML_ENTITIES: Record<string, string> = {
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  '"': "&quot;",
  "'": "&apos;",
};

function xmlEscape(s: string): string {
  return s.replace(/[<>&"']/g, (c) => XML_ENTITIES[c] ?? c);
}

function detailUrl(m: Manhole): string {
  return `https://local.pokemon.jp/en/manhole/desc/${m.manhole_no}/?is_modal=1`;
}

function placemarkTitle(m: Manhole): string {
  return m.pref_name ? `${m.name} (${m.pref_name})` : m.name;
}

function descriptionLines(m: Manhole): string[] {
  const pokemons = m.pokemon_list.map((p) => p.name).join(", ");

  return [
    pokemons ? `Pokémon: ${pokemons}` : null,
    m.city ? `City: ${m.city}` : null,
    m.address ? `Address: ${m.address}` : null,
    `Detail: ${detailUrl(m)}`,
  ].filter((line): line is string => line !== null);
}

function placemark(m: Manhole): string {
  const title = placemarkTitle(m);
  const desc = descriptionLines(m).join("\n");

  return [
    "  <Placemark>",
    `    <name>${xmlEscape(title)}</name>`,
    `    <description>${xmlEscape(desc)}</description>`,
    `    <Point><coordinates>${m.lng},${m.lat},0</coordinates></Point>`,
    "  </Placemark>",
  ].join("\n");
}

function buildKml(manholes: Manhole[]): string {
  const body = manholes.map(placemark).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>${xmlEscape(DOC_NAME)}</name>
${body}
</Document>
</kml>
`;
}

async function main(): Promise<void> {
  const manholes = JSON.parse(await readFile(IN, "utf8")) as Manhole[];

  await writeFile(OUT, buildKml(manholes));

  console.log(`[kml] wrote ${manholes.length} placemarks to ${OUT}`);
}

main().catch((err) => {
  console.error("[kml] failed:", err);
  process.exit(1);
});
