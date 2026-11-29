import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrgMember } from "@/lib/org-auth";

/** The contact's most recent campaigns with their delivery status (inbox panel). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { member, response } = await requireOrgMember();
  if (!member) return response;
  const { id } = await params;
  const campaigns = await prisma.broadcastRecipient.findMany({
    where: { contactId: id, broadcast: { organizationId: member.organizationId } },
    select: { id: true, status: true, sentAt: true, broadcast: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  return NextResponse.json({ campaigns });
}
