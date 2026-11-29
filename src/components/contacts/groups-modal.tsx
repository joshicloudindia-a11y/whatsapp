"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "sonner";
import { Icon } from "@/components/ui/icon";
import { Modal, errMsg, fmt, inputCls } from "./ui";

export interface GroupRow { id: string; name: string; count: number }
export const useGroups = () =>
  useQuery({ queryKey: ["contacts", "groups"], queryFn: () => axios.get("/api/contacts/groups").then((r) => r.data.groups as GroupRow[]) });

/** Create/delete customer groups and add or remove the contacts selected in the list. */
export function GroupsModal({ selectedIds, onClose }: { selectedIds: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: groups, isLoading } = useGroups();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const n = selectedIds.length;

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try { await fn(); toast.success(msg); await qc.invalidateQueries({ queryKey: ["contacts"] }); return true; }
    catch (e) { toast.error(errMsg(e)); return false; }
    finally { setBusy(false); }
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(() => axios.post("/api/contacts/groups", { action: "create", name, contactIds: selectedIds }), n ? `Group created with ${n} contact${n === 1 ? "" : "s"}` : "Group created")) setName("");
  };
  const change = (g: GroupRow, action: "add" | "remove") =>
    run(() => axios.post("/api/contacts/groups", { action, groupId: g.id, contactIds: selectedIds }), action === "add" ? `Added to ${g.name}` : `Removed from ${g.name}`);

  return (
    <Modal title="Customer groups" subtitle={n ? `${n} contact${n === 1 ? "" : "s"} selected` : "Tick contacts in the list first to add them to a group."} onClose={onClose}>
      <div className="space-y-4">
        <form onSubmit={create} className="flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="New group name" aria-label="New group name" className={inputCls} />
          <button type="submit" disabled={busy || !name.trim()} className="shrink-0 rounded-xl bg-[#25D366] px-4 text-sm font-semibold text-white disabled:opacity-50">Create</button>
        </form>
        {isLoading ? <div className="h-14 rounded-xl bg-slate-100 animate-pulse" /> : !groups?.length ? (
          <p className="py-4 text-center text-sm text-slate-400">No groups yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {groups.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{g.name}</p><p className="text-[11px] text-slate-400">{fmt(g.count)} contacts</p></div>
                {n > 0 && <button type="button" disabled={busy} onClick={() => change(g, "add")} className="rounded-lg bg-green-50 px-2.5 py-1.5 text-xs font-semibold text-green-700">Add {n}</button>}
                {n > 0 && <button type="button" disabled={busy} onClick={() => change(g, "remove")} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600">Remove</button>}
                <button type="button" disabled={busy} aria-label={`Delete group ${g.name}`} className="p-1.5 text-slate-400 hover:text-red-500"
                  onClick={() => { if (confirm(`Delete the group "${g.name}"? Its contacts are kept.`)) void run(() => axios.delete("/api/contacts/groups", { params: { id: g.id } }), "Group deleted"); }}>
                  <Icon name="delete" className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
