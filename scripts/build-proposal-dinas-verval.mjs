import fs from "node:fs";
import path from "node:path";
import PptxGenJS from "pptxgenjs";
import { chromium } from "@playwright/test";

const OUT_DIR = path.resolve(process.cwd(), "docs/proposal");
fs.mkdirSync(OUT_DIR, { recursive: true });

const OUT_PPTX = path.join(OUT_DIR, "Proposal_Verval_Dinas_PKBM_SIPUT.pptx");
const OUT_PDF = path.join(OUT_DIR, "Proposal_Verval_Dinas_PKBM_SIPUT.pdf");

const COLORS = {
  navy: "0F172A",
  blueDark: "1D4ED8",
  blue: "2563EB",
  indigo: "4338CA",
  skyBg: "EFF6FF",
  slateBg: "F8FAFC",
  gold: "F59E0B",
  goldSoft: "FEF3C7",
  emerald: "059669",
  emeraldSoft: "ECFDF5",
  rose: "E11D48",
  roseSoft: "FFF1F2",
  text: "1E293B",
  muted: "475569",
  border: "CBD5E1",
  white: "FFFFFF",
};

function addSlideHeader(pptx, slide, eyebrow, title, slideNum) {
  slide.background = { color: COLORS.slateBg };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.12, fill: { color: COLORS.blueDark }, line: { color: COLORS.blueDark } });
  slide.addText(eyebrow.toUpperCase(), {
    x: 0.65, y: 0.32, w: 10.5, h: 0.3,
    fontSize: 10, bold: true, color: COLORS.blue, fontFace: "Calibri", charSpacing: 1.5,
  });
  slide.addText(title, {
    x: 0.65, y: 0.58, w: 11.2, h: 0.55,
    fontSize: 24, bold: true, color: COLORS.navy, fontFace: "Calibri",
  });
  slide.addShape(pptx.ShapeType.rect, { x: 0.65, y: 1.18, w: 12.03, h: 0.02, fill: { color: COLORS.border }, line: { color: COLORS.border } });
  slide.addText(`SIPUT PKBM · Portal Verval Wilayah Dinas Pendidikan  |  Halaman ${slideNum}`, {
    x: 0.65, y: 7.05, w: 12.03, h: 0.3,
    fontSize: 9.5, color: COLORS.muted, fontFace: "Calibri", align: "right",
  });
}

