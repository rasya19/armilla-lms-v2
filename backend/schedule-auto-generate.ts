import {
  getCanonicalSubjectName,
  getDefaultSubjectsForJenjang,
  normalizeSubjectKey,
  type SubjectJenjangFilter,
} from "./default-subjects.js";
import {
  filterActiveMapelsByCurriculum,
  type SchoolCurriculumConfig,
} from "./curriculum-config.js";

export type AutoGenerateScheduleInput = {
  tahunAjaranId: string;
  kelasIds: string[];
  hariList: number[];
  jamMulaiAwal: string;
  durasiMenit: number;
  jedaMenit: number;
  maksSesiPerHari: number;
  replaceExisting: boolean;
};

export type AutoGenClass = { id: string; nama: string };
export type AutoGenSubject = { id: string; nama: string };
export type AutoGenTeacher = { id: string; nama: string; mapelUtama?: string | null };
export type AutoGenExistingSchedule = {
  tahunAjaranId: string;
  kelasId: string;
  mapelId: string;
  guruId: string;
  hari: number;
  jamMulai: string;
  jamSelesai: string;
};

export type PlannedScheduleItem = {
  tahunAjaranId: string;
  kelasId: string;
  mapelId: string;
  guruId: string;
  hari: number;
  jamMulai: string;
  jamSelesai: string;
};

function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatMinutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function parseAutoGenerateScheduleInput(raw: unknown): AutoGenerateScheduleInput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const tahunAjaranId = typeof obj.tahunAjaranId === "string" ? obj.tahunAjaranId.trim() : "";
  if (!tahunAjaranId || tahunAjaranId.length > 100) return null;

  const rawHari = Array.isArray(obj.hariList) ? obj.hariList : [];
  const hariSet = new Set<number>();
  for (const h of rawHari) {
    const n = Number(h);
    if (Number.isInteger(n) && n >= 1 && n <= 7) hariSet.add(n);
  }
  const hariList = Array.from(hariSet).sort((a, b) => a - b);
  if (hariList.length === 0) return null;

  const rawKelasIds = Array.isArray(obj.kelasIds) ? obj.kelasIds : [];
  const kelasIds = Array.from(
    new Set(
      rawKelasIds
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0 && x.trim().length <= 100)
        .map((x) => x.trim()),
    ),
  );

  const jamMulaiAwal =
    typeof obj.jamMulaiAwal === "string" && parseTimeToMinutes(obj.jamMulaiAwal) !== null
      ? obj.jamMulaiAwal.trim()
      : "08:00";

  const rawDurasi = Number(obj.durasiMenit);
  const durasiMenit = Number.isFinite(rawDurasi) ? Math.min(180, Math.max(30, Math.round(rawDurasi))) : 60;

  const rawJeda = Number(obj.jedaMenit);
  const jedaMenit = Number.isFinite(rawJeda) ? Math.min(60, Math.max(0, Math.round(rawJeda))) : 15;

  const rawMaks = Number(obj.maksSesiPerHari);
  const maksSesiPerHari = Number.isFinite(rawMaks) ? Math.min(10, Math.max(1, Math.round(rawMaks))) : 4;

  const replaceExisting = obj.replaceExisting === true;

  return {
    tahunAjaranId,
    kelasIds,
    hariList,
    jamMulaiAwal,
    durasiMenit,
    jedaMenit,
    maksSesiPerHari,
    replaceExisting,
  };
}

function detectClassJenjangFilter(kelasNama: string): SubjectJenjangFilter {
  const lower = kelasNama.toLowerCase();
  if (/\bpaket\s*a\b/.test(lower) || /\bkelas\s*[1-6]\b/.test(lower)) return "PAKET_A";
  if (/\bpaket\s*b\b/.test(lower) || /\bkelas\s*[7-9]\b/.test(lower)) return "PAKET_B";
  if (/\bpaket\s*c\b/.test(lower) || /\bkelas\s*1[0-2]\b/.test(lower)) {
    if (/\bipa\b/.test(lower)) return "PAKET_C_IPA";
    if (/\bips\b/.test(lower)) return "PAKET_C_IPS";
    return "PAKET_C";
  }
  return "ALL";
}

