import { setTimeout as sleep } from "node:timers/promises";

/**
 * Sleep for a random duration between `min` and `max` milliseconds.
 *
 * Used between automated actions to make timing look human — Google's
 * anti-bot detection flags perfectly regular intervals. The name comes
 * from "timing jitter": variance around a target interval.
 */
export function jitter(min: number, max: number): Promise<void> {
  return sleep(min + Math.random() * (max - min));
}
