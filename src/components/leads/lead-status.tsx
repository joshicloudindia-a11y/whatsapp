"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "sonner";
import { Icon } from "@/components/ui/icon";
import { CARD_META, OUTCOMES, type Outcome } from "@/lib/leads";

interface Data { city: string | null; events: { id: string; outcome: Outcome; createdAt: string }[] }

/** Record a lead's outcome and city (inbox contact panel). */
export function LeadStatus({ contactId }: { contactId: string }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [city, setCity] = useState<string | null>(null);
  const url = `/api/leads/${contactId}`;
  const { data } = useQuery({ queryKey: ["lead", contactId], queryFn: () => axios.get(url).then((r) => r.data as Data) });
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      setCity(null);
      await Promise.all([qc.invalidateQueries({ queryKey: ["lead", contactId] }), qc.invalidateQueries({ queryKey: ["leads"] })]);
    } catch { toast.error("Couldn't save. Please try again."); }
    finally { setBusy(false); }
  };
  const latest = data?.events[0];
  return (
    <section className="space-y-2">
      <p className="text-xs font-bold text-slate-700">Lead status</p>
      <div className="flex flex-wrap gap-1.5">
        {OUTCOMES.map((o) => (
          <button key={o} type="button" disabled={busy} onClick={() => run(() => axios.post(url, { outcome: o }), `Marked ${CARD_META[o].short.toLowerCase()}`)}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            <Icon name={CARD_META[o].icon} className="w-3 h-3" style={{ color: CARD_META[o].color }} /> {CARD_META[o].short}
          </button>
        ))}
      </div>
      {latest && (
        <p className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Latest: <b className="text-slate-700">{CARD_META[latest.outcome]?.short ?? latest.outcome}</b> · {new Date(latest.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
          <button type="button" disabled={busy} onClick={() => run(() => axios.delete(url, { params: { eventId: latest.id } }), "Removed")} className="font-semibold text-red-500 hover:underline">Undo</button>
        </p>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void run(() => axios.post(url, { city: city ?? "" }), "City saved"); }} className="flex gap-1.5">
        <input value={city ?? data?.city ?? ""} onChange={(e) => setCity(e.target.value)} maxLength={80} placeholder="City" aria-label="City"
          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-green-500/40" />
        <button type="submit" disabled={busy || city === null} className="rounded-lg bg-slate-900 px-3 text-[11px] font-semibold text-white disabled:opacity-40">Save</button>
      </form>
    </section>
  );
}
