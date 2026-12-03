import { CalendarPlus, CheckCircle2, Loader2, ShieldAlert, Trash2, X } from "lucide-react";

export function MasterBulkActionBar({
  selectedCount,
  busy,
  onClearSelection,
  onBulkActivate,
  onBulkExtendOneYear,
  onBulkSuspend,
  onBulkDelete,
}: {
  selectedCount: number;
  busy: boolean;
  onClearSelection: () => void;
  onBulkActivate: () => void;
  onBulkExtendOneYear: () => void;
  onBulkSuspend: () => void;
  onBulkDelete: () => void;
}) {
  if (selectedCount <= 0) return null;

  return (
    <div
      role="region"
      aria-label="Aksi massal tenant terpilih"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-400/35 bg-indigo-500/15 px-4 py-3 text-xs text-indigo-100 shadow-lg"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-indigo-500 px-2 font-mono text-xs font-extrabold text-white">
          {selectedCount}
        </span>
        <span className="font-bold">lembaga PKBM terpilih</span>
        <button
          type="button"
          disabled={busy}
          onClick={onClearSelection}
          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
        >
          <X size={12} />
          Batal
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onBulkActivate}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 font-bold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
          Aktifkan
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onBulkExtendOneYear}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/20 px-3 py-1.5 font-bold text-sky-100 hover:bg-sky-500/30 disabled:opacity-50 cursor-pointer"
        >
          <CalendarPlus size={13} />
          Perpanjang +1 Thn
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onBulkSuspend}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 font-bold text-amber-100 hover:bg-amber-500/30 disabled:opacity-50 cursor-pointer"
        >
          <ShieldAlert size={13} />
          Suspend
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onBulkDelete}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/45 bg-rose-500/25 px-3 py-1.5 font-bold text-rose-100 hover:bg-rose-500/35 disabled:opacity-50 cursor-pointer"
        >
          <Trash2 size={13} />
          Hapus Permanen
        </button>
      </div>
    </div>
  );
}
