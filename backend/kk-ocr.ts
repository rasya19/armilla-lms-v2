import { Type } from "@google/genai";
import { createGeminiClient, resolveGeminiApiKey, resolveGeminiModel, GEMINI_FALLBACK_MODELS } from "./ai-exam-generator.js";

export type KkOcrCandidate = {
  nama_lengkap: string;
  nama_panggilan: string;
  nik: string;
  tempat_lahir: string;
  tanggal_lahir: string; // DD-MM-YYYY
  jenis_kelamin: "Laki-laki" | "Perempuan" | "";
  hubungan_keluarga: string;
};

export type KkOcrResult = {
  nama_ayah: string;
  nama_ibu: string;
  alamat_domisili: string;
  provinsi: string;
  kabupaten: string;
  kecamatan: string;
  candidates: KkOcrCandidate[];
};

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

export function cleanDomisiliAddress(raw: string): string {
  if (!raw) return "";
  let cleaned = raw
    .replace(/\b(?:kecamatan|kec\.?)\s+[a-z0-9\s.-]+/gi, "")
    .replace(/\b(?:kabupaten|kab\.?|kota)\s+[a-z0-9\s.-]+/gi, "")
    .replace(/\b(?:provinsi|prov\.?|propinsi)\s+[a-z0-9\s.-]+/gi, "")
    .replace(/\b\d{5}\b/g, "")
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/^[\s,.-]+|[\s,.-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  // Remove trailing comma left over after stripping region suffixes
  cleaned = cleaned.replace(/,\s*$/, "").trim();
  return cleaned;
}

export function normalizeIndoDateToDdMmYyyy(raw: string): string {
  const s = (raw || "").trim();
  if (!s) return "";
  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (ymd) {
    return `${ymd[3].padStart(2, "0")}-${ymd[2].padStart(2, "0")}-${ymd[1]}`;
  }
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (dmy) {
    return `${dmy[1].padStart(2, "0")}-${dmy[2].padStart(2, "0")}-${dmy[3]}`;
  }
  return s;
}

export function normalizeGenderLabel(raw: string): "Laki-laki" | "Perempuan" | "" {
  const lower = (raw || "").trim().toLowerCase();
  if (!lower) return "";
  if (lower === "l" || lower.includes("laki") || lower === "male" || lower === "pria") return "Laki-laki";
  if (lower === "p" || lower.includes("perempuan") || lower.includes("wanita") || lower === "female") return "Perempuan";
  return "";
}

const KK_OCR_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    nama_ayah: { type: Type.STRING },
    nama_ibu: { type: Type.STRING },
    alamat_domisili: { type: Type.STRING },
    provinsi: { type: Type.STRING },
    kabupaten: { type: Type.STRING },
    kecamatan: { type: Type.STRING },
    candidates: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          nama_lengkap: { type: Type.STRING },
          nik: { type: Type.STRING },
          tempat_lahir: { type: Type.STRING },
          tanggal_lahir: { type: Type.STRING },
          jenis_kelamin: { type: Type.STRING },
          hubungan_keluarga: { type: Type.STRING },
        },
        required: ["nama_lengkap", "nik"],
      },
    },
  },
  required: ["candidates"],
};

