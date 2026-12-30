import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, CalendarDays, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import { useGlassConfirm } from "./GlassConfirm";
import { SchoolModal } from "./SchoolModal";
import { CardGridSkeleton, EmptyState, TableSkeleton } from "./DashboardUI";
import { getCached, invalidateCache, setCached } from "./schoolCache";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";
import {
  getSubjectJenjangBadges,
  matchesSubjectJenjang,
  SUBJECT_JENJANG_OPTIONS,
  type SubjectJenjangFilter,
} from "./subjectDefaults";
import { getCanonicalSubjectKey, getCanonicalSubjectName } from "../utils/kesetaraanSubjects";

type Named = { id: string; nama: string };
type Year = Named & { semester: string; mulai: string; selesai: string };
type Subject = Named & { kkm: number };
type Schedule = { id: string; tahunAjaranId: string; kelasId: string; mapelId: string; guruId: string; hari: number; jamMulai: string; jamSelesai: string };
type Data = { tahun: Year[]; mapel: Subject[]; activeMapelIds?: string[]; kelas: Named[]; guru: Named[]; jadwal: Schedule[] };
const days = ["", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const SHORT_MONTHS_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function formatShortIndoDate(iso: string): string {
  const clean = iso.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return clean || "-";
  const monthIdx = Number(match[2]) - 1;
  return `${match[3]} ${SHORT_MONTHS_ID[monthIdx] ?? match[2]} ${match[1]}`;
}

function getJakartaTodayIso(): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value ?? "";
    const m = parts.find((p) => p.type === "month")?.value ?? "";
    const d = parts.find((p) => p.type === "day")?.value ?? "";
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white p-2";
const action = "mt-3 rounded-xl bg-[#0c192d] px-4 py-2 text-sm font-bold text-white disabled:opacity-50";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isNamed(value: unknown): value is Named {
  return isObject(value) && typeof value.id === "string" && typeof value.nama === "string";
}
function isData(value: unknown): value is Data {
  return isObject(value) && Array.isArray(value.tahun) && value.tahun.every((x: unknown) => isObject(x) && typeof x.id === "string" && typeof x.nama === "string" && typeof x.semester === "string" && typeof x.mulai === "string" && typeof x.selesai === "string")
    && Array.isArray(value.mapel) && value.mapel.every((x: unknown) => isObject(x) && typeof x.id === "string" && typeof x.nama === "string" && typeof x.kkm === "number")
    && Array.isArray(value.kelas) && value.kelas.every(isNamed) && Array.isArray(value.guru) && value.guru.every(isNamed)
    && Array.isArray(value.jadwal) && value.jadwal.every((x: unknown) => isObject(x) && typeof x.id === "string" && typeof x.tahunAjaranId === "string" && typeof x.kelasId === "string" && typeof x.mapelId === "string" && typeof x.guruId === "string" && typeof x.hari === "number" && typeof x.jamMulai === "string" && typeof x.jamSelesai === "string");
}
async function request(path: string, method = "GET", body?: object, signal?: AbortSignal): Promise<unknown> {
  const response = await fetchWithTimeout(`/api/sekolah/akademik${path}`, { method, signal, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const result: unknown = await response.json();
  if (!response.ok) throw new Error(isObject(result) && typeof result.error === "string" ? result.error : `Permintaan gagal (status ${response.status}).`);
  return result;
}

export function SchoolAcademics({ mode }: { mode: "mapel" | "akademik" }) {
  const confirm = useGlassConfirm();
  const [data, setData] = useState<Data | null>(() => getCached<Data>("/api/sekolah/akademik"));
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [yearId, setYearId] = useState<string | null>(null);
  const [year, setYear] = useState({ nama: "", semester: "Ganjil", mulai: "", selesai: "" });
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [subject, setSubject] = useState({ nama: "", kkm: "75" });
  const [subjectOpen, setSubjectOpen] = useState(false);
  const [seedJenjang, setSeedJenjang] = useState<SubjectJenjangFilter>("ALL");
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [academicModal, setAcademicModal] = useState<"tahun" | "jadwal" | "auto-jadwal" | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [autoGen, setAutoGen] = useState({
    tahunAjaranId: "",
    kelasIds: [] as string[],
    hariList: [6, 7] as number[], // Default fleksibel PKBM: Sabtu & Minggu
    jamMulaiAwal: "08:00",
    durasiMenit: "60",
    jedaMenit: "15",
    maksSesiPerHari: "4",
    replaceExisting: false,
  });
  const [subjectSearch, setSubjectSearch] = useState("");
  const [scheduleSearch, setScheduleSearch] = useState("");
  const [scheduleDayFilter, setScheduleDayFilter] = useState("");
  const [scheduleClassFilter, setScheduleClassFilter] = useState("");
  const [scheduleYearFilter, setScheduleYearFilter] = useState("");
  const [selectedScheduleIds, setSelectedScheduleIds] = useState<string[]>([]);
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [schedule, setSchedule] = useState({ tahunAjaranId: "", kelasId: "", mapelId: "", guruId: "", hari: "1", jamMulai: "", jamSelesai: "" });

  useEffect(() => {
    const controller = new AbortController();
    const cached = getCached<Data>("/api/sekolah/akademik");
    if (cached) setData(cached);
    request("", "GET", undefined, controller.signal).then((result) => {
      if (!isData(result)) throw new Error("Respons akademik tidak valid.");
      setCached("/api/sekolah/akademik", result);
      if (!controller.signal.aborted) { setData(result); setError(""); }
    }).catch((failure: unknown) => {
      if (!isCallerAborted(failure, controller.signal)) {
        if (!cached) { setData(null); setError(describeFetchError(failure, "Data belum dapat dimuat.")); }
      }
    });
    return () => controller.abort();
  }, [version]);

  async function mutate(path: string, method: string, body: object | undefined, success: string): Promise<boolean> {
    setBusy(true); setError(""); setMessage("");
    try {
      await request(path, method, body);
      invalidateCache(["/api/sekolah/akademik", "/api/sekolah/kelas", "/api/sekolah/ringkasan"]);
      setMessage(success); setVersion((v) => v + 1);
      return true;
    } catch (failure) {
      setError(describeFetchError(failure, "Data belum dapat disimpan."));
      return false;
    } finally { setBusy(false); }
  }
  async function saveYear(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (yearId && !await confirm("Mengubah tanggal tahun ajaran dapat mengubah akses guru untuk reset password siswa. Lanjutkan?")) return;
    if (await mutate(yearId ? `/tahun/${encodeURIComponent(yearId)}` : "/tahun", yearId ? "PATCH" : "POST", year, "Tahun ajaran disimpan.")) {
      setYearId(null); setYear({ nama: "", semester: "Ganjil", mulai: "", selesai: "" }); setAcademicModal(null);
    }
  }
  async function saveSubject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await mutate(subjectId ? `/mapel/${encodeURIComponent(subjectId)}` : "/mapel", subjectId ? "PATCH" : "POST", { nama: subject.nama, kkm: Number(subject.kkm) }, "Mata pelajaran disimpan.")) {
      setSubjectId(null); setSubject({ nama: "", kkm: "75" }); setSubjectOpen(false);
    }
  }
  async function seedDefaultSubjects() {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await request("/mapel/seed-defaults", "POST", { jenjang: seedJenjang });
      invalidateCache(["/api/sekolah/akademik", "/api/sekolah/kelas", "/api/sekolah/ringkasan"]);
      const serverMsg = isObject(result) && typeof result.message === "string"
        ? result.message
        : "Mata pelajaran standar kesetaraan berhasil dilengkapi.";
      setMessage(serverMsg);
      setVersion((v) => v + 1);
    } catch (failure) {
      setError(describeFetchError(failure, "Mata pelajaran standar belum dapat dimuat."));
    } finally { setBusy(false); }
  }
  async function saveSchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!await confirm("Perubahan jadwal dapat mengubah izin guru untuk reset password siswa di kelas terkait. Lanjutkan?")) return;
    if (await mutate(scheduleId ? `/jadwal/${encodeURIComponent(scheduleId)}` : "/jadwal", scheduleId ? "PATCH" : "POST", { ...schedule, hari: Number(schedule.hari) }, "Jadwal disimpan.")) { setSchedule({ tahunAjaranId: "", kelasId: "", mapelId: "", guruId: "", hari: "1", jamMulai: "", jamSelesai: "" }); setScheduleId(null); setAcademicModal(null); }
  }

  useEffect(() => {
    if (academicModal !== "auto-jadwal" || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        setAcademicModal(null);
        setError("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [academicModal, busy]);

  function openAutoGenerateModal() {
    setError("");
    const allClassIds = (data?.kelas ?? []).map((k) => k.id);
    setAutoGen((prev) => ({
      ...prev,
      tahunAjaranId: prev.tahunAjaranId || data?.tahun[0]?.id || "",
      kelasIds: prev.kelasIds.length > 0 ? prev.kelasIds : allClassIds,
      hariList: prev.hariList.length > 0 ? prev.hariList : [6, 7],
    }));
    setAcademicModal("auto-jadwal");
  }

  function toggleAutoDay(dayNum: number) {
    setAutoGen((prev) => ({
      ...prev,
      hariList: prev.hariList.includes(dayNum)
        ? prev.hariList.filter((d) => d !== dayNum)
        : [...prev.hariList, dayNum].sort((a, b) => a - b),
    }));
  }

  function toggleAutoClass(kelasId: string) {
    setAutoGen((prev) => ({
      ...prev,
      kelasIds: prev.kelasIds.includes(kelasId)
        ? prev.kelasIds.filter((id) => id !== kelasId)
        : [...prev.kelasIds, kelasId],
    }));
  }

  async function runAutoGenerateSchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (autoGen.hariList.length === 0) {
      setError("Centang minimal 1 hari KBM terlebih dahulu (mis. Sabtu & Minggu).");
      return;
    }
    if (autoGen.kelasIds.length === 0) {
      setError("Pilih minimal 1 kelas/rombel terlebih dahulu (atau klik Pilih Semua Kelas).");
      return;
    }
    const dayLabels = autoGen.hariList.map((d) => days[d]).join(", ");
    const targetDesc =
      autoGen.kelasIds.length > 0
        ? `${autoGen.kelasIds.length} kelas terpilih`
        : `seluruh ${data?.kelas.length ?? 0} kelas aktif`;
    const confirmMsg = autoGen.replaceExisting
      ? `Hapus jadwal lama lalu generate otomatis jadwal baru untuk ${targetDesc} pada hari: ${dayLabels}?`
      : `Generate otomatis jadwal pelajaran untuk ${targetDesc} pada hari: ${dayLabels}? (Mapel yang sudah terjadwal tidak akan diduplikasi.)`;
    if (!(await confirm(confirmMsg))) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request("/jadwal/auto-generate", "POST", {
        tahunAjaranId: autoGen.tahunAjaranId,
        kelasIds: autoGen.kelasIds,
        hariList: autoGen.hariList,
        jamMulaiAwal: autoGen.jamMulaiAwal,
        durasiMenit: Number(autoGen.durasiMenit) || 60,
        jedaMenit: Number(autoGen.jedaMenit) || 15,
        maksSesiPerHari: Number(autoGen.maksSesiPerHari) || 4,
        replaceExisting: autoGen.replaceExisting,
      });
      invalidateCache(["/api/sekolah/akademik", "/api/sekolah/kelas", "/api/sekolah/ringkasan"]);
      const serverMsg =
        isObject(result) && typeof result.message === "string"
          ? result.message
          : "Jadwal pelajaran berhasil dibuat otomatis.";
      setMessage(serverMsg);
      setAcademicModal(null);
      setVersion((v) => v + 1);
    } catch (failure) {
      setError(describeFetchError(failure, "Jadwal otomatis belum dapat dibuat."));
    } finally {
      setBusy(false);
    }
  }
  async function deleteItem(kind: "tahun" | "mapel", item: Named) {
    if (!await confirm(`Hapus ${kind === "tahun" ? "tahun ajaran" : "mata pelajaran"} ${item.nama}? Data yang masih digunakan tidak dapat dihapus.`)) return;
    await mutate(`/${kind}/${encodeURIComponent(item.id)}`, "DELETE", undefined, "Data dihapus.");
  }
  const duplicateSubjectPairs = useMemo(() => {
    if (!data) return [];
    const grouped = new Map<string, { canonical: string; items: Subject[] }>();
    for (const item of data.mapel) {
      const canonical = getCanonicalSubjectName(item.nama);
      const key = getCanonicalSubjectKey(item.nama);
      if (!key) continue;
      const entry = grouped.get(key);
      if (entry) entry.items.push(item);
      else grouped.set(key, { canonical, items: [item] });
    }
    const pairs: Array<{ removed: string; kept: string }> = [];
    for (const { canonical, items } of grouped.values()) {
      if (items.length < 2) continue;
      const canonicalKey = getCanonicalSubjectKey(canonical);
      const keeper = items.find((item) => getCanonicalSubjectKey(item.nama) === canonicalKey && item.nama.trim().toLowerCase() === canonical.toLowerCase()) ?? items[0];
      for (const dup of items) {
        if (dup.id !== keeper.id) {
          pairs.push({ removed: dup.nama, kept: keeper.nama });
        }
      }
    }
    return pairs;
  }, [data]);

  async function deduplicateSubjects() {
    if (duplicateSubjectPairs.length === 0) return;
    const preview = duplicateSubjectPairs
      .slice(0, 4)
      .map((pair) => `${pair.removed} → ${pair.kept}`)
      .join(", ");
    if (
      !(await confirm(
        `Gabungkan dan hapus ${duplicateSubjectPairs.length} mata pelajaran ganda (${preview}${duplicateSubjectPairs.length > 4 ? ", ..." : ""})? Seluruh jadwal, materi, tugas, ujian, dan nilai terkait akan otomatis dipindahkan ke mata pelajaran standar tanpa kehilangan data.`,
      ))
    ) {
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request("/mapel/deduplicate", "POST");
      invalidateCache(["/api/sekolah/akademik", "/api/sekolah/kelas", "/api/sekolah/ringkasan"]);
      setSelectedSubjectIds([]);
      const serverMsg =
        isObject(result) && typeof result.message === "string"
          ? result.message
          : `${duplicateSubjectPairs.length} mata pelajaran ganda berhasil dirapikan.`;
      setMessage(serverMsg);
      setVersion((v) => v + 1);
    } catch (failure) {
      setError(describeFetchError(failure, "Mata pelajaran ganda belum dapat dirapikan."));
    } finally {
      setBusy(false);
    }
  }

  const filteredSubjects = useMemo(() => {
    if (!data) return [];
    const query = subjectSearch.trim().toLowerCase();
    return data.mapel.filter((item) => {
      if (!matchesSubjectJenjang(item.nama, seedJenjang)) return false;
      if (query && !item.nama.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [data, subjectSearch, seedJenjang]);

  const activeJenjangLabel = useMemo(
    () => SUBJECT_JENJANG_OPTIONS.find((opt) => opt.value === seedJenjang)?.label ?? "Semua (Paket A, B, C)",
    [seedJenjang],
  );

  useEffect(() => {
    if (!data) return;
    const validIds = new Set(data.mapel.map((item) => item.id));
    setSelectedSubjectIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [data]);

  const selectedSet = useMemo(() => new Set(selectedSubjectIds), [selectedSubjectIds]);
  const allVisibleSelected = filteredSubjects.length > 0 && filteredSubjects.every((item) => selectedSet.has(item.id));

  function toggleSubjectSelection(id: string) {
    setSelectedSubjectIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleAllVisibleSubjects() {
    if (allVisibleSelected) {
      const visibleIds = new Set(filteredSubjects.map((item) => item.id));
      setSelectedSubjectIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      setSelectedSubjectIds((prev) => Array.from(new Set([...prev, ...filteredSubjects.map((item) => item.id)])));
    }
  }

  async function bulkDeleteSubjects() {
    if (selectedSubjectIds.length === 0) return;
    const count = selectedSubjectIds.length;
    if (!await confirm(`Hapus ${count} mata pelajaran terpilih? Mata pelajaran yang masih digunakan data nilai, jadwal, atau ujian akan dilewati secara otomatis.`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await request("/mapel/bulk-delete", "POST", { ids: selectedSubjectIds });
      invalidateCache(["/api/sekolah/akademik", "/api/sekolah/kelas", "/api/sekolah/ringkasan"]);
      setSelectedSubjectIds([]);
      const serverMsg = isObject(result) && typeof result.message === "string"
        ? result.message
        : `${count} mata pelajaran berhasil dihapus.`;
      setMessage(serverMsg);
      setVersion((v) => v + 1);
    } catch (failure) {
      setError(describeFetchError(failure, "Mata pelajaran terpilih belum dapat dihapus."));
    } finally { setBusy(false); }
  }

  async function deleteSchedule(item: Schedule) {
    if (!await confirm("Hapus jadwal ini? Guru bisa kehilangan izin reset siswa di kelas terkait. Untuk koreksi, buat ulang jadwal yang benar.")) return;
    await mutate(`/jadwal/${encodeURIComponent(item.id)}`, "DELETE", undefined, "Jadwal dihapus.");
  }
  const name = (items: Named[], id: string) => {
    const item = items.find((entry) => entry.id === id);
    return item ? item.nama : "Tidak ditemukan";
  };
  const yearLabel = (id: string) => {
    const item = data?.tahun.find((entry) => entry.id === id);
    return item ? `${item.nama} · ${item.semester}` : "Tidak ditemukan";
  };

  const todayJakarta = useMemo(() => getJakartaTodayIso(), []);
  const sortedYears = useMemo(() => {
    if (!data) return [];
    return [...data.tahun].sort((a, b) => {
      const cmpMulai = b.mulai.slice(0, 10).localeCompare(a.mulai.slice(0, 10));
      if (cmpMulai !== 0) return cmpMulai;
      const semA = a.semester === "Genap" ? 2 : 1;
      const semB = b.semester === "Genap" ? 2 : 1;
      return semB - semA;
    });
  }, [data]);

  const filteredSchedules = useMemo(() => {
    if (!data) return [];
    const q = scheduleSearch.trim().toLowerCase();
    const mapelMap = new Map(data.mapel.map((m) => [m.id, m.nama]));
    const guruMap = new Map(data.guru.map((g) => [g.id, g.nama]));
    const kelasMap = new Map(data.kelas.map((k) => [k.id, k.nama]));
    return data.jadwal.filter((item) => {
      if (scheduleDayFilter && String(item.hari) !== scheduleDayFilter) return false;
      if (scheduleClassFilter && item.kelasId !== scheduleClassFilter) return false;
      if (scheduleYearFilter && item.tahunAjaranId !== scheduleYearFilter) return false;
      if (q) {
        const hay = `${mapelMap.get(item.mapelId) ?? ""} ${guruMap.get(item.guruId) ?? ""} ${kelasMap.get(item.kelasId) ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, scheduleSearch, scheduleDayFilter, scheduleClassFilter, scheduleYearFilter]);

  const hasScheduleFilter = Boolean(scheduleSearch.trim() || scheduleDayFilter || scheduleClassFilter || scheduleYearFilter);
  const selectedScheduleSet = useMemo(() => new Set(selectedScheduleIds), [selectedScheduleIds]);
  const allVisibleSchedulesSelected =
    filteredSchedules.length > 0 && filteredSchedules.every((item) => selectedScheduleSet.has(item.id));

  function toggleScheduleSelection(id: string) {
    setSelectedScheduleIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleAllVisibleSchedules() {
    if (allVisibleSchedulesSelected) {
      const visibleIds = new Set(filteredSchedules.map((item) => item.id));
      setSelectedScheduleIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      setSelectedScheduleIds((prev) => {
        const next = new Set(prev);
        for (const item of filteredSchedules) next.add(item.id);
        return Array.from(next);
      });
    }
  }

  async function bulkDeleteSelectedSchedules() {
    if (busy || selectedScheduleIds.length === 0) return;
    if (!(await confirm(`Hapus ${selectedScheduleIds.length} jadwal pelajaran yang dipilih?`))) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = (await request("/jadwal/bulk-delete", "POST", { ids: selectedScheduleIds })) as { message?: string };
      setSelectedScheduleIds([]);
      setMessage(res.message || "Jadwal terpilih berhasil dihapus.");
      invalidateCache(["/api/sekolah/akademik"]);
      setVersion((v) => v + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Jadwal terpilih belum dapat dihapus.");
    } finally {
      setBusy(false);
    }
  }

  async function resetSchedules() {
    if (busy || !data || filteredSchedules.length === 0) return;
    const isFiltered = hasScheduleFilter;
    const promptMsg = isFiltered
      ? `Reset (hapus) ${filteredSchedules.length} jadwal yang sesuai filter saat ini?`
      : `Reset (hapus) semua ${data.jadwal.length} jadwal pelajaran lembaga ini? Anda dapat membuatnya ulang dengan Generate Otomatis kapan saja.`;
    if (!(await confirm(promptMsg))) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const payload = isFiltered
        ? { ids: filteredSchedules.map((item) => item.id) }
        : { resetAll: true };
      const res = (await request("/jadwal/bulk-delete", "POST", payload)) as { message?: string };
      setSelectedScheduleIds([]);
      setMessage(res.message || "Jadwal pelajaran berhasil direset.");
      invalidateCache(["/api/sekolah/akademik"]);
      setVersion((v) => v + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Jadwal pelajaran belum dapat direset.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="mt-4 space-y-6">
    {mode === "akademik" && <p className="text-sm text-slate-600">Tahun ajaran dianggap aktif berdasarkan tanggal Jakarta, termasuk hari mulai dan selesai. Beberapa periode dapat aktif bersamaan; periksa tanggal dengan teliti.</p>}
    {error && !(mode === "mapel" && subjectOpen) && !academicModal && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {message && <p role="status" className="text-sm text-green-700">{message}</p>}
    {!data ? (error ? <button type="button" onClick={() => { setError(""); setVersion((v) => v + 1); }} className="text-sm font-bold underline">Muat ulang data akademik</button> : (mode === "mapel" ? <TableSkeleton rows={5} columns={3} /> : <CardGridSkeleton count={4} columns={2} />)) : <>
      {mode === "akademik" && <section><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold">Tahun ajaran</h3><button type="button" className="master-primary" onClick={() => { setError(""); setYearId(null); setYear({ nama: "", semester: "Ganjil", mulai: "", selesai: "" }); setAcademicModal("tahun"); }}>+ Tambah tahun ajaran</button></div>
        {!sortedYears.length ? <EmptyState title="Belum ada tahun ajaran" description="Tambahkan tahun ajaran untuk membuat jadwal." action={<button type="button" className="master-primary" onClick={() => { setYearId(null); setYear({ nama: "", semester: "Ganjil", mulai: "", selesai: "" }); setAcademicModal("tahun"); }}>Tambah tahun ajaran</button>} /> : (
          <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
            <table className="w-full min-w-[38rem] border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-[#f8fafc] text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Tahun Ajaran</th>
                  <th className="px-3 py-2.5">Semester</th>
                  <th className="px-3 py-2.5">Periode</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/75 text-slate-800">
                {sortedYears.map((item) => {
                  const startIso = item.mulai.slice(0, 10);
                  const endIso = item.selesai.slice(0, 10);
                  const isActive = todayJakarta >= startIso && todayJakarta <= endIso;
                  const isUpcoming = todayJakarta < startIso;
                  return (
                    <tr key={item.id} className="transition hover:bg-slate-50/90">
                      <td className="whitespace-nowrap px-3 py-2.5 font-extrabold text-slate-900">{item.nama}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${item.semester === "Genap" ? "bg-sky-100 text-sky-800" : "bg-indigo-100 text-indigo-800"}`}>
                          {item.semester}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs font-medium text-slate-600">
                        {formatShortIndoDate(startIso)} – {formatShortIndoDate(endIso)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {isActive ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                            Aktif
                          </span>
                        ) : isUpcoming ? (
                          <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                            Akan Datang
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                            Selesai
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            disabled={busy}
                            className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                            onClick={() => {
                              setError("");
                              setYearId(item.id);
                              setYear({ nama: item.nama, semester: item.semester, mulai: startIso, selesai: endIso });
                              setAcademicModal("tahun");
                            }}
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => deleteItem("tahun", item)}
                            className="rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {academicModal === "tahun" && <SchoolModal title={yearId ? "Ubah tahun ajaran" : "Tambah tahun ajaran"} busy={busy} onClose={() => { setAcademicModal(null); setError(""); }}><form onSubmit={saveYear}>
        <label className="mt-3 block text-sm font-semibold">Nama tahun ajaran<input className={field} required maxLength={100} placeholder="2026/2027" value={year.nama} onChange={(e) => setYear({ ...year, nama: e.target.value })} /></label>
        <label className="mt-3 block text-sm font-semibold">Semester<select className={field} value={year.semester} onChange={(e) => setYear({ ...year, semester: e.target.value })}><option>Ganjil</option><option>Genap</option></select></label>
        <label className="mt-3 block text-sm font-semibold">Tanggal mulai<input type="date" className={field} required value={year.mulai} onChange={(e) => setYear({ ...year, mulai: e.target.value })} /></label>
        <label className="mt-3 block text-sm font-semibold">Tanggal selesai<input type="date" className={field} required min={year.mulai} value={year.selesai} onChange={(e) => setYear({ ...year, selesai: e.target.value })} /></label>
        <button disabled={busy} className={action}>{yearId ? "Simpan tahun ajaran" : "Tambah tahun ajaran"}</button>
        {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      </form></SchoolModal>}</section>}
      {mode === "mapel" && <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/70 bg-indigo-50/50 px-4 py-3 text-sm">
          <div className="min-w-0">
            <p className="font-bold text-slate-900">Filter &amp; Mapel Standar Kesetaraan Bawaan Sistem</p>
            <p className="text-xs text-slate-600">
              Pilih paket untuk memfilter daftar mapel yang tampil atau lengkapi otomatis mapel standar Paket A, B, C IPA, dan C IPS tanpa menduplikasi data lama.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter dan pilih jenjang paket mapel standar"
              disabled={busy}
              value={seedJenjang}
              onChange={(event) => setSeedJenjang(event.target.value as SubjectJenjangFilter)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
            >
              {SUBJECT_JENJANG_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void seedDefaultSubjects()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3.5 py-2 text-xs font-bold text-indigo-800 shadow-sm transition hover:bg-indigo-100 disabled:opacity-50"
            >
              <Sparkles size={15} aria-hidden="true" />
              {busy ? "Memuat..." : "Lengkapi Mapel Standar"}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3"><label><span className="sr-only">Cari mata pelajaran</span><input type="search" className={field} placeholder="Cari mata pelajaran" value={subjectSearch} onChange={(event) => setSubjectSearch(event.target.value)} /></label><p className="text-sm text-slate-600">{seedJenjang === "ALL" && !subjectSearch.trim() ? `${data.mapel.length} mata pelajaran` : `${filteredSubjects.length} dari ${data.mapel.length} mata pelajaran`}</p><button type="button" onClick={() => { setError(""); setSubjectId(null); setSubject({ nama: "", kkm: "75" }); setSubjectOpen(true); }} className="master-primary gap-2"><Plus size={18} />Tambah Mapel</button></div>
        {duplicateSubjectPairs.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-bold text-amber-950">
                Ditemukan {duplicateSubjectPairs.length} mata pelajaran ganda
              </p>
              <p className="text-xs text-amber-900">
                {duplicateSubjectPairs
                  .slice(0, 3)
                  .map((pair) => `${pair.removed} → ${pair.kept}`)
                  .join(" · ")}
                {duplicateSubjectPairs.length > 3 ? ` · +${duplicateSubjectPairs.length - 3} lainnya` : ""}. Klik tombol di samping untuk menggabungkan relasi dan menghapus duplikatnya secara aman.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void deduplicateSubjects()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50"
            >
              <Trash2 size={14} aria-hidden="true" />
              {busy ? "Merapikan..." : `Rapikan & Hapus Ganda (${duplicateSubjectPairs.length})`}
            </button>
          </div>
        )}
        {selectedSubjectIds.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/85 px-4 py-2.5 text-sm">
            <p className="font-bold text-rose-900">{selectedSubjectIds.length} mata pelajaran dipilih</p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setSelectedSubjectIds([])}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal Pilih
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void bulkDeleteSubjects()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-50"
              >
                <Trash2 size={14} aria-hidden="true" />
                {busy ? "Menghapus..." : `Hapus Terpilih (${selectedSubjectIds.length})`}
              </button>
            </div>
          </div>
        )}
        {!filteredSubjects.length ? <EmptyState title={subjectSearch ? "Mata pelajaran tidak ditemukan" : seedJenjang !== "ALL" ? `Belum ada mata pelajaran untuk ${activeJenjangLabel}` : "Belum ada mata pelajaran"} description={subjectSearch ? "Coba kata kunci lain." : seedJenjang !== "ALL" ? "Klik Lengkapi Mapel Standar untuk menambahkan mapel bawaan paket ini atau tampilkan semua mapel." : "Tambahkan mata pelajaran untuk membuat jadwal."} action={seedJenjang !== "ALL" && !subjectSearch ? <div className="flex flex-wrap justify-center gap-2"><button type="button" disabled={busy} className="master-primary" onClick={() => void seedDefaultSubjects()}>Lengkapi Mapel Standar</button><button type="button" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50" onClick={() => setSeedJenjang("ALL")}>Tampilkan Semua</button></div> : !subjectSearch && <button type="button" className="master-primary" onClick={() => { setSubjectId(null); setSubject({ nama: "", kkm: "75" }); setSubjectOpen(true); }}>Tambah Mapel</button>} /> : <>
          {/* Mobile Card-Row List (< 768px, tanpa scroll horizontal) */}
          <div className="mt-4 space-y-2.5 md:hidden">
            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2 text-xs font-bold text-slate-700">
              <input type="checkbox" aria-label="Pilih semua mata pelajaran" checked={allVisibleSelected} onChange={toggleAllVisibleSubjects} disabled={busy} className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600" />
              Pilih semua ({filteredSubjects.length})
            </label>
            {filteredSubjects.map((item) => {
              const checked = selectedSet.has(item.id);
              const badges = getSubjectJenjangBadges(item.nama);
              return (
                <div key={item.id} className={`rounded-2xl border p-3.5 shadow-2xs transition ${checked ? "border-indigo-300 bg-indigo-50/50" : "border-slate-200/80 bg-white"}`}>
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <input type="checkbox" aria-label={`Pilih ${item.nama}`} checked={checked} onChange={() => toggleSubjectSelection(item.id)} disabled={busy} className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-indigo-600" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold leading-snug text-slate-900">{item.nama}</p>
                        {badges.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {badges.map((badge) => (
                              <span key={badge} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{badge}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-extrabold tabular-nums text-sky-800">
                      KKM {item.kkm}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
                    <button type="button" disabled={busy} className="rounded-lg border border-indigo-200 px-3 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50" onClick={() => { setError(""); setSubjectId(item.id); setSubject({ nama: item.nama, kkm: String(item.kkm) }); setSubjectOpen(true); }}>Ubah</button>
                    <button type="button" disabled={busy} onClick={() => deleteItem("mapel", item)} className="rounded-lg border border-rose-200 px-3 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">Hapus</button>
                  </div>
                </div>
              );
            })}
          </div>
          {/* Desktop Table (>= 768px, tidak diubah) */}
          <div className="dashboard-glass mt-4 hidden overflow-x-auto md:block"><table className="w-full min-w-[26rem] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="w-11 p-4"><input type="checkbox" aria-label="Pilih semua mata pelajaran" checked={allVisibleSelected} onChange={toggleAllVisibleSubjects} disabled={busy} className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600" /></th><th className="p-4">Mata pelajaran</th><th className="p-4">KKM</th><th className="p-4">Aksi</th></tr></thead><tbody>{filteredSubjects.map((item) => { const checked = selectedSet.has(item.id); const badges = getSubjectJenjangBadges(item.nama); return <tr key={item.id} className={`border-t border-slate-100 transition hover:bg-indigo-50/60 ${checked ? "bg-indigo-50/50" : ""}`}><td className="p-4"><input type="checkbox" aria-label={`Pilih ${item.nama}`} checked={checked} onChange={() => toggleSubjectSelection(item.id)} disabled={busy} className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600" /></td><td className="p-4"><p className="font-semibold text-slate-900">{item.nama}</p>{badges.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{badges.map((badge) => <span key={badge} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{badge}</span>)}</div>}</td><td className="p-4">{item.kkm}</td><td className="p-4"><button type="button" disabled={busy} className="rounded-lg border border-indigo-200 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50" onClick={() => { setError(""); setSubjectId(item.id); setSubject({ nama: item.nama, kkm: String(item.kkm) }); setSubjectOpen(true); }}>Ubah</button><button type="button" disabled={busy} onClick={() => deleteItem("mapel", item)} className="ml-3 font-bold text-rose-700 underline disabled:opacity-50">Hapus</button></td></tr>; })}</tbody></table></div>
        </>}
        {subjectOpen && <SchoolModal title={subjectId ? "Ubah mata pelajaran" : "Tambah mata pelajaran"} busy={busy} onClose={() => { setSubjectOpen(false); setError(""); }}>
          <form onSubmit={saveSubject}>
            <label className="mt-3 block text-sm font-semibold">Nama mata pelajaran<input className={field} required maxLength={100} value={subject.nama} onChange={(e) => setSubject({ ...subject, nama: e.target.value })} /></label>
            <label className="mt-3 block text-sm font-semibold">KKM<input type="number" className={field} required min="0" max="100" step="1" value={subject.kkm} onChange={(e) => setSubject({ ...subject, kkm: e.target.value })} /></label>
            {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
            <button disabled={busy} className="master-primary mt-4 w-full disabled:opacity-50">{subjectId ? "Simpan mata pelajaran" : "Tambah mata pelajaran"}</button>
          </form>
        </SchoolModal>}
      </section>}
      {mode === "akademik" && <><div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-bold">Daftar jadwal</h3>
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-800 hover:bg-sky-100 cursor-pointer"
          >
            <BookOpen size={13} aria-hidden="true" />
            {guideOpen ? "Tutup Panduan" : "Panduan Generate Otomatis"}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || !data.tahun.length || !data.kelas.length || !data.guru.length || !data.mapel.length}
            onClick={openAutoGenerateModal}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-extrabold text-indigo-800 shadow-xs transition hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles size={14} aria-hidden="true" />
            Generate Otomatis
          </button>
          <button type="button" className="master-primary" onClick={() => { setError(""); setScheduleId(null); setSchedule({ tahunAjaranId: "", kelasId: "", mapelId: "", guruId: "", hari: "1", jamMulai: "", jamSelesai: "" }); setAcademicModal("jadwal"); }}>+ Tambah jadwal</button>
        </div>
      </div>

      {guideOpen && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs leading-relaxed text-slate-800">
          <p className="flex items-center gap-1.5 font-extrabold text-sky-950">
            <CalendarDays size={14} aria-hidden="true" />
            Panduan Fitur Generate Otomatis Jadwal PKBM (Fleksibel Hari KBM)
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Pastikan <strong>Tahun Ajaran</strong>, <strong>Kelas/Rombel</strong>, <strong>Tutor Aktif</strong>, dan <strong>Mata Pelajaran</strong> sudah tersedia.</li>
            <li>Klik <strong>Generate Otomatis</strong>, lalu <strong>centang hari KBM aktif</strong> sesuai pola lembaga Anda — misalnya hanya <strong>Sabtu &amp; Minggu</strong>, <strong>Jumat–Minggu</strong>, <strong>Senin–Jumat</strong>, atau kombinasi hari lainnya.</li>
            <li>Atur <strong>Jam Mulai</strong>, <strong>Durasi per Sesi</strong>, <strong>Jeda</strong>, dan <strong>Maks. Sesi/Hari</strong>. Sistem otomatis membagi jadwal per jenjang kelas tanpa bentrok jam kelas maupun bentrok tutor, serta memprioritaskan tutor sesuai mapel utamanya.</li>
            <li>Setelah ter-generate, Anda tetap bebas mengubah jam/tutor per kartu jadwal kapan saja melalui tombol <strong>Ubah</strong>.</li>
          </ol>
        </div>
      )}

      {academicModal === "auto-jadwal" &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-auto-jadwal-title"
            className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget && !busy) {
                setAcademicModal(null);
                setError("");
              }
            }}
          >
            <form
              onSubmit={runAutoGenerateSchedule}
              className="relative flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl"
            >
              {/* Header (tetap / shrink-0) */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Sparkles size={18} className="text-indigo-700" aria-hidden="true" />
                  <h2 id="modal-auto-jadwal-title" className="text-base font-extrabold text-slate-900">
                    Generate Jadwal Otomatis (Fleksibel PKBM)
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  aria-label="Tutup modal generate jadwal"
                  onClick={() => { setAcademicModal(null); setError(""); }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body (scrollable) */}
              <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-3 text-sm">
                <p className="rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3 py-2 text-xs leading-relaxed text-indigo-950">
                  Centang hari belajar aktif PKBM Anda terlebih dahulu (mis. <strong>Sabtu–Minggu</strong> atau <strong>Jumat–Minggu</strong>). Sistem otomatis membagi mapel ke kelas tanpa bentrok jam kelas maupun tutor.
                </p>

                <label className="block text-xs font-bold text-slate-800">
                  Tahun Ajaran &amp; Semester *
                  <select
                    className={field}
                    required
                    value={autoGen.tahunAjaranId}
                    onChange={(e) => setAutoGen((p) => ({ ...p, tahunAjaranId: e.target.value }))}
                  >
                    <option value="">Pilih tahun ajaran</option>
                    {data.tahun.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nama} · {item.semester}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Centang Hari KBM Aktif + Preset Cepat PKBM */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Pilih Hari KBM Aktif ({autoGen.hariList.length} hari dipilih) *
                    </span>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setAutoGen((p) => ({ ...p, hariList: [6, 7] }))}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                      >
                        Sabtu–Minggu
                      </button>
                      <button
                        type="button"
                        onClick={() => setAutoGen((p) => ({ ...p, hariList: [5, 6, 7] }))}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                      >
                        Jumat–Minggu
                      </button>
                      <button
                        type="button"
                        onClick={() => setAutoGen((p) => ({ ...p, hariList: [1, 2, 3, 4, 5] }))}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Senin–Jumat
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {days.slice(1).map((dayLabel, idx) => {
                      const dayNum = idx + 1;
                      const checked = autoGen.hariList.includes(dayNum);
                      return (
                        <label
                          key={dayLabel}
                          className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                            checked
                              ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                              : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAutoDay(dayNum)}
                            className="h-3.5 w-3.5 accent-white"
                          />
                          <span>{dayLabel}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Target Kelas */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-800">
                    <span>
                      Target Kelas / Rombel{" "}
                      <span className="font-normal text-slate-500">
                        ({autoGen.kelasIds.length} dari {data.kelas.length} kelas dipilih)
                      </span>
                    </span>
                    <div className="flex items-center gap-2.5">
                      {autoGen.kelasIds.length < data.kelas.length && (
                        <button
                          type="button"
                          onClick={() => setAutoGen((p) => ({ ...p, kelasIds: data.kelas.map((k) => k.id) }))}
                          className="text-[11px] font-bold text-indigo-700 underline cursor-pointer"
                        >
                          Pilih Semua Kelas
                        </button>
                      )}
                      {autoGen.kelasIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setAutoGen((p) => ({ ...p, kelasIds: [] }))}
                          className="text-[11px] font-bold text-slate-500 underline hover:text-rose-700 cursor-pointer"
                        >
                          Kosongkan
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2">
                    {data.kelas.map((k) => {
                      const selected = autoGen.kelasIds.includes(k.id);
                      return (
                        <button
                          key={k.id}
                          type="button"
                          onClick={() => toggleAutoClass(k.id)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                            selected
                              ? "border-indigo-600 bg-indigo-600 text-white"
                              : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300"
                          }`}
                        >
                          {selected ? "✓ " : ""}{k.nama}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Pengaturan Jam & Durasi Sesi */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <label className="block text-xs font-bold text-slate-800">
                    Jam Mulai
                    <input
                      type="time"
                      required
                      value={autoGen.jamMulaiAwal}
                      onChange={(e) => setAutoGen((p) => ({ ...p, jamMulaiAwal: e.target.value }))}
                      className={field}
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-800">
                    Durasi (Menit)
                    <input
                      type="number"
                      min={30}
                      max={180}
                      step={5}
                      required
                      value={autoGen.durasiMenit}
                      onChange={(e) => setAutoGen((p) => ({ ...p, durasiMenit: e.target.value }))}
                      className={field}
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-800">
                    Jeda (Menit)
                    <input
                      type="number"
                      min={0}
                      max={60}
                      step={5}
                      required
                      value={autoGen.jedaMenit}
                      onChange={(e) => setAutoGen((p) => ({ ...p, jedaMenit: e.target.value }))}
                      className={field}
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-800">
                    Maks. Sesi/Hari
                    <input
                      type="number"
                      min={1}
                      max={10}
                      required
                      value={autoGen.maksSesiPerHari}
                      onChange={(e) => setAutoGen((p) => ({ ...p, maksSesiPerHari: e.target.value }))}
                      className={field}
                    />
                  </label>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                  <input
                    type="checkbox"
                    checked={autoGen.replaceExisting}
                    onChange={(e) => setAutoGen((p) => ({ ...p, replaceExisting: e.target.checked }))}
                    className="mt-0.5 h-4 w-4 accent-amber-600"
                  />
                  <span>
                    <strong>Ganti jadwal lama</strong> pada tahun ajaran &amp; kelas terpilih (jika tidak dicentang, hanya melengkapi mapel yang belum terjadwal).
                  </span>
                </label>

                {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
              </div>

              {/* Footer (tetap / shrink-0 — selalu terlihat penuh!) */}
              <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { setAcademicModal(null); setError(""); }}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy || !autoGen.tahunAjaranId || autoGen.hariList.length === 0 || autoGen.kelasIds.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-800 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles size={14} />
                  {busy ? "Menyusun Jadwal..." : "Generate Jadwal Sekarang"}
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
        {academicModal === "jadwal" && <SchoolModal title={scheduleId ? "Ubah jadwal mengajar" : "Tambah jadwal mengajar"} busy={busy} onClose={() => { setAcademicModal(null); setError(""); }}><form onSubmit={saveSchedule}>
        {([["tahunAjaranId", "Tahun ajaran", data.tahun], ["kelasId", "Kelas", data.kelas], ["guruId", "Guru aktif", data.guru], ["mapelId", "Mata pelajaran", Array.isArray(data.activeMapelIds) ? data.mapel.filter((m) => data.activeMapelIds!.includes(m.id)) : data.mapel]] as const).map(([key, label, options]) => <label key={key} className="mt-3 block text-sm font-semibold">{label}<select className={field} required value={schedule[key]} onChange={(e) => setSchedule({ ...schedule, [key]: e.target.value })}><option value="">Pilih {label.toLowerCase()}</option>{options.map((item) => <option key={item.id} value={item.id}>{item.nama}{"semester" in item ? ` · ${item.semester}` : ""}</option>)}</select></label>)}
        <label className="mt-3 block text-sm font-semibold">Hari<select className={field} value={schedule.hari} onChange={(e) => setSchedule({ ...schedule, hari: e.target.value })}>{days.slice(1).map((day, i) => <option key={day} value={String(i + 1)}>{day}</option>)}</select></label>
        <label className="mt-3 block text-sm font-semibold">Jam mulai<input className={field} type="time" required value={schedule.jamMulai} onChange={(e) => setSchedule({ ...schedule, jamMulai: e.target.value })} /></label>
        <label className="mt-3 block text-sm font-semibold">Jam selesai<input className={field} type="time" required value={schedule.jamSelesai} onChange={(e) => setSchedule({ ...schedule, jamSelesai: e.target.value })} /></label>
        <button disabled={busy || !data.tahun.length || !data.kelas.length || !data.guru.length || !data.mapel.length} className={action}>{scheduleId ? "Simpan jadwal" : "Tambah jadwal"}</button>
        <p className="mt-2 text-sm">Tambahkan tahun ajaran, kelas, guru aktif, dan mata pelajaran terlebih dahulu.</p>
        {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      </form></SchoolModal>}
      <section>{!data.jadwal.length ? <EmptyState title="Belum ada jadwal" description="Buat jadwal manual atau gunakan Generate Otomatis (centang hari KBM aktif seperti Sabtu–Minggu / Jumat–Minggu)." action={<div className="flex flex-wrap justify-center gap-2"><button type="button" disabled={busy || !data.tahun.length || !data.kelas.length || !data.guru.length || !data.mapel.length} className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2 text-sm font-extrabold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer" onClick={openAutoGenerateModal}><Sparkles size={15} /> Generate Otomatis</button><button type="button" className="master-primary" onClick={() => { setScheduleId(null); setSchedule({ tahunAjaranId: "", kelasId: "", mapelId: "", guruId: "", hari: "1", jamMulai: "", jamSelesai: "" }); setAcademicModal("jadwal"); }}>Tambah jadwal</button></div>} /> : (
        <div className="mt-3 space-y-3">
          {/* Bar Filter Ringkas Jadwal KBM */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xs">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Cari mata pelajaran atau tutor"
                  value={scheduleSearch}
                  onChange={(e) => setScheduleSearch(e.target.value)}
                  placeholder="Cari mapel atau tutor..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-8 text-xs font-medium text-slate-800 placeholder:text-slate-400"
                />
              </div>
              <select
                aria-label="Filter Hari"
                value={scheduleDayFilter}
                onChange={(e) => setScheduleDayFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">Semua Hari</option>
                {days.slice(1).map((dayLabel, i) => (
                  <option key={dayLabel} value={String(i + 1)}>{dayLabel}</option>
                ))}
              </select>
              <select
                aria-label="Filter Kelas"
                value={scheduleClassFilter}
                onChange={(e) => setScheduleClassFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">Semua Kelas</option>
                {data.kelas.map((k) => (
                  <option key={k.id} value={k.id}>{k.nama}</option>
                ))}
              </select>
              <select
                aria-label="Filter Tahun Ajaran"
                value={scheduleYearFilter}
                onChange={(e) => setScheduleYearFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="">Semua Tahun Ajaran</option>
                {sortedYears.map((t) => (
                  <option key={t.id} value={t.id}>{t.nama} · {t.semester}</option>
                ))}
              </select>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  Menampilkan <strong className="text-slate-900">{filteredSchedules.length}</strong> dari <strong className="text-slate-900">{data.jadwal.length}</strong> jadwal
                </span>
                {hasScheduleFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setScheduleSearch("");
                      setScheduleDayFilter("");
                      setScheduleClassFilter("");
                      setScheduleYearFilter("");
                    }}
                    className="font-bold text-indigo-700 underline cursor-pointer"
                  >
                    Reset filter
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedScheduleIds.length > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void bulkDeleteSelectedSchedules()}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-600 px-2.5 py-1 text-xs font-extrabold text-white shadow-2xs hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      Hapus Terpilih ({selectedScheduleIds.length})
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setSelectedScheduleIds([])}
                      className="font-bold text-slate-600 underline cursor-pointer"
                    >
                      Batal pilih
                    </button>
                  </>
                )}
                {filteredSchedules.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void resetSchedules()}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    {hasScheduleFilter ? `Reset Hasil Filter (${filteredSchedules.length})` : "Reset Jadwal"}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Tabel Daftar Jadwal KBM */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
            {filteredSchedules.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                Tidak ada jadwal yang cocok dengan filter terpilih.
              </p>
            ) : (
              <table className="w-full min-w-[50rem] border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-[#f8fafc] text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="w-10 px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua jadwal yang tampil"
                        checked={allVisibleSchedulesSelected}
                        onChange={toggleAllVisibleSchedules}
                        disabled={busy}
                        className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600"
                      />
                    </th>
                    <th className="whitespace-nowrap px-3 py-2.5">Hari</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Jam</th>
                    <th className="px-3 py-2.5">Mata Pelajaran</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Kelas</th>
                    <th className="px-3 py-2.5">Tutor / Pengajar</th>
                    <th className="whitespace-nowrap px-3 py-2.5">Tahun Ajaran</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/75 text-slate-800">
                  {filteredSchedules.map((item) => {
                    const checked = selectedScheduleSet.has(item.id);
                    return (
                    <tr key={item.id} className={`transition hover:bg-slate-50/90 ${checked ? "bg-indigo-50/50" : ""}`}>
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Pilih jadwal ${name(data.mapel, item.mapelId)}`}
                          checked={checked}
                          onChange={() => toggleScheduleSelection(item.id)}
                          disabled={busy}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600"
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className="inline-flex rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-800">
                          {days[item.hari] ?? `Hari ${item.hari}`}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-bold text-slate-700">
                        {item.jamMulai}–{item.jamSelesai}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-slate-900">
                        {name(data.mapel, item.mapelId)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs font-semibold text-slate-700">
                        {name(data.kelas, item.kelasId)}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-700">
                        {name(data.guru, item.guruId)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">
                        {yearLabel(item.tahunAjaranId)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5 text-xs">
                          <button
                            disabled={busy}
                            type="button"
                            onClick={() => {
                              setError("");
                              setScheduleId(item.id);
                              setSchedule({
                                tahunAjaranId: item.tahunAjaranId,
                                kelasId: item.kelasId,
                                mapelId: item.mapelId,
                                guruId: item.guruId,
                                hari: String(item.hari),
                                jamMulai: item.jamMulai,
                                jamSelesai: item.jamSelesai,
                              });
                              setAcademicModal("jadwal");
                            }}
                            className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                          >
                            Ubah
                          </button>
                          <button
                            disabled={busy}
                            type="button"
                            onClick={() => deleteSchedule(item)}
                            className="rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}</section></>}
    </>}
  </div>;
}
