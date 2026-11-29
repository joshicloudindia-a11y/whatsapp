"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "sonner";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

const SUGGESTED = ["leads", "customers", "interested", "follow-up"];
const STATUS_CLS: Record<string, string> = {
  PENDING: "bg-slate-100 text-slate-600", SENT: "bg-sky-50 text-sky-700", DELIVERED: "bg-green-50 text-green-700",
  READ: "bg-green-100 text-green-800", FAILED: "bg-red-50 text-red-600",
};

/** Add/remove a contact's tags from the inbox panel. */
export function ContactTags({ contactId, tags, onChanged }: { contactId: string; tags: string[]; onChanged: () => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const change = async (action: "addTag" | "removeTag", tag: string) => {
    if (!tag.trim() || busy) return;
    setBusy(true);
    try {
      await axios.post("/api/contacts/bulk", { ids: [contactId], action, tag: tag.trim() });
      if (action === "addTag") setValue("");
      onChanged();
    } catch { toast.error("Couldn't update tags"); }
    finally { setBusy(false); }
  };
  const suggestions = SUGGESTED.filter((s) => !tags.some((t) => t.toLowerCase() === s));
  return (
    <section className="space-y-2">
      <p className="text-xs font-bold text-slate-700">Tags</p>
      <div className="flex flex-wrap gap-1.5">
        {tags.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-slate-100 pl-2 pr-1 py-0.5 text-[11px] font-semibold text-slate-600">
            #{t}
            <button type="button" disabled={busy} onClick={() => change("removeTag", t)} aria-label={`Remove tag ${t}`} className="text-slate-400 hover:text-red-500"><Icon name="close" className="w-3 h-3" /></button>
          </span>
        ))}
        {suggestions.map((s) => (
          <button key={s} type="button" disabled={busy} onClick={() => change("addTag", s)} className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-slate-500 hover:border-green-500 hover:text-green-700">+ {s}</button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void change("addTag", value); }} className="flex gap-1.5">
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={40} placeholder="Add a tag" aria-label="New tag"
          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-green-500/40" />
        <button type="submit" disabled={busy || !value.trim()} className="rounded-lg bg-slate-900 px-3 text-[11px] font-semibold text-white disabled:opacity-40">Add</button>
      </form>
    </section>
  );
}

export function RecentCampaigns({ contactId }: { contactId: string }) {
  const { data } = useQuery({
    queryKey: ["contact-campaigns", contactId],
    queryFn: () => axios.get(`/api/contacts/${contactId}/campaigns`).then((r) => r.data.campaigns as { id: string; status: string; broadcast: { name: string } }[]),
  });
  if (!data?.length) return null;
  return (
    <section className="space-y-2">
      <p className="text-xs font-bold text-slate-700">Recent campaigns</p>
      <ul className="space-y-1.5">
        {data.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-slate-600">{c.broadcast.name}</span>
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", STATUS_CLS[c.status])}>{c.status.charAt(0) + c.status.slice(1).toLowerCase()}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
