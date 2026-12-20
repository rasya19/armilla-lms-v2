import fs from "node:fs";
import path from "node:path";
import PptxGenJS from "pptxgenjs";

const BASE_DIR = path.resolve(process.cwd(), "docs/panduan-sosialisasi");
const SS_DIR = path.join(BASE_DIR, "screenshots");
const OUT_PPTX = path.join(BASE_DIR, "Panduan-Sosialisasi-SIPUT-PKBM.pptx");

const NAVY = "0B2545";
const SKY = "0284C7";
const TEAL = "0F766E";
const AMBER = "F59E0B";
const SLATE = "334155";
const MUTED = "64748B";
const LIGHT_BG = "F8FAFC";
const CARD_BG = "FFFFFF";
const BORDER = "CBD5E1";

const SLIDES = [
  {
    file: "00a-landing-utama.png",
    section: "TAHAP AWAL · PENDAFTARAN",
    accent: AMBER,
    title: "1. Domain Utama pkbm.siput.id (Khusus Pendaftaran)",
    subtitle: "PENTING: Domain utama pkbm.siput.id digunakan untuk mendaftarkan PKBM baru — bukan tempat login harian.",
    steps: [
      "Buka browser dan kunjungi domain utama https://pkbm.siput.id.",
      "Klik tombol 'Daftar PKBM' atau 'Coba Gratis' untuk mendaftarkan lembaga Anda.",
      "Catatan penting: setelah terdaftar, jangan login di pkbm.siput.id — gunakan subdomain khusus lembaga Anda.",
    ],
    highlight: "Banyak operator keliru mencoba login di domain utama. Setiap PKBM mendapat alamat subdomain sendiri agar data terpisah & aman!",
  },
  {
    file: "00b-form-pendaftaran-subdomain.png",
    section: "TAHAP AWAL · SUBDOMAIN",
    accent: AMBER,
    title: "2. Form Pendaftaran & Pembuatan Subdomain PKBM",
    subtitle: "Isi identitas PKBM — alamat subdomain (namapkbm.pkbm.siput.id) otomatis terbentuk.",
    steps: [
      "Isi Nama PKBM, NPSN, Email Admin, No. WhatsApp, serta pilih Wilayah (Provinsi → Kab/Kota → Kecamatan).",
      "Periksa kolom Subdomain yang otomatis terisi dari nama PKBM (contoh: armillanusa.pkbm.siput.id).",
      "Buat Kata Sandi Admin lalu kirim pendaftaran — akun & portal subdomain PKBM Anda segera aktif.",
    ],
    highlight: "Catat & simpan alamat subdomain lembaga Anda (contoh: namapkbm.pkbm.siput.id) untuk dibagikan ke Tutor & Warga Belajar.",
  },
  {
    file: "00c-portal-subdomain-sekolah.png",
    section: "TAHAP AWAL · PORTAL LEMBAGA",
    accent: SKY,
    title: "3. Portal Subdomain Resmi Lembaga Anda",
    subtitle: "Inilah alamat utama harian PKBM Anda: namapkbm.pkbm.siput.id",
    steps: [
      "Buka alamat subdomain lembaga Anda di browser (contoh: sandbox.pkbm.siput.id).",
      "Dari halaman ini, Admin & Tutor klik 'Masuk Admin/Tutor' (/login), sedangkan Siswa klik 'Portal Belajar' (/lms/login).",
      "Tersedia juga tombol 'Daftar PPDB Online' untuk calon warga belajar baru.",
    ],
    highlight: "Bookmark alamat subdomain ini di browser laptop & HP agar seluruh civitas PKBM selalu masuk lewat pintu yang benar.",
  },
  {
    file: "01-login-portal.png",
    section: "AKSES PORTAL",
    accent: SKY,
    title: "Login Portal Sekolah SIPUT PKBM",
    subtitle: "Satu alamat subdomain lembaga untuk Admin, Tutor, dan Warga Belajar.",
    steps: [
      "Buka alamat portal lembaga (contoh: nama-pkbm.pkbm.siput.id/login).",
      "Pilih peran masuk (Admin Sekolah / Guru & Tutor), lalu masukkan email & kata sandi.",
      "Klik tombol Masuk untuk membuka dashboard sesuai hak akses.",
    ],
    highlight: "Mendukung pemulihan kata sandi (Lupa Password) dan sesi login aman berbasis cookie terenkripsi.",
  },
  {
    file: "02-dashboard-admin.png",
    section: "RINGKASAN EKSEKUTIF",
    accent: SKY,
    title: "Dashboard Utama Admin PKBM",
    subtitle: "Pantau seluruh operasional lembaga secara real-time dalam satu layar.",
    steps: [
      "Lihat ringkasan cepat: Total Siswa Aktif, Guru Aktif, Rata-rata Nilai, dan Pendaftar PPDB.",
      "Ikuti checklist 'Panduan Mulai Cepat' 4 langkah untuk setup lembaga baru.",
      "Gunakan sidebar kiri yang terkelompok (Master Data, KBM, Ujian CBT, Administrasi).",
    ],
    highlight: "Tampilan responsif untuk laptop operator maupun layar HP (mobile-friendly).",
  },
  {
    file: "03-data-siswa.png",
    section: "MASTER DATA",
    accent: TEAL,
    title: "Manajemen Data Siswa (Warga Belajar)",
    subtitle: "Kelola data siswa aktif, impor massal Dapodik, hingga unduh Excel.",
    steps: [
      "Tambah siswa satuan (+ Tambah Siswa) atau impor massal dari file Excel (Impor Siswa).",
      "Unduh rekap data siswa aktif lengkap ke format .xlsx lewat tombol Download Excel.",
      "Pantau status login portal siswa, reset password, atau kirim pengingat via WhatsApp.",
    ],
    highlight: "Data alumni terpisah otomatis ke menu Alumni sehingga daftar siswa aktif tetap bersih.",
  },
  {
    file: "04-data-tutor.png",
    section: "MASTER DATA",
    accent: TEAL,
    title: "Data Tutor & Pengampu Mata Pelajaran",
    subtitle: "Penugasan tutor fleksibel — mendukung satu tutor mengampu lebih dari satu mapel.",
    steps: [
      "Klik + Tambah Guru untuk mendaftarkan tutor beserta NUPTK, email, dan nomor WA.",
      "Pilih satu atau beberapa mata pelajaran yang diampu dari dropdown standar sistem.",
      "Buat akun login tutor agar tutor dapat mengakses absensi, KBM, CBT, dan input nilai.",
    ],
    highlight: "Solusi praktis bagi PKBM yang memiliki keterbatasan jumlah tutor per mata pelajaran.",
  },
  {
    file: "05-rombel-kelas.png",
    section: "MASTER DATA",
    accent: TEAL,
    title: "Manajemen Rombel & Penempatan Kelas",
    subtitle: "Pengelolaan kelas Paket A, Paket B, dan Paket C beserta wali kelas.",
    steps: [
      "Buat rombel standar Kesetaraan (Kelas 1–6 Paket A, 7–9 Paket B, 10–12 Paket C IPA/IPS).",
      "Tetapkan Wali Kelas untuk setiap rombel agar terhubung ke tanda tangan E-Raport.",
      "Tempatkan warga belajar ke rombel secara massal dari menu Data Siswa atau Rombel.",
    ],
    highlight: "Memudahkan pemisahan rombel Paket C IPA dan Paket C IPS sejak awal tahun ajaran.",
  },
  {
    file: "06-mapel-skk.png",
    section: "MASTER DATA",
    accent: TEAL,
    title: "Mata Pelajaran & Bobot SKK",
    subtitle: "Preset mapel kesetaraan bawaan sistem + bobot SKK Permendikbudristek No. 12/2024.",
    steps: [
      "Filter daftar mapel berdasarkan Paket A, Paket B, Paket C IPA, atau Paket C IPS.",
      "Klik 'Lengkapi Mapel Standar' untuk menambahkan mapel baku + KKM tanpa duplikasi.",
      "Jika ada mapel ganda dari data lama, gunakan tombol 'Rapikan & Hapus Ganda' sekali klik.",
    ],
    highlight: "Menjaga konsistensi nama mapel dari KBM, CBT, E-Raport, hingga Transkrip Ijazah.",
  },
  {
    file: "07-presensi-siswa.png",
    section: "KBM & PRESENSI",
    accent: SKY,
    title: "Presensi Siswa Grid Kalender Bulanan",
    subtitle: "Klik cepat status Hadir (H), Sakit (S), Izin (I), dan Alpa (A) tanggal 1–31.",
    steps: [
      "Pilih Kelas/Rombel, Bulan, dan Tahun pada filter di bagian atas.",
      "Klik cepat sel tanggal untuk mengisi atau mengubah status H / S / I / A tiap siswa.",
      "Rekap total H, S, I, A terhitung otomatis dan langsung masuk ke halaman E-Raport.",
    ],
    highlight: "Tanpa wajib isi materi per pertemuan — proses absensi harian jadi sangat cepat.",
  },
  {
    file: "08-absensi-tutor.png",
    section: "KBM & PRESENSI",
    accent: SKY,
    title: "Absensi Tutor & Estimasi Honor Otomatis",
    subtitle: "Grid kehadiran bulanan tutor terhubung ke rekap honor per pertemuan.",
    steps: [
      "Catat kehadiran tutor pada grid kalender bulanan (H / S / I / A) dengan satu klik.",
      "Sistem otomatis menghitung total kehadiran valid/disetujui per tutor setiap bulan.",
      "Rekap kehadiran tersambung ke perhitungan Estimasi Honor Tutor (skema per pertemuan).",
    ],
    highlight: "Transparan, akurat, dan memangkas waktu rekap honor bulanan bendahara PKBM.",
  },
  {
    file: "09-bank-modul.png",
    section: "KBM & BAHAN AJAR",
    accent: SKY,
    title: "Bank Modul & E-Modul Kesetaraan",
    subtitle: "Distribusi bahan ajar Paket A, B, dan C yang bisa dibaca langsung di aplikasi.",
    steps: [
      "Aktifkan katalog e-modul kesetaraan nasional atau unggah modul buatan tutor sendiri.",
      "Warga belajar dapat membuka dan membaca isi modul langsung di modal pratinjau portal.",
      "Tersedia tombol 'Buka di Tab Baru / Unduh' sebagai opsi cadangan bila dibutuhkan.",
    ],
    highlight: "Mendukung pembelajaran tatap muka, tutorial, maupun belajar mandiri warga belajar.",
  },
  {
    file: "10-cbt-bank-soal.png",
    section: "UJIAN ONLINE CBT",
    accent: SKY,
    title: "Ujian CBT, Bank Soal & Esai",
    subtitle: "Pelaksanaan UTS, ASAS/UAS, hingga UPK secara daring di HP maupun laptop.",
    steps: [
      "Susun soal Pilihan Ganda maupun Esai di Bank Soal atau impor massal dari dokumen.",
      "Atur jadwal ujian, durasi, serta kode token akses (gunakan kode UPK- untuk ujian akhir).",
      "Pantau pengerjaan & hasil nilai siswa secara real-time di menu Hasil CBT.",
    ],
    highlight: "Nilai ujian CBT langsung siap ditarik ke E-Raport dan perhitungan Transkrip Kelulusan.",
  },
  {
    file: "11-eraport-input.png",
    section: "FITUR UNGGULAN · E-RAPORT",
    accent: AMBER,
    title: "E-Raport Otomatis — Input Nilai",
    subtitle: "Input nilai Mandiri & Simulasi/CBT; Nilai Akhir & Narasi KKTP jadi otomatis.",
    steps: [
      "Pilih Tahun Ajaran, Semester, dan Kelas/Rombel, lalu klik 'Input Nilai' pada baris siswa.",
      "Isi kolom Nilai Mandiri dan Simulasi/CBT — Nilai Akhir & bobot SKK Permen 12/2024 otomatis terisi.",
      "Kosongkan kolom Deskripsi bila ingin narasi Capaian Kompetensi KKTP dibuatkan otomatis.",
    ],
    highlight: "Mapel Paket C IPA/IPS otomatis tersaring bersih tanpa duplikat IPA/IPS terpadu.",
  },
  {
    file: "12-eraport-pratinjau.png",
    section: "FITUR UNGGULAN · E-RAPORT",
    accent: AMBER,
    title: "Pratinjau & Cetak E-Raport Resmi",
    subtitle: "Format Kurikulum Merdeka Pendidikan Kesetaraan siap cetak PDF/Printer.",
    steps: [
      "Pindah ke tab 'Raport Digital' untuk melihat status tiap siswa (Simpan Draf / Siap Cetak).",
      "Klik 'Pratinjau' untuk memeriksa Kop Lembaga, identitas, tabel SKK, nilai, P5, dan kehadiran.",
      "Klik 'Cetak' untuk mencetak rapor satuan/massal atau 'Terbitkan' agar muncul di portal siswa.",
    ],
    highlight: "Titi mangsa, kop surat, dan tanda tangan Kepala PKBM & Wali Kelas tertata rapi otomatis.",
  },
  {
    file: "13-leger-raport.png",
    section: "FITUR UNGGULAN · LEGER NILAI",
    accent: AMBER,
    title: "Leger Nilai Semester Otomatis",
    subtitle: "Rekap nilai satu kelas lengkap dengan Jumlah, Rata-rata, dan Peringkat.",
    steps: [
      "Buka tab 'Leger Raport' di dalam menu E-Raport setelah nilai semester tersimpan.",
      "Sistem otomatis menyusun matriks seluruh siswa & seluruh mapel beserta peringkat (#1, #2, dst.).",
      "Klik 'Cetak Leger' untuk dialog cetak langsung atau 'Export Excel' untuk arsip sekolah.",
    ],
    highlight: "Tidak perlu lagi menyalin nilai ke rumus Excel terpisah — bebas risiko salah hitung.",
  },
  {
    file: "14-leger-1-6-upk.png",
    section: "FITUR UNGGULAN · KELULUSAN",
    accent: AMBER,
    title: "Leger Semester 1–6 & Nilai UPK",
    subtitle: "Gabungkan nilai rapor 6 semester + Nilai UPK (bobot otomatis 60% : 40%).",
    steps: [
      "Masuk menu Administrasi → SKL, lalu buka tab 'Leger 1-6' untuk kelas akhir (Kls 6 / 9 / 12).",
      "Nilai rapor tiap semester ditarik otomatis; lengkapi nilai pindahan (bila ada) dan Nilai UPK.",
      "Klik 'Simpan Leger Semester 1–6' — sistem langsung menghitung Nilai Akhir Transkrip.",
    ],
    highlight: "Mendukung input nilai konversi leger pindahan untuk warga belajar mutasi.",
  },
  {
    file: "15-skl-otomatis.png",
    section: "FITUR UNGGULAN · KELULUSAN",
    accent: AMBER,
    title: "Surat Keterangan Kelulusan (SKL) Otomatis",
    subtitle: "Terbitkan SKL resmi bertanda LULUS lengkap dengan rekap nilai akhir.",
    steps: [
      "Buka tab 'SKL' di menu yang sama, lalu pilih warga belajar kelas akhir.",
      "Atur nomor surat (mendukung penomoran otomatis ke Agenda Surat Keluar) & tanggal terbit.",
      "Pratinjau dokumen SKL lengkap dengan Kop Surat & tanda tangan, lalu klik Cetak SKL.",
    ],
    highlight: "Kepadatan tabel nilai otomatis menyesuaikan jumlah mapel agar muat rapi 1 halaman F4/A4.",
  },
  {
    file: "16-transkrip-nilai.png",
    section: "FITUR UNGGULAN · KELULUSAN",
    accent: AMBER,
    title: "Transkrip Nilai Ijazah Otomatis",
    subtitle: "Leger kelulusan kelas & dokumen Transkrip Nilai resmi siap cetak.",
    steps: [
      "Buka tab 'Transkrip' untuk melihat rekap status kelulusan satu kelas (LULUS / Menunggu Data).",
      "Klik nama siswa untuk memeriksa pratinjau Transkrip (Kelompok Umum, Peminatan, Khusus).",
      "Cetak Transkrip Nilai Ijazah dan aktifkan penerbitan agar warga belajar dapat mengunduhnya.",
    ],
    highlight: "Alur menyambung penuh dari Input Nilai → E-Raport → Leger 1–6 + UPK → SKL & Transkrip.",
  },
  {
    file: "17-keuangan-spp.png",
    section: "ADMINISTRASI LEMBAGA",
    accent: TEAL,
    title: "Keuangan & Administrasi SPP",
    subtitle: "Kelola tagihan SPP warga belajar, cicilan/pelunasan, dan rekap kas.",
    steps: [
      "Buat jenis tagihan SPP/biaya pendidikan per rombel atau per warga belajar.",
      "Catat pembayaran (DP maupun Pelunasan/Lunas) dengan bukti transaksi tercatat rapi.",
      "Pantau rekap pemasukan kas & tunggakan lembaga secara transparan.",
    ],
    highlight: "Warga belajar dapat melihat status tagihan aktif langsung dari Portal Siswa.",
  },
  {
    file: "18-akreditasi-snp.png",
    section: "ADMINISTRASI LEMBAGA",
    accent: TEAL,
    title: "Pemberkasan Akreditasi 8 SNP",
    subtitle: "Arsip digital bukti fisik 8 Standar Nasional Pendidikan siap visitasi.",
    steps: [
      "Pilih standar dari 8 SNP (Standar Isi, Proses, SKL, PTK, Sarpras, Pengelolaan, Pembiayaan, Penilaian).",
      "Unggah atau tautkan dokumen bukti fisik sesuai indikator masing-masing standar.",
      "Pantau persentase kelengkapan berkas akreditasi lembaga secara terpusat.",
    ],
    highlight: "Memudahkan tim akreditasi PKBM menyiapkan dokumen BAN-PDM tanpa tercecer.",
  },
];

