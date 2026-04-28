import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Progress } from "./types.ts";

const PATH = "data/progress.json";

export async function loadProgress(): Promise<Progress> {
  try {
    const raw = await readFile(PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Progress>;

    return {
      done: Array.isArray(parsed.done) ? parsed.done : [],
      failed: Array.isArray(parsed.failed) ? parsed.failed : [],
    };
  } catch {
    return { done: [], failed: [] };
  }
}

export async function saveProgress(progress: Progress): Promise<void> {
  await mkdir(dirname(PATH), { recursive: true });

  const tmp = `${PATH}.tmp`;

  await writeFile(tmp, JSON.stringify(progress, null, 2));
  await rename(tmp, PATH);
}

export function markDone(progress: Progress, manhole_no: string): void {
  if (!progress.done.includes(manhole_no)) {
    progress.done.push(manhole_no);
  }

  progress.failed = progress.failed.filter((f) => f.manhole_no !== manhole_no);
}

export function markFailed(progress: Progress, manhole_no: string, reason: string): void {
  progress.failed = progress.failed.filter((f) => f.manhole_no !== manhole_no);
  progress.failed.push({ manhole_no, reason });
}

export function isDone(progress: Progress, manhole_no: string): boolean {
  return progress.done.includes(manhole_no);
}