async function buildPptx() {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "Rasyatech Digital Zenith — SIPUT PKBM";
  pptx.title = "Proposal Penawaran Portal Verval Wilayah Dinas Pendidikan — SIPUT PKBM";

  // SLIDE 1: COVER
  const s1 = pptx.addSlide();
  s1.background = { color: COLORS.navy };
  s1.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 7.5, fill: { color: "1E3A8A" }, line: { color: "1E3A8A" } });
  s1.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.28, h: 7.5, fill: { color: COLORS.gold }, line: { color: COLORS.gold } });
  s1.addShape(pptx.ShapeType.roundRect, { x: 0.85, y: 0.85, w: 4.5, h: 0.42, fill: { color: "2563EB" }, line: { color: "60A5FA", width: 1 }, rectRadius: 0.2 });
  s1.addText("PROPOSAL PENAWARAN · DINAS PENDIDIKAN", {
    x: 0.95, y: 0.9, w: 4.3, h: 0.32, fontSize: 11, bold: true, color: COLORS.white, fontFace: "Calibri", align: "center",
  });
  s1.addText("Sistem Digital Verifikasi & Validasi (Verval)\nWarga Belajar PKBM & Kelayakan BOSP", {
    x: 0.85, y: 1.65, w: 11.4, h: 1.75, fontSize: 34, bold: true, color: COLORS.white, fontFace: "Calibri",
  });
  s1.addText("Portal Verval Wilayah Berbasis Kabid & PIC Dapil per Kecamatan (Data Kemendagri) — Terintegrasi LMS PKBM, Jalur Manual Non-LMS, hingga Penerbitan Berita Acara Resmi Siap Cetak PDF.", {
    x: 0.85, y: 3.55, w: 10.6, h: 1.1, fontSize: 16, color: "DBEAFE", fontFace: "Calibri",
  });

  const badges = [
    "Monitoring KPI Real-Time per Kabupaten",
    "Isolasi Tugas Kabid & PIC Dapil per Kecamatan",
    "Cakupan 100% PKBM (LMS + Non-LMS)",
    "Berita Acara Verval Resmi (PDF)",
  ];
  badges.forEach((b, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    s1.addShape(pptx.ShapeType.roundRect, {
      x: 0.85 + col * 5.6, y: 4.85 + row * 0.65, w: 5.3, h: 0.48,
      fill: { color: "1E40AF" }, line: { color: "60A5FA", width: 0.75 }, rectRadius: 0.12,
    });
    s1.addText(`✓  ${b}`, {
      x: 1.05 + col * 5.6, y: 4.92 + row * 0.65, w: 4.9, h: 0.34,
      fontSize: 12.5, bold: true, color: COLORS.white, fontFace: "Calibri",
    });
  });

  s1.addText("Disusun oleh: Tim SIPUT PKBM — Rasyatech Digital Zenith  |  https://pkbm.siput.id/dinas/registrasi", {
    x: 0.85, y: 6.72, w: 11.6, h: 0.4, fontSize: 11, color: COLORS.goldSoft, fontFace: "Calibri", bold: true,
  });

  // SLIDE 2: LATAR BELAKANG & TANTANGAN
  const s2 = pptx.addSlide();
  addSlideHeader(pptx, s2, "01 · Latar Belakang", "Tantangan Verval Administrasi PKBM & Kelayakan BOSP di Lapangan", 2);
  const pains = [
    {
      num: "01",
      title: "Pemeriksaan Berkas Masih Manual",
      body: "Dokumen wajib (KK, Akta/KTP, Ijazah Terakhir, Surat Pindah) tersebar dalam map fisik atau grup chat sehingga progres kelengkapan sulit dipantau serentak.",
    },
    {
      num: "02",
      title: "Risiko Selisih Dapodik vs Berkas",
      body: "Potensi warga belajar tanpa berkas pendukung, data ganda, atau tanggal masuk melewati cut-off Dapodik (31 Agustus) berisiko pada audit BOSP.",
    },
    {
      num: "03",
      title: "Beban Verifikator Menumpuk",
      body: "Belum ada pembagian wilayah tugas digital yang terisolasi per Dapil/Kecamatan, sehingga koordinasi antara Kabid dan petugas lapangan lambat.",
    },
    {
      num: "04",
      title: "Rekap Berita Acara Memakan Waktu",
      body: "Penyusunan Berita Acara (BA) verval per PKBM maupun rekapitulasi tingkat Kabupaten/Kota masih dihitung ulang secara manual di Excel/Word.",
    },
  ];
  pains.forEach((p, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 0.65 + col * 6.15;
    const y = 1.55 + row * 2.55;
    s2.addShape(pptx.ShapeType.roundRect, {
      x, y, w: 5.88, h: 2.25, fill: { color: COLORS.white }, line: { color: COLORS.border, width: 1 }, rectRadius: 0.15,
    });
    s2.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.25, y: y + 0.25, w: 0.65, h: 0.45, fill: { color: COLORS.roseSoft }, line: { color: COLORS.rose, width: 0.75 }, rectRadius: 0.1,
    });
    s2.addText(p.num, { x: x + 0.25, y: y + 0.3, w: 0.65, h: 0.35, fontSize: 14, bold: true, color: COLORS.rose, align: "center", fontFace: "Calibri" });
    s2.addText(p.title, { x: x + 1.05, y: y + 0.28, w: 4.6, h: 0.4, fontSize: 16, bold: true, color: COLORS.navy, fontFace: "Calibri" });
    s2.addText(p.body, { x: x + 0.25, y: y + 0.88, w: 5.38, h: 1.15, fontSize: 13, color: COLORS.muted, fontFace: "Calibri" });
  });

  // SLIDE 3: SOLUSI & FITUR UTAMA
  const s3 = pptx.addSlide();
  addSlideHeader(pptx, s3, "02 · Solusi Digital", "Portal Verval Wilayah Dinas Pendidikan — SIPUT PKBM", 3);
  const features = [
    {
      title: "Dashboard KPI Real-Time",
      desc: "Pantau total PKBM aktif, sebaran warga belajar Paket A/B/C, jumlah data Dapodik, kelengkapan 4 berkas wajib, selisih tanpa berkas, dan persentase lolos verval se-kabupaten.",
      accent: COLORS.blue,
    },
    {
      title: "Inspeksi 4 Berkas Wajib & Cut-Off",
      desc: "Pratinjau langsung KK, Akta/KTP, Ijazah Terakhir, dan Surat Pindah per warga belajar. Sistem otomatis menandai pemenuhan cut-off tanggal masuk 31 Agustus.",
      accent: COLORS.emerald,
    },
    {
      title: "Status Verval & Catatan Perbaikan",
      desc: "Verifikator menetapkan status Menunggu Dinas, Lolos Verval, atau Perlu Perbaikan. Catatan perbaikan langsung tampil di dashboard operator PKBM terkait.",
      accent: COLORS.indigo,
    },
    {
      title: "Batas Privasi Administratif",
      desc: "Portal Dinas murni fokus pada verifikasi administrasi & kelayakan BOSP — tidak mencampuri nilai akademik maupun presensi KBM harian lembaga.",
      accent: COLORS.gold,
    },
  ];
  features.forEach((f, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 0.65 + col * 6.15;
    const y = 1.55 + row * 2.55;
    s3.addShape(pptx.ShapeType.roundRect, {
      x, y, w: 5.88, h: 2.25, fill: { color: COLORS.white }, line: { color: COLORS.border, width: 1 }, rectRadius: 0.15,
    });
    s3.addShape(pptx.ShapeType.rect, { x, y: y + 0.22, w: 0.1, h: 1.8, fill: { color: f.accent }, line: { color: f.accent } });
    s3.addText(f.title, { x: x + 0.3, y: y + 0.25, w: 5.3, h: 0.42, fontSize: 16.5, bold: true, color: COLORS.navy, fontFace: "Calibri" });
    s3.addText(f.desc, { x: x + 0.3, y: y + 0.78, w: 5.3, h: 1.25, fontSize: 13, color: COLORS.muted, fontFace: "Calibri" });
  });

  // SLIDE 4: HIRARKI KABID & PIC DAPIL TERISOLASI
  const s4 = pptx.addSlide();
  addSlideHeader(pptx, s4, "03 · Tata Kelola Wilayah", "Hirarki Kabid & Pembagian Tugas PIC Dapil Terisolasi per Kecamatan", 4);

  // Kabid box
  s4.addShape(pptx.ShapeType.roundRect, {
    x: 2.15, y: 1.55, w: 9.0, h: 1.45, fill: { color: COLORS.blueDark }, line: { color: COLORS.blueDark }, rectRadius: 0.15,
  });
  s4.addText("KABID PAUD & DIKMAS / ADMIN DINAS KABUPATEN", {
    x: 2.4, y: 1.72, w: 8.5, h: 0.38, fontSize: 16, bold: true, color: COLORS.goldSoft, align: "center", fontFace: "Calibri",
  });
  s4.addText("Akses penuh memantau SELURUH PKBM di kabupatennya (terisolasi dari kabupaten lain) + membuat & mengatur pembagian kecamatan untuk setiap PIC Dapil langsung dari data resmi Kemendagri.", {
    x: 2.45, y: 2.12, w: 8.4, h: 0.72, fontSize: 12.5, color: COLORS.white, align: "center", fontFace: "Calibri",
  });

  const dapils = [
    {
      name: "PIC DAPIL 1",
      kecs: "Misal: Kec. A, Kec. B, Kec. C, Kec. D",
      desc: "Hanya melihat & memverifikasi PKBM di kecamatan Dapil 1. Tidak dapat membuka data Dapil lain.",
    },
    {
      name: "PIC DAPIL 2",
      kecs: "Misal: Kec. E, Kec. F, Kec. G, Kec. H",
      desc: "Terisolasi khusus kecamatan Dapil 2. Progres verval otomatis terakumulasi ke dashboard Kabid.",
    },
    {
      name: "PIC DAPIL 3 / DST.",
      kecs: "Fleksibel & Dapat Diedit Kapan Saja",
      desc: "Kabid dapat menambah PIC atau menggeser pembagian kecamatan kapan saja sesuai kebutuhan wilayah.",
    },
  ];
  dapils.forEach((d, idx) => {
    const x = 0.65 + idx * 4.1;
    const y = 3.55;
    s4.addShape(pptx.ShapeType.roundRect, {
      x, y, w: 3.85, h: 3.05, fill: { color: COLORS.white }, line: { color: COLORS.blue, width: 1.25 }, rectRadius: 0.15,
    });
    s4.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.25, y: y + 0.25, w: 3.35, h: 0.45, fill: { color: COLORS.skyBg }, line: { color: COLORS.blue, width: 0.5 }, rectRadius: 0.1,
    });
    s4.addText(d.name, { x: x + 0.25, y: y + 0.3, w: 3.35, h: 0.35, fontSize: 14, bold: true, color: COLORS.blueDark, align: "center", fontFace: "Calibri" });
    s4.addText(d.kecs, { x: x + 0.25, y: y + 0.88, w: 3.35, h: 0.6, fontSize: 12.5, bold: true, color: COLORS.navy, fontFace: "Calibri" });
    s4.addText(d.desc, { x: x + 0.25, y: y + 1.55, w: 3.35, h: 1.25, fontSize: 12, color: COLORS.muted, fontFace: "Calibri" });
  });

  // SLIDE 5: JALUR GANDA (LMS + NON-LMS)
  const s5 = pptx.addSlide();
  addSlideHeader(pptx, s5, "04 · Cakupan Menyeluruh", "Mencakup 100% PKBM di Kabupaten: Terintegrasi LMS & Upload Manual", 5);

  s5.addShape(pptx.ShapeType.roundRect, { x: 0.65, y: 1.6, w: 5.85, h: 4.9, fill: { color: COLORS.white }, line: { color: COLORS.blue, width: 1.5 }, rectRadius: 0.16 });
  s5.addText("JALUR 1 · TERINTEGRASI LMS SIPUT", { x: 0.95, y: 1.85, w: 5.25, h: 0.4, fontSize: 15, bold: true, color: COLORS.blueDark, fontFace: "Calibri" });
  s5.addText(
    "• Operator PKBM impor Excel Dapodik langsung ke sistem.\n\n" +
    "• Warga belajar atau operator PKBM mengunggah 4 berkas wajib (KK, Akta/KTP, Ijazah, Surat Pindah).\n\n" +
    "• Data otomatis tersinkron real-time ke Portal Dinas & PIC Dapil sesuai kecamatan PKBM.\n\n" +
    "• Jika ada kekurangan berkas, catatan perbaikan dari Dinas langsung diterima operator PKBM.",
    { x: 0.95, y: 2.4, w: 5.25, h: 3.8, fontSize: 13.5, color: COLORS.text, fontFace: "Calibri" },
  );

  s5.addShape(pptx.ShapeType.roundRect, { x: 6.83, y: 1.6, w: 5.85, h: 4.9, fill: { color: COLORS.white }, line: { color: COLORS.emerald, width: 1.5 }, rectRadius: 0.16 });
  s5.addText("JALUR 2 · UPLOAD MANUAL (PKBM NON-LMS)", { x: 7.13, y: 1.85, w: 5.25, h: 0.4, fontSize: 15, bold: true, color: COLORS.emerald, fontFace: "Calibri" });
  s5.addText(
    "• Dirancang khusus bagi PKBM yang belum menggunakan LMS agar tidak ada lembaga tertinggal.\n\n" +
    "• Petugas Dinas dapat mengunggah data nominatif warga belajar dari Excel langsung di Portal Dinas.\n\n" +
    "• Tersedia checklist pemeriksaan berkas fisik (KK, Akta/KTP, Ijazah, Surat Pindah) & catatan verval.\n\n" +
    "• Hasil verval otomatis tergabung dalam rekapitulasi kabupaten & Berita Acara resmi.",
    { x: 7.13, y: 2.4, w: 5.25, h: 3.8, fontSize: 13.5, color: COLORS.text, fontFace: "Calibri" },
  );

  // SLIDE 6: BERITA ACARA RESMI
  const s6 = pptx.addSlide();
  addSlideHeader(pptx, s6, "05 · Pelaporan & Akuntabilitas", "Penerbitan Berita Acara Verval Resmi (Siap Cetak PDF) & Arsip Digital", 6);
  const baItems = [
    { t: "Berita Acara per PKBM", d: "Menampilkan identitas PKBM (Nama, NPSN, Wilayah), jumlah warga belajar Paket A/B/C, jumlah data Dapodik, berkas lengkap, lolos verval, serta catatan resmi." },
    { t: "Rekapitulasi Tingkat Kabupaten/Kota", d: "Merangkum seluruh PKBM di kabupaten dalam satu dokumen resmi untuk laporan pimpinan Dinas & kesiapan audit BOSP." },
    { t: "Arsip & Monitoring Penerbitan BA", d: "Pantau PKBM mana saja yang Berita Acaranya sudah diterbitkan, masih draf, atau belum dibuat — dapat dicetak ulang kapan saja." },
  ];
  baItems.forEach((item, idx) => {
    const y = 1.6 + idx * 1.65;
    s6.addShape(pptx.ShapeType.roundRect, { x: 0.65, y, w: 12.03, h: 1.4, fill: { color: COLORS.white }, line: { color: COLORS.border, width: 1 }, rectRadius: 0.14 });
    s6.addShape(pptx.ShapeType.roundRect, { x: 0.9, y: y + 0.35, w: 0.7, h: 0.7, fill: { color: COLORS.goldSoft }, line: { color: COLORS.gold, width: 0.75 }, rectRadius: 0.12 });
    s6.addText(`0${idx + 1}`, { x: 0.9, y: y + 0.45, w: 0.7, h: 0.5, fontSize: 18, bold: true, color: "B45309", align: "center", fontFace: "Calibri" });
    s6.addText(item.t, { x: 1.85, y: y + 0.2, w: 10.5, h: 0.38, fontSize: 16.5, bold: true, color: COLORS.navy, fontFace: "Calibri" });
    s6.addText(item.d, { x: 1.85, y: y + 0.62, w: 10.5, h: 0.65, fontSize: 13, color: COLORS.muted, fontFace: "Calibri" });
  });

  // SLIDE 7: ALUR IMPLEMENTASI
  const s7 = pptx.addSlide();
  addSlideHeader(pptx, s7, "06 · Rencana Implementasi", "Langkah Cepat Penerapan di Dinas Pendidikan (Siap Pakai Berbasis Cloud)", 7);
  const steps = [
    { step: "TAHAP 1", time: "Hari 1", title: "Aktivasi Akun Kabid & PIC Dapil", desc: "Pendaftaran di pkbm.siput.id/dinas/registrasi, aktivasi Kabid, lalu pemetaan PIC Dapil per kecamatan." },
    { step: "TAHAP 2", time: "Hari 2–5", title: "Sosialisasi & Sinkronisasi PKBM", desc: "Pendampingan operator PKBM (daring/luring) untuk unggah data Dapodik & 4 berkas wajib." },
    { step: "TAHAP 3", time: "Minggu 2+", title: "Verval PIC Dapil & Cetak BA", desc: "PIC Dapil memverifikasi kecamatannya, Kabid memantau se-kabupaten, dan menerbitkan Berita Acara PDF." },
  ];
  steps.forEach((st, idx) => {
    const x = 0.65 + idx * 4.1;
    s7.addShape(pptx.ShapeType.roundRect, { x, y: 1.7, w: 3.85, h: 4.65, fill: { color: COLORS.white }, line: { color: COLORS.border, width: 1 }, rectRadius: 0.16 });
    s7.addShape(pptx.ShapeType.roundRect, { x: x + 0.25, y: 1.95, w: 1.5, h: 0.38, fill: { color: COLORS.blueDark }, line: { color: COLORS.blueDark }, rectRadius: 0.1 });
    s7.addText(st.step, { x: x + 0.25, y: 2.0, w: 1.5, h: 0.28, fontSize: 11, bold: true, color: COLORS.white, align: "center", fontFace: "Calibri" });
    s7.addText(st.time, { x: x + 1.9, y: 1.98, w: 1.7, h: 0.32, fontSize: 12, bold: true, color: COLORS.gold, align: "right", fontFace: "Calibri" });
    s7.addText(st.title, { x: x + 0.25, y: 2.55, w: 3.35, h: 0.75, fontSize: 17, bold: true, color: COLORS.navy, fontFace: "Calibri" });
    s7.addText(st.desc, { x: x + 0.25, y: 3.45, w: 3.35, h: 2.4, fontSize: 13.5, color: COLORS.muted, fontFace: "Calibri" });
  });

  // SLIDE 8: PENUTUP & KONTAK
  const s8 = pptx.addSlide();
  s8.background = { color: "1E3A8A" };
  s8.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.28, h: 7.5, fill: { color: COLORS.gold }, line: { color: COLORS.gold } });
  s8.addText("SIAP MENDUKUNG DIGITALISASI VERVAL PKBM DI WILAYAH ANDA", {
    x: 0.85, y: 1.0, w: 11.5, h: 0.4, fontSize: 12, bold: true, color: COLORS.goldSoft, fontFace: "Calibri", charSpacing: 1.5,
  });
  s8.addText("Jadwalkan Demo & Uji Coba Gratis\nPortal Verval Dinas Pendidikan", {
    x: 0.85, y: 1.55, w: 11.5, h: 1.5, fontSize: 34, bold: true, color: COLORS.white, fontFace: "Calibri",
  });
  s8.addShape(pptx.ShapeType.roundRect, {
    x: 0.85, y: 3.45, w: 11.5, h: 2.6, fill: { color: "1E40AF" }, line: { color: "60A5FA", width: 1 }, rectRadius: 0.16,
  });
  s8.addText(
    "• Pengajuan Akun Dinas (Kabid) :  https://pkbm.siput.id/dinas/registrasi\n" +
    "• Login Portal Dinas           :  https://pkbm.siput.id/dinas/login\n" +
    "• Narahubung / PIC             :  [Nama Narahubung Anda]\n" +
    "• WhatsApp / Telepon           :  [Nomor WhatsApp Anda]\n" +
    "• Email Resmi                  :  [Email Resmi Anda]",
    { x: 1.2, y: 3.75, w: 10.8, h: 2.05, fontSize: 15, color: COLORS.white, fontFace: "Calibri", lineSpacingMultiple: 1.3 },
  );
  s8.addText("Terima Kasih — Tim SIPUT PKBM · Rasyatech Digital Zenith", {
    x: 0.85, y: 6.55, w: 11.5, h: 0.45, fontSize: 13, bold: true, color: COLORS.goldSoft, fontFace: "Calibri",
  });

  await pptx.writeFile({ fileName: OUT_PPTX });
  console.log("PPTX created:", OUT_PPTX);
}

