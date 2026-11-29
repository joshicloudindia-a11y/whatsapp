"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "sonner";
import { Icon } from "@/components/ui/icon";
import { CARDS, CARD_META, OUTCOMES, PRESET_LABEL, fieldLabel, type Card, type Outcome, type Preset } from "@/lib/leads";
import { cn } from "@/lib/utils";

interface Lead { id: string; name: string | null; phone: string; mobile: string | null; city: string | null; createdAt: string; latest: { outcome: Outcome; createdAt: string } | null; conversationId: string | null }
export interface LeadsData {
  range: { from: string; to: string }; page: number; pages: number; total: number; totals: Record<Card, number>;
  chart: { mode: "hour" | "day" | "month"; points: { key: string; count: number }[] };
  by: string; byCounts: { value: string; count: number }[]; fields: string[]; options: Record<string, string[]>; leads: Lead[];
}

const input = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/40";
const box = "rounded-2xl border border-slate-200/70 bg-white shadow-sm";
const day = (s: string, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-IN", { ...o, timeZone: "UTC" });
const pointLabel = (mode: LeadsData["chart"]["mode"], k: string) =>
  mode === "hour" ? `${k}:00` : mode === "day" ? day(k, { day: "numeric", month: "short" }) : day(`${k}-01`, { month: "short", year: "2-digit" });

/** The eight lead totals. Used on the Leads page (selectable) and the main dashboard. */
export function LeadCards({ totals, active, onPick }: { totals?: Record<Card, number>; active?: Card; /** Without it, each card links to its list on the Leads page. */ onPick?: (c: Card) => void }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {CARDS.map((c) => {
        const m = CARD_META[c];
        const body = (
          <>
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 overflow-hidden" style={{ background: `${m.color}14`, color: m.color }}><Icon name={m.icon} className="w-5 h-5" /></span>
            <span className="min-w-0">
              <span className="block text-[11px] sm:text-xs font-medium text-slate-500 leading-tight">{m.label}</span>
              <span className="block text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">{totals ? totals[c].toLocaleString("en-IN") : "–"}</span>
            </span>
            <Icon name="chevron_right" className="ml-auto hidden w-4 h-4 shrink-0 overflow-hidden text-slate-300 group-hover:text-green-600 sm:inline-flex" />
          </>
        );
        const cls = cn("group cursor-pointer transition hover:-translate-y-0.5 hover:border-green-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 flex items-center gap-3 p-3 sm:p-4 text-left", box, active === c && "border-green-500 ring-2 ring-green-500/15");
        return onPick
          ? <button key={c} type="button" aria-pressed={active === c} onClick={() => onPick(c)} className={cls}>{body}</button>
          : <Link key={c} href={`/leads?card=${c}`} className={cls}>{body}</Link>;
      })}
    </div>
  );
}

/** Today's lead totals for the main dashboard. */
export function TodayLeads() {
  const { data } = useQuery({ queryKey: ["leads", "today"], queryFn: () => axios.get("/api/leads").then((r) => r.data as LeadsData), refetchInterval: 60_000 });
  return (
    <section className="space-y-3 overflow-x-clip">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900">Leads today</h2>
        <Link href="/leads" className="inline-flex items-center gap-1 text-xs font-semibold text-green-600 hover:text-green-700">Filter by date and field <Icon name="arrow_forward" className="w-3 h-3" /></Link>
      </div>
      <LeadCards totals={data?.totals} />
    </section>
  );
}

