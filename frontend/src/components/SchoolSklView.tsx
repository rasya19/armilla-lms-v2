import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Award, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, FileText, Printer } from "lucide-react";
import { buildSandboxHeaders } from "../utils/safeUrl";
import { CardGridSkeleton, DashboardHero, EmptyState } from "./DashboardUI";
import { buildKopSuratProfile, KopSurat, renderKopSuratHtml } from "./KopSurat";
import {
  RaportSixSemesterLegerPanel,
  RaportTranscriptPanel,
  readTranscriptCache,
  writeTranscriptCache,
  type TranscriptPayload,
} from "./RaportLegerTranscript";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";
import { useTenantTheme } from "./TenantThemeProvider";
import {
  detectDefaultPaketCTrack,
  detectKesetaraanProgram,
  filterItemsByKesetaraanTrack,
  groupTranscriptSubjects,
  savePaketCTrackPreference,
  type PaketCTrack,
} from "../utils/kesetaraanSubjects";

function panelClass(isDark: boolean): string {
  return isDark
    ? "border border-slate-700/60 bg-slate-900/70 text-slate-100"
    : "border border-slate-200/90 bg-white/95 text-slate-900 shadow-xs";
}

function inputClass(isDark: boolean): string {
  return isDark
    ? "mt-1 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
    : "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-600 focus:outline-none";
}

