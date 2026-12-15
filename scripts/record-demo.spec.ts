import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

const DEMO_DIR = path.resolve(process.cwd(), "demo-videos");
const FINAL_VIDEO_PATH = path.join(DEMO_DIR, "siput-pkbm-demo-1080x1920.webm");

const USE_LIVE_API = process.env.DEMO_USE_LIVE_API === "1";
const DEMO_EMAIL = process.env.DEMO_EMAIL || "admin.demo@armilla.pkbm.id";
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "DemoPkbm2026!";

test.use({
  viewport: { width: 1080, height: 1920 },
  video: {
    mode: "on",
    size: { width: 1080, height: 1920 },
  },
});

async function pause(page: Page, ms = 1400) {
  await page.waitForTimeout(ms);
}

async function smoothScroll(page: Page, deltaY: number, steps = 8) {
  const stepY = Math.round(deltaY / steps);
  for (let i = 0; i < steps; i += 1) {
    await page.mouse.wheel(0, stepY);
    await page.waitForTimeout(70);
  }
}

type DemoNilai = {
  id: string;
  siswaId: string;
  mapelId: string;
  tahunAjaranId: string;
  nilaiMandiri: number;
  nilaiSimulasi: number;
  nilaiAkhir: number;
  catatanKompetensi: string | null;
  tanggalSimulasi: string;
  sumberNilai: "raport";
};

