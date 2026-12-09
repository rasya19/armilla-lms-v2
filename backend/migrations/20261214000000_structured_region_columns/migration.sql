-- Add structured region columns (Province -> Regency -> District) sourced from siput.id without copying master region tables.
ALTER TABLE "PendaftaranSekolah"
  ADD COLUMN IF NOT EXISTS "provinceId" TEXT,
  ADD COLUMN IF NOT EXISTS "provinceName" TEXT,
  ADD COLUMN IF NOT EXISTS "regencyId" TEXT,
  ADD COLUMN IF NOT EXISTS "regencyName" TEXT,
  ADD COLUMN IF NOT EXISTS "districtId" TEXT,
  ADD COLUMN IF NOT EXISTS "districtName" TEXT;

ALTER TABLE "Sekolah"
  ADD COLUMN IF NOT EXISTS "provinceId" TEXT,
  ADD COLUMN IF NOT EXISTS "provinceName" TEXT,
  ADD COLUMN IF NOT EXISTS "regencyId" TEXT,
  ADD COLUMN IF NOT EXISTS "regencyName" TEXT,
  ADD COLUMN IF NOT EXISTS "districtId" TEXT,
  ADD COLUMN IF NOT EXISTS "districtName" TEXT;
