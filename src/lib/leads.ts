/** Lead outcome vocabulary and pure reporting helpers (shared by server and client; no imports). */

export const OUTCOMES = ["CONNECTED", "NOT_CONNECTED", "INTERESTED", "NOT_INTERESTED", "FOLLOW_UP", "MEETING", "CONVERTED"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const CARDS = ["LEADS", ...OUTCOMES] as const;
export type Card = (typeof CARDS)[number];

export const CARD_META: Record<Card, { label: string; short: string; icon: string; color: string }> = {
  LEADS: { label: "Total leads", short: "Lead", icon: "group", color: "#6366f1" },
  CONNECTED: { label: "Total connected", short: "Connected", icon: "call", color: "#16a34a" },
  NOT_CONNECTED: { label: "Total not connected", short: "Not connected", icon: "phone_missed", color: "#64748b" },
  INTERESTED: { label: "Total interested", short: "Interested", icon: "favorite", color: "#0ea5e9" },
  NOT_INTERESTED: { label: "Total not interested", short: "Not interested", icon: "block", color: "#ef4444" },
  FOLLOW_UP: { label: "Total follow-up", short: "Follow-up", icon: "schedule", color: "#f59e0b" },
  MEETING: { label: "Total meetings", short: "Meeting", icon: "groups", color: "#8b5cf6" },
  CONVERTED: { label: "Total converted", short: "Converted", icon: "emoji_events", color: "#059669" },
};

export const PRESETS = { daily: 1, weekly: 7, biweekly: 14, monthly: 1, quarterly: 3, halfyearly: 6, yearly: 12 } as const;
export type Preset = keyof typeof PRESETS;
export const PRESET_LABEL: Record<Preset, string> = {
  daily: "Daily", weekly: "Weekly", biweekly: "Bi-weekly", monthly: "Monthly", quarterly: "Quarterly", halfyearly: "Half-yearly", yearly: "Yearly",
};

// Chatbot variable names that hold each field, most trusted first.
export const CITY_KEYS = ["city", "lead_city", "customer_city", "user_city", "your_city"];
export const NAME_KEYS = ["name", "lead_name", "full_name", "customer_name", "user_name"];
export const MOBILE_KEYS = ["mobile", "mob", "phone", "lead_mobile", "lead_phone", "mobile_number", "phone_number"];
export const LEAD_KEYS = [...CITY_KEYS, ...NAME_KEYS, ...MOBILE_KEYS];

export function pickAttr(attrs: { key: string; value: string }[], keys: string[]): string | null {
  for (const k of keys) {
    const v = attrs.find((a) => a.key.toLowerCase() === k)?.value.trim();
    if (v) return v;
  }
  return null;
}
/** "  new   DELHI " → "New Delhi", so spelling case never splits a city. */
export const normCity = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = (s: unknown): s is string => typeof s === "string" && DATE_RE.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
export const localDate = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export const addDays = (s: string, n: number) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Same day `n` months earlier, clamped to the month's last day (31 Mar − 1 month = 28/29 Feb). */
export function minusMonths(s: string, n: number) {
  const [y, m, d] = s.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Midnight of a calendar date in `tz`, as a UTC instant. */
export function startOfDay(s: string, tz: string): Date {
  const guess = Date.parse(`${s}T00:00:00Z`);
  const offset = (t: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t;
  };
  const first = guess - offset(guess);
  return new Date(guess - offset(first));
}

/** Inclusive calendar range for a preset, ending today. */
export function presetRange(p: Preset, today: string) {
  if (p === "daily" || p === "weekly" || p === "biweekly") return { from: addDays(today, 1 - PRESETS[p]), to: today };
  return { from: addDays(minusMonths(today, PRESETS[p]), 1), to: today };
}

/**
 * Distinct leads per outcome. Connected/Not connected and Interested/Not interested are either-or, so a lead
 * counts under its latest value in the range; follow-up, meeting and converted count once each.
 * `events` must be oldest first.
 */
export function leadSets(events: { contactId: string; outcome: string }[]): Record<Outcome, Set<string>> {
  const sets = Object.fromEntries(OUTCOMES.map((o) => [o, new Set<string>()])) as Record<Outcome, Set<string>>;
  const opposite: Partial<Record<Outcome, Outcome>> = { CONNECTED: "NOT_CONNECTED", NOT_CONNECTED: "CONNECTED", INTERESTED: "NOT_INTERESTED", NOT_INTERESTED: "INTERESTED" };
  for (const e of events) {
    const o = e.outcome as Outcome;
    if (!sets[o]) continue;
    const other = opposite[o];
    if (other) sets[other].delete(e.contactId);
    sets[o].delete(e.contactId); // re-insert so iteration order follows the latest event
    sets[o].add(e.contactId);
  }
  return sets;
}

/** Zero-filled chart buckets: hours for one day, days up to ~a month, months beyond. */
export function buckets(dates: Date[], from: string, to: string, tz: string) {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const mode = days === 1 ? "hour" : days <= 31 ? "day" : "month";
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" });
  const key = (d: Date) => (mode === "hour" ? hour.format(d) : mode === "day" ? localDate(d, tz) : localDate(d, tz).slice(0, 7));
  const out = new Map<string, number>();
  if (mode === "hour") for (let h = 0; h < 24; h++) out.set(String(h).padStart(2, "0"), 0);
  else for (let d = from; d <= to; d = addDays(d, 1)) out.set(mode === "day" ? d : d.slice(0, 7), 0);
  for (const d of dates) { const k = key(d); if (out.has(k)) out.set(k, out.get(k)! + 1); }
  return { mode, points: [...out].map(([k, count]) => ({ key: k, count })) };
}

/** Built-in names keep their own filter; every other saved chatbot answer is a filterable field. */
export const isField = (key: string) => !LEAD_KEYS.includes(key.toLowerCase());
/** "lead_budget" → "Lead budget" */
export const fieldLabel = (key: string) => { const s = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };

/** Parses repeated `f=key:value` params (the value may itself contain ":"). At most 8, one per field. */
export function parseFieldFilters(params: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of params.slice(0, 8)) {
    const i = p.indexOf(":");
    if (i > 0) out.set(p.slice(0, i), p.slice(i + 1));
  }
  return out;
}

/** contactId → value for one field, merging spellings that differ only by case or spacing ("gold", "Gold "). */
export function fieldValues(field: string, rows: { contactId: string; key: string; value: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  if (field === "city") {
    const by = new Map<string, { key: string; value: string }[]>();
    for (const r of rows) if (CITY_KEYS.includes(r.key.toLowerCase())) by.set(r.contactId, [...(by.get(r.contactId) ?? []), r]);
    for (const [id, attrs] of by) { const c = pickAttr(attrs, CITY_KEYS); if (c) out.set(id, normCity(c)); }
    return out;
  }
  const canonical = new Map<string, string>();
  for (const r of rows) {
    const v = r.value.trim().replace(/\s+/g, " ");
    if (r.key !== field || !v) continue;
    const k = v.toLowerCase();
    if (!canonical.has(k)) canonical.set(k, v);
    out.set(r.contactId, canonical.get(k)!);
  }
  return out;
}
