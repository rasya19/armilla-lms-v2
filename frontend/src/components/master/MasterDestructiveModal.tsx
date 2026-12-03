import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, ShieldAlert, Trash2, X } from "lucide-react";
import type { DestructiveActionSpec } from "./types";

export function MasterDestructiveModal({
  spec,
  busy,
  onCancel,
  onConfirm,
}: {
  spec: DestructiveActionSpec | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}) {
  const [typedWord, setTypedWord] = useState("");

  useEffect(() => {
    setTypedWord("");
  }, [spec]);

  if (!spec) return null;

  const isDelete = spec.kind === "delete";
  const requiredWord = spec.requireConfirmWord?.trim().toUpperCase() || "";
  const canConfirm = !requiredWord || typedWord.trim().toUpperCase() === requiredWord;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="master-destructive-title"
      className="fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-slate-900 text-slate-100 shadow-2xl">
        <div
          className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${
            isDelete
              ? "border-rose-500/30 bg-rose-500/15"
              : "border-amber-500/30 bg-amber-500/15"
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isDelete ? "bg-rose-500/25 text-rose-200" : "bg-amber-500/25 text-amber-200"
              }`}
            >
              {isDelete ? <Trash2 size={18} /> : <ShieldAlert size={18} />}
            </div>
            <div>
              <h3 id="master-destructive-title" className="text-base font-extrabold text-white">
                {spec.title}
              </h3>
              <p className="mt-1 text-xs leading-5 text-slate-300">{spec.description}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Tutup konfirmasi"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4 text-xs">
          <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-white/10 bg-slate-950/70 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Target Lembaga ({spec.targets.length})
            </p>
            {spec.targets.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-white">{t.nama}</span>
                <span className="shrink-0 font-mono text-[11px] text-slate-400">
                  {t.npsn || t.slug}
                </span>
              </div>
            ))}
          </div>

          {isDelete && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-rose-200">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <p className="leading-5">
                Tindakan ini menghapus tenant, akun admin/user, dan seluruh data terkait di database LMS secara permanen dan tidak dapat dibatalkan.
              </p>
            </div>
          )}

          {requiredWord && (
            <label className="block space-y-1.5">
              <span className="text-slate-300">
                Ketik <strong className="font-mono text-rose-300">{requiredWord}</strong> untuk melanjutkan:
              </span>
              <input
                type="text"
                value={typedWord}
                onChange={(e) => setTypedWord(e.target.value)}
                placeholder={requiredWord}
                autoFocus
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-rose-400 focus:outline-none"
              />
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-slate-950/60 px-5 py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy || !canConfirm}
            onClick={() => void onConfirm()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white transition disabled:opacity-40 cursor-pointer ${
              isDelete
                ? "bg-rose-600 hover:bg-rose-500"
                : "bg-amber-600 hover:bg-amber-500"
            }`}
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            {spec.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
