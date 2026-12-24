import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePromoEntry, normalizePromoCode, type PromoCodeEntry } from "./promo-codes.js";
import { parseRegistration } from "./school-registration.js";

const baseEntry: PromoCodeEntry = {
  code: "KUNINGAN10",
  type: "DISCOUNT_MONTHS",
  label: "Promo Khusus PKBM Kuningan",
  partnerName: "PKBM Kuningan",
  discountMonths: 1,
  active: true,
  maxUses: 50,
  usedCount: 0,
  expiresAt: null,
  createdAt: "2026-12-24T00:00:00.000Z",
  updatedAt: "2026-12-24T00:00:00.000Z",
};

test("evaluatePromoEntry deducts 1 month across Basic, Reguler, and Pro", () => {
  const basic = evaluatePromoEntry(baseEntry, "Basic");
  assert.equal(basic.valid, true);
  if (basic.valid) {
    assert.equal(basic.baseAmount, 1_650_000);
    assert.equal(basic.discountAmount, 150_000);
    assert.equal(basic.finalAmount, 1_500_000);
  }

  const reguler = evaluatePromoEntry(baseEntry, "Reguler");
  assert.equal(reguler.valid, true);
  if (reguler.valid) {
    assert.equal(reguler.baseAmount, 1_925_000);
    assert.equal(reguler.discountAmount, 175_000);
    assert.equal(reguler.finalAmount, 1_750_000);
  }

  const pro = evaluatePromoEntry(baseEntry, "Pro");
  assert.equal(pro.valid, true);
  if (pro.valid) {
    assert.equal(pro.baseAmount, 2_200_000);
    assert.equal(pro.discountAmount, 200_000);
    assert.equal(pro.finalAmount, 2_000_000);
  }
});

test("evaluatePromoEntry handles affiliate code without changing customer price", () => {
  const aff = evaluatePromoEntry(
    { ...baseEntry, code: "FKPKBM-LPG", type: "AFFILIATE", discountMonths: 0, partnerName: "FK PKBM Lampung" },
    "Pro",
  );
  assert.equal(aff.valid, true);
  if (aff.valid) {
    assert.equal(aff.baseAmount, 2_200_000);
    assert.equal(aff.discountAmount, 0);
    assert.equal(aff.finalAmount, 2_200_000);
    assert.equal(aff.affiliateAmount, 200_000);
  }
});

test("evaluatePromoEntry rejects inactive, expired, or quota-exceeded codes", () => {
  assert.equal(evaluatePromoEntry({ ...baseEntry, active: false }, "Basic").valid, false);
  assert.equal(evaluatePromoEntry({ ...baseEntry, usedCount: 50, maxUses: 50 }, "Basic").valid, false);
  assert.equal(
    evaluatePromoEntry({ ...baseEntry, expiresAt: "2025-01-01" }, "Basic", new Date("2026-12-24T00:00:00Z")).valid,
    false,
  );
});

test("normalizePromoCode and parseRegistration normalize optional kodePromo", () => {
  assert.equal(normalizePromoCode(" kuningan10 "), "KUNINGAN10");
  assert.equal(normalizePromoCode("a"), null);
  const parsed = parseRegistration({
    namaSekolah: "PKBM Uji",
    npsn: "P1234567",
    namaKontak: "Budi",
    emailKontak: "budi@example.com",
    teleponKontak: "08123456789",
    paket: "Basic",
    kodePromo: "kuningan10",
  });
  assert.equal(parsed?.kodePromo, "KUNINGAN10");
});
