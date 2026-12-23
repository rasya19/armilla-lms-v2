import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Eraser, RefreshCw, Sparkles } from "lucide-react";
import { useTenantTheme } from "./TenantThemeProvider";

export type MonthlyAttendanceCode = "HADIR" | "SAKIT" | "IZIN" | "ALPA";
export type QuickStampMode = MonthlyAttendanceCode | "CLEAR" | "CYCLE";

export interface MonthlyAttendanceGridRow {
  id: string;
  name: string;
  shortName?: string | null;
  subtitle?: string | null;
}

const NAME_PREFIXES = new Set([
  "m",
  "m.",
  "moh",
  "moh.",
  "muh",
  "muh.",
  "h",
  "h.",
  "hj",
  "hj.",
  "dr",
  "dr.",
  "drs",
  "drs.",
  "dra",
  "dra.",
  "ir",
  "ir.",
  "kh",
  "kh.",
  "ust",
  "ust.",
  "ustadz",
  "ustadzah",
  "bpk",
  "bpk.",
  "ibu",
  "pak",
  "bu",
]);

function getMobileShortName(name: string, explicitShortName?: string | null): string {
  const custom = explicitShortName?.trim();
  if (custom) return custom;
  const cleaned = name.trim().replace(/,.*$/, "").trim();
  if (!cleaned) return "";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? cleaned;
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (NAME_PREFIXES.has(lower) || (part.length <= 2 && part.endsWith("."))) {
      continue;
    }
    return part;
  }
  return parts[0] ?? cleaned;
}

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const CYCLE_ORDER: Array<MonthlyAttendanceCode | null> = ["HADIR", "SAKIT", "IZIN", "ALPA", null];

const CODE_SHORT: Record<MonthlyAttendanceCode, string> = {
  HADIR: "H",
  SAKIT: "S",
  IZIN: "I",
  ALPA: "A",
};

const CODE_STYLE: Record<MonthlyAttendanceCode, string> = {
  HADIR: "border-emerald-500 bg-emerald-600 text-white shadow-xs",
  SAKIT: "border-amber-500 bg-amber-500 text-slate-950 shadow-xs",
  IZIN: "border-sky-500 bg-sky-600 text-white shadow-xs",
  ALPA: "border-rose-500 bg-rose-600 text-white shadow-xs",
};

