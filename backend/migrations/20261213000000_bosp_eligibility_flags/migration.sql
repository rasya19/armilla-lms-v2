ALTER TABLE "Sekolah"
ADD COLUMN IF NOT EXISTS "penerimaBosp" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Siswa"
ADD COLUMN IF NOT EXISTS "calonPenerimaBosp" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "Siswa_sekolahId_calonPenerimaBosp_idx"
ON "Siswa"("sekolahId", "calonPenerimaBosp");

CREATE INDEX IF NOT EXISTS "Sekolah_kabupatenKota_izinVervalDinas_penerimaBosp_idx"
ON "Sekolah"("kabupatenKota", "izinVervalDinas", "penerimaBosp");
