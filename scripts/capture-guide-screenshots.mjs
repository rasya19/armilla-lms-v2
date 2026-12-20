import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE_URL = "https://sandbox.pkbm.siput.id";
const EMAIL = process.env.SANDBOX_EMAIL || "sandbox@siput.id";
const PASSWORD = process.env.SANDBOX_PASSWORD || "123456";
const OUT_DIR = path.resolve(process.cwd(), "docs/panduan-sosialisasi/screenshots");

fs.mkdirSync(OUT_DIR, { recursive: true });

async function settle(page, ms = 1400) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForFunction(
    () => document.querySelectorAll(".animate-pulse").length === 0,
    { timeout: 12_000 },
  ).catch(() => {});
  await page.waitForTimeout(ms);
}

async function dismissNotificationGate(page) {
  const skipBtn = page.getByRole("button", { name: /nanti saja|lewati|tutup/i }).first();
  if (await skipBtn.isVisible().catch(() => false)) {
    await skipBtn.click().catch(() => {});
    await page.waitForTimeout(400);
  }
}

async function ensureSidebarOpen(page) {
  const showBtn = page.locator('button[title="Tampilkan sidebar"]').first();
  if (await showBtn.isVisible().catch(() => false)) {
    await showBtn.click();
    await page.waitForTimeout(450);
  }
}

async function openSidebarItem(page, groupLabel, itemLabel) {
  await ensureSidebarOpen(page);
  const nav = page.locator('nav[aria-label="Menu sekolah"]');
  const itemBtn = nav.locator('button[data-sidebar-nav="true"]', { hasText: itemLabel }).first();
  if (!(await itemBtn.isVisible().catch(() => false)) && groupLabel) {
    const groupBtn = nav.locator("button", { hasText: groupLabel }).first();
    if (await groupBtn.isVisible().catch(() => false)) {
      await groupBtn.click();
      await page.waitForTimeout(350);
    }
  }
  await itemBtn.scrollIntoViewIfNeeded().catch(() => {});
  await itemBtn.waitFor({ state: "visible", timeout: 10_000 });
  await itemBtn.click();
  await settle(page, 1500);
}

async function snap(page, filename) {
  const fullPath = path.join(OUT_DIR, filename);
  await page.screenshot({ path: fullPath, fullPage: false });
  console.log(`[SS] Saved ${filename}`);
}

const manifest = [];