function formatTanggalIndo(raw?: string | null): string {
  if (!raw || !raw.trim()) return "-";
  const trimmed = raw.trim();
  const dt = new Date(/^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T00:00:00` : trimmed);
  if (Number.isNaN(dt.getTime())) return trimmed;
  return dt.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}

function programFullName(program: "PAKET_A" | "PAKET_B" | "PAKET_C" | "UNKNOWN", track: PaketCTrack): string {
  if (program === "PAKET_A") return "Program Paket A (Setara SD/MI)";
  if (program === "PAKET_B") return "Program Paket B (Setara SMP/MTs)";
  if (program === "PAKET_C") return `Program Paket C (Setara SMA/MA) — Peminatan ${track}`;
  return "Program Pendidikan Kesetaraan";
}

function canonicalSklSubjectKey(rawName: string): string {
  const n = rawName.trim().toLowerCase().replace(/\s+/g, " ");
  if (/^(?:b\.?\s*inggris|bahasa\s+inggris)$/.test(n)) return "canon:bahasa_inggris";
  if (/^(?:b\.?\s*indonesia|bahasa\s+indonesia)$/.test(n)) return "canon:bahasa_indonesia";
  if (/^(?:informatika|tik|teknologi\s+informasi(?:\s+dan\s+komunikasi)?(?:\s*\(tik\))?)$/.test(n)) {
    return "canon:informatika_tik";
  }
  if (/^(?:ppkn|pkn|pendidikan\s+pancasila(?:\s+dan\s+kewarganegaraan)?(?:\s*\(ppkn\))?)$/.test(n)) {
    return "canon:pendidikan_pancasila";
  }
  if (/^(?:pjok|penjas|penjaskes|pendidikan\s+jasmani(?:,\s*olahraga(?:,?\s*dan\s+kesehatan)?)?(?:\s*\(pjok\))?)$/.test(n)) {
    return "canon:pjok";
  }
  if (/^(?:seni\s*(?:dan\s*)?budaya|sbk|sbdp)$/.test(n)) return "canon:seni_budaya";
  if (/^(?:pai|pendidikan\s+agama\s+islam(?:\s*\(pai\))?|pendidikan\s+agama(?:\s+islam)?\s+dan\s+budi\s+pekerti)$/.test(n)) {
    return "canon:agama_islam";
  }
  return `exact:${n}`;
}

function deduplicateSklSubjects<
  T extends { mapelNama: string; nilaiTranskrip: number | null; rataRaport: number | null; semesterCount?: number },
>(items: T[]): T[] {
  const byKey = new Map<string, T>();
  const scoreRank = (item: T): number => {
    let rank = 0;
    if (item.nilaiTranskrip !== null) rank += 100;
    if (item.rataRaport !== null) rank += 50;
    if (item.semesterCount && item.semesterCount > 0) rank += Math.min(20, item.semesterCount);
    // Prefer nama resmi lengkap daripada singkatan (mis. "Bahasa Inggris" > "B. Inggris")
    if (!/^b\.\s/i.test(item.mapelNama.trim())) rank += 5;
    if (/^informatika$/i.test(item.mapelNama.trim())) rank += 4;
    rank += Math.min(3, item.mapelNama.trim().length / 20);
    return rank;
  };

  for (const item of items) {
    const trimmed = item.mapelNama.trim();
    if (!trimmed) continue;
    const key = canonicalSklSubjectKey(trimmed);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, item);
    } else if (scoreRank(item) > scoreRank(existing)) {
      byKey.set(key, item);
    }
  }
  return Array.from(byKey.values());
}

function getSklPrintDensity(subjectCount: number, includeScoreTable: boolean) {
  if (!includeScoreTable || subjectCount <= 10) {
    return {
      tier: "relaxed" as const,
      pageMargin: "11mm 15mm",
      kopMarginBottom: "14px",
      bodyFontPt: "11.5pt",
      bodyLineHeight: "1.4",
      titleMargin: "8px 0 11px",
      titleFontPt: "13.5pt",
      leadMarginBottom: "9px",
      idFontPt: "11pt",
      idLineHeight: "1.35",
      idCellPad: "2.5px 4px",
      idMargin: "5px 0 10px 12px",
      decisionMargin: "10px auto 12px",
      decisionPad: "7px 20px",
      decisionFontPt: "13.5pt",
      tableFontPt: "10pt",
      tableLineHeight: "1.3",
      tableCellPad: "4px 8px",
      tableMargin: "9px 0 11px",
      signMarginTop: "20px",
      signFontPt: "11.5pt",
      signLineHeight: "1.32",
      signSpaceCm: "1.8cm",
      previewCellPadCls: "px-2.5 py-1.5",
      previewTableTextCls: "text-[11.5px] leading-snug",
    };
  }
  if (subjectCount <= 14) {
    return {
      tier: "balanced" as const,
      pageMargin: "9.5mm 14mm",
      kopMarginBottom: "11px",
      bodyFontPt: "11pt",
      bodyLineHeight: "1.35",
      titleMargin: "7px 0 9px",
      titleFontPt: "13pt",
      leadMarginBottom: "7px",
      idFontPt: "10.5pt",
      idLineHeight: "1.3",
      idCellPad: "2px 4px",
      idMargin: "4px 0 8px 12px",
      decisionMargin: "8px auto 10px",
      decisionPad: "5.5px 18px",
      decisionFontPt: "13pt",
      tableFontPt: "9.5pt",
      tableLineHeight: "1.22",
      tableCellPad: "3px 7px",
      tableMargin: "7px 0 9px",
      signMarginTop: "16px",
      signFontPt: "11pt",
      signLineHeight: "1.28",
      signSpaceCm: "1.6cm",
      previewCellPadCls: "px-2 py-1",
      previewTableTextCls: "text-[11px] leading-tight",
    };
  }
  return {
    tier: "compact" as const,
    pageMargin: "8mm 14mm",
    kopMarginBottom: "9px",
    bodyFontPt: "10.5pt",
    bodyLineHeight: "1.28",
    titleMargin: "5px 0 7px",
    titleFontPt: "12.5pt",
    leadMarginBottom: "5.5px",
    idFontPt: "10pt",
    idLineHeight: "1.24",
    idCellPad: "1.5px 4px",
    idMargin: "3px 0 6px 12px",
    decisionMargin: "6px auto 7px",
    decisionPad: "4px 16px",
    decisionFontPt: "12.5pt",
    tableFontPt: "8.8pt",
    tableLineHeight: "1.15",
    tableCellPad: "2px 6px",
    tableMargin: "5px 0 7px",
    signMarginTop: "12px",
    signFontPt: "10.5pt",
    signLineHeight: "1.24",
    signSpaceCm: "1.4cm",
    previewCellPadCls: "px-2 py-0.5",
    previewTableTextCls: "text-[10.5px] leading-tight",
  };
}

function stepNomorSurat(current: string, delta: 1 | -1): string {
  const trimmed = current.trim();
  if (!trimmed) return current;
  const isYear = (token: string) => /^(19|20)\d{2}$/.test(token);

  if (trimmed.includes("/")) {
    const parts = trimmed.split("/");
    // Cari segmen angka urut murni (bukan tahun 4 digit), mis. "001/SKL/..." atau "421.1/002/PKBMAN/XI/2026"
    const seqIdx = parts.findIndex((part) => /^\d+$/.test(part.trim()) && !isYear(part.trim()));
    if (seqIdx >= 0) {
      const raw = parts[seqIdx].trim();
      const nextNum = Math.max(1, Number(raw) + delta);
      parts[seqIdx] = String(nextNum).padStart(raw.length, "0");
      return parts.join("/");
    }
  }

  // Fallback: cari angka di bagian akhir string yang bukan tahun 4 digit
  const trailingMatch = /^(.*?)(\d+)(\D*)$/.exec(trimmed);
  if (trailingMatch && !isYear(trailingMatch[2])) {
    const [, prefix, digits, suffix] = trailingMatch;
    const nextNum = Math.max(1, Number(digits) + delta);
    return `${prefix}${String(nextNum).padStart(digits.length, "0")}${suffix}`;
  }

  return current;
}

function SklCertificatePanel({
  kelasId,
  onChangeKelasId,
  selectedSiswaId,
  onChangeSiswaId,
  paketCTrack,
  onChangePaketCTrack,
  sandboxRole,
}: {
  kelasId: string;
  onChangeKelasId: (next: string) => void;
  selectedSiswaId: string;
  onChangeSiswaId: (next: string) => void;
  paketCTrack: PaketCTrack;
  onChangePaketCTrack: (next: PaketCTrack) => void;
  sandboxRole?: "GURU" | "SISWA";
}) {
  const isDark = useTenantTheme() === "dark";
  const [data, setData] = useState<TranscriptPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Field SKL yang dapat disesuaikan sebelum cetak
  const [nomorSurat, setNomorSurat] = useState("");
  const [tahunAjaranLabel, setTahunAjaranLabel] = useState(() => {
    const y = new Date().getFullYear();
    return `${y - 1}/${y}`;
  });
  const [tanggalTerbit, setTanggalTerbit] = useState(() => new Date().toISOString().slice(0, 10));
  const [tanggalRapat, setTanggalRapat] = useState(() => new Date().toISOString().slice(0, 10));
  const [statusKeputusan, setStatusKeputusan] = useState<"LULUS" | "TIDAK_LULUS">("LULUS");
  const [includeScoreTable, setIncludeScoreTable] = useState(true);
  const [includeDinasSign, setIncludeDinasSign] = useState(true);
  const [autoStepNomor, setAutoStepNomor] = useState(() => {
    try {
      const saved = window.localStorage.getItem("siput_skl_auto_nomor");
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  });
  const [pejabatDinasJabatan, setPejabatDinasJabatan] = useState(() => {
    try {
      return window.localStorage.getItem("siput_skl_dinas_jabatan") || "Kepala Bidang Pembinaan PAUD & Dikmas";
    } catch {
      return "Kepala Bidang Pembinaan PAUD & Dikmas";
    }
  });
  const [pejabatDinasNama, setPejabatDinasNama] = useState(() => {
    try {
      return window.localStorage.getItem("siput_skl_dinas_nama") || "";
    } catch {
      return "";
    }
  });
  const [pejabatDinasNip, setPejabatDinasNip] = useState(() => {
    try {
      return window.localStorage.getItem("siput_skl_dinas_nip") || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem("siput_skl_dinas_jabatan", pejabatDinasJabatan);
      window.localStorage.setItem("siput_skl_dinas_nama", pejabatDinasNama);
      window.localStorage.setItem("siput_skl_dinas_nip", pejabatDinasNip);
      window.localStorage.setItem("siput_skl_auto_nomor", autoStepNomor ? "1" : "0");
    } catch {
      // ignore storage quota errors
    }
  }, [pejabatDinasJabatan, pejabatDinasNama, pejabatDinasNip, autoStepNomor]);

  const [agendaMeta, setAgendaMeta] = useState<{
    lastNomorUrut: number;
    nextNomorUrut: number;
    suggestedNomorSurat: string;
    tahun: number;
  } | null>(null);
  const [loggingAgenda, setLoggingAgenda] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const lastKeyRef = useRef<string | null>(null);

  const loadSklData = useCallback(
    async (targetKelasId: string) => {
      const cacheKey = `${sandboxRole ?? "ADMIN"}::${targetKelasId}::`;
      if (lastKeyRef.current === cacheKey) return;
      const cached = readTranscriptCache(cacheKey);
      if (cached) {
        const resolvedKey = `${sandboxRole ?? "ADMIN"}::${cached.selectedKelasId}::`;
        lastKeyRef.current = resolvedKey;
        setData(cached);
        if (cached.selectedKelasId !== targetKelasId) onChangeKelasId(cached.selectedKelasId);
        if (cached.rows.length > 0 && !cached.rows.some((r) => r.siswa.id === selectedSiswaId)) {
          onChangeSiswaId(cached.rows[0].siswa.id);
        }
        const latestSem = cached.semesters[cached.semesters.length - 1]?.nama;
        const yrMatch = latestSem?.match(/\d{4}\/\d{4}/);
        if (yrMatch) setTahunAjaranLabel(yrMatch[0]);
        setLoading(false);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++seqRef.current;

      setLoading(true);
      setError("");
      try {
        const qs = targetKelasId ? `?kelasId=${encodeURIComponent(targetKelasId)}` : "";
        const headers = buildSandboxHeaders(sandboxRole === "GURU" ? "GURU" : undefined);
        const res = await fetchWithTimeout(
          `/api/sekolah/raport/transkrip${qs}`,
          {
            cache: "no-store",
            signal: controller.signal,
            ...(headers ? { headers } : {}),
          },
          25_000,
        );
        const body = (await res.json().catch(() => null)) as (TranscriptPayload & { error?: string }) | null;
        if (!res.ok || !body) throw new Error(body?.error || "Data kelulusan belum dapat dimuat.");
        if (seq !== seqRef.current || controller.signal.aborted) return;

        const resolvedKey = `${sandboxRole ?? "ADMIN"}::${body.selectedKelasId}::`;
        lastKeyRef.current = resolvedKey;
        writeTranscriptCache([cacheKey, resolvedKey], body);

        setData(body);
        if (body.selectedKelasId !== targetKelasId) onChangeKelasId(body.selectedKelasId);
        if (body.rows.length > 0 && !body.rows.some((r) => r.siswa.id === selectedSiswaId)) {
          onChangeSiswaId(body.rows[0].siswa.id);
        }
        const latestSem = body.semesters[body.semesters.length - 1]?.nama;
        const yrMatch = latestSem?.match(/\d{4}\/\d{4}/);
        if (yrMatch) setTahunAjaranLabel(yrMatch[0]);
      } catch (failure) {
        if (seq !== seqRef.current || isCallerAborted(failure, controller.signal)) return;
        setError(describeFetchError(failure, "Data kelulusan belum dapat dimuat."));
      } finally {
        if (seq === seqRef.current && !controller.signal.aborted) setLoading(false);
      }
    },
    [sandboxRole, selectedSiswaId, onChangeKelasId, onChangeSiswaId],
  );

  useEffect(() => {
    void loadSklData(kelasId);
  }, [kelasId, loadSklData]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const headers = buildSandboxHeaders(sandboxRole === "GURU" ? "GURU" : undefined);
    fetchWithTimeout("/api/sekolah/agenda-surat/next-keluar", {
      signal: controller.signal,
      ...(headers ? { headers } : {}),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as typeof agendaMeta;
        if (body?.suggestedNomorSurat) {
          setAgendaMeta(body);
          setNomorSurat((prev) => prev || body.suggestedNomorSurat);
        }
      })
      .catch(() => {
        // non-blocking
      });
    return () => controller.abort();
  }, [sandboxRole]);

  const activeIndex = useMemo(() => {
    if (!data || data.rows.length === 0) return -1;
    const idx = data.rows.findIndex((r) => r.siswa.id === selectedSiswaId);
    return idx >= 0 ? idx : 0;
  }, [data, selectedSiswaId]);

  const activeRow = useMemo(
    () => (data && activeIndex >= 0 ? data.rows[activeIndex] ?? null : null),
    [data, activeIndex],
  );

  const totalStudents = data?.rows.length ?? 0;
  const hasPrevStudent = activeIndex > 0;
  const hasNextStudent = activeIndex >= 0 && activeIndex < totalStudents - 1;

  const goToStudentOffset = useCallback(
    (delta: 1 | -1) => {
      if (!data || activeIndex < 0) return;
      const targetIdx = activeIndex + delta;
      if (targetIdx < 0 || targetIdx >= data.rows.length) return;
      onChangeSiswaId(data.rows[targetIdx].siswa.id);
      if (autoStepNomor) {
        setNomorSurat((prev) => stepNomorSurat(prev, delta));
      }
      setNotice("");
      setError("");
    },
    [data, activeIndex, onChangeSiswaId, autoStepNomor],
  );

  const activeProgram = detectKesetaraanProgram(data?.selectedKelasNama ?? "", activeRow?.siswa.jenjang);

  const visibleSubjects = useMemo(() => {
    if (!activeRow) return [];
    const baseFiltered = filterItemsByKesetaraanTrack(
      activeRow.subjects,
      (s) => s.mapelNama,
      data?.selectedKelasNama ?? "",
      paketCTrack,
      activeRow.siswa.jenjang,
    );
    // Untuk Paket C, sembunyikan mapel terpadu SMP ("IPA"/"IPS" terpadu) jika tidak memiliki nilai agar daftar mapel akurat sesuai jenjang
    const smpTerpaduRegex = /^(?:ipa|ips)(?:\s*\(|$)|\bilmu pengetahuan (?:alam|sosial)\b/i;
    const programRefined =
      activeProgram === "PAKET_C"
        ? baseFiltered.filter((s) => {
            if (!smpTerpaduRegex.test(s.mapelNama.trim())) return true;
            return s.nilaiTranskrip !== null || s.rataRaport !== null;
          })
        : baseFiltered;
    // Hapus duplikasi mapel identik/tumpang tindih (mis. "Informatika" vs "TIK", "B. Inggris" vs "Bahasa Inggris")
    // sambil menjaga mapel terpisah seperti PJOK dan Pemberdayaan tetap utuh
    const deduplicated = deduplicateSklSubjects(programRefined);
    // Kelompokkan & urutkan sesuai standar Kurikulum Merdeka (Umum -> Peminatan -> Pemberdayaan/Keterampilan)
    const grouped = groupTranscriptSubjects(
      deduplicated,
      (s) => s.mapelNama,
      activeProgram,
      paketCTrack,
    );
    const ordered = grouped.flatMap((g) => g.items);
    return ordered.length > 0 ? ordered : deduplicated;
  }, [activeRow, data?.selectedKelasNama, activeProgram, paketCTrack]);

  const printDensity = useMemo(
    () => getSklPrintDensity(visibleSubjects.length, includeScoreTable),
    [visibleSubjects.length, includeScoreTable],
  );

  const avgFinalScore = useMemo(() => {
    const scored = visibleSubjects
      .map((s) => s.nilaiTranskrip ?? s.rataRaport)
      .filter((v): v is number => v !== null);
    if (!scored.length) return null;
    return Math.round((scored.reduce((acc, v) => acc + v, 0) / scored.length) * 100) / 100;
  }, [visibleSubjects]);

  async function logSklToMailAgenda() {
    if (loggingAgenda || !activeRow || !nomorSurat.trim()) return;
    setLoggingAgenda(true);
    setError("");
    setNotice("");
    try {
      const headers = buildSandboxHeaders(sandboxRole === "GURU" ? "GURU" : undefined, {
        "Content-Type": "application/json",
      });
      const res = await fetchWithTimeout("/api/sekolah/agenda-surat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          jenis: "KELUAR",
          nomorUrut: agendaMeta?.nextNomorUrut,
          nomorSurat: nomorSurat.trim(),
          tanggalSurat: tanggalTerbit || new Date().toISOString().slice(0, 10),
          pengirimTujuan: activeRow.siswa.nama,
          perihal: `Surat Keterangan Kelulusan (SKL) - ${activeRow.siswa.nama} (NISN ${activeRow.siswa.nisn})`,
          keterangan: "Tercatat otomatis dari cetak SKL",
        }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error || "Gagal mencatat nomor SKL ke Agenda Surat Keluar.");
      setNotice(body?.message || "Nomor SKL tercatat di Agenda Surat Keluar.");
      const nextRes = await fetchWithTimeout("/api/sekolah/agenda-surat/next-keluar", {
        ...(headers ? { headers } : {}),
      });
      const nextBody = (await nextRes.json().catch(() => null)) as typeof agendaMeta;
      if (nextRes.ok && nextBody?.suggestedNomorSurat) {
        setAgendaMeta(nextBody);
        setNomorSurat(nextBody.suggestedNomorSurat);
      }
    } catch (failure) {
      setError(describeFetchError(failure, "Nomor SKL belum dapat dicatat ke Agenda Surat Keluar."));
    } finally {
      setLoggingAgenda(false);
    }
  }

  function escapeHtml(text: string): string {
    return text.replace(
      /[&<>"']/g,
      (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] ?? ch),
    );
  }

  function handlePrintSkl() {
    if (!data || !activeRow) return;
    const kopProfile = buildKopSuratProfile(data.kopSurat, data.sekolah);
    const schoolName = kopProfile.nama || "PKBM";
    const schoolNpsn = kopProfile.npsn || "-";
    const city = (kopProfile.kabupatenKota || data.sekolah.kabupatenKota || "").trim();
    const headName = kopProfile.namaKetuaPkbm || data.sekolah.kepalaSekolah || "Kepala PKBM";
    const ttlText =
      [activeRow.siswa.tempatLahir?.trim(), activeRow.siswa.tanggalLahir ? formatTanggalIndo(activeRow.siswa.tanggalLahir) : ""]
        .filter(Boolean)
        .join(", ") || "-";
    const programLabel = programFullName(activeProgram, paketCTrack);
    const decisionText = statusKeputusan === "LULUS" ? "L U L U S" : "TIDAK LULUS";
    const cityDateLine = city ? `${city}, ${formatTanggalIndo(tanggalTerbit)}` : formatTanggalIndo(tanggalTerbit);

    const scoreRowsHtml = visibleSubjects
      .map((sub, idx) => {
        const finalScore = sub.nilaiTranskrip ?? sub.rataRaport;
        return `<tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td>${escapeHtml(sub.mapelNama)}</td>
          <td style="text-align:center;font-weight:700;">${finalScore !== null ? finalScore.toFixed(2) : "-"}</td>
        </tr>`;
      })
      .join("");

    const scoreTableHtml = includeScoreTable
      ? `<table class="scores">
          <thead>
            <tr>
              <th style="width:34px;text-align:center;">No</th>
              <th style="text-align:left;">Mata Pelajaran</th>
              <th style="width:96px;text-align:center;">Nilai Akhir</th>
            </tr>
          </thead>
          <tbody>
            ${scoreRowsHtml}
            <tr class="avg-row">
              <td colspan="2" style="text-align:right;font-weight:800;">Rata-rata Nilai</td>
              <td style="text-align:center;font-weight:800;">${avgFinalScore !== null ? avgFinalScore.toFixed(2) : "-"}</td>
            </tr>
          </tbody>
        </table>`
      : "";

    const dinasSignHtml = includeDinasSign
      ? `<div class="sign-box">
          <div class="sign-head">
            <p>Mengetahui,</p>
            <p style="font-weight:700;">${escapeHtml(pejabatDinasJabatan.trim() || "Pejabat Berwenang Dinas Pendidikan")},</p>
          </div>
          <div class="sign-space"></div>
          <div class="sign-foot">
            <p class="sign-name">${escapeHtml(pejabatDinasNama.trim() || "........................................")}</p>
            <p class="sign-nip">NIP. ${escapeHtml(pejabatDinasNip.trim() || "....................................")}</p>
          </div>
        </div>`
      : `<div></div>`;

    const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>SKL — ${escapeHtml(activeRow.siswa.nama)}</title>
  <style>
    @page { size: 215mm 330mm; margin: ${printDensity.pageMargin}; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Times New Roman", Times, Georgia, serif; color: #0f172a; background: #fff; font-size: ${printDensity.bodyFontPt}; line-height: ${printDensity.bodyLineHeight}; }
    .sheet { max-width: 187mm; margin: 0 auto; }
    .sheet > div:first-child { margin-bottom: ${printDensity.kopMarginBottom} !important; padding-bottom: 8px !important; }
    .doc-title { text-align: center; margin: ${printDensity.titleMargin}; }
    .doc-title h1 { margin: 0; font-size: ${printDensity.titleFontPt}; font-weight: 700; text-decoration: underline; letter-spacing: 0.04em; text-transform: uppercase; line-height: 1.2; }
    .doc-title p { margin: 2px 0 0; font-size: 10pt; line-height: 1.25; }
    p.lead { margin: 0 0 ${printDensity.leadMarginBottom}; text-align: justify; line-height: ${printDensity.bodyLineHeight}; }
    table.identity { width: 100%; border-collapse: collapse; margin: ${printDensity.idMargin}; font-size: ${printDensity.idFontPt}; line-height: ${printDensity.idLineHeight}; }
    table.identity td { padding: ${printDensity.idCellPad}; vertical-align: top; }
    .id-label { width: 175px; }
    .id-sep { width: 14px; text-align: center; }
    .id-val { font-weight: 700; }
    .decision-box { margin: ${printDensity.decisionMargin}; border: 2px solid #0f172a; padding: ${printDensity.decisionPad}; text-align: center; width: fit-content; min-width: 200px; font-size: ${printDensity.decisionFontPt}; font-weight: 900; letter-spacing: 0.14em; line-height: 1.2; }
    table.scores { width: 82%; max-width: 146mm; border-collapse: collapse; margin: ${printDensity.tableMargin}; margin-left: auto; margin-right: auto; font-size: ${printDensity.tableFontPt}; line-height: ${printDensity.tableLineHeight}; font-family: "Segoe UI", Arial, sans-serif; }
    table.scores th, table.scores td { border: 1px solid #334155; padding: ${printDensity.tableCellPad}; line-height: ${printDensity.tableLineHeight}; }
    table.scores thead th { background: #f1f5f9; font-weight: 700; }
    table.scores tr.avg-row td { background: #f8fafc; }
    .footer-sign { margin-top: ${printDensity.signMarginTop}; display: grid; grid-template-columns: 7.4cm 7.4cm; justify-content: space-between; align-items: stretch; gap: 20px; padding: 0 6px; page-break-inside: avoid; }
    .sign-box { display: flex; flex-direction: column; text-align: left; font-size: ${printDensity.signFontPt}; line-height: ${printDensity.signLineHeight}; }
    .sign-box p { margin: 0; }
    .sign-space { flex: 1 0 auto; min-height: ${printDensity.signSpaceCm}; }
    .sign-foot { margin-top: auto; }
    .sign-name { font-weight: 700; text-decoration: underline; }
    .sign-nip { font-size: 9.8pt; margin-top: 2px; min-height: 1.3em; }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    ${renderKopSuratHtml(kopProfile)}
    <div class="doc-title">
      <h1>SURAT KETERANGAN KELULUSAN</h1>
      <p>Nomor: ${escapeHtml(nomorSurat.trim() || ".... / SKL / .... / ....")}</p>
    </div>

    <p class="lead">
      Yang bertanda tangan di bawah ini, Kepala <strong>${escapeHtml(schoolName)}</strong> (NPSN: ${escapeHtml(schoolNpsn)}), menerangkan dengan sesungguhnya bahwa:
    </p>

    <table class="identity">
      <tbody>
        <tr><td class="id-label">Nama Lengkap</td><td class="id-sep">:</td><td class="id-val" style="text-transform:uppercase;">${escapeHtml(activeRow.siswa.nama)}</td></tr>
        <tr><td class="id-label">Tempat, Tanggal Lahir</td><td class="id-sep">:</td><td class="id-val">${escapeHtml(ttlText)}</td></tr>
        <tr><td class="id-label">NIK</td><td class="id-sep">:</td><td class="id-val">${escapeHtml(activeRow.siswa.nik?.trim() || "-")}</td></tr>
        <tr><td class="id-label">NISN</td><td class="id-sep">:</td><td class="id-val">${escapeHtml(activeRow.siswa.nisn || "-")}</td></tr>
        <tr><td class="id-label">Program / Kelas</td><td class="id-sep">:</td><td class="id-val">${escapeHtml(programLabel)} · ${escapeHtml(data.selectedKelasNama)}</td></tr>
        <tr><td class="id-label">Tahun Pelajaran</td><td class="id-sep">:</td><td class="id-val">${escapeHtml(tahunAjaranLabel)}</td></tr>
      </tbody>
    </table>

    <p class="lead">
      Berdasarkan hasil Rapat Dewan Tutor ${escapeHtml(schoolName)} tanggal ${escapeHtml(formatTanggalIndo(tanggalRapat))} tentang Penetapan Kelulusan Peserta Didik Pendidikan Kesetaraan Tahun Pelajaran ${escapeHtml(tahunAjaranLabel)}, maka peserta didik tersebut dinyatakan:
    </p>

    <div class="decision-box">${decisionText}</div>

    ${scoreTableHtml}

    <p class="lead">
      Demikian Surat Keterangan Kelulusan ini diterbitkan sebagai keterangan resmi sementara sebelum terbitnya dokumen kelulusan resmi/Ijazah sesuai ketentuan peraturan perundang-undangan yang berlaku, serta untuk dapat dipergunakan sebagaimana mestinya.
    </p>

    <div class="footer-sign">
      ${dinasSignHtml}
      <div class="sign-box">
        <div class="sign-head">
          <p>${escapeHtml(cityDateLine)}</p>
          <p style="font-weight:700;">Kepala ${escapeHtml(schoolName)},</p>
        </div>
        <div class="sign-space"></div>
        <div class="sign-foot">
          <p class="sign-name">${escapeHtml(headName)}</p>
          <p class="sign-nip" aria-hidden="true">&nbsp;</p>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

    // Cetak langsung melalui iframe tersembunyi tanpa membuka jendela/tab browser baru
    const existingFrame = document.getElementById("siput-skl-print-frame");
    if (existingFrame) existingFrame.remove();

    const iframe = document.createElement("iframe");
    iframe.id = "siput-skl-print-frame";
    iframe.title = `Cetak SKL ${activeRow.siswa.nama}`;
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.visibility = "hidden";
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    const frameWin = iframe.contentWindow;
    if (!frameDoc || !frameWin) {
      iframe.remove();
      setError("Browser tidak mendukung cetak langsung pada halaman ini.");
      return;
    }

    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    const cleanup = () => {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.remove();
      }, 500);
    };
    frameWin.addEventListener("afterprint", cleanup, { once: true });

    const triggerPrint = () => {
      frameWin.focus();
      frameWin.print();
    };

    const images = Array.from(frameDoc.images);
    if (images.length === 0) {
      window.setTimeout(triggerPrint, 120);
    } else {
      let pending = images.length;
      let fired = false;
      const done = () => {
        pending -= 1;
        if (pending <= 0 && !fired) {
          fired = true;
          window.setTimeout(triggerPrint, 120);
        }
      };
      for (const img of images) {
        if (img.complete) {
          done();
        } else {
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
        }
      }
      // Fallback bila gambar lambat agar dialog print tetap muncul
      window.setTimeout(() => {
        if (!fired) {
          fired = true;
          triggerPrint();
        }
      }, 1200);
    }
  }

  if (loading && !data) {
    return <CardGridSkeleton count={3} columns={3} />;
  }

  if (!data) {
    return (
      <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
        {error || "Data SKL belum tersedia."}
      </p>
    );
  }

  const kopProfile = buildKopSuratProfile(data.kopSurat, data.sekolah);
  const schoolName = kopProfile.nama || "PKBM";
  const schoolNpsn = kopProfile.npsn || "-";
  const city = (kopProfile.kabupatenKota || data.sekolah.kabupatenKota || "").trim();
  const headName = kopProfile.namaKetuaPkbm || data.sekolah.kepalaSekolah || "Kepala PKBM";
  const ttlText = activeRow
    ? [activeRow.siswa.tempatLahir?.trim(), activeRow.siswa.tanggalLahir ? formatTanggalIndo(activeRow.siswa.tanggalLahir) : ""]
        .filter(Boolean)
        .join(", ") || "-"
    : "-";

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 size={14} />
          {notice}
        </p>
      )}

      {/* Panel Pengaturan & Kontrol Cetak SKL */}
      <div className={`space-y-4 rounded-2xl p-4 sm:p-5 ${panelClass(isDark)}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold">Pengaturan Surat Keterangan Kelulusan (SKL)</h3>
            <p className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
              Pilih warga belajar, lengkapi nomor surat &amp; tanggal terbit, lalu cetak langsung dalam format F4 (215×330 mm).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loggingAgenda || !activeRow || !nomorSurat.trim()}
              onClick={() => void logSklToMailAgenda()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                isDark
                  ? "border-slate-700 bg-slate-800 text-slate-200 hover:border-amber-400"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <ClipboardCheck size={14} />
              {loggingAgenda ? "Mencatat..." : "Catat ke Agenda Surat"}
            </button>
            <button
              type="button"
              disabled={!activeRow}
              onClick={handlePrintSkl}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#00897B] px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#00796B] disabled:opacity-50"
            >
              <Printer size={14} />
              Cetak / Simpan PDF SKL (F4)
            </button>
            <button
              type="button"
              disabled={!activeRow || !hasNextStudent}
              onClick={() => {
                handlePrintSkl();
                goToStudentOffset(1);
              }}
              title="Cetak SKL warga belajar saat ini lalu otomatis pindah ke warga belajar berikutnya"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-sky-600 disabled:opacity-45"
            >
              <Printer size={14} />
              <span>Cetak &amp; Lanjut Berikutnya</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Navigasi Warga Belajar Berurutan (1 Klik tanpa buka dropdown) */}
        {totalStudents > 0 && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
              isDark ? "border-slate-700/70 bg-slate-950/55" : "border-sky-200/80 bg-sky-50/70"
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!hasPrevStudent}
                onClick={() => goToStudentOffset(-1)}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  isDark
                    ? "border-slate-700 bg-slate-800 text-slate-200 hover:border-amber-400"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                <ChevronLeft size={14} />
                Sebelumnya
              </button>
              <span
                className={`inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-extrabold tabular-nums ${
                  isDark ? "bg-amber-400/20 text-amber-300" : "bg-sky-700 text-white"
                }`}
              >
                {activeIndex + 1} dari {totalStudents}
              </span>
              <button
                type="button"
                disabled={!hasNextStudent}
                onClick={() => goToStudentOffset(1)}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  isDark
                    ? "border-slate-700 bg-slate-800 text-slate-200 hover:border-amber-400"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                Berikutnya
                <ChevronRight size={14} />
              </button>
              {activeRow && (
                <span className={`ml-1 text-xs font-bold ${isDark ? "text-slate-200" : "text-slate-700"}`}>
                  {activeRow.siswa.nama}
                </span>
              )}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold select-none">
              <input
                type="checkbox"
                checked={autoStepNomor}
                onChange={(e) => setAutoStepNomor(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
              />
              <span>Auto-increment Nomor Surat saat pindah siswa</span>
            </label>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-bold">
            Kelas / Rombel
            <select
              value={kelasId || data.selectedKelasId}
              onChange={(e) => onChangeKelasId(e.target.value)}
              className={inputClass(isDark)}
            >
              {data.kelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-bold">
            Pilih Warga Belajar
            <select
              value={activeRow?.siswa.id ?? ""}
              onChange={(e) => onChangeSiswaId(e.target.value)}
              className={inputClass(isDark)}
            >
              {data.rows.map((r) => (
                <option key={r.siswa.id} value={r.siswa.id}>
                  {r.siswa.nama} ({r.siswa.nisn || "-"})
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-bold">
            Nomor Surat SKL
            <input
              type="text"
              value={nomorSurat}
              onChange={(e) => setNomorSurat(e.target.value)}
              placeholder="Contoh: 001/SKL/PKBM/V/2026"
              className={inputClass(isDark)}
            />
          </label>
          <label className="block text-xs font-bold">
            Tahun Pelajaran
            <input
              type="text"
              value={tahunAjaranLabel}
              onChange={(e) => setTahunAjaranLabel(e.target.value)}
              placeholder="Contoh: 2025/2026"
              className={inputClass(isDark)}
            />
          </label>
          <label className="block text-xs font-bold">
            Tanggal Rapat Kelulusan
            <input
              type="date"
              value={tanggalRapat}
              onChange={(e) => setTanggalRapat(e.target.value)}
              className={inputClass(isDark)}
            />
          </label>
          <label className="block text-xs font-bold">
            Tanggal Terbit SKL
            <input
              type="date"
              value={tanggalTerbit}
              onChange={(e) => setTanggalTerbit(e.target.value)}
              className={inputClass(isDark)}
            />
          </label>
          <label className="block text-xs font-bold">
            Keputusan Kelulusan
            <select
              value={statusKeputusan}
              onChange={(e) => setStatusKeputusan(e.target.value as "LULUS" | "TIDAK_LULUS")}
              className={inputClass(isDark)}
            >
              <option value="LULUS">LULUS</option>
              <option value="TIDAK_LULUS">TIDAK LULUS</option>
            </select>
          </label>
          {activeProgram === "PAKET_C" && (
            <div className="block text-xs font-bold">
              <span>Jurusan Paket C</span>
              <div className="mt-1 flex gap-1.5">
                {(["IPA", "IPS"] as const).map((tr) => (
                  <button
                    key={tr}
                    type="button"
                    onClick={() => onChangePaketCTrack(tr)}
                    className={`flex-1 rounded-xl border py-2 text-xs font-extrabold transition ${
                      paketCTrack === tr
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : isDark
                          ? "border-slate-700 bg-slate-900 text-slate-300"
                          : "border-slate-300 bg-white text-slate-700"
                    }`}
                  >
                    {tr}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-semibold">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={includeScoreTable}
              onChange={(e) => setIncludeScoreTable(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-600"
            />
            <span>Sertakan Tabel Ringkasan Nilai Akhir</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={includeDinasSign}
              onChange={(e) => setIncludeDinasSign(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-600"
            />
            <span>Sertakan TTD Pejabat Berwenang Dinas Pendidikan</span>
          </label>
        </div>

        {includeDinasSign && (
          <div className={`grid gap-3 rounded-xl border p-3.5 sm:grid-cols-3 ${isDark ? "border-slate-700/70 bg-slate-950/50" : "border-slate-200 bg-slate-50/80"}`}>
            <label className="block text-xs font-bold">
              Jabatan Pejabat Dinas Pendidikan
              <input
                type="text"
                value={pejabatDinasJabatan}
                onChange={(e) => setPejabatDinasJabatan(e.target.value)}
                placeholder="Contoh: Kepala Bidang Pembinaan PAUD & Dikmas"
                className={inputClass(isDark)}
              />
            </label>
            <label className="block text-xs font-bold">
              Nama Pejabat Dinas Pendidikan
              <input
                type="text"
                value={pejabatDinasNama}
                onChange={(e) => setPejabatDinasNama(e.target.value)}
                placeholder="Nama lengkap beserta gelar"
                className={inputClass(isDark)}
              />
            </label>
            <label className="block text-xs font-bold">
              NIP Pejabat Dinas Pendidikan
              <input
                type="text"
                value={pejabatDinasNip}
                onChange={(e) => setPejabatDinasNip(e.target.value)}
                placeholder="Contoh: 19750412 200003 1 004"
                className={inputClass(isDark)}
              />
            </label>
          </div>
        )}
      </div>

      {/* Pratinjau Lembar SKL F4 */}
      {!activeRow ? (
        <EmptyState
          title="Belum ada warga belajar pada kelas ini"
          description="Pilih kelas/rombel lain yang sudah memiliki warga belajar aktif."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-slate-100/80 p-3 sm:p-5">
          <article
            className="mx-auto w-full max-w-[187mm] rounded-xl border border-slate-300 bg-white px-7 py-6 text-slate-900 shadow-sm"
            style={{ fontFamily: '"Times New Roman", Times, Georgia, serif' }}
          >
            <KopSurat profile={kopProfile} />

            <div className="mt-4 text-center">
              <h2 className="text-base font-bold uppercase tracking-wider underline text-slate-950">
                SURAT KETERANGAN KELULUSAN
              </h2>
              <p className="mt-1 text-xs text-slate-800">
                Nomor: {nomorSurat.trim() || ".... / SKL / .... / ...."}
              </p>
            </div>

            <p className="mt-4 text-justify text-[13px] leading-relaxed text-slate-900">
              Yang bertanda tangan di bawah ini, Kepala <strong>{schoolName}</strong> (NPSN: {schoolNpsn}), menerangkan dengan sesungguhnya bahwa:
            </p>

            <table className="mt-2.5 ml-3 w-full border-collapse text-[13px] leading-snug text-slate-900">
              <tbody>
                <tr>
                  <td className="w-48 py-1 align-top">Nama Lengkap</td>
                  <td className="w-4 py-1 text-center align-top">:</td>
                  <td className="py-1 align-top font-bold uppercase">{activeRow.siswa.nama}</td>
                </tr>
                <tr>
                  <td className="py-1 align-top">Tempat, Tanggal Lahir</td>
                  <td className="py-1 text-center align-top">:</td>
                  <td className="py-1 align-top font-bold">{ttlText}</td>
                </tr>
                <tr>
                  <td className="py-1 align-top">NIK</td>
                  <td className="py-1 text-center align-top">:</td>
                  <td className="py-1 align-top font-bold">{activeRow.siswa.nik?.trim() || "-"}</td>
                </tr>
                <tr>
                  <td className="py-1 align-top">NISN</td>
                  <td className="py-1 text-center align-top">:</td>
                  <td className="py-1 align-top font-bold">{activeRow.siswa.nisn || "-"}</td>
                </tr>
                <tr>
                  <td className="py-1 align-top">Program / Kelas</td>
                  <td className="py-1 text-center align-top">:</td>
                  <td className="py-1 align-top font-bold">
                    {programFullName(activeProgram, paketCTrack)} · {data.selectedKelasNama}
                  </td>
                </tr>
                <tr>
                  <td className="py-1 align-top">Tahun Pelajaran</td>
                  <td className="py-1 text-center align-top">:</td>
                  <td className="py-1 align-top font-bold">{tahunAjaranLabel}</td>
                </tr>
              </tbody>
            </table>

            <p className="mt-3 text-justify text-[13px] leading-relaxed text-slate-900">
              Berdasarkan hasil Rapat Dewan Tutor {schoolName} tanggal {formatTanggalIndo(tanggalRapat)} tentang Penetapan Kelulusan Peserta Didik Pendidikan Kesetaraan Tahun Pelajaran {tahunAjaranLabel}, maka peserta didik tersebut dinyatakan:
            </p>

            <div className="my-4 flex justify-center">
              <div className="min-w-[220px] border-2 border-slate-900 px-6 py-2 text-center text-base font-black tracking-[0.2em] text-slate-950">
                {statusKeputusan === "LULUS" ? "L U L U S" : "TIDAK LULUS"}
              </div>
            </div>

            {includeScoreTable && (
              <table
                className={`mx-auto my-2.5 w-[82%] max-w-[146mm] border-collapse text-slate-900 ${printDensity.previewTableTextCls}`}
                style={{ fontFamily: '"Segoe UI", Arial, sans-serif' }}
              >
                <thead>
                  <tr className="bg-slate-100">
                    <th className={`w-9 border border-slate-500 text-center ${printDensity.previewCellPadCls}`}>No</th>
                    <th className={`border border-slate-500 text-left ${printDensity.previewCellPadCls}`}>Mata Pelajaran</th>
                    <th className={`w-24 border border-slate-500 text-center ${printDensity.previewCellPadCls}`}>Nilai Akhir</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSubjects.map((sub, idx) => {
                    const finalScore = sub.nilaiTranskrip ?? sub.rataRaport;
                    return (
                      <tr key={sub.mapelId}>
                        <td className={`border border-slate-400 text-center ${printDensity.previewCellPadCls}`}>{idx + 1}</td>
                        <td className={`border border-slate-400 ${printDensity.previewCellPadCls}`}>{sub.mapelNama}</td>
                        <td className={`border border-slate-400 text-center font-bold tabular-nums ${printDensity.previewCellPadCls}`}>
                          {finalScore !== null ? finalScore.toFixed(2) : "-"}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-50 font-extrabold">
                    <td colSpan={2} className={`border border-slate-500 text-right ${printDensity.previewCellPadCls}`}>
                      Rata-rata Nilai
                    </td>
                    <td className={`border border-slate-500 text-center tabular-nums ${printDensity.previewCellPadCls}`}>
                      {avgFinalScore !== null ? avgFinalScore.toFixed(2) : "-"}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}

            <p className="mt-2.5 text-justify text-[12.5px] leading-snug text-slate-900">
              Demikian Surat Keterangan Kelulusan ini diterbitkan sebagai keterangan resmi sementara sebelum terbitnya dokumen kelulusan resmi/Ijazah sesuai ketentuan peraturan perundang-undangan yang berlaku, serta untuk dapat dipergunakan sebagaimana mestinya.
            </p>

            <div className="mt-6 grid grid-cols-1 justify-between gap-6 px-2 sm:grid-cols-[7.4cm_7.4cm]">
              {includeDinasSign ? (
                <div className="flex flex-col text-left text-[13px] leading-snug text-slate-900">
                  <div>
                    <p>Mengetahui,</p>
                    <p className="font-bold">
                      {pejabatDinasJabatan.trim() || "Pejabat Berwenang Dinas Pendidikan"},
                    </p>
                  </div>
                  <div className="min-h-[1.6cm] flex-1" />
                  <div className="mt-auto">
                    <p className="font-bold underline">
                      {pejabatDinasNama.trim() || "........................................"}
                    </p>
                    <p className="mt-0.5 text-[11.5px] leading-snug text-slate-800">
                      NIP. {pejabatDinasNip.trim() || "...................................."}
                    </p>
                  </div>
                </div>
              ) : (
                <div />
              )}

              <div className="flex flex-col text-left text-[13px] leading-snug text-slate-900">
                <div>
                  <p>{city ? `${city}, ${formatTanggalIndo(tanggalTerbit)}` : formatTanggalIndo(tanggalTerbit)}</p>
                  <p className="font-bold">Kepala {schoolName},</p>
                </div>
                <div className="min-h-[1.6cm] flex-1" />
                <div className="mt-auto">
                  <p className="font-bold underline">{headName}</p>
                  <p className="mt-0.5 text-[11.5px] leading-snug select-none" aria-hidden="true">
                    &nbsp;
                  </p>
                </div>
              </div>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}

export function SchoolSklView({ sandboxRole }: { sandboxRole?: "GURU" | "SISWA" } = {}) {
  const isDark = useTenantTheme() === "dark";
  const [activeTab, setActiveTab] = useState<"leger-6sem" | "skl" | "transkrip">("leger-6sem");
  const [kelasId, setKelasId] = useState("");
  const [selectedSiswaId, setSelectedSiswaId] = useState("");
  const [paketCTrack, setPaketCTrack] = useState<PaketCTrack>(() => detectDefaultPaketCTrack(""));

  const handleTrackChange = useCallback((next: PaketCTrack) => {
    setPaketCTrack(next);
    savePaketCTrackPreference(next);
  }, []);

  return (
    <section className="space-y-5">
      <div className="no-print print:hidden">
        <DashboardHero
          eyebrow="Kelulusan Pendidikan Kesetaraan · Paket Pro"
          title="SKL, Leger 1–6 & Transkrip Nilai"
          description="Kelola rekap nilai 6 semester (Leger 1–6), cetak Surat Keterangan Kelulusan (SKL), dan terbitkan Transkrip Nilai Ijazah secara terpadu."
        />
      </div>

      <div className={`no-print print:hidden flex flex-wrap gap-2 rounded-2xl p-1.5 ${panelClass(isDark)}`}>
        {(
          [
            { id: "leger-6sem" as const, label: "Leger 1-6", icon: FileText },
            { id: "skl" as const, label: "SKL", icon: Award },
            { id: "transkrip" as const, label: "Transkrip", icon: ClipboardCheck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                active
                  ? isDark
                    ? "bg-amber-400 text-slate-950"
                    : "bg-sky-700 text-white shadow-xs"
                  : isDark
                    ? "text-slate-300 hover:bg-slate-800"
                    : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "leger-6sem" && (
        <RaportSixSemesterLegerPanel
          initialKelasId={kelasId || undefined}
          initialSiswaId={selectedSiswaId || undefined}
          sandboxRole={sandboxRole}
          paketCTrack={paketCTrack}
          onChangePaketCTrack={handleTrackChange}
          onOpenTranscript={() => setActiveTab("transkrip")}
        />
      )}

      {activeTab === "skl" && (
        <SklCertificatePanel
          kelasId={kelasId}
          onChangeKelasId={setKelasId}
          selectedSiswaId={selectedSiswaId}
          onChangeSiswaId={setSelectedSiswaId}
          paketCTrack={paketCTrack}
          onChangePaketCTrack={handleTrackChange}
          sandboxRole={sandboxRole}
        />
      )}

      {activeTab === "transkrip" && (
        <RaportTranscriptPanel
          initialKelasId={kelasId || undefined}
          sandboxRole={sandboxRole}
          paketCTrack={paketCTrack}
          onChangePaketCTrack={handleTrackChange}
        />
      )}
    </section>
  );
}