function getDaysInMonth(ym: string): Array<{ day: number; iso: string; isWeekend: boolean }> {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return [];
  const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const list: Array<{ day: number; iso: string; isWeekend: boolean }> = [];
  for (let day = 1; day <= total; day += 1) {
    const dt = new Date(Date.UTC(y, m - 1, day));
    const dow = dt.getUTCDay();
    list.push({
      day,
      iso: `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      isWeekend: dow === 0 || dow === 6,
    });
  }
  return list;
}

function shiftMonthYm(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const dt = new Date(Date.UTC(y || new Date().getFullYear(), (m || 1) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function MonthlyAttendanceGrid({
  title,
  entityLabel,
  bulan,
  onChangeBulan,
  todayIso,
  rows,
  matrix,
  savingCellKey,
  onToggleCell,
  onMarkAllTodayHadir,
  emptyText,
}: {
  title: string;
  entityLabel: string;
  bulan: string;
  onChangeBulan: (nextYm: string) => void;
  todayIso: string;
  rows: MonthlyAttendanceGridRow[];
  matrix: Record<string, Record<string, MonthlyAttendanceCode | null | undefined>>;
  savingCellKey?: string | null;
  onToggleCell: (rowId: string, isoDate: string, nextStatus: MonthlyAttendanceCode | null) => void;
  onMarkAllTodayHadir?: (isoDate: string) => void;
  emptyText?: string;
}) {
  const isDark = useTenantTheme() === "dark";
  const [stampMode, setStampMode] = useState<QuickStampMode>("HADIR");

  const days = useMemo(() => getDaysInMonth(bulan), [bulan]);
  const [yearNum, monthNum] = bulan.split("-").map(Number);
  const monthLabel =
    yearNum && monthNum ? `${MONTH_NAMES_ID[monthNum - 1] ?? bulan} ${yearNum}` : bulan;
  const isTodayInMonth = todayIso.startsWith(`${bulan}-`);

  function computeNextStatus(current: MonthlyAttendanceCode | null): MonthlyAttendanceCode | null {
    if (stampMode === "CLEAR") return null;
    if (stampMode === "CYCLE") {
      const idx = CYCLE_ORDER.indexOf(current);
      return CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length];
    }
    return current === stampMode ? null : stampMode;
  }

  const cardCls = isDark
    ? "border border-slate-700/60 bg-slate-900/75 text-slate-100"
    : "border border-slate-200 bg-white text-slate-900 shadow-xs";

  return (
    <div className={`rounded-2xl p-4 sm:p-5 ${cardCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold sm:text-base">{title}</h3>
          <p className={`mt-0.5 text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
            Klik cepat sel tanggal (1–{days.length}) untuk mengisi atau mengosongkan status H / S / I / A tanpa wajib mengisi materi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeBulan(shiftMonthYm(bulan, -1))}
            aria-label="Bulan sebelumnya"
            className={`rounded-xl border p-2 transition cursor-pointer ${
              isDark ? "border-slate-700 bg-slate-800 hover:bg-slate-700" : "border-slate-300 bg-white hover:bg-slate-50"
            }`}
          >
            <ChevronLeft size={15} />
          </button>
          <input
            type="month"
            aria-label="Pilih bulan dan tahun"
            value={bulan}
            onChange={(e) => {
              if (/^\d{4}-\d{2}$/.test(e.target.value)) onChangeBulan(e.target.value);
            }}
            className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
              isDark ? "border-slate-700 bg-slate-950 text-white" : "border-slate-300 bg-white text-slate-900"
            }`}
          />
          <button
            type="button"
            onClick={() => onChangeBulan(shiftMonthYm(bulan, 1))}
            aria-label="Bulan berikutnya"
            className={`rounded-xl border p-2 transition cursor-pointer ${
              isDark ? "border-slate-700 bg-slate-800 hover:bg-slate-700" : "border-slate-300 bg-white hover:bg-slate-50"
            }`}
          >
            <ChevronRight size={15} />
          </button>
          {onMarkAllTodayHadir && isTodayInMonth && rows.length > 0 && (
            <button
              type="button"
              onClick={() => onMarkAllTodayHadir(todayIso)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-500 cursor-pointer"
            >
              <Sparkles size={13} />
              Semua H Hari Ini
            </button>
          )}
        </div>
      </div>

      {/* Mode Klik Cepat Toolbar */}
      <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
        <span className={`mr-1 text-[11px] font-bold ${isDark ? "text-slate-400" : "text-slate-600"}`}>
          Mode Klik ({monthLabel}):
        </span>
        {(
          [
            { id: "HADIR" as const, label: "H · Hadir", cls: "border-emerald-500 bg-emerald-600 text-white" },
            { id: "SAKIT" as const, label: "S · Sakit", cls: "border-amber-500 bg-amber-500 text-slate-950" },
            { id: "IZIN" as const, label: "I · Izin", cls: "border-sky-500 bg-sky-600 text-white" },
            { id: "ALPA" as const, label: "A · Alpa", cls: "border-rose-500 bg-rose-600 text-white" },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={stampMode === opt.id}
            onClick={() => setStampMode(opt.id)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer ${
              stampMode === opt.id
                ? opt.cls
                : isDark
                  ? "border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {opt.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={stampMode === "CLEAR"}
          onClick={() => setStampMode("CLEAR")}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
            stampMode === "CLEAR"
              ? "border-slate-500 bg-slate-700 text-white"
              : isDark
                ? "border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Eraser size={12} />
          Kosongkan
        </button>
        <button
          type="button"
          aria-pressed={stampMode === "CYCLE"}
          onClick={() => setStampMode("CYCLE")}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
            stampMode === "CYCLE"
              ? "border-indigo-500 bg-indigo-600 text-white"
              : isDark
                ? "border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <RefreshCw size={12} />
          Putar H→S→I→A
        </button>
      </div>

      {rows.length === 0 ? (
        <p className={`mt-5 rounded-xl border border-dashed p-6 text-center text-xs ${isDark ? "border-slate-700 text-slate-400" : "border-slate-300 text-slate-500"}`}>
          {emptyText || `Belum ada data ${entityLabel.toLowerCase()} aktif.`}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className={isDark ? "bg-slate-800/90 text-slate-200" : "bg-slate-100 text-slate-700"}>
                <th className={`hidden sm:table-cell sticky left-0 z-10 w-8 border-b border-r px-2 py-2 text-center font-bold ${isDark ? "border-slate-700 bg-slate-800" : "border-slate-200 bg-slate-100"}`}>
                  No
                </th>
                <th className={`sticky left-0 sm:left-8 z-10 w-[88px] min-w-[88px] max-w-[96px] sm:w-auto sm:min-w-[165px] sm:max-w-none border-b border-r px-2 sm:px-2.5 py-2 font-bold ${isDark ? "border-slate-700 bg-slate-800" : "border-slate-200 bg-slate-100"}`}>
                  <span className="sm:hidden">Nama</span>
                  <span className="hidden sm:inline">{entityLabel}</span>
                </th>
                {days.map((d) => {
                  const isToday = d.iso === todayIso;
                  return (
                    <th
                      key={d.iso}
                      title={d.iso}
                      className={`min-w-[30px] border-b px-0.5 py-2 text-center font-mono text-[10px] font-bold ${
                        isDark ? "border-slate-700" : "border-slate-200"
                      } ${
                        isToday
                          ? "bg-indigo-600 text-white"
                          : d.isWeekend
                            ? isDark
                              ? "bg-slate-900/80 text-rose-300"
                              : "bg-rose-50 text-rose-700"
                            : ""
                      }`}
                    >
                      {d.day}
                    </th>
                  );
                })}
                <th className={`border-b border-l px-2 py-2 text-center font-extrabold text-emerald-600 ${isDark ? "border-slate-700" : "border-slate-200"}`}>H</th>
                <th className={`border-b px-2 py-2 text-center font-extrabold text-amber-600 ${isDark ? "border-slate-700" : "border-slate-200"}`}>S</th>
                <th className={`border-b px-2 py-2 text-center font-extrabold text-sky-600 ${isDark ? "border-slate-700" : "border-slate-200"}`}>I</th>
                <th className={`border-b px-2 py-2 text-center font-extrabold text-rose-600 ${isDark ? "border-slate-700" : "border-slate-200"}`}>A</th>
              </tr>
            </thead>
            <tbody className={isDark ? "divide-y divide-slate-800" : "divide-y divide-slate-200"}>
              {rows.map((row, idx) => {
                const rowCells = matrix[row.id] ?? {};
                let h = 0;
                let s = 0;
                let i = 0;
                let a = 0;
                for (const d of days) {
                  const st = rowCells[d.iso] ?? null;
                  if (st === "HADIR") h += 1;
                  else if (st === "SAKIT") s += 1;
                  else if (st === "IZIN") i += 1;
                  else if (st === "ALPA") a += 1;
                }
                const mobileName = getMobileShortName(row.name, row.shortName);
                return (
                  <tr key={row.id} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50/80"}>
                    <td className={`hidden sm:table-cell sticky left-0 z-10 border-r px-2 py-1.5 text-center font-mono text-[11px] ${isDark ? "border-slate-800 bg-slate-900 text-slate-400" : "border-slate-200 bg-white text-slate-500"}`}>
                      {idx + 1}
                    </td>
                    <td
                      title={row.name}
                      className={`sticky left-0 sm:left-8 z-10 w-[88px] min-w-[88px] max-w-[96px] sm:w-auto sm:max-w-none border-r px-2 sm:px-2.5 py-1.5 ${isDark ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white"}`}
                    >
                      <p className="sm:hidden truncate font-semibold leading-tight text-[11px] max-w-[80px]">
                        {mobileName}
                      </p>
                      <p className="hidden sm:block truncate font-semibold leading-tight max-w-[180px]">{row.name}</p>
                      {row.subtitle && (
                        <p className={`hidden sm:block truncate font-mono text-[10px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                          {row.subtitle}
                        </p>
                      )}
                    </td>
                    {days.map((d) => {
                      const val = rowCells[d.iso] ?? null;
                      const cellKey = `${row.id}::${d.iso}`;
                      const isSaving = savingCellKey === cellKey;
                      return (
                        <td
                          key={d.iso}
                          className={`p-0.5 text-center ${
                            d.isWeekend ? (isDark ? "bg-slate-950/50" : "bg-rose-50/40") : ""
                          }`}
                        >
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => onToggleCell(row.id, d.iso, computeNextStatus(val))}
                            title={`${row.name} · ${d.iso}: ${val ?? "Kosong"} (klik untuk ubah)`}
                            aria-label={`${row.name} tanggal ${d.day}: ${val ?? "kosong"}`}
                            className={`h-7 w-7 rounded-md border text-[11px] font-black transition cursor-pointer disabled:opacity-50 ${
                              val
                                ? CODE_STYLE[val]
                                : isDark
                                  ? "border-slate-800 bg-slate-900/70 text-slate-600 hover:border-slate-600 hover:text-slate-300"
                                  : "border-slate-200 bg-white text-slate-300 hover:border-slate-400 hover:text-slate-600"
                            }`}
                          >
                            {val ? CODE_SHORT[val] : "·"}
                          </button>
                        </td>
                      );
                    })}
                    <td className={`border-l px-2 py-1.5 text-center font-mono font-extrabold text-emerald-600 ${isDark ? "border-slate-800" : "border-slate-200"}`}>{h}</td>
                    <td className="px-2 py-1.5 text-center font-mono font-extrabold text-amber-600">{s}</td>
                    <td className="px-2 py-1.5 text-center font-mono font-extrabold text-sky-600">{i}</td>
                    <td className="px-2 py-1.5 text-center font-mono font-extrabold text-rose-600">{a}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