function createDemoState() {
  const sekolah = {
    id: "sek-demo-1",
    nama: "PKBM Armilla Nusa",
    slug: "armillanusa",
    npsn: "P9984421",
    alamat: "Perum Grand Lebakwangi Lestari, Desa Mekarwangi, Kec. Lebakwangi, Kab. Kuningan, Jawa Barat",
    kabupatenKota: "Kabupaten Kuningan",
    kepalaSekolah: "H. Ismanto, S.Pd., M.Pd.",
    logoUrl: null as string | null,
    plan: "pro",
    themeKey: "ocean",
  };

  const kopSurat = {
    namaYayasan: "YAYASAN ARMILLA NUSA LEBAKWANGI",
    nama: sekolah.nama,
    npsn: sekolah.npsn,
    izinOperasional: "421.1/KPTS.23/PAUD DIKMAS/VI/2026",
    alamat: sekolah.alamat,
    kabupatenKota: sekolah.kabupatenKota,
    telepon: "0852-2402-5555",
    email: "admin@armillanusa.pkbm.siput.id",
    website: "armillanusa.pkbm.siput.id",
    kepalaSekolah: sekolah.kepalaSekolah,
    logoUrl: null as string | null,
  };

  const kelasList = [
    { id: "kls-12-ips", nama: "Kelas 12 (IPS)" },
    { id: "kls-11-ips", nama: "Kelas 11 (IPS)" },
  ];

  const tahunList = [
    { id: "ta-1", nama: "2024/2025", semester: "Ganjil" },
    { id: "ta-2", nama: "2024/2025", semester: "Genap" },
    { id: "ta-3", nama: "2025/2026", semester: "Ganjil" },
    { id: "ta-4", nama: "2025/2026", semester: "Genap" },
    { id: "ta-5", nama: "2026/2027", semester: "Ganjil" },
    { id: "ta-6", nama: "2026/2027", semester: "Genap" },
  ];

  const mapels = [
    { id: "m-agama", nama: "Pendidikan Agama dan Budi Pekerti", kkm: 75, skk: 2 },
    { id: "m-pkn", nama: "Pendidikan Pancasila", kkm: 75, skk: 2 },
    { id: "m-bindo", nama: "Bahasa Indonesia", kkm: 75, skk: 3 },
    { id: "m-mtk", nama: "Matematika", kkm: 70, skk: 3 },
    { id: "m-bing", nama: "Bahasa Inggris", kkm: 72, skk: 2 },
    { id: "m-sej", nama: "Sejarah", kkm: 75, skk: 2 },
    { id: "m-geo", nama: "Geografi", kkm: 75, skk: 3 },
    { id: "m-eko", nama: "Ekonomi", kkm: 75, skk: 3 },
    { id: "m-sos", nama: "Sosiologi", kkm: 75, skk: 3 },
    { id: "m-pemberdayaan", nama: "Pemberdayaan", kkm: 75, skk: 2 },
    { id: "m-keterampilan", nama: "Keterampilan", kkm: 75, skk: 2 },
  ];

  const siswaList = [
    {
      id: "s-adinda",
      nama: "ADINDA RAHMA SITI FAUZIAH",
      nisn: "0063019067",
      nik: "3208315709060001",
      jenjang: "Paket C",
      tempatLahir: "Kuningan",
      tanggalLahir: "2006-09-17",
      jenisKelamin: "Perempuan",
      alamatLengkap: "Desa Mekarwangi, Kec. Lebakwangi, Kab. Kuningan",
      transkripDiterbitkan: true,
      transkripDiterbitkanPada: "2026-12-10T08:00:00.000Z",
    },
    {
      id: "s-adam",
      nama: "ADAM DWI FADILLAH",
      nisn: "0828631299",
      nik: "3208311605020003",
      jenjang: "Paket C",
      tempatLahir: "Kuningan",
      tanggalLahir: "2002-05-16",
      jenisKelamin: "Laki-laki",
      alamatLengkap: "Desa Sindang, Kec. Lebakwangi, Kab. Kuningan",
      transkripDiterbitkan: true,
      transkripDiterbitkanPada: "2026-12-10T08:00:00.000Z",
    },
    {
      id: "s-suteja",
      nama: "SUTEJA PRATAMA",
      nisn: "0059128841",
      nik: "3208310403050002",
      jenjang: "Paket C",
      tempatLahir: "Kuningan",
      tanggalLahir: "2005-03-04",
      jenisKelamin: "Laki-laki",
      alamatLengkap: "Desa Pagundan, Kec. Lebakwangi, Kab. Kuningan",
      transkripDiterbitkan: false,
      transkripDiterbitkanPada: null as string | null,
    },
  ];

  const nilaiRaport: DemoNilai[] = [];
  const baseScores: Record<string, Record<string, [number, number]>> = {
    "s-adinda": {
      "m-agama": [86, 88],
      "m-pkn": [84, 86],
      "m-bindo": [82, 84],
      "m-mtk": [80, 82],
      "m-bing": [85, 89],
      "m-sej": [84, 86],
      "m-geo": [83, 87],
      "m-eko": [86, 90],
      "m-sos": [85, 87],
      "m-pemberdayaan": [88, 90],
      "m-keterampilan": [87, 91],
    },
    "s-adam": {
      "m-agama": [82, 84],
      "m-pkn": [80, 82],
      "m-bindo": [84, 86],
      "m-mtk": [78, 82],
      "m-bing": [86, 88],
      "m-sej": [82, 84],
      "m-geo": [81, 85],
      "m-eko": [84, 86],
      "m-sos": [83, 85],
      "m-pemberdayaan": [85, 87],
      "m-keterampilan": [86, 88],
    },
    "s-suteja": {
      "m-agama": [80, 82],
      "m-pkn": [79, 81],
      "m-bindo": [81, 83],
      "m-mtk": [76, 80],
      "m-bing": [80, 84],
      "m-sej": [80, 82],
      "m-geo": [79, 83],
      "m-eko": [82, 84],
      "m-sos": [81, 83],
      "m-pemberdayaan": [84, 86],
      "m-keterampilan": [85, 87],
    },
  };

  for (const s of siswaList) {
    for (const m of mapels) {
      const [man, sim] = baseScores[s.id][m.id];
      nilaiRaport.push({
        id: `n-${s.id}-${m.id}`,
        siswaId: s.id,
        mapelId: m.id,
        tahunAjaranId: "ta-6",
        nilaiMandiri: man,
        nilaiSimulasi: sim,
        nilaiAkhir: Math.round(((man + sim) / 2) * 10) / 10,
        catatanKompetensi: null,
        tanggalSimulasi: "2026-12-10T09:00:00.000Z",
        sumberNilai: "raport",
      });
    }
  }

  // 6-semester & UPK store per student::mapel
  const sixSemStore = new Map<string, { sems: Array<number | null>; upk: number | null }>();
  for (const s of siswaList) {
    for (const m of mapels) {
      const [man, sim] = baseScores[s.id][m.id];
      const base = Math.round((man + sim) / 2);
      const sems = [base - 3, base - 2, base - 2, base - 1, base - 1, base];
      // Leave Adinda's Bahasa Indonesia & Matematika UPK slightly lower or ready to be edited live in demo
      const upk = s.id === "s-adinda" && (m.id === "m-bindo" || m.id === "m-mtk") ? null : base + 2;
      sixSemStore.set(`${s.id}::${m.id}`, { sems, upk });
    }
  }

  const catatan = siswaList.map((s) => ({
    id: `cat-${s.id}`,
    siswaId: s.id,
    tahunAjaranId: "ta-6",
    kelasId: "kls-12-ips",
    catatanWali: "Menunjukkan ketekunan belajar mandiri dan capaian kompetensi yang sangat baik.",
    statusKenaikan: "LULUS",
    tanggalRapor: "2026-12-13",
    raportDiterbitkan: true,
    raportDiterbitkanPada: "2026-12-10T10:00:00.000Z",
  }));

  function round2(v: number) {
    return Math.round(v * 100) / 100;
  }

  function predikat(v: number | null) {
    if (v === null) return "-";
    if (v >= 90) return "A";
    if (v >= 80) return "B";
    if (v >= 70) return "C";
    return "D";
  }

  function buildTranscriptPayload() {
    const semesters = tahunList.map((t, idx) => ({
      id: t.id,
      label: `Sem ${idx + 1}`,
      nama: `${t.nama} (${t.semester})`,
    }));

    const rows = siswaList.map((st) => {
      const subjects = mapels.map((m) => {
        const entry = sixSemStore.get(`${st.id}::${m.id}`) ?? { sems: [null, null, null, null, null, null], upk: null };
        const semesterBreakdown = semesters.map((sem, idx) => ({
          tahunAjaranId: sem.id,
          label: sem.label,
          tahunNama: sem.nama,
          nilai: entry.sems[idx] ?? null,
          source: entry.sems[idx] !== null ? ("raport" as const) : ("empty" as const),
        }));
        const validSems = entry.sems.filter((v): v is number => v !== null);
        const rataRaport = validSems.length > 0 ? round2(validSems.reduce((a, b) => a + b, 0) / validSems.length) : null;
        const nilaiUpk = entry.upk;
        const kontribusiRaport = rataRaport !== null ? round2(rataRaport * 0.6) : null;
        const kontribusiUpk = nilaiUpk !== null ? round2(nilaiUpk * 0.4) : null;
        const nilaiTranskrip = rataRaport !== null && nilaiUpk !== null ? round2(rataRaport * 0.6 + nilaiUpk * 0.4) : null;
        return {
          mapelId: m.id,
          mapelNama: m.nama,
          kkm: m.kkm,
          skk: m.skk,
          semesterBreakdown,
          upkSource: nilaiUpk !== null ? ("manual" as const) : ("none" as const),
          semesterCount: validSems.length,
          rataRaport,
          kontribusiRaport,
          nilaiUpk,
          kontribusiUpk,
          nilaiTranskrip,
          predikat: predikat(nilaiTranskrip),
        };
      });

      const doneTrans = subjects.filter((x) => x.nilaiTranskrip !== null);
      const rataTranskrip = doneTrans.length > 0 ? round2(doneTrans.reduce((a, b) => a + (b.nilaiTranskrip ?? 0), 0) / doneTrans.length) : null;
      const doneRap = subjects.filter((x) => x.rataRaport !== null);
      const rataRaportKeseluruhan = doneRap.length > 0 ? round2(doneRap.reduce((a, b) => a + (b.rataRaport ?? 0), 0) / doneRap.length) : null;
      const doneUpk = subjects.filter((x) => x.nilaiUpk !== null);
      const rataUpkKeseluruhan = doneUpk.length > 0 ? round2(doneUpk.reduce((a, b) => a + (b.nilaiUpk ?? 0), 0) / doneUpk.length) : null;

      return {
        siswa: st,
        subjects,
        rataRaportKeseluruhan,
        rataUpkKeseluruhan,
        rataTranskrip,
        predikatKeseluruhan: predikat(rataTranskrip),
        mapelLengkapCount: doneTrans.length,
        totalMapelCount: subjects.length,
        statusKelulusan: doneTrans.length === 0 ? "BELUM_LENGKAP" : "LULUS",
      };
    });

    return {
      bobot: { raport: 60, upk: 40 },
      sekolah,
      kopSurat,
      kelasList,
      selectedKelasId: "kls-12-ips",
      selectedKelasNama: "Kelas 12 (IPS)",
      semesters,
      mapel: mapels,
      rows,
    };
  }

  return {
    loggedIn: false,
    sekolah,
    kopSurat,
    kelasList,
    tahunList,
    mapels,
    siswaList,
    nilaiRaport,
    sixSemStore,
    catatan,
    buildTranscriptPayload,
  };
}

