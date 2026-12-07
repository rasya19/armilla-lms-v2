import { Plus, X } from "lucide-react";
import { formatTeacherSubjects, parseTeacherSubjects } from "./subjectDefaults";

export function TeacherSubjectMultiSelect({
  value,
  onChange,
  subjects,
  loading = false,
  required = true,
  selectClassName,
  labelClassName = "block text-sm font-semibold",
}: {
  value: string;
  onChange: (nextValue: string) => void;
  subjects: string[];
  loading?: boolean;
  required?: boolean;
  selectClassName: string;
  labelClassName?: string;
}) {
  const selectedList = parseTeacherSubjects(value);
  const primarySubject = selectedList[0] ?? "";
  const extraSubjects = selectedList.slice(1);
  const selectedSet = new Set(selectedList);

  const hasLegacyPrimary = Boolean(primarySubject) && !subjects.includes(primarySubject);
  const availableExtras = subjects.filter((subjectName) => !selectedSet.has(subjectName));

  function handlePrimaryChange(nextPrimary: string) {
    if (!nextPrimary) {
      onChange(formatTeacherSubjects(extraSubjects));
      return;
    }
    const nextExtras = extraSubjects.filter((item) => item !== nextPrimary);
    onChange(formatTeacherSubjects([nextPrimary, ...nextExtras]));
  }

  function handleAddExtra(nextExtra: string) {
    if (!nextExtra || selectedSet.has(nextExtra)) return;
    const nextList = primarySubject ? [primarySubject, ...extraSubjects, nextExtra] : [nextExtra];
    const formatted = formatTeacherSubjects(nextList);
    if (formatted.length > 300) return;
    onChange(formatted);
  }

  function handleRemoveExtra(target: string) {
    const nextExtras = extraSubjects.filter((item) => item !== target);
    onChange(formatTeacherSubjects(primarySubject ? [primarySubject, ...nextExtras] : nextExtras));
  }

  return (
    <div className="space-y-2">
      <label className={labelClassName}>
        Mata pelajaran utama
        <select
          className={selectClassName}
          required={required}
          value={primarySubject}
          onChange={(event) => handlePrimaryChange(event.target.value)}
        >
          <option value="">
            {loading ? "Memuat daftar mata pelajaran..." : "Pilih mata pelajaran utama"}
          </option>
          {hasLegacyPrimary && (
            <option value={primarySubject}>{primarySubject} (Tersimpan sebelumnya)</option>
          )}
          {subjects.map((subjectName) => (
            <option key={subjectName} value={subjectName}>
              {subjectName}
            </option>
          ))}
        </select>
      </label>

      {primarySubject && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Mapel tambahan / rangkap <span className="font-normal text-slate-500">(opsional)</span>
            </span>
            {extraSubjects.length > 0 && (
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                Total {selectedList.length} mapel
              </span>
            )}
          </div>

          {extraSubjects.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {extraSubjects.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 shadow-sm"
                >
                  {item}
                  <button
                    type="button"
                    aria-label={`Hapus mapel tambahan ${item}`}
                    onClick={() => handleRemoveExtra(item)}
                    className="rounded-full p-0.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {availableExtras.length > 0 && (
            <div className="mt-2 flex items-center gap-1.5">
              <Plus size={14} className="shrink-0 text-indigo-600" aria-hidden="true" />
              <select
                aria-label="Tambah mata pelajaran rangkap"
                value=""
                onChange={(event) => handleAddExtra(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                <option value="">+ Tambah mapel lain yang diampu guru ini...</option>
                {availableExtras.map((subjectName) => (
                  <option key={subjectName} value={subjectName}>
                    {subjectName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <p className="mt-1.5 text-[11px] text-slate-500">
            Berguna jika keterbatasan tutor sehingga 1 guru sementara mengampu lebih dari 1 mata pelajaran.
          </p>
        </div>
      )}
    </div>
  );
}
