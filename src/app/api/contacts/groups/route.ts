import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireOrgMember } from "@/lib/org-auth";
import { CAN_DELETE_ROLES, apiError } from "../_lib/query";

export const dynamic = "force-dynamic";
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(1).max(60), contactIds: z.array(z.string()).max(500).optional() }),
  z.object({ action: z.enum(["add", "remove"]), groupId: z.string(), contactIds: z.array(z.string()).min(1).max(500) }),
]);

export async function GET() {
  const { member, response } = await requireOrgMember();
  if (!member) return response;
  const rows = await prisma.contactGroup.findMany({
    where: { organizationId: member.organizationId },
    select: { id: true, name: true, _count: { select: { members: true } } },
    orderBy: { name: "asc" },
  });
  return NextResponse.json({ groups: rows.map((g) => ({ id: g.id, name: g.name, count: g._count.members })) });
}

export async function POST(req: NextRequest) {
  const { member, response } = await requireOrgMember();
  if (!member) return response;
  const { organizationId } = member;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Enter a group name of up to 60 characters");
  const b = parsed.data;

  // Only this organization's contacts and groups are ever linked.
  const ids = b.contactIds?.length
    ? (await prisma.contact.findMany({ where: { id: { in: b.contactIds }, organizationId }, select: { id: true } })).map((c) => c.id)
    : [];
  let groupId: string;
  if (b.action === "create") {
    try {
      groupId = (await prisma.contactGroup.create({ data: { organizationId, name: b.name }, select: { id: true } })).id;
    } catch (e) {
      if (apiError(e) === "P2002") return bad("A group with this name already exists", 409);
      throw e;
    }
  } else {
    const g = await prisma.contactGroup.findFirst({ where: { id: b.groupId, organizationId }, select: { id: true } });
    if (!g) return bad("Group not found", 404);
    groupId = g.id;
  }
  if (ids.length) {
    if (b.action === "remove") await prisma.contactGroupMember.deleteMany({ where: { groupId, contactId: { in: ids } } });
    else await prisma.contactGroupMember.createMany({ data: ids.map((contactId) => ({ groupId, contactId })), skipDuplicates: true });
  }
  return NextResponse.json({ id: groupId, changed: ids.length });
}

/** DELETE ?id= removes the group only; its contacts are kept. */
export async function DELETE(req: NextRequest) {
  const { member, response } = await requireOrgMember();
  if (!member) return response;
  if (!CAN_DELETE_ROLES.includes(member.role)) return bad("Only admins and campaign managers can delete groups", 403);
  const g = await prisma.contactGroup.findFirst({ where: { id: req.nextUrl.searchParams.get("id") ?? "", organizationId: member.organizationId }, select: { id: true } });
  if (!g) return bad("Group not found", 404);
  await prisma.contactGroup.delete({ where: { id: g.id } });
  return NextResponse.json({ success: true });
}
