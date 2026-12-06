-- Read-only audit for an authorized Neon administrator.
-- Returns school and account IDs only, not identifiers, passwords, or hashes.
-- Includes inactive and unlinked accounts because login also checks them for collisions.
WITH normalized AS (
  SELECT akun."id", akun."sekolahId",
    lower(regexp_replace(siswa."nisn", '^[[:space:]]+|[[:space:]]+$', '', 'g')) AS nisn,
    lower(regexp_replace(akun."email", '^[[:space:]]+|[[:space:]]+$', '', 'g')) AS email
  FROM "Akun" AS akun
  LEFT JOIN "Siswa" AS siswa ON siswa."id" = akun."siswaId"
  WHERE akun."peran" = 'SISWA'
  -- To limit the audit, add: AND akun."sekolahId" = '<school-id>'
),
login_keys AS (
  SELECT DISTINCT normalized."sekolahId", normalized."id", candidate.identitas
  FROM normalized
  CROSS JOIN LATERAL (
    VALUES (normalized.nisn),
           (normalized.email),
           (CASE WHEN normalized.email ~ '^[a-z0-9._-]+@siswa[.]armilla[.]local$'
             THEN split_part(normalized.email, '@', 1) END)
  ) AS candidate(identitas)
  WHERE candidate.identitas IS NOT NULL AND candidate.identitas <> ''
)
SELECT "sekolahId", count(*) AS "jumlahAkun", array_agg("id" ORDER BY "id") AS "akunIds"
FROM login_keys
GROUP BY "sekolahId", identitas
HAVING count(*) > 1
ORDER BY "sekolahId", "akunIds";
