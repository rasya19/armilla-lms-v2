import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  computeCrc16Ccitt,
  convertStaticQrisToDynamic,
  extractQrisMetadata,
  generateDynamicQris,
  parseEmvTlv,
  serializeEmvTlv,
  verifyQrisCrc,
} from "./qris-dynamic.js";

function buildValidSampleStaticQris(): string {
  const merchant51 = serializeEmvTlv([
    { tag: "00", value: "ID.CO.QRIS.WWW" },
    { tag: "02", value: "ID1026653981021" },
    { tag: "03", value: "UMI" },
  ]);
  const body =
    serializeEmvTlv([
      { tag: "00", value: "01" },
      { tag: "01", value: "11" },
      { tag: "51", value: merchant51 },
      { tag: "52", value: "5734" },
      { tag: "53", value: "360" },
      { tag: "58", value: "ID" },
      { tag: "59", value: "RASYATECH DIGITAL ZENITH" },
      { tag: "60", value: "KUNINGAN" },
      { tag: "61", value: "45511" },
      { tag: "62", value: "0703A01" },
    ]) + "6304";
  return `${body}${computeCrc16Ccitt(body)}`;
}

test("computeCrc16Ccitt matches EMVCo standard test vector", () => {
  // Standard CRC-16/CCITT-FALSE check value for ASCII "123456789" is 0x29B1
  assert.equal(computeCrc16Ccitt("123456789"), "29B1");
});

test("convertStaticQrisToDynamic converts tag 01 to 12, injects tag 54 amount, and recalculates valid CRC16", () => {
  const staticQris = buildValidSampleStaticQris();
  assert.equal(verifyQrisCrc(staticQris), true);

  const staticMeta = extractQrisMetadata(staticQris);
  assert.equal(staticMeta.pointOfInitiation, "11");
  assert.equal(staticMeta.amount, null);
  assert.equal(staticMeta.nmid, "ID1026653981021");
  assert.equal(staticMeta.merchantName, "RASYATECH DIGITAL ZENITH");

  const { payload, crc, metadata } = convertStaticQrisToDynamic(staticQris, 2_000_000);
  assert.equal(verifyQrisCrc(payload), true);
  assert.equal(payload.endsWith(`6304${crc}`), true);
  assert.equal(metadata.pointOfInitiation, "12");
  assert.equal(metadata.amount, 2_000_000);
  assert.equal(metadata.nmid, "ID1026653981021");
  assert.equal(metadata.merchantName, "RASYATECH DIGITAL ZENITH");
  assert.equal(metadata.crcValid, true);

  // Verify tag 54 is placed right after tag 53 and before tag 58
  const tags = parseEmvTlv(payload).map((t) => t.tag);
  const idx53 = tags.indexOf("53");
  const idx54 = tags.indexOf("54");
  const idx58 = tags.indexOf("58");
  assert.ok(idx53 >= 0 && idx54 === idx53 + 1 && idx58 > idx54);

  // Re-converting with a different amount replaces tag 54 cleanly (idempotent)
  const dp = convertStaticQrisToDynamic(payload, 500_000);
  assert.equal(verifyQrisCrc(dp.payload), true);
  assert.equal(dp.metadata.amount, 500_000);
  assert.equal(parseEmvTlv(dp.payload).filter((t) => t.tag === "54").length, 1);
});

test("convertStaticQrisToDynamic rejects invalid amounts and corrupted CRC payloads", () => {
  const staticQris = buildValidSampleStaticQris();
  assert.throws(() => convertStaticQrisToDynamic(staticQris, 0), /Nominal/);
  assert.throws(() => convertStaticQrisToDynamic(staticQris, -500), /Nominal/);
  const corrupted = `${staticQris.slice(0, -4)}0000`;
  assert.throws(() => convertStaticQrisToDynamic(corrupted, 100_000), /CRC16/);
});

test("generateDynamicQris returns a PNG data URL with exact nominal and merchant info", async () => {
  const staticQris = buildValidSampleStaticQris();
  const result = await generateDynamicQris(staticQris, 1_750_000);
  assert.equal(result.amount, 1_750_000);
  assert.equal(result.nmid, "ID1026653981021");
  assert.equal(result.merchantName, "RASYATECH DIGITAL ZENITH");
  assert.ok(result.qrDataUrl.startsWith("data:image/png;base64,"));
  assert.equal(verifyQrisCrc(result.payload), true);
});
