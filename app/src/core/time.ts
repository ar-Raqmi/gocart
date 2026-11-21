const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

/** ISO-8601 in Malaysia time, e.g. 2026-11-15T09:30:00+08:00. */
export function toMytIso(date: Date): string {
  return `${new Date(date.getTime() + MYT_OFFSET_MS).toISOString().slice(0, 19)}+08:00`;
}

export function nowIso(): string {
  return toMytIso(new Date());
}

export function mytYear(date: Date): number {
  return new Date(date.getTime() + MYT_OFFSET_MS).getUTCFullYear();
}

export type Clock = () => Date;
export const systemClock: Clock = () => new Date();
