-- Read-only audit for an authorized Neon administrator. Do not export password hashes.
-- Returns only accounts whose stored hash is not in the current scrypt format.
-- Filter by sekolahId before sharing results; account IDs are still sensitive.
SELECT "id" AS "akunId", "sekolahId", "siswaId"
FROM "Akun"
WHERE "peran" = 'SISWA'
  AND (char_length("passwordHash") <> 168
       OR "passwordHash" !~ '^scrypt[$][0-9a-f]{32}[$][0-9a-f]{128}$')
ORDER BY "sekolahId", "id";
