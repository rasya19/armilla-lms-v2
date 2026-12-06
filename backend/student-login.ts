import { Prisma, type PrismaClient } from "@prisma/client";

export async function findStudentLoginCandidates(
  db: Pick<PrismaClient, "$queryRaw">,
  identity: string,
  sekolahId: string | null,
): Promise<Array<{ id: string }>> {
  const normalized = identity.trim().toLowerCase();
  if (!normalized) return [];
  const syntheticEmail = /^[a-z0-9._-]+$/.test(normalized)
    ? `${normalized}@siswa.armilla.local`
    : normalized;
  const schoolFilter = sekolahId ? Prisma.sql`AND akun."sekolahId" = ${sekolahId}` : Prisma.empty;
  return db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT akun."id"
    FROM "Akun" AS akun
    LEFT JOIN "Siswa" AS siswa ON siswa."id" = akun."siswaId"
    WHERE akun."peran" = 'SISWA'
      ${schoolFilter}
      AND (
        lower(regexp_replace(siswa."nisn", '^[[:space:]]+|[[:space:]]+$', '', 'g')) = ${normalized}
        OR lower(regexp_replace(akun."email", '^[[:space:]]+|[[:space:]]+$', '', 'g')) IN (${normalized}, ${syntheticEmail})
      )
    LIMIT 2
  `);
}
