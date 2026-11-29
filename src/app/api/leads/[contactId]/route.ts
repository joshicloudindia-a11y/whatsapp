import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrgMember } from "@/lib/org-auth";
import { CITY_KEYS, OUTCOMES, normCity, pickAttr, type Outcome } from "@/lib/leads";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ contactId: string }> };

async function load(params: Params["params"]) {
  const auth = await requireOrgMember();
  if (!auth.member) return { response: auth.response };
  const contact = await prisma.contact.findFirst({
    where: { id: (await params).contactId, organizationId: auth.member.organizationId },
    select: { id: true, attributes: { where: { key: { in: CITY_KEYS } }, select: { key: true, value: true } } },
  });
  if (!contact) return { response: NextResponse.json({ error: "Lead not found" }, { status: 404 }) };
  return { member: auth.member, contact };
}

export async function GET(_req: NextRequest, { params }: Params) {
  const { contact, response } = await load(params);
  if (!contact) return response;
  const events = await prisma.leadEvent.findMany({ where: { contactId: contact.id }, select: { id: true, outcome: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 20 });
  const city = pickAttr(contact.attributes, CITY_KEYS);
  return NextResponse.json({ city: city ? normCity(city) : null, events }, { headers: { "Cache-Control": "no-store" } });
}

/** POST { outcome } records a dated outcome; POST { city } sets the lead's city. */
export async function POST(req: NextRequest, { params }: Params) {
  const { member, contact, response } = await load(params);
  if (!contact) return response;
  const b = (await req.json().catch(() => null)) ?? {};
  if (typeof b.city === "string") {
    const value = normCity(b.city).slice(0, 80);
    if (value) await prisma.contactAttribute.upsert({ where: { contactId_key: { contactId: contact.id, key: "city" } }, create: { contactId: contact.id, key: "city", value }, update: { value } });
    else await prisma.contactAttribute.deleteMany({ where: { contactId: contact.id, key: { in: CITY_KEYS } } });
    return NextResponse.json({ success: true });
  }
  if (!OUTCOMES.includes(b.outcome as Outcome)) return NextResponse.json({ error: "Choose a lead status" }, { status: 400 });
  await prisma.leadEvent.create({ data: { organizationId: member.organizationId, contactId: contact.id, outcome: b.outcome, createdById: member.userId } });
  return NextResponse.json({ success: true }, { status: 201 });
}

/** DELETE ?eventId= undoes an outcome recorded by mistake. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const { contact, response } = await load(params);
  if (!contact) return response;
  await prisma.leadEvent.deleteMany({ where: { id: req.nextUrl.searchParams.get("eventId") ?? "", contactId: contact.id } });
  return NextResponse.json({ success: true });
}
