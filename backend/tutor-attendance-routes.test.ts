import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeTutorMonthlyHonor, resolveTutorKehadiran } from "./tutor-attendance-routes.js";

describe("tutor-attendance-routes helpers", () => {
  it("defaults legacy records without kehadiran field to HADIR and preserves H/S/I/A", () => {
    assert.equal(resolveTutorKehadiran({}), "HADIR");
    assert.equal(resolveTutorKehadiran({ kehadiran: "HADIR" }), "HADIR");
    assert.equal(resolveTutorKehadiran({ kehadiran: "SAKIT" }), "SAKIT");
    assert.equal(resolveTutorKehadiran({ kehadiran: "IZIN" }), "IZIN");
    assert.equal(resolveTutorKehadiran({ kehadiran: "ALPA" }), "ALPA");
  });

  it("calculates PER_PERTEMUAN honor strictly from valid approved HADIR meetings", () => {
    const config = {
      mode: "PER_PERTEMUAN" as const,
      defaultTarifPertemuan: 75_000,
      defaultHonorBulanan: 500_000,
      defaultTransportPertemuan: 25_000,
      perGuru: {},
    };

    const result = computeTutorMonthlyHonor(12, config);
    assert.equal(result.tarifPertemuan, 75_000);
    assert.equal(result.totalHonor, 900_000);

    const zeroResult = computeTutorMonthlyHonor(0, config);
    assert.equal(zeroResult.totalHonor, 0);
  });
});