function filterSubjectsForClass(kelasNama: string, mapelList: AutoGenSubject[]): AutoGenSubject[] {
  const filter = detectClassJenjangFilter(kelasNama);
  if (filter === "ALL") return mapelList;
  const presets = getDefaultSubjectsForJenjang(filter);
  const allowedKeys = new Set(presets.map((p) => normalizeSubjectKey(p.nama)));
  const matched = mapelList.filter((m) => {
    const key = normalizeSubjectKey(getCanonicalSubjectName(m.nama));
    return allowedKeys.has(key);
  });
  return matched.length > 0 ? matched : mapelList;
}

function teacherMatchesSubject(teacher: AutoGenTeacher, subjectNama: string): boolean {
  const raw = (teacher.mapelUtama ?? "").trim();
  if (!raw) return false;
  const subjKey = normalizeSubjectKey(getCanonicalSubjectName(subjectNama));
  if (!subjKey) return false;
  const parts = raw
    .split(/[,;/|]+/)
    .map((p) => normalizeSubjectKey(getCanonicalSubjectName(p)))
    .filter(Boolean);
  return parts.some((p) => p === subjKey || p.includes(subjKey) || subjKey.includes(p));
}

function timesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function planAutoGeneratedSchedules(params: {
  kelasList: AutoGenClass[];
  mapelList: AutoGenSubject[];
  guruList: AutoGenTeacher[];
  existingSchedules: AutoGenExistingSchedule[];
  input: AutoGenerateScheduleInput;
  curriculumConfig?: SchoolCurriculumConfig | null;
  maxNewItems?: number;
}): {
  planned: PlannedScheduleItem[];
  skippedAlreadyScheduled: number;
  skippedNoSlot: number;
} {
  const { kelasList, mapelList, guruList, existingSchedules, input, curriculumConfig, maxNewItems = 2000 } = params;
  if (kelasList.length === 0 || mapelList.length === 0 || guruList.length === 0) {
    return { planned: [], skippedAlreadyScheduled: 0, skippedNoSlot: 0 };
  }

  const startMin = parseTimeToMinutes(input.jamMulaiAwal) ?? 480;
  const slots: Array<{ jamMulai: string; jamSelesai: string; startMin: number; endMin: number }> = [];
  for (let i = 0; i < input.maksSesiPerHari; i += 1) {
    const s = startMin + i * (input.durasiMenit + input.jedaMenit);
    const e = s + input.durasiMenit;
    if (e > 23 * 60 + 59) break;
    slots.push({
      jamMulai: formatMinutesToTime(s),
      jamSelesai: formatMinutesToTime(e),
      startMin: s,
      endMin: e,
    });
  }
  if (slots.length === 0) {
    return { planned: [], skippedAlreadyScheduled: 0, skippedNoSlot: 0 };
  }

  const targetKelasSet = new Set(input.kelasIds);
  const targetClasses =
    input.kelasIds.length > 0 ? kelasList.filter((k) => targetKelasSet.has(k.id)) : kelasList;

  // Track busy intervals for classes & teachers in this tahunAjaranId
  const classBusy = new Map<string, Array<{ hari: number; start: number; end: number }>>();
  const teacherBusy = new Map<string, Array<{ hari: number; start: number; end: number }>>();
  const scheduledClassSubjects = new Set<string>();
  const teacherLoad = new Map<string, number>();

  for (const g of guruList) teacherLoad.set(g.id, 0);

  for (const ex of existingSchedules) {
    if (ex.tahunAjaranId !== input.tahunAjaranId) continue;
    if (input.replaceExisting && targetClasses.some((k) => k.id === ex.kelasId)) continue;
    const s = parseTimeToMinutes(ex.jamMulai);
    const e = parseTimeToMinutes(ex.jamSelesai);
    if (s !== null && e !== null) {
      const cArr = classBusy.get(ex.kelasId) ?? [];
      cArr.push({ hari: ex.hari, start: s, end: e });
      classBusy.set(ex.kelasId, cArr);

      const tArr = teacherBusy.get(ex.guruId) ?? [];
      tArr.push({ hari: ex.hari, start: s, end: e });
      teacherBusy.set(ex.guruId, tArr);
    }
    scheduledClassSubjects.add(`${ex.kelasId}::${ex.mapelId}`);
    teacherLoad.set(ex.guruId, (teacherLoad.get(ex.guruId) ?? 0) + 1);
  }

  const isBusy = (
    map: Map<string, Array<{ hari: number; start: number; end: number }>>,
    id: string,
    hari: number,
    start: number,
    end: number,
  ): boolean => {
    const arr = map.get(id);
    if (!arr) return false;
    return arr.some((item) => item.hari === hari && timesOverlap(item.start, item.end, start, end));
  };

  const planned: PlannedScheduleItem[] = [];
  let skippedAlreadyScheduled = 0;
  let skippedNoSlot = 0;

  for (let classIdx = 0; classIdx < targetClasses.length; classIdx += 1) {
    const klass = targetClasses[classIdx];
    const subjectsForClass = curriculumConfig?.configured
      ? filterActiveMapelsByCurriculum(curriculumConfig, mapelList, klass)
      : filterSubjectsForClass(klass.nama, mapelList);
    // Rotate starting day slightly per class to distribute load evenly across selected days
    const orderedDays = input.hariList.map(
      (_, idx) => input.hariList[(idx + classIdx) % input.hariList.length],
    );

    for (const subj of subjectsForClass) {
      if (planned.length >= maxNewItems) {
        skippedNoSlot += 1;
        continue;
      }
      const pairKey = `${klass.id}::${subj.id}`;
      if (scheduledClassSubjects.has(pairKey)) {
        skippedAlreadyScheduled += 1;
        continue;
      }

      // Rank teachers: matching mapelUtama first, then lowest current load
      const rankedTeachers = [...guruList].sort((a, b) => {
        const aMatch = teacherMatchesSubject(a, subj.nama) ? 0 : 1;
        const bMatch = teacherMatchesSubject(b, subj.nama) ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
        return (teacherLoad.get(a.id) ?? 0) - (teacherLoad.get(b.id) ?? 0);
      });

      let placed = false;
      // Spread across days round-robin by slot index so days fill evenly (e.g., Sabtu & Minggu balanced)
      outer: for (const slot of slots) {
        for (const hari of orderedDays) {
          if (isBusy(classBusy, klass.id, hari, slot.startMin, slot.endMin)) continue;
          const freeTeacher = rankedTeachers.find(
            (g) => !isBusy(teacherBusy, g.id, hari, slot.startMin, slot.endMin),
          );
          if (!freeTeacher) continue;

          planned.push({
            tahunAjaranId: input.tahunAjaranId,
            kelasId: klass.id,
            mapelId: subj.id,
            guruId: freeTeacher.id,
            hari,
            jamMulai: slot.jamMulai,
            jamSelesai: slot.jamSelesai,
          });

          const cArr = classBusy.get(klass.id) ?? [];
          cArr.push({ hari, start: slot.startMin, end: slot.endMin });
          classBusy.set(klass.id, cArr);

          const tArr = teacherBusy.get(freeTeacher.id) ?? [];
          tArr.push({ hari, start: slot.startMin, end: slot.endMin });
          teacherBusy.set(freeTeacher.id, tArr);

          scheduledClassSubjects.add(pairKey);
          teacherLoad.set(freeTeacher.id, (teacherLoad.get(freeTeacher.id) ?? 0) + 1);
          placed = true;
          break outer;
        }
      }

      if (!placed) {
        skippedNoSlot += 1;
      }
    }
  }

  return { planned, skippedAlreadyScheduled, skippedNoSlot };
}