async function record(page, filename, title, subtitle) {
  await snap(page, filename);
  manifest.push({ filename, title, subtitle });
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    permissions: ["notifications"],
  });
  const page = await context.newPage();

  try {
    // 01. Halaman Login
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle", timeout: 30_000 });
    await settle(page, 1000);
    await record(page, "01-login-portal.png", "Halaman Login Portal Sekolah", "Akses masuk terpadu Admin Sekolah, Guru/Tutor, dan Warga Belajar.");

    // Login (read-only session)
    await page.locator('input[type="email"], input[name="email"]').first().fill(EMAIL);
    await page.locator('input[type="password"]').first().fill(PASSWORD);
    await page.getByRole("button", { name: /^Masuk$/i }).first().click();
    await page.waitForURL("**/sekolah", { timeout: 25_000 });
    await page.locator('nav[aria-label="Menu sekolah"]').waitFor({ state: "visible", timeout: 25_000 });
    await settle(page, 1800);
    await dismissNotificationGate(page);

    // 02. Dashboard Utama (tampilkan sidebar agar penonton melihat struktur menu)
    await ensureSidebarOpen(page);
    await settle(page, 600);
    await record(page, "02-dashboard-admin.png", "Dashboard Utama Admin PKBM", "Ringkasan siswa aktif, tutor, rombel, PPDB, dan rekap akademik real-time.");

    // 03. Data Siswa
    await openSidebarItem(page, "Master Data", "Data Siswa");
    await record(page, "03-data-siswa.png", "Manajemen Data Siswa", "Tambah siswa, Impor Excel Dapodik, Download Excel, penempatan rombel, dan akun login portal.");

    // 04. Data Tutor & Rombel
    await openSidebarItem(page, "Master Data", "Data Tutor");
    await record(page, "04-data-tutor.png", "Data Tutor & Pengampu Mapel", "Kelola data tutor, multi-mapel yang diampu, serta akun login guru.");

    await openSidebarItem(page, "Master Data", "Rombel");
    await record(page, "05-rombel-kelas.png", "Manajemen Rombel & Kelas", "Pengelolaan kelas Paket A, B, C, wali kelas, dan daftar anggota rombel.");

    // 06. Mapel & SKK
    await openSidebarItem(page, "Master Data", "Mapel & SKK");
    await record(page, "06-mapel-skk.png", "Mata Pelajaran & Bobot SKK", "Preset mapel standar Paket A, B, C IPA/IPS, KKM, dan deduplikasi mapel ganda.");

    // 07. KBM: Presensi Siswa & Absensi Tutor
    await openSidebarItem(page, "KBM", "Presensi Siswa");
    await record(page, "07-presensi-siswa.png", "Presensi Siswa Grid Bulanan", "Rekap kehadiran H/S/I/A cepat per bulan (tanggal 1–31) untuk warga belajar.");

    await openSidebarItem(page, "KBM", "Absensi Tutor");
    await record(page, "08-absensi-tutor.png", "Absensi Tutor & Estimasi Honor", "Grid kehadiran bulanan tutor terhubung langsung ke rekap estimasi honor per pertemuan.");

    // 08. Bank Modul / Materi & Tugas
    await openSidebarItem(page, "KBM", "Bank Modul");
    await record(page, "09-bank-modul.png", "Bank Modul & Bahan Ajar", "Katalog e-modul kesetaraan yang dapat dibaca langsung oleh warga belajar di portal.");

    // 09. Ujian CBT
    await openSidebarItem(page, "Ujian CBT", "Bank Soal");
    await record(page, "10-cbt-bank-soal.png", "Ujian CBT & Bank Soal", "Kelola bank soal pilihan ganda & esai, impor soal, jadwal token, serta monitoring ujian.");

    // 10. E-Raport Otomatis (Input Nilai, Raport Digital, Leger Raport)
    await openSidebarItem(page, "Administrasi", "E-Raport");
    const firstInputBtn = page.getByRole("button", { name: /input nilai/i }).first();
    if (await firstInputBtn.isVisible().catch(() => false)) {
      await firstInputBtn.click();
      await settle(page, 1200);
      await page.mouse.wheel(0, 420);
      await page.waitForTimeout(500);
    }
    await record(page, "11-eraport-input.png", "E-Raport Otomatis — Input Nilai", "Input nilai Mandiri & Simulasi/CBT; Nilai Akhir, SKK Permen 12/2024, dan narasi KKTP otomatis.");

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const raportDigitalTab = page.getByRole("button", { name: "Raport Digital", exact: true });
    if (await raportDigitalTab.isVisible().catch(() => false)) {
      await raportDigitalTab.click();
      await settle(page, 1200);
      const pratinjauBtn = page.getByRole("button", { name: /pratinjau/i }).first();
      if (await pratinjauBtn.isVisible().catch(() => false)) {
        await pratinjauBtn.click();
        await settle(page, 1200);
        await page.locator("article.print-sheet").first().scrollIntoViewIfNeeded().catch(async () => {
          await page.mouse.wheel(0, 560);
        });
        await page.waitForTimeout(500);
      }
      await record(page, "12-eraport-pratinjau.png", "Pratinjau & Cetak E-Raport Resmi", "Dokumen rapor resmi lengkap dengan Kop Lembaga, SKK, Nilai Akhir, dan narasi otomatis.");
    }

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const legerTab = page.getByRole("button", { name: "Leger Raport", exact: true });
    if (await legerTab.isVisible().catch(() => false)) {
      await legerTab.click();
      await settle(page, 1400);
      await record(page, "13-leger-raport.png", "Leger Nilai Semester Otomatis", "Rekap nilai seluruh mapel per kelas lengkap dengan Jumlah, Rata-rata, Peringkat, & Export Excel.");
    }

    // 11. SKL, Leger 1-6 + UPK & Transkrip Nilai
    await openSidebarItem(page, "Administrasi", "SKL");
    await settle(page, 1800);
    await record(page, "14-leger-1-6-upk.png", "Leger Semester 1–6 & Nilai UPK", "Rekap nilai 6 semester + Nilai UPK otomatis menghitung bobot 60% Raport + 40% UPK.");

    const sklTab = page.getByRole("button", { name: "SKL", exact: true });
    if (await sklTab.isVisible().catch(() => false)) {
      await sklTab.click();
      await settle(page, 2200);
      await page.mouse.wheel(0, 420);
      await page.waitForTimeout(500);
      await record(page, "15-skl-otomatis.png", "Surat Keterangan Kelulusan (SKL)", "Cetak SKL resmi bertanda LULUS lengkap dengan rekap nilai akhir & penomoran surat otomatis.");
    }

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const transkripTab = page.getByRole("button", { name: "Transkrip", exact: true });
    if (await transkripTab.isVisible().catch(() => false)) {
      await transkripTab.click();
      await settle(page, 2200);
      await page.mouse.wheel(0, 420);
      await page.waitForTimeout(500);
      await record(page, "16-transkrip-nilai.png", "Transkrip Nilai Ijazah Otomatis", "Leger kelulusan kelas & dokumen Transkrip Nilai Ijazah resmi siap cetak dan terbit ke portal siswa.");
    }

    // 12. Administrasi Pendukung (Keuangan & Akreditasi 8 SNP)
    await openSidebarItem(page, "Administrasi", "Keuangan");
    await record(page, "17-keuangan-spp.png", "Keuangan & Administrasi SPP", "Pencatatan tagihan SPP warga belajar, pembayaran, serta rekap kas lembaga.");

    await openSidebarItem(page, "Administrasi", "Akreditasi 8 SNP");
    await record(page, "18-akreditasi-snp.png", "Pemberkasan Akreditasi 8 SNP", "Pengelolaan dokumen bukti fisik 8 Standar Nasional Pendidikan secara terstruktur.");

    fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
    console.log(`[DONE] Captured ${manifest.length} screenshots to ${OUT_DIR}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("[CAPTURE ERROR]", err);
  process.exit(1);
});
