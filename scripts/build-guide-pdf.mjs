import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE_DIR = path.resolve(process.cwd(), "docs/panduan-sosialisasi");
const SS_DIR = path.join(BASE_DIR, "screenshots");
const OUT_PDF = path.join(BASE_DIR, "Panduan-Penggunaan-SIPUT-PKBM.pdf");

const SECTIONS = [
  {
    file: "00a-landing-utama.png",
    tag: "01 · PENDAFTARAN AWAL",
    title: "Domain Utama pkbm.siput.id (Pendaftaran Lembaga)",
    desc: "Domain utama pkbm.siput.id adalah pintu pendaftaran PKBM baru untuk mendapatkan subdomain portal sendiri — bukan halaman login harian.",
    steps: [
      "Kunjungi alamat domain utama https://pkbm.siput.id melalui browser di laptop atau HP.",
      "Klik tombol Daftar / Coba Gratis untuk mulai mendaftarkan satuan pendidikan PKBM Anda.",
      "Ingat: setelah lembaga aktif, proses login Admin, Tutor, dan Siswa TIDAK dilakukan di pkbm.siput.id, melainkan di subdomain lembaga Anda.",
    ],
    tip: "Kesalahan paling umum saat sosialisasi adalah mencoba login di pkbm.siput.id. Pastikan selalu membuka subdomain sekolah Anda sendiri (contoh: namapkbm.pkbm.siput.id).",
  },
  {
    file: "00b-form-pendaftaran-subdomain.png",
    tag: "02 · CARA DAPAT SUBDOMAIN",
    title: "Form Pendaftaran & Pembuatan Subdomain PKBM",
    desc: "Lengkapi data lembaga dan wilayah untuk mendapatkan alamat subdomain resmi (namapkbm.pkbm.siput.id).",
    steps: [
      "Isi Nama PKBM, NPSN, Email Admin, Nomor WhatsApp, serta pilih Wilayah bertingkat (Provinsi → Kabupaten/Kota → Kecamatan).",
      "Kolom Subdomain otomatis terbentuk dari nama PKBM (mis. armillanusa.pkbm.siput.id) dan bisa disesuaikan bila perlu.",
      "Tentukan Kata Sandi Admin lalu kirim pendaftaran; begitu aktif, subdomain lembaga langsung bisa diakses.",
    ],
    tip: "Simpan baik-baik alamat subdomain (namapkbm.pkbm.siput.id) serta email & kata sandi admin yang didaftarkan.",
  },
  {
    file: "00c-portal-subdomain-sekolah.png",
    tag: "03 · PORTAL SUBDOMAIN",
    title: "Portal Subdomain Resmi Lembaga Anda",
    desc: "Halaman beranda khusus lembaga Anda (namapkbm.pkbm.siput.id) sebagai pintu masuk Admin, Tutor, Siswa, dan PPDB Online.",
    steps: [
      "Buka alamat subdomain sekolah Anda di browser (contoh: sandbox.pkbm.siput.id).",
      "Untuk Admin & Tutor, masuk melalui tombol Login Sekolah (/login); untuk Warga Belajar melalui tombol Masuk Portal Belajar (/lms/login).",
      "Bagikan alamat subdomain ini ke grup WhatsApp Tutor & Warga Belajar agar semua masuk ke portal lembaga yang benar.",
    ],
    tip: "Bookmark halaman subdomain ini di browser atau simpan ke layar utama HP (Install PWA) agar mudah dibuka kapan saja.",
  },
  {
    file: "01-login-portal.png",
    tag: "04 · AKSES PORTAL",
    title: "Login Portal Sekolah SIPUT PKBM",
    desc: "Akses masuk terpadu untuk Admin Sekolah, Guru/Tutor, dan Warga Belajar melalui subdomain resmi lembaga.",
    steps: [
      "Buka alamat portal lembaga (contoh: nama-pkbm.pkbm.siput.id/login).",
      "Pilih peran masuk (Admin Sekolah / Guru & Tutor), lalu masukkan email dan kata sandi.",
      "Klik tombol Masuk untuk membuka dashboard sesuai peran masing-masing.",
    ],
    tip: "Gunakan fitur Lupa Password bila perlu pemulihan akun secara mandiri.",
  },
  {
    file: "02-dashboard-admin.png",
    tag: "02 · DASHBOARD UTAMA",
    title: "Dashboard Utama Admin PKBM",
    desc: "Ringkasan real-time seluruh data pokok lembaga, rata-rata capaian nilai, serta panduan mulai cepat.",
    steps: [
      "Pantau kartu statistik utama: Total Siswa Aktif, Guru Aktif, Rata-rata Nilai, dan Pendaftar PPDB.",
      "Gunakan panel Panduan Mulai Cepat (4 langkah) saat pertama kali menyiapkan portal lembaga.",
      "Akses seluruh fitur melalui sidebar kiri yang dikelompokkan rapi (Master Data, KBM, Ujian CBT, Administrasi).",
    ],
    tip: "Tampilan otomatis menyesuaikan layar laptop maupun HP untuk kemudahan operator di lapangan.",
  },
  {
    file: "03-data-siswa.png",
    tag: "03 · MASTER DATA",
    title: "Manajemen Data Siswa (Warga Belajar)",
    desc: "Pengelolaan data siswa aktif, impor massal Excel, unduh Excel (.xlsx), penempatan rombel, dan akun login portal.",
    steps: [
      "Klik + Tambah Siswa untuk input satuan atau Impor Siswa untuk impor massal dari Excel Dapodik.",
      "Klik Download Excel untuk mengunduh seluruh data siswa aktif (mengikuti filter aktif) dengan format NISN/NIK aman.",
      "Kelola akun portal siswa, reset kata sandi, biodata lengkap, hingga pengingat WhatsApp langsung dari tabel.",
    ],
    tip: "Siswa berstatus Alumni dipisahkan otomatis ke menu Alumni agar daftar siswa aktif selalu rapi.",
  },
  {
    file: "04-data-tutor.png",
    tag: "04 · MASTER DATA",
    title: "Data Tutor & Pengampu Mata Pelajaran",
    desc: "Pencatatan tutor/guru beserta penugasan multi-mapel dan akun login tutor.",
    steps: [
      "Tambahkan tutor melalui tombol + Tambah Guru (nama, NUPTK, email, nomor WhatsApp).",
      "Pilih satu atau lebih mata pelajaran yang diampu dari daftar mapel standar sistem.",
      "Aktifkan akun login tutor agar tutor dapat mengisi absensi, materi, CBT, dan nilai.",
    ],
    tip: "Satu tutor dapat mengampu beberapa mata pelajaran sekaligus bila lembaga memiliki keterbatasan SDM.",
  },
  {
    file: "05-rombel-kelas.png",
    tag: "05 · MASTER DATA",
    title: "Manajemen Rombel & Kelas",
    desc: "Struktur kelas Paket A (SD), Paket B (SMP), dan Paket C (SMA IPA/IPS) lengkap dengan wali kelas.",
    steps: [
      "Tambahkan rombel standar kesetaraan atau buat rombel khusus sesuai kebutuhan lembaga.",
      "Tetapkan Wali Kelas pada setiap rombel agar otomatis tampil di blok tanda tangan E-Raport.",
      "Pantau jumlah anggota rombel dan pindahkan siswa secara massal saat kenaikan kelas.",
    ],
    tip: "Penamaan rombel Paket C IPA / IPS memudahkan filter otomatis mata pelajaran di E-Raport & Transkrip.",
  },
  {
    file: "06-mapel-skk.png",
    tag: "06 · MASTER DATA",
    title: "Mata Pelajaran & Bobot SKK",
    desc: "Katalog mapel standar Kesetaraan bawaan sistem dengan bobot SKK mengacu Permendikbudristek No. 12 Tahun 2024.",
    steps: [
      "Filter mapel menurut Paket A, Paket B, Paket C IPA, atau Paket C IPS.",
      "Klik Lengkapi Mapel Standar untuk menambahkan mapel baku beserta KKM tanpa membuat duplikat.",
      "Gunakan tombol Rapikan & Hapus Ganda bila masih terdapat mapel lama yang tumpang tindih.",
    ],
    tip: "Bobot SKK tiap mata pelajaran otomatis menyesuaikan fase (Paket A, B, C Fase E & Fase F).",
  },
  {
    file: "06-mapel-skk.png",
    tag: "06B · JADWAL KBM FLEKSIBEL",
    title: "Generate Jadwal Pelajaran Otomatis (Fleksibel Hari PKBM)",
    desc: "Penyusunan jadwal mengajar otomatis yang dirancang khusus untuk pola belajar PKBM (Sabtu–Minggu, Jumat–Minggu, maupun kombinasi hari khusus).",
    steps: [
      "Buka menu Jadwal KBM lalu klik tombol ✨ Generate Otomatis di sebelah kanan atas daftar jadwal.",
      "Pilih Tahun Ajaran, lalu centang hari KBM aktif lembaga Anda (tersedia tombol cepat Sabtu–Minggu, Jumat–Minggu, dan Senin–Jumat).",
      "Atur Jam Mulai, Durasi per Sesi, Jeda, dan Maksimal Sesi per Hari, lalu klik Generate Jadwal Sekarang — sistem otomatis menyusun jadwal tanpa bentrok kelas maupun bentrok tutor.",
    ],
    tip: "Jadwal yang sudah dibuat otomatis tetap bisa diedit per kartu (jam atau tutor) kapan saja melalui tombol Ubah.",
  },
  {
    file: "07-presensi-siswa.png",
    tag: "07 · KBM & PRESENSI",
    title: "Presensi Siswa Grid Kalender Bulanan",
    desc: "Pencatatan kehadiran harian warga belajar dengan tampilan matriks tanggal 1–31.",
    steps: [
      "Pilih Kelas/Rombel, Bulan, dan Tahun aktif.",
      "Klik cepat sel tanggal untuk mengisi status H (Hadir), S (Sakit), I (Izin), atau A (Alpa).",
      "Total H/S/I/A per siswa direkap otomatis dan langsung terhubung ke kolom ketidakhadiran E-Raport.",
    ],
    tip: "Tidak mewajibkan pengisian materi per pertemuan sehingga presensi dapat dilakukan dalam hitungan detik.",
  },
  {
    file: "08-absensi-tutor.png",
    tag: "08 · KBM & PRESENSI",
    title: "Absensi Tutor & Estimasi Honor",
    desc: "Grid kehadiran bulanan tutor yang terhubung langsung ke perhitungan estimasi honor per pertemuan.",
    steps: [
      "Pilih bulan & tahun, lalu klik cepat status H / S / I / A untuk setiap tutor.",
      "Sistem menghitung otomatis jumlah kehadiran valid yang masuk perhitungan honor.",
      "Periksa ringkasan estimasi honor bulanan pada panel Rekap Kehadiran & Estimasi Honor Tutor.",
    ],
    tip: "Memastikan pencatatan honor tutor lebih transparan, tertib, dan bebas selisih hitung.",
  },
  {
    file: "09-bank-modul.png",
    tag: "09 · KBM & BAHAN AJAR",
    title: "Bank Modul & E-Modul Kesetaraan",
    desc: "Perpustakaan modul pembelajaran Paket A, B, dan C yang dapat dibaca langsung di dalam portal siswa.",
    steps: [
      "Gunakan katalog e-modul nasional bawaan atau unggah modul PDF/materi buatan tutor.",
      "Warga belajar membaca modul langsung di modal pratinjau tanpa harus berpindah tab.",
      "Tersedia tombol Buka di Tab Baru / Unduh sebagai cadangan untuk perangkat tertentu.",
    ],
    tip: "Mendukung skema belajar Tatap Muka, Tutorial, maupun Belajar Mandiri warga belajar.",
  },
  {
    file: "10-cbt-bank-soal.png",
    tag: "10 · UJIAN ONLINE CBT",
    title: "Ujian CBT, Bank Soal & Esai",
    desc: "Sistem ujian daring (UTS, ASAS/UAS, hingga UPK) lengkap dengan soal Pilihan Ganda dan kolom jawaban Esai.",
    steps: [
      "Buat atau impor soal Pilihan Ganda dan Esai ke Bank Soal per mata pelajaran.",
      "Jadwalkan ujian dan bagikan token akses (gunakan awalan kode UPK- untuk Ujian Akhir).",
      "Monitor progres peserta dan hasil nilai secara langsung di menu Hasil CBT.",
    ],
    tip: "Jawaban esai siswa tersimpan otomatis sehingga aman saat pelaksanaan ujian serentak.",
  },
  {
    file: "11-eraport-input.png",
    tag: "11 · FITUR UNGGULAN",
    title: "E-Raport Otomatis — Input Nilai",
    desc: "Input nilai Mandiri & Simulasi/CBT dengan perhitungan Nilai Akhir, SKK Permen 12/2024, dan narasi KKTP otomatis.",
    steps: [
      "Pilih Tahun Ajaran, Semester, dan Kelas/Rombel, lalu klik Input Nilai pada baris siswa.",
      "Masukkan nilai Mandiri dan Simulasi/CBT — Nilai Akhir otomatis dihitung sistem.",
      "Klik Simpan Draf atau Siap Cetak; kolom deskripsi yang dikosongkan otomatis diisi narasi KKTP.",
    ],
    tip: "Mapel Paket C IPA/IPS otomatis tersaring bersih tanpa duplikat mapel terpadu.",
  },
  {
    file: "12-eraport-pratinjau.png",
    tag: "12 · FITUR UNGGULAN",
    title: "Pratinjau & Cetak E-Raport Resmi",
    desc: "Lembar rapor resmi Kurikulum Merdeka Pendidikan Kesetaraan lengkap dengan Kop Lembaga, P5, dan tanda tangan.",
    steps: [
      "Buka tab Raport Digital untuk melihat daftar siswa dan status kesiapan cetak.",
      "Klik Pratinjau untuk memeriksa dokumen rapor secara utuh di layar.",
      "Klik Cetak untuk mencetak ke printer/PDF, atau Terbitkan agar rapor dapat dilihat di Portal Siswa.",
    ],
    tip: "Kop surat, Titi Mangsa, Wali Kelas, dan Kepala PKBM otomatis mengikuti profil lembaga.",
  },
  {
    file: "13-leger-raport.png",
    tag: "13 · FITUR UNGGULAN",
    title: "Leger Nilai Semester Otomatis",
    desc: "Matriks rekap nilai seluruh siswa dan seluruh mata pelajaran dalam satu kelas beserta peringkat otomatis.",
    steps: [
      "Klik tab Leger Raport di menu E-Raport.",
      "Periksa tabel rekap seluruh mapel beserta Jumlah Nilai, Rata-rata, dan Peringkat (#1, #2, dst.).",
      "Klik Cetak Leger untuk membuka dialog cetak langsung, atau Export Excel untuk arsip spreadsheet.",
    ],
    tip: "Nilai di bawah KKM ditandai secara visual agar wali kelas cepat melakukan tindak lanjut.",
  },
  {
    file: "14-leger-1-6-upk.png",
    tag: "14 · FITUR UNGGULAN",
    title: "Leger Semester 1–6 & Nilai UPK",
    desc: "Rekap nilai 6 semester ditambah Nilai UPK untuk menghitung otomatis bobot 60% Raport + 40% UPK.",
    steps: [
      "Buka Administrasi → SKL, lalu pilih tab Leger 1-6 untuk kelas akhir (Kelas 6 / 9 / 12).",
      "Periksa nilai Semester 1–6 yang terisi otomatis (atau lengkapi nilai pindahan bila siswa mutasi).",
      "Masukkan Nilai UPK (atau tarik otomatis dari CBT UPK), lalu klik Simpan Leger Semester 1–6.",
    ],
    tip: "Begitu Leger 1–6 & UPK disimpan, dokumen SKL dan Transkrip Nilai langsung terisi otomatis.",
  },
  {
    file: "15-skl-otomatis.png",
    tag: "15 · FITUR UNGGULAN",
    title: "Surat Keterangan Kelulusan (SKL) Otomatis",
    desc: "Penerbitan SKL resmi bertanda LULUS lengkap dengan rekap nilai akhir dan penomoran surat keluar.",
    steps: [
      "Pindah ke tab SKL lalu pilih nama warga belajar yang akan diterbitkan SKL-nya.",
      "Sesuaikan nomor surat (tersambung dengan Agenda Surat Keluar) dan tanggal penetapan.",
      "Klik Cetak SKL untuk mencetak dokumen resmi 1 halaman rapi.",
    ],
    tip: "Kepadatan tabel nilai otomatis menyesuaikan jumlah mapel agar selalu pas 1 halaman cetak.",
  },
  {
    file: "16-transkrip-nilai.png",
    tag: "16 · FITUR UNGGULAN",
    title: "Transkrip Nilai Ijazah Otomatis",
    desc: "Rekap kelulusan satu kelas dan dokumen Transkrip Nilai Ijazah resmi siap cetak dan terbit ke portal siswa.",
    steps: [
      "Buka tab Transkrip untuk melihat Leger Transkrip Kelulusan Kelas beserta status LULUS.",
      "Klik nama siswa untuk melihat pratinjau Transkrip (Kelompok Umum, Peminatan, Kelompok Khusus).",
      "Cetak Transkrip Nilai Ijazah dan aktifkan akses siswa bila transkrip sudah siap dibagikan.",
    ],
    tip: "Seluruh nilai berasal dari satu sumber data yang sama — konsisten antara Rapor, Leger, SKL, dan Transkrip.",
  },
  {
    file: "17-keuangan-spp.png",
    tag: "17 · ADMINISTRASI",
    title: "Keuangan & Administrasi SPP",
    desc: "Pencatatan tagihan SPP warga belajar, status pembayaran (DP / Lunas), dan rekap kas lembaga.",
    steps: [
      "Buat tagihan SPP per rombel atau per warga belajar.",
      "Catat pembayaran masuk secara real-time untuk memperbarui status lunas/belum lunas.",
      "Pantau rekap pemasukan kas lembaga dari panel ringkasan keuangan.",
    ],
    tip: "Mengurangi risiko salah catat pembayaran dan memudahkan pelaporan keuangan lembaga.",
  },
  {
    file: "18-akreditasi-snp.png",
    tag: "18 · ADMINISTRASI",
    title: "Pemberkasan Akreditasi 8 SNP",
    desc: "Repositori digital bukti fisik 8 Standar Nasional Pendidikan untuk persiapan akreditasi PKBM.",
    steps: [
      "Pilih salah satu dari 8 Standar Nasional Pendidikan pada daftar standar.",
      "Lengkapi tautan/berkas bukti fisik sesuai indikator akreditasi.",
      "Pantau persentase kelengkapan dokumen lembaga sebelum visitasi asesor.",
    ],
    tip: "Seluruh dokumen akreditasi tersimpan terstruktur dan mudah ditunjukkan saat visitasi.",
  },
];