async function installDemoApiMocks(page: Page) {
  const state = createDemoState();

  await page.route("**/api/**", async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method();

    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });

    if (pathname.startsWith("/api/public/sekolah")) {
      return json({
        nama: state.sekolah.nama,
        slug: state.sekolah.slug,
        logoUrl: state.sekolah.logoUrl,
        themeKey: state.sekolah.themeKey,
        plan: state.sekolah.plan,
      });
    }

    if (pathname === "/api/auth/sekolah/login" && method === "POST") {
      state.loggedIn = true;
      return json({
        nama: "Admin PKBM Demo",
        peran: "ADMIN",
        sekolah: state.sekolah.nama,
        slug: state.sekolah.slug,
        plan: state.sekolah.plan,
        themeKey: state.sekolah.themeKey,
        statusLangganan: "AKTIF",
        masaAktifBerakhir: "2027-11-18T00:00:00.000Z",
      });
    }

    if (pathname === "/api/auth/sekolah/session") {
      if (!state.loggedIn) return json({ error: "Sesi tidak valid." }, 401);
      return json({
        nama: "Admin PKBM Demo",
        peran: "ADMIN",
        sekolah: state.sekolah.nama,
        slug: state.sekolah.slug,
        plan: state.sekolah.plan,
        themeKey: state.sekolah.themeKey,
        statusLangganan: "AKTIF",
        masaAktifBerakhir: "2027-11-18T00:00:00.000Z",
        user: { nama: "Admin PKBM Demo", peran: "ADMIN" },
      });
    }

    if (pathname === "/api/sekolah/ringkasan") {
      return json({
        siswa: 128,
        guru: 14,
        kelas: 9,
        ppdb: 24,
        ppdbDiterima: 18,
        ppdbDitolak: 2,
      });
    }

    if (pathname === "/api/sekolah/rekap-akademik") {
      return json({
        summary: {
          rataRataTugas: 86.5,
          rataRataNilaiAkhir: 85.8,
          totalTugas: 24,
          totalMateri: 42,
          presensi: { hadir: 112, total: 120 },
        },
        nilaiTerbaru: [
          { mapelNama: "Bahasa Indonesia", nilaiAkhir: 88 },
          { mapelNama: "Matematika", nilaiAkhir: 84 },
          { mapelNama: "Bahasa Inggris", nilaiAkhir: 87 },
          { mapelNama: "Ekonomi", nilaiAkhir: 89 },
        ],
      });
    }

    if (pathname === "/api/sekolah/raport" && method === "GET") {
      return json({
        sekolah: state.sekolah,
        kopSurat: state.kopSurat,
        kelasList: state.kelasList,
        tahunList: state.tahunList,
        selectedKelasId: "kls-12-ips",
        selectedTahunId: "ta-6",
        waliKelasNama: "Rina Wulandari, S.Pd.",
        mapel: state.mapels,
        siswa: state.siswaList,
        nilai: state.nilaiRaport,
        catatan: state.catatan,
        raportExtras: {},
        attendanceRecap: {
          "s-adinda": { sakit: 1, izin: 1, alpa: 0, hadir: 88 },
          "s-adam": { sakit: 0, izin: 2, alpa: 0, hadir: 86 },
          "s-suteja": { sakit: 1, izin: 0, alpa: 1, hadir: 84 },
        },
      });
    }

    if (pathname === "/api/sekolah/raport/nilai-batch" && method === "POST") {
      const body = JSON.parse(req.postData() || "{}") as {
        siswaId?: string;
        tahunAjaranId?: string;
        items?: Array<{
          mapelId: string;
          nilaiMandiri: number | null;
          nilaiSimulasi: number | null;
          catatanKompetensi?: string | null;
        }>;
      };
      if (body.siswaId && Array.isArray(body.items)) {
        for (const item of body.items) {
          if (item.nilaiMandiri === null && item.nilaiSimulasi === null) continue;
          const mVal = item.nilaiMandiri ?? item.nilaiSimulasi ?? 0;
          const sVal = item.nilaiSimulasi ?? item.nilaiMandiri ?? 0;
          const akhir = Math.round(((mVal + sVal) / 2) * 10) / 10;
          const existing = state.nilaiRaport.find((n) => n.siswaId === body.siswaId && n.mapelId === item.mapelId);
          if (existing) {
            existing.nilaiMandiri = mVal;
            existing.nilaiSimulasi = sVal;
            existing.nilaiAkhir = akhir;
            existing.catatanKompetensi = item.catatanKompetensi ?? null;
          }
          const six = state.sixSemStore.get(`${body.siswaId}::${item.mapelId}`);
          if (six) {
            six.sems[5] = akhir;
          }
        }
      }
      return json({ message: "Nilai rapor warga belajar berhasil disimpan & ditandai Siap Cetak." });
    }

    if (pathname === "/api/sekolah/raport/transkrip" && method === "GET") {
      return json(state.buildTranscriptPayload());
    }

    if (pathname === "/api/sekolah/raport/leger-semester" && method === "POST") {
      const body = JSON.parse(req.postData() || "{}") as {
        siswaId?: string;
        entries?: Array<{
          mapelId: string;
          sem1?: number | null;
          sem2?: number | null;
          sem3?: number | null;
          sem4?: number | null;
          sem5?: number | null;
          sem6?: number | null;
          nilaiUpk?: number | null;
        }>;
      };
      if (body.siswaId && Array.isArray(body.entries)) {
        for (const entry of body.entries) {
          state.sixSemStore.set(`${body.siswaId}::${entry.mapelId}`, {
            sems: [
              entry.sem1 ?? null,
              entry.sem2 ?? null,
              entry.sem3 ?? null,
              entry.sem4 ?? null,
              entry.sem5 ?? null,
              entry.sem6 ?? null,
            ],
            upk: entry.nilaiUpk ?? null,
          });
        }
      }
      return json({ message: "Leger Semester 1–6 & Nilai UPK berhasil disimpan." });
    }

    if (pathname === "/api/sekolah/agenda-surat/next-keluar") {
      return json({
        nomorBerikutnya: "421.1/015/PKBMAN/XII/2026",
        prefix: "421.1",
        kodeLembaga: "PKBMAN",
      });
    }

    // Default fallback for non-critical background endpoints (notifications, settings, etc.)
    return json({ items: [], notifications: [], unreadCount: 0, data: [] });
  });
}

