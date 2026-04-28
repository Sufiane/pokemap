import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Manhole, Pokemon } from "./types.ts";

const BASE = "https://local.pokemon.jp/en/manhole/search/";
const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const OUT = "data/manholes.json";
const STALE_DAYS = 7;
const POLITE_MS = 200;

interface RawSearchResponse {
  total: string;
  list: RawManhole[];
}

interface RawManhole {
  manhole_no: string;
  name: string;
  pref_name: string;
  pref_en_name: string;
  city: string;
  address: string;
  lat: string;
  lng: string;
  pokemon_list: Pokemon[];
  picture: { url_l: string };
}

const force = process.argv.includes("--force");

async function fileAgeMs(path: string): Promise<number | null> {
  try {
    const st = await stat(path);

    return Date.now() - st.mtimeMs;
  } catch {
    return null;
  }
}

async function fetchLetter(letter: string): Promise<RawManhole[]> {
  const url = `${BASE}?keyword=${letter}`;
  const res = await fetch(url);

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }

  const data = (await res.json()) as RawSearchResponse;

  return data.list ?? [];
}

function normalize(raw: RawManhole): Manhole {
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error(`Invalid lat/lng for manhole ${raw.manhole_no}: ${raw.lat}, ${raw.lng}`);
  }

  return {
    manhole_no: raw.manhole_no,
    name: raw.name,
    pref_name: raw.pref_name,
    pref_en_name: raw.pref_en_name,
    city: raw.city,
    address: raw.address,
    lat,
    lng,
    pokemon_list: raw.pokemon_list ?? [],
    picture_url: raw.picture?.url_l ?? "",
  };
}

function sortByManholeNo(manholes: Manhole[]): Manhole[] {
  return [...manholes].sort((a, b) => Number(a.manhole_no) - Number(b.manhole_no));
}

async function loadCached(path: string): Promise<Manhole[]> {
  return JSON.parse(await readFile(path, "utf8")) as Manhole[];
}

async function isCacheFresh(path: string): Promise<boolean> {
  if (force) {
    return false;
  }

  const age = await fileAgeMs(path);

  if (age === null) {
    return false;
  }

  return age < STALE_DAYS * 86_400_000;
}

async function fetchAll(): Promise<Manhole[]> {
  const seen = new Map<string, Manhole>();

  for (const letter of LETTERS) {
    const list = await fetchLetter(letter);

    for (const raw of list) {
      seen.set(raw.manhole_no, normalize(raw));
    }

    console.log(`[scrape] ${letter}: +${list.length} (total unique: ${seen.size})`);
    await sleep(POLITE_MS);
  }

  return sortByManholeNo([...seen.values()]);
}

function assertSane(manholes: Manhole[]): void {
  const missingCoords = manholes.filter((m) => !Number.isFinite(m.lat) || !Number.isFinite(m.lng));

  if (missingCoords.length) {
    throw new Error(`${missingCoords.length} manholes missing coordinates`);
  }

  if (manholes.length < 400) {
    throw new Error(`Sanity check failed: only ${manholes.length} manholes scraped (expected ~470)`);
  }
}

async function main(): Promise<void> {
  if (await isCacheFresh(OUT)) {
    const age = (await fileAgeMs(OUT)) ?? 0;
    const ageDays = (age / 86_400_000).toFixed(1);
    const cached = await loadCached(OUT);

    console.log(`[scrape] ${OUT} is ${ageDays} days old, skipping (use --force to refetch)`);
    console.log(`[scrape] cached count: ${cached.length}`);

    return;
  }

  const manholes = await fetchAll();

  assertSane(manholes);

  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(manholes, null, 2));

  console.log(`[scrape] wrote ${manholes.length} manholes to ${OUT}`);
}

main().catch((err) => {
  console.error("[scrape] failed:", err);
  process.exit(1);
});
