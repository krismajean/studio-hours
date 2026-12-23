/** Pure time and invoice arithmetic, kept free of imports so it can be tested directly. */

export const categories = [
  "General consulting",
  "Strategy calls & advisory",
  "Website",
  "Design",
  "Marketing",
  "Pitch deck",
  "Financial modeling & research",
  "Board preparation",
];

/** "1.5", "1:30", "90m", "2h", "2h 15m" to minutes. Null when it is not a duration. */
export function parseDuration(value: string) {
  const text = value.trim().toLowerCase();
  let minutes: number | null = null;
  let match;
  if ((match = text.match(/^(\d+):([0-5]?\d)$/))) minutes = Number(match[1]) * 60 + Number(match[2]);
  else if ((match = text.match(/^(\d+(?:\.\d+)?|\.\d+)\s*(?:h|hr|hrs|hours?)?$/))) minutes = Math.round(Number(match[1]) * 60);
  else if ((match = text.match(/^(\d+)\s*(?:m|min|mins|minutes?)$/))) minutes = Number(match[1]);
  else if ((match = text.match(/^(\d+)\s*h\w*\s*(\d+)\s*m?\w*$/))) minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes !== null && minutes > 0 && minutes <= 24 * 60 ? minutes : null;
}

export function hours(minutes: number) {
  return (Math.round((minutes / 60) * 100) / 100).toFixed(2);
}

/** Billed on the rounded hours shown on the invoice, so quantity × price always equals the amount. */
export function amountCents(minutes: number, rateCents: number) {
  return Math.round(Number(hours(minutes)) * rateCents);
}

export type Entry = { worked_on: string; minutes: number; category: string; note: string; rate_cents: number };
export type Line = { rate_cents: number; minutes: number; amount_cents: number };

export function invoiceLines(entries: Entry[]): Line[] {
  const byRate = new Map<number, number>();
  for (const entry of entries) byRate.set(entry.rate_cents, (byRate.get(entry.rate_cents) ?? 0) + entry.minutes);
  return [...byRate].map(([rate_cents, minutes]) => ({ rate_cents, minutes, amount_cents: amountCents(minutes, rate_cents) }));
}

/** The "Summary of work" draft: one line per category, largest first, with that category's notes. */
export function draftSummary(entries: Entry[]) {
  const groups = new Map<string, { minutes: number; notes: Set<string> }>();
  for (const entry of entries) {
    const group = groups.get(entry.category) ?? { minutes: 0, notes: new Set<string>() };
    group.minutes += entry.minutes;
    if (entry.note.trim()) group.notes.add(entry.note.trim().replace(/[.;]+$/, ""));
    groups.set(entry.category, group);
  }
  return [...groups]
    .sort((a, b) => b[1].minutes - a[1].minutes)
    .map(([name, group]) => `> ${name}: ${hours(group.minutes)} hrs${group.notes.size ? `. ${[...group.notes].join("; ")}.` : ""}`)
    .join("\n");
}

export function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** How many reminders should have gone out by `today` for an invoice sent on `issuedOn`. */
export function reminderStage(issuedOn: string, today: string, reminderDays: number[]) {
  return reminderDays.filter((days) => today >= addDays(issuedOn, days)).length;
}
