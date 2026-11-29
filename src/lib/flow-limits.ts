import { prisma } from "@/lib/prisma";
import { planTierFromSlug } from "@/lib/plans";
import { localDate } from "@/lib/leads";

/** Super Admin enters this (or more) for "no limit"; plan cards show it as ∞. */
export const UNLIMITED = 999_999;
const TRIAL_FLOWS = 1;

export interface FlowPolicy { enabled: boolean; limit: number; used: number; remaining: number; planName: string }

const month = () => localDate(new Date(), "Asia/Kolkata").slice(0, 7);

async function allowance(organizationId: string) {
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { plan: true, subscription: { select: { plan: true } } } });
  const tier = org?.subscription?.plan ?? org?.plan ?? "TRIAL";
  if (tier === "TRIAL") return { enabled: true, limit: TRIAL_FLOWS, planName: "Trial" };
  // Plans hidden from the pricing page still govern the customers who are on them.
  const plans = await prisma.planConfig.findMany({ orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { monthlyPrice: "asc" }] });
  const plan = plans.find((p) => planTierFromSlug(p.slug) === tier);
  if (!plan) return { enabled: true, limit: 10, planName: "Your plan" };
  return { enabled: plan.flowsEnabled, limit: plan.maxFlowsPerMonth, planName: plan.name };
}

export async function flowsEnabled(organizationId: string) {
  return (await allowance(organizationId)).enabled;
}

export async function flowPolicy(organizationId: string): Promise<FlowPolicy> {
  const [a, row] = await Promise.all([allowance(organizationId), prisma.flowUsage.findUnique({ where: { organizationId_month: { organizationId, month: month() } } })]);
  const used = row?.count ?? 0;
  return { ...a, used, remaining: a.enabled ? Math.max(0, a.limit - used) : 0 };
}

export const planBlocked = (planName: string) => `Chatbot flows aren't included in the ${planName} plan. Upgrade to use them.`;

/** Takes one flow from this month's allowance (atomically, so parallel requests can't exceed it). */
export async function reserveFlow(organizationId: string): Promise<{ release: () => Promise<void> } | { error: string }> {
  const a = await allowance(organizationId);
  if (!a.enabled) return { error: planBlocked(a.planName) };
  const key = { organizationId, month: month() };
  await prisma.flowUsage.createMany({ data: [key], skipDuplicates: true });
  const took = await prisma.flowUsage.updateMany({
    where: { ...key, ...(a.limit < UNLIMITED && { count: { lt: a.limit } }) },
    data: { count: { increment: 1 } },
  });
  if (!took.count) return { error: `You've used all ${a.limit} flow${a.limit === 1 ? "" : "s"} included in the ${a.planName} plan this month. Editing existing flows is still free.` };
  return { release: async () => { await prisma.flowUsage.updateMany({ where: { ...key, count: { gt: 0 } }, data: { count: { decrement: 1 } } }); } };
}