export function LeadsDashboard() {
  const qc = useQueryClient();
  const linked = useSearchParams().get("card");
  const [preset, setPreset] = useState<Preset | "custom">("daily");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // One entry per chatbot field being filtered; city is always offered.
  const [filters, setFilters] = useState<Record<string, string>>({ city: "" });
  const [by, setBy] = useState("city");
  const setFilter = (k: string, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [card, setCard] = useState<Card>(() => (CARDS.includes(linked as Card) ? (linked as Card) : "LEADS"));
  const listRef = useRef<HTMLDivElement>(null);
  const showList = () => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const [search, setSearch] = useState({ name: "", mobile: "" });
  useEffect(() => {
    const t = setTimeout(() => setSearch({ name, mobile }), 350);
    return () => clearTimeout(t);
  }, [name, mobile]);

  const customOk = !!from && !!to && from <= to;
  const params = {
    ...(preset === "custom" ? { from, to } : { preset }), card,
    by, f: Object.entries(filters).map(([k, v]) => `${k}:${v}`), name: search.name || undefined, mobile: search.mobile || undefined,
  };
  // Back to page 1 whenever a filter changes (derived, no effect needed).
  const filterKey = JSON.stringify(params);
  const [pageState, setPageState] = useState({ key: "", page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;

  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["leads", filterKey, page],
    queryFn: () => axios.get("/api/leads", { params: { ...params, page }, paramsSerializer: { indexes: null } }).then((r) => r.data as LeadsData),
    enabled: preset !== "custom" || customOk,
    placeholderData: keepPreviousData,
  });
  // Opened from a dashboard card: go straight to that card's list once it has loaded.
  const loaded = !!data;
  useEffect(() => {
    if (linked && loaded) listRef.current?.scrollIntoView({ block: "start" });
  }, [linked, loaded]);
  const pickCard = (c: Card) => { setCard(c); showList(); };
  /** Chart bar → the leads added on that day (or in that month). */
  const pickPoint = (key: string) => {
    if (data?.chart.mode === "day") { setFrom(key); setTo(key); setPreset("custom"); }
    else if (data?.chart.mode === "month") {
      const [y, m] = key.split("-").map(Number);
      const first = `${key}-01`, last = `${key}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
      // Stay inside the selected range when it starts or ends mid-month.
      setFrom(first < data.range.from ? data.range.from : first);
      setTo(last > data.range.to ? data.range.to : last);
      setPreset("custom");
    }
    pickCard("LEADS");
  };
  const mark = async (id: string, outcome: string) => {
    try {
      await axios.post(`/api/leads/${id}`, { outcome });
      toast.success(`Marked ${CARD_META[outcome as Outcome].short.toLowerCase()}`);
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["lead", id] });
    } catch { toast.error("Couldn't update the lead"); }
  };
  const filtered = !!(name || mobile || Object.keys(filters).length > 1 || filters.city);
  const points = data?.chart.points ?? [];
  const max = Math.max(1, ...points.map((p) => p.count));
  const every = Math.ceil(points.length / 8);
  const cityMax = Math.max(1, ...(data?.byCounts ?? []).map((c) => c.count));

  return (
    <div className="px-4 py-5 sm:px-6 lg:px-8 lg:py-8 space-y-5 max-w-7xl mx-auto w-full overflow-x-clip">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Leads</h1>
          <p className="text-sm text-slate-500 mt-0.5">{data ? (data.range.from === data.range.to ? day(data.range.from) : `${day(data.range.from)} – ${day(data.range.to)}`) : "Loading…"}</p>
        </div>
        <button type="button" onClick={() => refetch()} aria-label="Refresh" className={cn(box, "p-2.5 text-slate-500")}><Icon name="refresh" className={cn("w-4 h-4", isFetching && "animate-spin")} /></button>
      </div>

      <div className={cn(box, "p-3 sm:p-4 space-y-3")}>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {([...Object.keys(PRESET_LABEL), "custom"] as (Preset | "custom")[]).map((p) => (
            <button key={p} type="button" aria-pressed={preset === p} onClick={() => setPreset(p)}
              className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold", preset === p ? "border-green-500 bg-green-50 text-green-700" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>
              {p === "custom" ? "Any date" : PRESET_LABEL[p]}
            </button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {preset === "custom" && (
            <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-3 lg:max-w-md">
              <label className="space-y-1 text-[11px] font-semibold text-slate-500">From<input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); if (!to) setTo(e.target.value); }} className={input} /></label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-500">To<input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={input} /></label>
            </div>
          )}
          {Object.entries(filters).map(([k, v]) => (
            <div key={k} className="flex gap-1.5">
              <select value={v} onChange={(e) => setFilter(k, e.target.value)} aria-label={fieldLabel(k)} className={input}>
                <option value="">{fieldLabel(k)}: any</option>
                {[...new Set([...(v ? [v] : []), ...(data?.options[k] ?? [])])].map((o) => <option key={o} value={o}>{fieldLabel(k)}: {o}</option>)}
              </select>
              {k !== "city" && (
                <button type="button" aria-label={`Remove ${fieldLabel(k)} filter`} onClick={() => setFilters((f) => Object.fromEntries(Object.entries(f).filter(([x]) => x !== k)))}
                  className="shrink-0 overflow-hidden rounded-xl border border-slate-200 px-2.5 text-slate-400 hover:text-red-500"><Icon name="close" className="w-4 h-4" /></button>
              )}
            </div>
          ))}
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Name" className={input} />
          <input value={mobile} onChange={(e) => setMobile(e.target.value)} inputMode="tel" placeholder="Mobile number" aria-label="Mobile number" className={input} />
          {!!data?.fields.some((k) => !(k in filters)) && Object.keys(filters).length < 8 && (
            <select value="" onChange={(e) => { if (e.target.value) setFilter(e.target.value, ""); }} aria-label="Add a chatbot field filter" className={cn(input, "border-dashed text-slate-500")}>
              <option value="">+ Filter by another chatbot field</option>
              {data.fields.filter((k) => !(k in filters)).map((k) => <option key={k} value={k}>{fieldLabel(k)}</option>)}
            </select>
          )}
        </div>
        {filtered && <button type="button" onClick={() => { setFilters({ city: "" }); setName(""); setMobile(""); }} className="text-xs font-semibold text-green-700">Clear filters</button>}
      </div>

      {isError && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">Couldn&apos;t load leads. <button type="button" onClick={() => refetch()} className="font-semibold underline">Try again</button></div>}

      <LeadCards totals={data?.totals} active={card} onPick={pickCard} />

      <div className="grid gap-4 lg:grid-cols-3">
        <figure className={cn(box, "p-4 sm:p-5 lg:col-span-2 min-w-0")}>
          <figcaption className="text-sm font-bold text-slate-900">New leads</figcaption>
          <div className="mt-4 flex h-44 items-end gap-0.5 sm:gap-1">
            {points.map((p, i) => (
              <button key={p.key} type="button" onClick={() => pickPoint(p.key)} className="relative flex-1 min-w-0 h-full flex flex-col justify-end text-left hover:opacity-70" title={`${pointLabel(data!.chart.mode, p.key)}: ${p.count}`}>
                <div className={cn("mx-auto w-full max-w-10 rounded-t", p.count ? "bg-[#25D366]" : "bg-slate-200")} style={{ height: p.count ? `${Math.max(4, (p.count / max) * 80)}%` : 3 }} />
                <span className={cn("h-5 pt-1 text-[10px] text-slate-400 whitespace-nowrap", every === 1 && "self-center")}>{i % every === 0 ? pointLabel(data!.chart.mode, p.key) : ""}</span>
              </button>
            ))}
          </div>
        </figure>
        <div className={cn(box, "p-4 sm:p-5")}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Leads by</h2>
            <select value={by} onChange={(e) => setBy(e.target.value)} aria-label="Break leads down by" className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
              {(data?.fields ?? ["city"]).map((k) => <option key={k} value={k}>{fieldLabel(k)}</option>)}
            </select>
          </div>
          <ul className="mt-4 space-y-3">
            {data?.byCounts.map((c) => (
              <li key={c.value} className="text-xs"><button type="button" disabled={!c.value} aria-pressed={!!c.value && filters[data.by] === c.value} onClick={() => { setFilter(data.by, filters[data.by] === c.value ? "" : c.value); pickCard("LEADS"); }} className="block w-full text-left enabled:hover:opacity-70">
                <div className="flex justify-between gap-2"><span className="truncate text-slate-600">{c.value || "Not given"}</span><b className="text-slate-800 tabular-nums">{c.count}</b></div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${(c.count / cityMax) * 100}%` }} /></div>
              </button></li>
            ))}
            {data && !data.byCounts.length && <li className="text-xs text-slate-400">No new leads in this period.</li>}
          </ul>
        </div>
      </div>

      <div ref={listRef} className={cn(box, "overflow-hidden scroll-mt-4")}>
        <p className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">{CARD_META[card].label} <span className="font-normal text-slate-400">· {data?.total ?? 0}</span></p>
        <ul className="divide-y divide-slate-100">
          {data?.leads.map((l) => (
            <li key={l.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-800">{l.name || `+${l.phone}`}</p>
                <p className="text-xs text-slate-500">+{l.phone}{l.mobile && l.mobile.replace(/\D/g, "").slice(-10) !== l.phone.slice(-10) && ` · ${l.mobile}`}{l.city && ` · ${l.city}`} · {new Date(l.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p>
              </div>
              <div className="flex items-center gap-2">
                {l.latest && <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ color: CARD_META[l.latest.outcome]?.color, background: `${CARD_META[l.latest.outcome]?.color}14` }}>{CARD_META[l.latest.outcome]?.short}</span>}
                <select value="" onChange={(e) => { if (e.target.value) void mark(l.id, e.target.value); }} aria-label={`Update status of ${l.name || l.phone}`} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs">
                  <option value="">Update status</option>
                  {OUTCOMES.map((o) => <option key={o} value={o}>{CARD_META[o].short}</option>)}
                </select>
                {l.conversationId && <Link href={`/inbox?id=${l.conversationId}`} aria-label="Open chat" className="rounded-lg border border-slate-200 p-1.5 text-slate-500"><Icon name="forum" className="w-4 h-4" /></Link>}
              </div>
            </li>
          ))}
          {data && !data.leads.length && <li className="px-4 py-10 text-center text-sm text-slate-400">No leads match this period and filters.</li>}
        </ul>
        {!!data && data.pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span>Page {data.page} of {data.pages}</span>
            <div className="flex gap-1.5">
              <button type="button" disabled={data.page <= 1} onClick={() => setPageState({ key: filterKey, page: data.page - 1 })} className="rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-40">Prev</button>
              <button type="button" disabled={data.page >= data.pages} onClick={() => setPageState({ key: filterKey, page: data.page + 1 })} className="rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