function buildProposalHtml() {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Proposal Penawaran Verval Dinas PKBM — SIPUT PKBM</title>
  <style>
    @page { size: A4; margin: 16mm 16mm 18mm 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Segoe UI", Calibri, Arial, sans-serif;
      color: #1e293b;
      line-height: 1.55;
      font-size: 10.5pt;
      margin: 0;
      padding: 0;
    }
    .cover {
      background: linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 55%, #3730a3 100%);
      color: #ffffff;
      padding: 30px 28px;
      border-radius: 14px;
      border-left: 8px solid #f59e0b;
      margin-bottom: 20px;
    }
    .cover .eyebrow {
      font-size: 9pt;
      font-weight: 800;
      letter-spacing: 1.6px;
      text-transform: uppercase;
      color: #fde68a;
      margin: 0 0 8px 0;
    }
    .cover h1 {
      font-size: 20pt;
      line-height: 1.25;
      margin: 0 0 10px 0;
      font-weight: 800;
    }
    .cover p {
      margin: 0;
      font-size: 10.5pt;
      color: #dbeafe;
    }
    .to-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 12px 16px;
      margin-bottom: 18px;
      font-size: 10pt;
    }
    h2 {
      font-size: 13pt;
      color: #1d4ed8;
      border-bottom: 2px solid #dbeafe;
      padding-bottom: 4px;
      margin: 18px 0 8px 0;
      page-break-after: avoid;
    }
    p { margin: 0 0 8px 0; }
    ul, ol { margin: 4px 0 10px 0; padding-left: 20px; }
    li { margin-bottom: 4px; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0 14px 0;
      font-size: 9.5pt;
    }
    th {
      background: #1d4ed8;
      color: #ffffff;
      text-align: left;
      padding: 8px 10px;
      font-weight: 700;
    }
    td {
      border: 1px solid #cbd5e1;
      padding: 7px 10px;
      vertical-align: top;
    }
    tr:nth-child(even) td { background: #f8fafc; }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin: 10px 0 14px 0;
    }
    .card {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 12px 14px;
      background: #ffffff;
      page-break-inside: avoid;
    }
    .card.blue { border-top: 4px solid #2563eb; background: #eff6ff; }
    .card.green { border-top: 4px solid #059669; background: #ecfdf5; }
    .card h3 {
      margin: 0 0 6px 0;
      font-size: 10.5pt;
      color: #0f172a;
    }
    .flow {
      display: flex;
      gap: 8px;
      margin: 10px 0 14px 0;
      page-break-inside: avoid;
    }
    .flow-step {
      flex: 1;
      border: 1px solid #bfdbfe;
      background: #eff6ff;
      border-radius: 10px;
      padding: 10px;
      text-align: center;
      font-size: 9pt;
    }
    .flow-step strong {
      display: block;
      color: #1d4ed8;
      margin-bottom: 4px;
      font-size: 9.5pt;
    }
    .cta-box {
      background: #fffbeb;
      border: 1px solid #fcd34d;
      border-left: 5px solid #f59e0b;
      border-radius: 10px;
      padding: 12px 16px;
      margin: 14px 0;
      page-break-inside: avoid;
    }
    .sign-box {
      margin-top: 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-top: 1px solid #cbd5e1;
      padding-top: 12px;
      page-break-inside: avoid;
      font-size: 9.5pt;
    }
    .page-break { page-break-before: always; }
  </style>
</head>
<body>
  <div class="cover">
    <p class="eyebrow">PROPOSAL PENAWARAN · SIPUT PKBM · RASYATECH DIGITAL ZENITH</p>
    <h1>Sistem Digital Verifikasi &amp; Validasi (Verval) Administrasi Warga Belajar PKBM &amp; Kelayakan BOSP</h1>
    <p>Portal Verval Wilayah Dinas Pendidikan berbasis Hirarki Kabid &amp; PIC Dapil per Kecamatan (Data Resmi Kemendagri)</p>
  </div>

  <div class="to-box">
    <strong>Kepada Yth.</strong><br/>
    Kepala Dinas Pendidikan dan Kebudayaan <strong>[Nama Kabupaten/Kota]</strong><br/>
    u.p. Kepala Bidang PAUD dan Pendidikan Masyarakat (Dikmas)<br/>
    di Tempat
  </div>

  <h2>1. Latar Belakang</h2>
  <p>Penyelenggaraan Pendidikan Kesetaraan (Paket A, Paket B, dan Paket C) pada Pusat Kegiatan Belajar Masyarakat (PKBM) memerlukan pengawasan administratif yang akurat, transparan, dan akuntabel — khususnya untuk validasi data warga belajar pada Dapodik serta penentuan kelayakan penerima <strong>Bantuan Operasional Satuan Pendidikan (BOSP)</strong>.</p>
  <p>Dalam praktiknya, proses verval di lapangan sering terkendala pemeriksaan berkas fisik yang masih manual, risiko selisih data Dapodik tanpa dokumen pendukung, belum adanya pembagian wilayah tugas verifikator per Dapil/Kecamatan yang terisolasi, serta penyusunan Berita Acara (BA) yang memakan waktu lama.</p>

  <h2>2. Solusi &amp; Manfaat Utama bagi Dinas Pendidikan</h2>
  <ul>
    <li><strong>Akurasi &amp; Akuntabilitas BOSP:</strong> Memastikan setiap warga belajar calon penerima BOSP memiliki identitas valid (NIK, No. KK, NISN, Nama Ibu Kandung), memenuhi <em>cut-off</em> tanggal masuk Dapodik (31 Agustus), dan dilengkapi 4 berkas wajib (KK, Akta/KTP, Ijazah Terakhir, Surat Pindah).</li>
    <li><strong>Pembagian Tugas Terisolasi (Kabid &amp; PIC Dapil):</strong> Kabid memantau <strong>seluruh PKBM se-kabupaten</strong>, sedangkan setiap <strong>PIC Dapil</strong> hanya mengakses PKBM pada kecamatan wilayah tugasnya saja.</li>
    <li><strong>Mencakup 100% PKBM (LMS &amp; Non-LMS):</strong> Terintegrasi otomatis dengan PKBM pengguna LMS SIPUT sekaligus menyediakan jalur <strong>Upload Manual (Non-LMS)</strong> via Excel.</li>
    <li><strong>Penerbitan Berita Acara Resmi (PDF):</strong> Rekap hasil verval per PKBM maupun tingkat Kabupaten/Kota siap cetak menjadi Berita Acara resmi lengkap dengan arsip digital.</li>
  </ul>

  <h2>3. Fitur Utama Portal Dinas — SIPUT PKBM</h2>
  <table>
    <thead>
      <tr>
        <th style="width: 30%;">Modul / Fitur</th>
        <th>Fungsi &amp; Manfaat bagi Dinas Pendidikan</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Dashboard KPI Wilayah Real-Time</strong></td>
        <td>Menampilkan total PKBM aktif, sebaran warga belajar Paket A/B/C, jumlah data Dapodik, kelengkapan berkas, selisih tanpa berkas, pemenuhan <em>cut-off</em>, dan persentase lolos verval.</td>
      </tr>
      <tr>
        <td><strong>Hirarki Kabid &amp; PIC Dapil</strong></td>
        <td>Kabid mengatur pembagian kecamatan per PIC Dapil menggunakan daftar kecamatan resmi Kemendagri. Data antar-kabupaten dan antar-dapil terisolasi secara ketat.</td>
      </tr>
      <tr>
        <td><strong>Inspeksi 4 Berkas Wajib</strong></td>
        <td>Pratinjau langsung KK, Akta/KTP, Ijazah Terakhir, dan Surat Pindah. Status verval (<em>Menunggu Dinas / Lolos Verval / Perlu Perbaikan</em>) + catatan langsung diterima operator PKBM.</td>
      </tr>
      <tr>
        <td><strong>Jalur Ganda (LMS + Non-LMS)</strong></td>
        <td>PKBM pengguna LMS tersinkron otomatis; PKBM non-LMS tetap bisa diunggah manual lewat Excel dengan checklist verifikasi berkas fisik.</td>
      </tr>
      <tr>
        <td><strong>Berita Acara Resmi &amp; Arsip</strong></td>
        <td>Cetak Berita Acara PDF per PKBM dan Rekapitulasi Kabupaten/Kota lengkap dengan nomor surat, pejabat penandatangan, serta monitoring PKBM yang belum diterbitkan BA-nya.</td>
      </tr>
      <tr>
        <td><strong>Batas Privasi Data</strong></td>
        <td>Portal Dinas khusus memeriksa kelayakan administrasi &amp; berkas BOSP tanpa mencampuri nilai akademik maupun presensi KBM harian lembaga.</td>
      </tr>
    </tbody>
  </table>

  <div class="page-break"></div>

  <h2>4. Tata Kelola Wilayah: Isolasi Kabid &amp; PIC Dapil</h2>
  <div class="grid-2">
    <div class="card blue">
      <h3>Kabid PAUD &amp; Dikmas (Admin Dinas Kabupaten)</h3>
      <ul>
        <li>Memantau <strong>seluruh PKBM</strong> dalam satu Kabupaten/Kota secara <em>real-time</em>.</li>
        <li>Membuat akun <strong>PIC Dapil</strong> dan memilih/menggeser daftar kecamatan tugas per Dapil kapan saja.</li>
        <li>Menerbitkan Berita Acara Rekapitulasi tingkat Kabupaten/Kota.</li>
      </ul>
    </div>
    <div class="card green">
      <h3>PIC Dapil (Verifikator per Kecamatan)</h3>
      <ul>
        <li>Terisolasi penuh hanya pada <strong>kabupaten &amp; kecamatan tugasnya</strong> (mis. Dapil 1: Kec. A, B, C, D; Dapil 2: Kec. E, F, G, H).</li>
        <li>Memeriksa 4 berkas wajib, memberi status verval, dan mengirim catatan perbaikan ke operator PKBM.</li>
        <li>Hasil verval otomatis terakumulasi ke dashboard Kabid.</li>
      </ul>
    </div>
  </div>

  <h2>5. Alur Implementasi Singkat</h2>
  <div class="flow">
    <div class="flow-step">
      <strong>1. Aktivasi Kabid</strong>
      Daftar di <code>/dinas/registrasi</code> &amp; login di <code>/dinas/login</code> (Hari 1)
    </div>
    <div class="flow-step">
      <strong>2. Pemetaan PIC Dapil</strong>
      Kabid membagi kecamatan resmi Kemendagri ke tiap PIC Dapil (Hari 1)
    </div>
    <div class="flow-step">
      <strong>3. Sinkronisasi PKBM</strong>
      PKBM LMS otomatis sinkron + impor Excel untuk PKBM Non-LMS (Hari 2–5)
    </div>
    <div class="flow-step">
      <strong>4. Verval &amp; Cetak BA</strong>
      PIC Dapil verifikasi berkas, Kabid pantau &amp; cetak BA resmi PDF (Minggu 2+)
    </div>
  </div>

  <h2>6. Skema Kerja Sama &amp; Uji Coba (Pilot Project)</h2>
  <div class="cta-box">
    <strong>Penawaran Khusus untuk Dinas Pendidikan Kabupaten/Kota:</strong>
    <ul>
      <li><strong>Sesi Demo &amp; Simulasi Langsung (Gratis):</strong> Presentasi sistem langsung di hadapan Kabid dan tim verifikator (tatap muka atau <em>online meeting</em>).</li>
      <li><strong>Program <em>Pilot Project</em> Wilayah:</strong> Aktivasi akun Kabid dan PIC Dapil berbasis <em>cloud</em> tanpa biaya instalasi server — langsung siap pakai dari laptop maupun ponsel.</li>
      <li><strong>Pendampingan Penuh:</strong> Dukungan teknis bagi tim Dinas Pendidikan dan sosialisasi kepada operator PKBM se-kabupaten.</li>
    </ul>
  </div>

  <h2>7. Penutup</h2>
  <p>Demikian proposal penawaran ini kami sampaikan. Besar harapan kami dapat menjadwalkan sesi pemaparan dan demonstrasi langsung <strong>Portal Verval Wilayah Dinas Pendidikan — SIPUT PKBM</strong> bersama Bapak/Ibu beserta jajaran Bidang PAUD &amp; Dikmas. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.</p>

  <div class="sign-box">
    <div>
      <strong>Portal Pendaftaran Dinas:</strong> https://pkbm.siput.id/dinas/registrasi<br/>
      <strong>Portal Login Dinas:</strong> https://pkbm.siput.id/dinas/login<br/>
      <strong>Narahubung:</strong> Ismanto S. Juliansyah, SE<br/>
      <strong>WhatsApp / Email:</strong> 087713737477 · adminrasyatech@gmail.com
    </div>
    <div style="text-align: right;">
      Hormat kami,<br/><br/><br/>
      <strong>Tim SIPUT PKBM</strong><br/>
      Rasyatech Digital Zenith
    </div>
  </div>
</body>
</html>`;
}

async function launchBrowser() {
  for (const opts of [
    { headless: true, channel: "msedge" },
    { headless: true, channel: "chrome" },
    { headless: true },
  ]) {
    try {
      return await chromium.launch(opts);
    } catch {
      // try next browser channel
    }
  }
  throw new Error("Tidak menemukan browser Edge/Chrome/Chromium untuk membuat PDF.");
}

async function buildPdf() {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(buildProposalHtml(), { waitUntil: "networkidle" });
    await page.pdf({
      path: OUT_PDF,
      format: "A4",
      printBackground: true,
      margin: { top: "14mm", right: "14mm", bottom: "16mm", left: "14mm" },
    });
    console.log("PDF created:", OUT_PDF);
  } finally {
    await browser.close();
  }
}

await buildPptx();
await buildPdf();