async function buildPptx() {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
  pptx.author = "SIPUT PKBM · Rasyatech";
  pptx.company = "Rasyatech";
  pptx.subject = "Panduan & Sosialisasi LMS SIPUT PKBM";
  pptx.title = "Panduan Sosialisasi LMS SIPUT PKBM";

  // =========================================================
  // SLIDE 1: COVER
  // =========================================================
  const cover = pptx.addSlide();
  cover.background = { color: NAVY };

  // Decorative accent bands
  cover.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.18,
    fill: { color: AMBER },
  });
  cover.addShape(pptx.ShapeType.ellipse, {
    x: 9.6,
    y: -1.2,
    w: 5.2,
    h: 5.2,
    fill: { color: SKY, transparency: 78 },
  });
  cover.addShape(pptx.ShapeType.ellipse, {
    x: 8.6,
    y: 4.5,
    w: 4.2,
    h: 4.2,
    fill: { color: AMBER, transparency: 86 },
  });

  // Top badge
  cover.addShape(pptx.ShapeType.roundRect, {
    x: 0.85,
    y: 0.85,
    w: 4.1,
    h: 0.42,
    rectRadius: 0.2,
    fill: { color: SKY, transparency: 75 },
    line: { color: SKY, width: 1 },
  });
  cover.addText("SOSIALISASI & PANDUAN PENGGUNAAN", {
    x: 0.85,
    y: 0.9,
    w: 4.1,
    h: 0.32,
    fontSize: 11,
    bold: true,
    color: "E0F2FE",
    align: "center",
    fontFace: "Segoe UI",
  });

  cover.addText("SIPUT PKBM\nLearning Management System", {
    x: 0.85,
    y: 1.55,
    w: 7.4,
    h: 1.9,
    fontSize: 38,
    bold: true,
    color: "FFFFFF",
    fontFace: "Segoe UI",
    breakLine: true,
  });

  cover.addText(
    "Platform digital terpadu Pendidikan Kesetaraan (Paket A, B & C): dari Master Data, KBM, Presensi Bulanan, Ujian CBT, hingga E-Raport Otomatis, Leger 1–6 + UPK, SKL, dan Transkrip Nilai Ijazah.",
    {
      x: 0.85,
      y: 3.55,
      w: 7.0,
      h: 1.15,
      fontSize: 15,
      color: "CBD5E1",
      fontFace: "Segoe UI",
      lineSpacingMultiple: 1.25,
    },
  );

  // Killer highlights pills
  const pills = [
    "E-Raport Otomatis (Permen 12/2024)",
    "Leger 1–6 + UPK → SKL & Transkrip",
    "Ujian CBT & E-Modul",
    "Presensi Grid Bulanan & Honor",
  ];
  pills.forEach((label, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = 0.85 + col * 3.55;
    const py = 4.95 + row * 0.58;
    cover.addShape(pptx.ShapeType.roundRect, {
      x: px,
      y: py,
      w: 3.38,
      h: 0.44,
      rectRadius: 0.12,
      fill: { color: "1E3A5F" },
      line: { color: "38BDF8", width: 0.8 },
    });
    cover.addText(`✓  ${label}`, {
      x: px + 0.14,
      y: py + 0.06,
      w: 3.1,
      h: 0.32,
      fontSize: 10.5,
      bold: true,
      color: "F8FAFC",
      fontFace: "Segoe UI",
    });
  });

  // Preview image on right
  const dashPath = path.join(SS_DIR, "02-dashboard-admin.png");
  if (fs.existsSync(dashPath)) {
    cover.addShape(pptx.ShapeType.roundRect, {
      x: 8.2,
      y: 1.5,
      w: 4.5,
      h: 3.15,
      rectRadius: 0.14,
      fill: { color: "FFFFFF" },
      shadow: { type: "outer", blur: 12, offset: 4, angle: 45, color: "000000", opacity: 0.35 },
    });
    cover.addImage({
      path: dashPath,
      x: 8.32,
      y: 1.62,
      w: 4.26,
      h: 2.66,
    });
    cover.addText("Tampilan Dashboard Admin SIPUT PKBM", {
      x: 8.32,
      y: 4.32,
      w: 4.26,
      h: 0.25,
      fontSize: 9.5,
      bold: true,
      color: NAVY,
      align: "center",
      fontFace: "Segoe UI",
    });
  }

  cover.addText("pkbm.siput.id  ·  Sandbox PKBM Rasyatech  ·  Panduan Sosialisasi", {
    x: 0.85,
    y: 6.75,
    w: 11.6,
    h: 0.35,
    fontSize: 11,
    color: "94A3B8",
    fontFace: "Segoe UI",
  });

  // =========================================================
  // SLIDE 2: AGENDA & ALUR TERPADU
  // =========================================================
  const agenda = pptx.addSlide();
  agenda.background = { color: LIGHT_BG };
  agenda.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 1.05, fill: { color: NAVY } });
  agenda.addText("ALUR KERJA TERPADU SIPUT PKBM", {
    x: 0.65,
    y: 0.2,
    w: 10,
    h: 0.32,
    fontSize: 11,
    bold: true,
    color: AMBER,
    fontFace: "Segoe UI",
  });
  agenda.addText("4 Pilar Digitalisasi Operasional & Akademik PKBM", {
    x: 0.65,
    y: 0.48,
    w: 11,
    h: 0.45,
    fontSize: 22,
    bold: true,
    color: "FFFFFF",
    fontFace: "Segoe UI",
  });

  const pillars = [
    {
      num: "01",
      title: "Master Data & Akun",
      color: TEAL,
      items: ["Data Siswa (+ Impor & Download Excel)", "Data Tutor Multi-Mapel", "Rombel Paket A, B, C IPA/IPS", "Mapel & SKK Permen 12/2024"],
    },
    {
      num: "02",
      title: "KBM, Presensi & CBT",
      color: SKY,
      items: ["Presensi Siswa Grid Bulanan", "Absensi Tutor & Estimasi Honor", "Bank Modul & E-Modul", "Ujian Online CBT & Esai"],
    },
    {
      num: "03",
      title: "E-Raport & Leger",
      color: AMBER,
      items: ["Input Nilai Mandiri & CBT", "Narasi KKTP & SKK Otomatis", "Pratinjau & Cetak E-Raport", "Leger Nilai + Peringkat Kelas"],
    },
    {
      num: "04",
      title: "Kelulusan & Administrasi",
      color: NAVY,
      items: ["Leger Semester 1–6 + UPK", "SKL Resmi Otomatis (LULUS)", "Transkrip Nilai Ijazah", "Keuangan SPP & Akreditasi 8 SNP"],
    },
  ];

  pillars.forEach((p, idx) => {
    const x = 0.6 + idx * 3.08;
    agenda.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 1.5,
      w: 2.9,
      h: 4.95,
      rectRadius: 0.16,
      fill: { color: CARD_BG },
      line: { color: BORDER, width: 1 },
      shadow: { type: "outer", blur: 6, offset: 2, angle: 90, color: "0F172A", opacity: 0.08 },
    });
    agenda.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.22,
      y: 1.75,
      w: 0.65,
      h: 0.55,
      rectRadius: 0.12,
      fill: { color: p.color },
    });
    agenda.addText(p.num, {
      x: x + 0.22,
      y: 1.82,
      w: 0.65,
      h: 0.4,
      fontSize: 16,
      bold: true,
      color: "FFFFFF",
      align: "center",
      fontFace: "Segoe UI",
    });
    agenda.addText(p.title, {
      x: x + 0.22,
      y: 2.48,
      w: 2.46,
      h: 0.55,
      fontSize: 15,
      bold: true,
      color: NAVY,
      fontFace: "Segoe UI",
    });
    agenda.addShape(pptx.ShapeType.line, {
      x: x + 0.22,
      y: 3.1,
      w: 2.46,
      h: 0,
      line: { color: p.color, width: 2 },
    });
    agenda.addText(
      p.items.map((t) => ({ text: `•  ${t}`, options: { breakLine: true, paraSpaceAfter: 10 } })),
      {
        x: x + 0.22,
        y: 3.3,
        w: 2.46,
        h: 2.9,
        fontSize: 11.5,
        color: SLATE,
        fontFace: "Segoe UI",
      },
    );
  });

  agenda.addText("SIPUT PKBM · Panduan Sosialisasi", {
    x: 0.6,
    y: 7.05,
    w: 6,
    h: 0.3,
    fontSize: 9.5,
    color: MUTED,
    fontFace: "Segoe UI",
  });
  agenda.addText(`2 / ${SLIDES.length + 3}`, {
    x: 11.8,
    y: 7.05,
    w: 0.9,
    h: 0.3,
    fontSize: 9.5,
    color: MUTED,
    align: "right",
    fontFace: "Segoe UI",
  });

  // =========================================================
  // SLIDES 3..20: SCREENSHOT FEATURE SLIDES
  // =========================================================
  SLIDES.forEach((item, index) => {
    const slideNum = index + 3;
    const s = pptx.addSlide();
    s.background = { color: LIGHT_BG };

    // Top Header Bar
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 1.02, fill: { color: NAVY } });
    s.addShape(pptx.ShapeType.roundRect, {
      x: 0.55,
      y: 0.17,
      w: 2.95,
      h: 0.28,
      rectRadius: 0.14,
      fill: { color: item.accent },
    });
    s.addText(item.section, {
      x: 0.55,
      y: 0.19,
      w: 2.95,
      h: 0.24,
      fontSize: 9,
      bold: true,
      color: item.accent === AMBER ? NAVY : "FFFFFF",
      align: "center",
      fontFace: "Segoe UI",
    });
    s.addText(item.title, {
      x: 0.55,
      y: 0.48,
      w: 11.5,
      h: 0.42,
      fontSize: 20,
      bold: true,
      color: "FFFFFF",
      fontFace: "Segoe UI",
    });

    // Left panel: Screenshot frame (16:10 image inside crisp white card)
    const imgPath = path.join(SS_DIR, item.file);
    s.addShape(pptx.ShapeType.roundRect, {
      x: 0.48,
      y: 1.24,
      w: 8.55,
      h: 5.55,
      rectRadius: 0.14,
      fill: { color: CARD_BG },
      line: { color: BORDER, width: 1 },
      shadow: { type: "outer", blur: 8, offset: 3, angle: 90, color: "0F172A", opacity: 0.1 },
    });
    if (fs.existsSync(imgPath)) {
      s.addImage({
        path: imgPath,
        x: 0.62,
        y: 1.38,
        w: 8.27,
        h: 5.17,
      });
    }
    s.addText(item.subtitle, {
      x: 0.62,
      y: 6.55,
      w: 8.27,
      h: 0.22,
      fontSize: 9.2,
      italic: true,
      color: MUTED,
      fontFace: "Segoe UI",
    });

    // Right panel: Steps + Highlight box
    s.addShape(pptx.ShapeType.roundRect, {
      x: 9.25,
      y: 1.24,
      w: 3.6,
      h: 3.72,
      rectRadius: 0.14,
      fill: { color: CARD_BG },
      line: { color: BORDER, width: 1 },
    });
    s.addText("LANGKAH PENGGUNAAN", {
      x: 9.48,
      y: 1.44,
      w: 3.15,
      h: 0.3,
      fontSize: 10.5,
      bold: true,
      color: NAVY,
      fontFace: "Segoe UI",
    });
    s.addShape(pptx.ShapeType.line, {
      x: 9.48,
      y: 1.76,
      w: 3.15,
      h: 0,
      line: { color: item.accent, width: 2 },
    });

    item.steps.forEach((step, sIdx) => {
      const sy = 1.94 + sIdx * 0.94;
      s.addShape(pptx.ShapeType.ellipse, {
        x: 9.48,
        y: sy + 0.04,
        w: 0.32,
        h: 0.32,
        fill: { color: item.accent },
      });
      s.addText(String(sIdx + 1), {
        x: 9.48,
        y: sy + 0.06,
        w: 0.32,
        h: 0.28,
        fontSize: 10,
        bold: true,
        color: item.accent === AMBER ? NAVY : "FFFFFF",
        align: "center",
        fontFace: "Segoe UI",
      });
      s.addText(step, {
        x: 9.9,
        y: sy,
        w: 2.75,
        h: 0.84,
        fontSize: 10.5,
        color: SLATE,
        fontFace: "Segoe UI",
        valign: "top",
      });
    });

    // Highlight card
    s.addShape(pptx.ShapeType.roundRect, {
      x: 9.25,
      y: 5.14,
      w: 3.6,
      h: 1.65,
      rectRadius: 0.14,
      fill: { color: item.accent === AMBER ? "FFFBEB" : "F0F9FF" },
      line: { color: item.accent, width: 1.2 },
    });
    s.addText("KEUNGGULAN UTAMA", {
      x: 9.48,
      y: 5.3,
      w: 3.15,
      h: 0.26,
      fontSize: 9.5,
      bold: true,
      color: item.accent === AMBER ? "B45309" : SKY,
      fontFace: "Segoe UI",
    });
    s.addText(item.highlight, {
      x: 9.48,
      y: 5.6,
      w: 3.15,
      h: 1.05,
      fontSize: 10.5,
      color: NAVY,
      fontFace: "Segoe UI",
      valign: "top",
    });

    // Footer
    s.addText("SIPUT PKBM · Panduan Sosialisasi & Penggunaan LMS", {
      x: 0.55,
      y: 7.05,
      w: 7,
      h: 0.3,
      fontSize: 9.5,
      color: MUTED,
      fontFace: "Segoe UI",
    });
    s.addText(`${slideNum} / ${SLIDES.length + 3}`, {
      x: 11.95,
      y: 7.05,
      w: 0.9,
      h: 0.3,
      fontSize: 9.5,
      color: MUTED,
      align: "right",
      fontFace: "Segoe UI",
    });
  });

  // =========================================================
  // SLIDE 21: CLOSING & Q&A
  // =========================================================
  const closing = pptx.addSlide();
  closing.background = { color: NAVY };
  closing.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.18, fill: { color: AMBER } });
  closing.addShape(pptx.ShapeType.ellipse, {
    x: -1.2,
    y: 4.5,
    w: 4.2,
    h: 4.2,
    fill: { color: SKY, transparency: 80 },
  });
  closing.addText("Terima Kasih & Sesi Tanya Jawab", {
    x: 1,
    y: 2.0,
    w: 11.333,
    h: 0.9,
    fontSize: 38,
    bold: true,
    color: "FFFFFF",
    align: "center",
    fontFace: "Segoe UI",
  });
  closing.addText(
    "Satu aplikasi untuk seluruh administrasi Pendidikan Kesetaraan:\nInput Nilai Sekali → E-Raport, Leger 1–6 + UPK, SKL & Transkrip Otomatis Jadi.",
    {
      x: 1.5,
      y: 3.1,
      w: 10.333,
      h: 1.1,
      fontSize: 17,
      color: "CBD5E1",
      align: "center",
      fontFace: "Segoe UI",
      lineSpacingMultiple: 1.35,
    },
  );
  closing.addShape(pptx.ShapeType.roundRect, {
    x: 4.2,
    y: 4.65,
    w: 4.933,
    h: 0.72,
    rectRadius: 0.2,
    fill: { color: AMBER },
  });
  closing.addText("pkbm.siput.id  ·  Siap Digunakan Hari Ini", {
    x: 4.2,
    y: 4.8,
    w: 4.933,
    h: 0.42,
    fontSize: 15,
    bold: true,
    color: NAVY,
    align: "center",
    fontFace: "Segoe UI",
  });

  await pptx.writeFile({ fileName: OUT_PPTX });
  console.log(`[PPTX] Generated ${OUT_PPTX}`);
}

buildPptx().catch((err) => {
  console.error("[PPTX ERROR]", err);
  process.exit(1);
});
