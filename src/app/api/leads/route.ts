import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireOrgMember } from "@/lib/org-auth";
import {
  CARDS, CITY_KEYS, LEAD_KEYS, MOBILE_KEYS, NAME_KEYS, PRESETS, addDays, buckets, isDate, leadSets, localDate, normCity, pickAttr, presetRange, startOfDay,
  type Card, type Preset,
} from "@/lib/leads";

export const dynamic = "force-dynamic";
const PAGE = 25;

/** GET ?preset=daily… | ?from=&to= (inclusive), &city=&name=&mobile=&card=&page= → totals, chart, cities and the matching leads. */
export async function GET(req: NextRequest) {
  const { member, response } = await requireOrgMember();
  if (!member) return response;
  const { organizationId } = member;
  const sp = req.nextUrl.searchParams;

  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
  let tz = org?.timezone || "Asia/Kolkata";
  try { localDate(new Date(), tz); } catch { tz = "Asia/Kolkata"; }

  const preset = (sp.get("preset") ?? "daily") as Preset;
  let range = presetRange(preset in PRESETS ? preset : "daily", localDate(new Date(), tz));
  if (sp.has("from") || sp.has("to")) {
    const from = sp.get("from"), to = sp.get("to");
    if (!isDate(from) || !isDate(to) || from > to) return NextResponse.json({ error: "Choose a valid date range" }, { status: 400 });
    if (addDays(from, 366 * 5) < to) return NextResponse.json({ error: "Choose a range of up to 5 years" }, { status: 400 });
    range = { from, to };
  }
  const when = { gte: startOfDay(range.from, tz), lt: startOfDay(addDays(range.to, 1), tz) };

  // City per contact, from chatbot answers or manual entry.
  const cityRows = await prisma.contactAttribute.findMany({
    where: { key: { in: CITY_KEYS }, contact: { organizationId } },
    select: { contactId: true, key: true, value: true },
  });
  const attrsBy = new Map<string, { key: string; value: string }[]>();
  for (const r of cityRows) attrsBy.set(r.contactId, [...(attrsBy.get(r.contactId) ?? []), r]);
  const cityOf = new Map<string, string>();
  for (const [id, attrs] of attrsBy) { const c = pickAttr(attrs, CITY_KEYS); if (c) cityOf.set(id, normCity(c)); }

  const city = (sp.get("city") ?? "").trim();
  const name = (sp.get("name") ?? "").trim().slice(0, 100);
  const mobile = (sp.get("mobile") ?? "").replace(/\D/g, "").slice(0, 15);
  const and: Prisma.ContactWhereInput[] = [];
  if (name) {
    // The database compares case-sensitively, so try the usual capitalisations.
    const forms = [...new Set([name, name.toLowerCase(), name.toUpperCase(), normCity(name)])];
    and.push({ OR: forms.flatMap((f) => [{ name: { contains: f } }, { attributes: { some: { key: { in: NAME_KEYS }, value: { contains: f } } } }]) });
  }
  if (mobile) and.push({ OR: [{ phone: { contains: mobile } }, { attributes: { some: { key: { in: MOBILE_KEYS }, value: { contains: mobile } } } }] });
  const contact: Prisma.ContactWhereInput = { organizationId, ...(and.length && { AND: and }) };

  const [created, events, reminders] = await Promise.all([
    prisma.contact.findMany({ where: { ...contact, createdAt: when }, select: { id: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
    prisma.leadEvent.findMany({ where: { organizationId, createdAt: when, contact }, select: { contactId: true, outcome: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
    prisma.reminder.findMany({ where: { organizationId, createdAt: when, contact }, select: { contactId: true, createdAt: true } }),
  ]);
  const inCity = (id: string) => !city || cityOf.get(id) === city;
  const leads = created.filter((c) => inCity(c.id));
  // Setting a follow-up reminder is a follow-up too.
  const all = [...events, ...reminders.map((r) => ({ ...r, outcome: "FOLLOW_UP" }))]
    .filter((e) => inCity(e.contactId))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const sets = leadSets(all);

  const idsFor = (c: Card) => (c === "LEADS" ? leads.map((l) => l.id) : [...sets[c]].reverse());
  const card = CARDS.includes(sp.get("card") as Card) ? (sp.get("card") as Card) : "LEADS";
  const ids = idsFor(card);
  const pages = Math.max(1, Math.ceil(ids.length / PAGE));
  const page = Math.min(pages, Math.max(1, parseInt(sp.get("page") ?? "1") || 1));
  const pageIds = ids.slice((page - 1) * PAGE, page * PAGE);

  const rows = pageIds.length
    ? await prisma.contact.findMany({
        where: { id: { in: pageIds }, organizationId },
        select: {
          id: true, name: true, phone: true, createdAt: true,
          attributes: { where: { key: { in: LEAD_KEYS } }, select: { key: true, value: true } },
          leadEvents: { select: { outcome: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
          conversations: { select: { id: true }, orderBy: { updatedAt: "desc" }, take: 1 },
        },
      })
    : [];
  const byId = new Map(rows.map((r) => [r.id, r]));

  const cityCounts = new Map<string, number>();
  for (const l of leads) { const c = cityOf.get(l.id) ?? "Not given"; cityCounts.set(c, (cityCounts.get(c) ?? 0) + 1); }

  return NextResponse.json({
    range, card, page, pages, total: ids.length,
    totals: Object.fromEntries(CARDS.map((c) => [c, c === "LEADS" ? leads.length : sets[c].size])),
    chart: buckets(leads.map((l) => l.createdAt), range.from, range.to, tz),
    byCity: [...cityCounts].map(([c, count]) => ({ city: c, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    cities: [...new Set(cityOf.values())].sort(),
    leads: pageIds.flatMap((id) => {
      const r = byId.get(id);
      return r ? [{
        id, phone: r.phone, createdAt: r.createdAt, city: cityOf.get(id) ?? null,
        name: pickAttr(r.attributes, NAME_KEYS) ?? r.name, mobile: pickAttr(r.attributes, MOBILE_KEYS),
        latest: r.leadEvents[0] ?? null, conversationId: r.conversations[0]?.id ?? null,
      }] : [];
    }),
  }, { headers: { "Cache-Control": "no-store" } });
}