export async function extractKkWithGemini(params: {
  imageBase64: string;
  mimeType: string;
}): Promise<{ ok: true; data: KkOcrResult } | { ok: false; status: number; error: string }> {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: "Layanan AI OCR KK belum dikonfigurasi pada server (GEMINI_API_KEY belum tersedia). Silakan isi formulir secara manual.",
    };
  }

  const normalizedMime = params.mimeType.toLowerCase() === "image/jpg" ? "image/jpeg" : params.mimeType.toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    return { ok: false, status: 400, error: "Format gambar KK harus JPG, PNG, atau WebP." };
  }

  const base64Data = params.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "").trim();
  if (!base64Data || base64Data.length > 6_000_000) {
    return { ok: false, status: 400, error: "Ukuran gambar KK terlalu besar atau tidak valid." };
  }

  const prompt = [
    "Anda adalah sistem OCR Kartu Keluarga (KK) Indonesia yang sangat presisi.",
    "Ekstrak data dari foto Kartu Keluarga Indonesia ini ke format JSON terstruktur:",
    "- nama_ayah: nama ayah kandung (Kepala Keluarga / suami). Kosongkan jika tidak terbaca.",
    "- nama_ibu: nama ibu kandung (Istri). Kosongkan jika tidak terbaca.",
    "- alamat_domisili: alamat jalan/dusun/blok + RT/RW/Desa/Kelurahan SAJA (JANGAN sertakan Kecamatan, Kabupaten/Kota, Provinsi, atau Kode Pos).",
    "- provinsi: nama provinsi di Indonesia (contoh: Jawa Barat).",
    "- kabupaten: nama kabupaten atau kota (contoh: Kabupaten Kuningan).",
    "- kecamatan: nama kecamatan (contoh: Lebakwangi).",
    "- candidates: daftar anggota keluarga yang berstatus ANAK / CUCU / FAMILI LAIN (atau seluruh anggota jika tidak ada yang berstatus Anak) agar pendaftar bisa memilih calon warga belajar.",
    "  Untuk setiap kandidat isi: nama_lengkap, nik (16 digit angka saja), tempat_lahir, tanggal_lahir (format DD-MM-YYYY), jenis_kelamin ('Laki-laki' atau 'Perempuan'), hubungan_keluarga.",
    "Pastikan NIK hanya berisi digit angka 0-9. Jangan mengarang data yang tidak terlihat.",
  ].join("\n");

  const models = Array.from(new Set([resolveGeminiModel(), ...GEMINI_FALLBACK_MODELS]));
  let lastError = "Foto Kartu Keluarga belum dapat dibaca oleh AI OCR.";

  for (const model of models) {
    try {
      const ai = createGeminiClient(apiKey, 35_000);
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: normalizedMime,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: KK_OCR_SCHEMA,
          temperature: 0.1,
        },
      });

      const text = response.text?.trim();
      if (!text) continue;

      const parsed = JSON.parse(text) as Partial<KkOcrResult> & {
        candidates?: Array<Record<string, unknown>>;
      };

      const rawCandidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
      const candidates: KkOcrCandidate[] = rawCandidates
        .map((c) => {
          const namaLengkap = typeof c.nama_lengkap === "string" ? c.nama_lengkap.trim() : "";
          const nik = typeof c.nik === "string" ? c.nik.replace(/\D/g, "").slice(0, 16) : "";
          const tempatLahir = typeof c.tempat_lahir === "string" ? c.tempat_lahir.trim() : "";
          const tanggalLahir = typeof c.tanggal_lahir === "string" ? normalizeIndoDateToDdMmYyyy(c.tanggal_lahir) : "";
          const jenisKelamin = typeof c.jenis_kelamin === "string" ? normalizeGenderLabel(c.jenis_kelamin) : "";
          const hubungan = typeof c.hubungan_keluarga === "string" ? c.hubungan_keluarga.trim() : "";
          const firstWord = namaLengkap.split(/\s+/)[0] ?? "";
          return {
            nama_lengkap: namaLengkap,
            nama_panggilan: firstWord,
            nik,
            tempat_lahir: tempatLahir,
            tanggal_lahir: tanggalLahir,
            jenis_kelamin: jenisKelamin,
            hubungan_keluarga: hubungan,
          };
        })
        .filter((c) => c.nama_lengkap.length > 0 || c.nik.length > 0);

      return {
        ok: true,
        data: {
          nama_ayah: typeof parsed.nama_ayah === "string" ? parsed.nama_ayah.trim() : "",
          nama_ibu: typeof parsed.nama_ibu === "string" ? parsed.nama_ibu.trim() : "",
          alamat_domisili: cleanDomisiliAddress(typeof parsed.alamat_domisili === "string" ? parsed.alamat_domisili : ""),
          provinsi: typeof parsed.provinsi === "string" ? parsed.provinsi.trim() : "",
          kabupaten: typeof parsed.kabupaten === "string" ? parsed.kabupaten.trim() : "",
          kecamatan: typeof parsed.kecamatan === "string" ? parsed.kecamatan.trim() : "",
          candidates,
        },
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Gagal memproses OCR KK.";
    }
  }

  return {
    ok: false,
    status: 502,
    error: `Scan KK gagal diproses (${lastError.slice(0, 120)}). Pastikan foto KK jelas/terang atau isi formulir secara manual.`,
  };
}
