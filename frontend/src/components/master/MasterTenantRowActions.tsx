import { CheckCircle2, Loader2, ShieldAlert, Trash2 } from "lucide-react";
import { resolveTenantEffectiveStatus, type MasterTenantItem } from "./types";

export function MasterTenantRowActions({
  school,
  busy,
  onQuickActivate,
  onRequestSuspend,
  onRequestDelete,
}: {
  school: MasterTenantItem;
  busy: boolean;
  onQuickActivate: (school: MasterTenantItem) => void;
  onRequestSuspend: (school: MasterTenantItem) => void;
  onRequestDelete: (school: MasterTenantItem) => void;
}) {
  const effectiveStatus = resolveTenantEffectiveStatus(school);
  const isSuspendedOrExpired = effectiveStatus === "SUSPENDED" || effectiveStatus === "EXPIRED";

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      {isSuspendedOrExpired ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onQuickActivate(school)}
          title="Aktifkan tenant PKBM ini"
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
          Aktifkan
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => onRequestSuspend(school)}
          title="Tangguhkan (Suspend) akses tenant PKBM ini"
          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
        >
          <ShieldAlert size={12} />
          Suspend
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => onRequestDelete(school)}
        title="Hapus permanen tenant PKBM"
        aria-label={`Hapus permanen ${school.nama}`}
        className="inline-flex items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/15 px-2 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer"
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}
