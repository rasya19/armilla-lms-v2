import { RefreshCw, Search } from "lucide-react";
import type { TenantStatusCounts, TenantStatusFilter } from "./types";

const FILTER_OPTIONS: Array<{
  id: TenantStatusFilter;
  label: string;
  activeClass: string;
}> = [
  { id: "ALL", label: "Semua", activeClass: "border-indigo-400/50 bg-indigo-500/20 text-indigo-100" },
  { id: "ACTIVE", label: "Aktif", activeClass: "border-emerald-400/50 bg-emerald-500/20 text-emerald-100" },
  { id: "TRIAL", label: "Trial 14 Hari", activeClass: "border-sky-400/50 bg-sky-500/20 text-sky-100" },
  { id: "SUSPENDED", label: "Suspended", activeClass: "border-amber-400/50 bg-amber-500/20 text-amber-100" },
  { id: "EXPIRED", label: "Kedaluwarsa", activeClass: "border-rose-400/50 bg-rose-500/20 text-rose-100" },
];

export function MasterStatusFilterBar({
  statusFilter,
  onChangeStatusFilter,
  counts,
  searchQuery,
  onChangeSearchQuery,
  onRefresh,
  loading,
}: {
  statusFilter: TenantStatusFilter;
  onChangeStatusFilter: (next: TenantStatusFilter) => void;
  counts: TenantStatusCounts;
  searchQuery: string;
  onChangeSearchQuery: (next: string) => void;
  onRefresh: () => void;
  loading?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter status tenant PKBM">
        {FILTER_OPTIONS.map((opt) => {
          const active = statusFilter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChangeStatusFilter(opt.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                active
                  ? opt.activeClass
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:bg-white/[0.08]"
              }`}
            >
              <span>{opt.label}</span>
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                  active ? "bg-black/25 text-white" : "bg-white/10 text-slate-300"
                }`}
              >
                {counts[opt.id]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <label className="relative flex-1 lg:w-64">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Cari PKBM, NPSN, atau subdomain..."
            className="w-full rounded-xl border border-white/15 bg-slate-950/70 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
          />
        </label>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          title="Muat ulang daftar tenant"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          <span className="hidden sm:inline">Muat Ulang</span>
        </button>
      </div>
    </div>
  );
}
