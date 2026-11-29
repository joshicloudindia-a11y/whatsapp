import { prisma } from "@/lib/prisma";
import { mapMetaStatus } from "@/components/templates/template-utils";
import { notArchived } from "@/lib/whatsapp-accounts";

interface Change { field?: string; value?: Record<string, unknown> }
const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));

/**
 * Meta account webhooks: template approval/rejection, template category, phone quality/limit and account state.
 * Scoped to organizations that own the WABA in the event. Never throws.
 */
export async function handleAccountEvents(entry: { id?: string; changes?: Change[] }) {
  for (const { field, value: v } of entry?.changes ?? []) {
    if (!v || !field || field === "messages" || field === "calls") continue;
    try {
      const accounts = await prisma.whatsappAccount.findMany({
        where: { wabaId: str(entry.id), ...notArchived },
        select: { id: true, organizationId: true, phoneNumber: true },
      });
      if (!accounts.length) continue;
      const organizationId = { in: [...new Set(accounts.map((a) => a.organizationId))] };
      const template = { organizationId, metaTemplateId: str(v.message_template_id) };

      if (field === "message_template_status_update" && v.message_template_id) {
        const event = str(v.event).toUpperCase();
        if (event === "FLAGGED") continue; // warning only; the template still works
        const status = event === "REINSTATED" ? "APPROVED" : mapMetaStatus(event);
        await prisma.messageTemplate.updateMany({
          where: template,
          data: {
            status,
            ...(status === "APPROVED" && { approvedAt: new Date(), rejectionReason: null }),
            ...(status === "REJECTED" && { rejectionReason: str(v.reason).slice(0, 190) || null }),
          },
        });
      } else if (field === "template_category_update" && v.message_template_id) {
        const category = str(v.new_category).toUpperCase();
        if (category === "MARKETING" || category === "UTILITY" || category === "AUTHENTICATION") {
          await prisma.messageTemplate.updateMany({ where: template, data: { category } });
        }
      } else if (field === "phone_number_quality_update") {
        const phone = str(v.display_phone_number).replace(/\D/g, "");
        const ids = accounts.filter((a) => a.phoneNumber === phone).map((a) => a.id);
        // `event` says the limit moved; `current_limit` is the new tier.
        if (ids.length && v.current_limit) await prisma.whatsappAccount.updateMany({ where: { id: { in: ids } }, data: { messagingLimit: str(v.current_limit) } });
      } else if (field === "account_update") {
        // Surfaced for support; numbers are never switched off automatically from an event.
        console.warn(`[account] WABA ${entry.id}: ${str(v.event)}`);
      }
    } catch (e) {
      console.error(`[account] ${field} failed`, e);
    }
  }
}