function imgToDataUri(filePath) {
  if (!fs.existsSync(filePath)) return "";
  const buf = fs.readFileSync(filePath);
  return `data:image/png;base64,${buf.toString("base64")}`;
}

function buildHtml() {
  const coverDash = imgToDataUri(path.join(SS_DIR, "02-dashboard-admin.png"));
  const tocItems = SECTIONS.map(
    (sec, idx) => `
      <div class="toc-item">
        <span class="toc-num">${String(idx + 1).padStart(2, "0")}</span>
        <span class="toc-title">${sec.title}</span>
        <span class="toc-tag">${sec.tag.split("·")[1]?.trim() ?? ""}</span>
      </div>`,
  ).join("");

  const pagesHtml = SECTIONS.map((sec, idx) => {
    const dataUri = imgToDataUri(path.join(SS_DIR, sec.file));
    const categoryLabel = sec.tag.includes("·") ? sec.tag.split("·")[1].trim() : sec.tag;
    const displayTag = `${String(idx + 1).padStart(2, "0")} · ${categoryLabel}`;
    const isKiller = sec.tag.includes("FITUR UNGGULAN") || idx < 2;
    return `
      <section class="guide-page">
        <div class="page-header">
          <div>
            <span class="badge ${isKiller ? "badge-amber" : "badge-sky"}">${displayTag}</span>
            <h2>${sec.title}</h2>
            <p class="subtitle">${sec.desc}</p>
          </div>
          <div class="page-num">Halaman ${idx + 3}</div>
        </div>

        <div class="screenshot-card">
          ${dataUri ? `<img src="${dataUri}" alt="${sec.title}" />` : ""}
        </div>

        <div class="info-grid">
          <div class="steps-box">
            <h3>Langkah Penggunaan</h3>
            <ol>
              ${sec.steps.map((st) => `<li>${st}</li>`).join("")}
            </ol>
          </div>
          <div class="tip-box ${isKiller ? "tip-amber" : ""}">
            <h3>Keunggulan &amp; Catatan</h3>
            <p>${sec.tip}</p>
          </div>
        </div>

        <div class="page-footer">
          <span>Panduan Penggunaan &amp; Sosialisasi LMS SIPUT PKBM</span>
          <span>pkbm.siput.id</span>
        </div>
      </section>`;
  }).join("");

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<title>Panduan Penggunaan LMS SIPUT PKBM</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #0f172a; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }

  .cover-page {
    width: 210mm; height: 297mm;
    background: linear-gradient(155deg, #0b2545 0%, #0f3b68 60%, #075985 100%);
    color: #fff;
    padding: 20mm 18mm;
    display: flex; flex-direction: column; justify-content: space-between;
    page-break-after: always;
    position: relative;
    overflow: hidden;
  }
  .cover-bar { position: absolute; top: 0; left: 0; right: 0; height: 6mm; background: #f59e0b; }
  .cover-badge {
    display: inline-block; padding: 6px 14px; border-radius: 999px;
    background: rgba(56, 189, 248, 0.2); border: 1px solid rgba(56, 189, 248, 0.55);
    font-size: 10pt; font-weight: 700; letter-spacing: 0.08em; color: #e0f2fe;
  }
  .cover-title { font-size: 30pt; font-weight: 900; line-height: 1.15; margin-top: 14px; }
  .cover-sub { font-size: 12pt; line-height: 1.55; color: #cbd5e1; margin-top: 12px; max-width: 165mm; }
  .cover-img-wrap {
    margin: 18px 0; background: #fff; padding: 8px; border-radius: 14px;
    box-shadow: 0 18px 40px rgba(0,0,0,0.35);
  }
  .cover-img-wrap img { width: 100%; border-radius: 8px; display: block; }
  .cover-pills { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 8px; }
  .cover-pill {
    background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.22);
    border-radius: 10px; padding: 10px 12px; font-size: 10pt; font-weight: 700;
  }
  .cover-footer { display: flex; justify-content: space-between; font-size: 9.5pt; color: #94a3b8; border-top: 1px solid rgba(255,255,255,0.18); padding-top: 10px; }

  .toc-page {
    width: 210mm; height: 297mm;
    padding: 18mm 18mm 14mm;
    page-break-after: always;
    display: flex; flex-direction: column;
  }
  .toc-header { border-bottom: 3px solid #0b2545; padding-bottom: 10px; margin-bottom: 14px; }
  .toc-header h1 { font-size: 20pt; color: #0b2545; font-weight: 900; }
  .toc-header p { font-size: 10pt; color: #475569; margin-top: 4px; }
  .toc-list { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 14px; flex: 1; align-content: start; }
  .toc-item {
    display: flex; align-items: center; gap: 8px; padding: 8px 10px;
    border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0;
  }
  .toc-num {
    width: 24px; height: 24px; border-radius: 6px; background: #0b2545; color: #fff;
    font-size: 8.5pt; font-weight: 800; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  }
  .toc-title { font-size: 9pt; font-weight: 700; color: #0f172a; flex: 1; }
  .toc-tag { font-size: 7.5pt; font-weight: 700; color: #0284c7; text-transform: uppercase; }

  .guide-page {
    width: 210mm; height: 297mm;
    padding: 14mm 16mm 12mm;
    page-break-after: always;
    display: flex; flex-direction: column;
  }
  .page-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 8pt; font-weight: 800; letter-spacing: 0.05em; }
  .badge-sky { background: #e0f2fe; color: #0369a1; }
  .badge-amber { background: #fef3c7; color: #b45309; }
  .page-header h2 { font-size: 16.5pt; font-weight: 900; color: #0b2545; margin-top: 5px; }
  .subtitle { font-size: 9.5pt; color: #475569; margin-top: 3px; }
  .page-num { font-size: 8.5pt; font-weight: 700; color: #64748b; white-space: nowrap; margin-left: 10px; }

  .screenshot-card {
    margin-top: 12px;
    border: 1.5px solid #cbd5e1;
    border-radius: 12px;
    padding: 7px;
    background: #f8fafc;
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
  }
  .screenshot-card img { width: 100%; height: auto; border-radius: 7px; display: block; }

  .info-grid { display: grid; grid-template-columns: 1.55fr 1fr; gap: 12px; margin-top: 14px; flex: 1; align-content: start; }
  .steps-box {
    background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 14px;
  }
  .steps-box h3 { font-size: 10pt; font-weight: 800; color: #0b2545; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.04em; }
  .steps-box ol { padding-left: 18px; font-size: 9.5pt; line-height: 1.55; color: #334155; }
  .steps-box li { margin-bottom: 6px; }

  .tip-box {
    background: #f0f9ff; border: 1.5px solid #7dd3fc; border-radius: 10px; padding: 12px 14px;
  }
  .tip-amber { background: #fffbeb; border-color: #fcd34d; }
  .tip-box h3 { font-size: 9.5pt; font-weight: 800; color: #0369a1; margin-bottom: 6px; text-transform: uppercase; }
  .tip-amber h3 { color: #b45309; }
  .tip-box p { font-size: 9.5pt; line-height: 1.55; color: #0f172a; }

  .page-footer {
    margin-top: auto; padding-top: 8px; border-top: 1px solid #e2e8f0;
    display: flex; justify-content: space-between; font-size: 8.5pt; color: #64748b;
  }
</style>
</head>
<body>
  <section class="cover-page">
    <div class="cover-bar"></div>
    <div>
      <span class="cover-badge">BUKU PANDUAN &amp; MATERI SOSIALISASI</span>
      <h1 class="cover-title">Panduan Penggunaan<br/>LMS SIPUT PKBM</h1>
      <p class="cover-sub">Panduan visual langkah demi langkah pengelolaan Pendidikan Kesetaraan (Paket A, B &amp; C) mulai dari Master Data, KBM, Presensi, Ujian CBT, hingga E-Raport Otomatis, Leger 1–6 + UPK, SKL, dan Transkrip Nilai Ijazah.</p>
      <div class="cover-img-wrap">
        ${coverDash ? `<img src="${coverDash}" alt="Dashboard SIPUT PKBM" />` : ""}
      </div>
      <div class="cover-pills">
        <div class="cover-pill">✓ E-Raport Otomatis (Permen 12/2024)</div>
        <div class="cover-pill">✓ Leger 1–6 + UPK → SKL &amp; Transkrip</div>
        <div class="cover-pill">✓ Presensi Grid Bulanan &amp; Honor Tutor</div>
        <div class="cover-pill">✓ Data Siswa Impor &amp; Download Excel</div>
      </div>
    </div>
    <div class="cover-footer">
      <span>SIPUT PKBM · Rasyatech</span>
      <span>pkbm.siput.id</span>
    </div>
  </section>

  <section class="toc-page">
    <div class="toc-header">
      <h1>Daftar Isi Panduan</h1>
      <p>${SECTIONS.length} modul lengkap LMS SIPUT PKBM — mulai dari cara daftar &amp; mendapatkan subdomain hingga E-Raport, SKL, dan Transkrip Nilai.</p>
    </div>
    <div class="toc-list">${tocItems}</div>
    <div class="page-footer">
      <span>Panduan Penggunaan &amp; Sosialisasi LMS SIPUT PKBM</span>
      <span>Halaman 2</span>
    </div>
  </section>

  ${pagesHtml}
</body>
</html>`;
}

async function main() {
  const html = buildHtml();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    await page.pdf({
      path: OUT_PDF,
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
    });
    console.log(`[PDF] Generated ${OUT_PDF}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("[PDF ERROR]", err);
  process.exit(1);
});