test("Rekam Demo Vertikal 1080x1920 — Raport Otomatis, Leger Nilai, Leger 1-6 + UPK -> SKL & Transkrip", async ({
  page,
}) => {
  fs.mkdirSync(DEMO_DIR, { recursive: true });
  page.on("pageerror", (err) => console.error("[PAGEERROR]", err.message));
  if (!USE_LIVE_API) {
    await installDemoApiMocks(page);
  }

  // 1. Login Akun Demo
  await page.goto("/login", { waitUntil: "networkidle" });
  await pause(page, 1000);

  const emailInput = page.locator('input[type="email"], input[name="email"]').first();
  const passwordInput = page.locator('input[type="password"]').first();
  await emailInput.fill(DEMO_EMAIL);
  await pause(page, 300);
  await passwordInput.fill(DEMO_PASSWORD);
  await pause(page, 400);

  await page.getByRole("button", { name: /masuk/i }).first().click();
  await page.waitForURL("**/sekolah", { timeout: 25_000 });
  await expect(page.locator('nav[aria-label="Menu sekolah"]')).toBeVisible({ timeout: 25_000 });
  await pause(page, 1200);

  // 2. Navigasi ke E-Raport Otomatis -> Isi contoh nilai -> Simpan
  const raportNav = page.locator('button[data-sidebar-nav="true"]', { hasText: "E-Raport" }).first();
  if (!(await raportNav.isVisible())) {
    const adminGroupBtn = page.locator('nav[aria-label="Menu sekolah"] button', { hasText: "Administrasi" }).first();
    await expect(adminGroupBtn).toBeVisible({ timeout: 10_000 });
    await adminGroupBtn.click();
    await pause(page, 350);
  }
  await expect(raportNav).toBeVisible({ timeout: 10_000 });
  await raportNav.click();
  await expect(page.getByText("E-Raport & Leger Semester")).toBeVisible({ timeout: 20_000 });
  await pause(page, 1100);

  // Buka panel Input Nilai untuk siswa pertama (ADINDA)
  const firstInputBtn = page.getByRole("button", { name: /input nilai/i }).first();
  await expect(firstInputBtn).toBeVisible({ timeout: 15_000 });
  await firstInputBtn.click();
  await pause(page, 1000);

  // Isi contoh nilai Mandiri & Simulasi/CBT pada Bahasa Indonesia
  const mandiriBindo = page.getByLabel(/Nilai Mandiri Bahasa Indonesia/i).first();
  const simulasiBindo = page.getByLabel(/Nilai Simulasi Bahasa Indonesia/i).first();
  if (await mandiriBindo.isVisible()) {
    await mandiriBindo.fill("88");
    await pause(page, 350);
    await simulasiBindo.fill("92");
    await pause(page, 700);
  }

  const siapCetakBtn = page.getByRole("button", { name: /simpan & siap cetak|siap cetak/i }).first();
  if (await siapCetakBtn.isVisible()) {
    await siapCetakBtn.click();
    await pause(page, 1100);
  }

  // 3. Tampilkan Raport Digital Otomatis (SKK Permen 12/2024 + Narasi KKTP otomatis)
  await page.getByRole("button", { name: "Raport Digital", exact: true }).click();
  await pause(page, 900);
  const pratinjauBtn = page.getByRole("button", { name: /pratinjau/i }).first();
  await expect(pratinjauBtn).toBeVisible({ timeout: 10_000 });
  await pratinjauBtn.click();
  await pause(page, 1300);
  await smoothScroll(page, 460, 6);
  await pause(page, 1300);
  await smoothScroll(page, -460, 6);
  await pause(page, 400);

  // 4. Tampilkan Leger Nilai Otomatis (Jumlah, Rata-rata, Peringkat)
  await page.getByRole("button", { name: "Leger Raport", exact: true }).click();
  await pause(page, 1600);

  // 5. Navigasi ke SKL, Leger 1-6 & Transkrip Nilai
  const sklNav = page.locator('button[data-sidebar-nav="true"]', { hasText: "SKL" }).first();
  if (!(await sklNav.isVisible())) {
    const adminGroupBtn = page.locator('nav[aria-label="Menu sekolah"] button', { hasText: "Administrasi" }).first();
    await expect(adminGroupBtn).toBeVisible({ timeout: 10_000 });
    await adminGroupBtn.click();
    await pause(page, 350);
  }
  await expect(sklNav).toBeVisible({ timeout: 10_000 });
  await sklNav.click();
  await expect(page.getByText("SKL, Leger 1–6 & Transkrip Nilai")).toBeVisible({ timeout: 15_000 });
  await pause(page, 1200);

  // Isi contoh Nilai UPK di Leger 1-6 lalu Simpan
  const upkInputs = page.locator('table tbody tr input[type="number"]');
  const inputCount = await upkInputs.count();
  if (inputCount >= 28) {
    // Tiap baris punya 7 input (Sem 1-6 + Nilai UPK di kolom ke-7 -> index 6, 13, 20, 27...)
    await upkInputs.nth(20).fill("90"); // Bahasa Indonesia UPK
    await pause(page, 400);
    await upkInputs.nth(27).fill("88"); // Matematika UPK
    await pause(page, 800);
  }

  const saveLegerBtn = page.getByRole("button", { name: /Simpan Leger Semester/i }).first();
  if (await saveLegerBtn.isVisible()) {
    await saveLegerBtn.click();
    await pause(page, 1200);
  }

  // 6. Tampilkan SKL Otomatis (L U L U S)
  await page.getByRole("button", { name: "SKL", exact: true }).click();
  await pause(page, 1300);
  await smoothScroll(page, 500, 6);
  await pause(page, 1400);
  await smoothScroll(page, -500, 6);
  await pause(page, 400);

  // 7. Tampilkan Transkrip Nilai Ijazah Otomatis
  await page.getByRole("button", { name: "Transkrip", exact: true }).click();
  await pause(page, 1300);
  await smoothScroll(page, 540, 6);
  await pause(page, 1800);

  // Simpan video akhir ke demo-videos/siput-pkbm-demo-1080x1920.webm
  const video = page.video();
  await page.context().close();
  if (video) {
    const rawPath = await video.path();
    if (fs.existsSync(rawPath)) {
      fs.copyFileSync(rawPath, FINAL_VIDEO_PATH);
    }
  }
});
