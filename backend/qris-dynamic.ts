import QRCode from "qrcode";
import { prisma } from "./db.js";

export interface EmvTlvTag {
  tag: string;
  value: string;
}

export interface QrisMetadata {
  merchantName: string | null;
  merchantCity: string | null;
  nmid: string | null;
  pointOfInitiation: string | null;
  amount: number | null;
  currency: string | null;
  countryCode: string | null;
  crcValid: boolean;
}

export interface DynamicQrisResult {
  payload: string;
  qrDataUrl: string;
  amount: number;
  merchantName: string;
  merchantCity: string | null;
  nmid: string | null;
  crc: string;
}

export const QRIS_STATIC_SETTING_KEY = "platform_qris_static_payload";
export const MAX_QRIS_AMOUNT = 999_999_999;

/**
 * Computes EMVCo CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflect, xorout 0x0000).
 * Returns 4 uppercase hexadecimal characters.
 */
export function computeCrc16Ccitt(input: string): string {
  let crc = 0xffff;
  const bytes = Buffer.from(input, "utf8");
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Parses an EMVCo QRIS TLV string into ordered tag/value pairs.
 */
export function parseEmvTlv(payload: string): EmvTlvTag[] {
  const trimmed = payload.trim();
  if (!trimmed) {
    throw new Error("Payload QRIS statis kosong.");
  }
  const tags: EmvTlvTag[] = [];
  let cursor = 0;
  while (cursor < trimmed.length) {
    if (cursor + 4 > trimmed.length) {
      throw new Error("Format TLV QRIS tidak valid (header tag/panjang terpotong).");
    }
    const tag = trimmed.slice(cursor, cursor + 2);
    const lenStr = trimmed.slice(cursor + 2, cursor + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      throw new Error(`Format tag/panjang TLV QRIS tidak valid pada posisi ${cursor}.`);
    }
    const len = Number.parseInt(lenStr, 10);
    const valueStart = cursor + 4;
    const valueEnd = valueStart + len;
    if (valueEnd > trimmed.length) {
      throw new Error(`Panjang nilai tag ${tag} melebihi panjang payload QRIS.`);
    }
    tags.push({ tag, value: trimmed.slice(valueStart, valueEnd) });
    cursor = valueEnd;
  }
  return tags;
}

export function serializeEmvTlv(tags: EmvTlvTag[]): string {
  return tags
    .map(({ tag, value }) => {
      const len = value.length;
      if (len > 99) {
        throw new Error(`Nilai tag ${tag} melebihi batas panjang EMVCo (99 karakter).`);
      }
      return `${tag}${String(len).padStart(2, "0")}${value}`;
    })
    .join("");
}

/**
 * Verifies the trailing CRC16-CCITT (tag 63) of a complete QRIS payload.
 */
export function verifyQrisCrc(payload: string): boolean {
  const trimmed = payload.trim();
  const idx = trimmed.lastIndexOf("6304");
  if (idx < 0 || idx + 8 !== trimmed.length) return false;
  const bodyWithCrcPrefix = trimmed.slice(0, idx + 4);
  const providedCrc = trimmed.slice(idx + 4).toUpperCase();
  return computeCrc16Ccitt(bodyWithCrcPrefix) === providedCrc;
}

/**
 * Extracts merchant name, city, NMID, amount, and CRC validity from an EMVCo QRIS payload.
 */
export function extractQrisMetadata(payload: string): QrisMetadata {
  const trimmed = payload.trim();
  const tags = parseEmvTlv(trimmed);
  const byTag = new Map<string, string>();
  for (const entry of tags) {
    byTag.set(entry.tag, entry.value);
  }

  let nmid: string | null = null;
  const tag51 = byTag.get("51");
  if (tag51) {
    try {
      const subTags = parseEmvTlv(tag51);
      const sub02 = subTags.find((t) => t.tag === "02")?.value;
      if (sub02) nmid = sub02;
    } catch {
      // ignore malformed subtags
    }
  }
  if (!nmid) {
    const nmidMatch = trimmed.match(/ID\d{13,18}/);
    if (nmidMatch) nmid = nmidMatch[0];
  }

  const rawAmount = byTag.get("54");
  const parsedAmount = rawAmount && /^\d+(?:\.\d+)?$/.test(rawAmount) ? Number(rawAmount) : null;

  return {
    merchantName: byTag.get("59") ?? null,
    merchantCity: byTag.get("60") ?? null,
    nmid,
    pointOfInitiation: byTag.get("01") ?? null,
    amount: parsedAmount !== null && Number.isFinite(parsedAmount) ? parsedAmount : null,
    currency: byTag.get("53") ?? null,
    countryCode: byTag.get("58") ?? null,
    crcValid: verifyQrisCrc(trimmed),
  };
}

/**
 * Converts a static EMVCo QRIS string (tag 01 = "11") into a valid dynamic QRIS string (tag 01 = "12")
 * with an injected IDR transaction amount (tag 54) and recalculated CRC16-CCITT checksum (tag 63).
 */
export function convertStaticQrisToDynamic(
  staticPayload: string,
  amountRupiah: number,
): { payload: string; crc: string; metadata: QrisMetadata } {
  const normalizedAmount = Math.round(Number(amountRupiah));
  if (!Number.isFinite(normalizedAmount) || normalizedAmount < 1 || normalizedAmount > MAX_QRIS_AMOUNT) {
    throw new Error("Nominal transaksi QRIS harus berupa bilangan bulat positif (Rp 1 s.d. Rp 999.999.999).");
  }

  const trimmed = staticPayload.trim();
  const parsedTags = parseEmvTlv(trimmed);

  const tag00 = parsedTags.find((t) => t.tag === "00");
  if (!tag00 || tag00.value !== "01") {
    throw new Error("Payload QRIS statis tidak valid (Tag 00 harus bernilai 01).");
  }
  const hasCrcTag = parsedTags.some((t) => t.tag === "63");
  if (hasCrcTag && !verifyQrisCrc(trimmed)) {
    throw new Error("Checksum CRC16 pada payload QRIS statis tidak valid.");
  }

  // Filter out old CRC (63) and old amount (54), switch Point of Initiation (01) to dynamic ("12")
  const rebuilt: EmvTlvTag[] = [];
  let hasTag01 = false;
  let injectedAmount = false;
  const amountValue = String(normalizedAmount);

  for (const item of parsedTags) {
    if (item.tag === "63" || item.tag === "54") {
      continue;
    }
    if (item.tag === "01") {
      rebuilt.push({ tag: "01", value: "12" });
      hasTag01 = true;
      continue;
    }
    // Insert Tag 54 right before Tag 58 (Country Code) if not yet inserted after Tag 53
    if (item.tag === "58" && !injectedAmount) {
      rebuilt.push({ tag: "54", value: amountValue });
      injectedAmount = true;
    }
    rebuilt.push(item);
    if (item.tag === "00" && !parsedTags.some((t) => t.tag === "01")) {
      rebuilt.push({ tag: "01", value: "12" });
      hasTag01 = true;
    }
    if (item.tag === "53" && !injectedAmount) {
      rebuilt.push({ tag: "54", value: amountValue });
      injectedAmount = true;
    }
  }

  if (!hasTag01) {
    rebuilt.splice(1, 0, { tag: "01", value: "12" });
  }
  if (!injectedAmount) {
    rebuilt.push({ tag: "54", value: amountValue });
  }

  const bodyWithCrcPrefix = `${serializeEmvTlv(rebuilt)}6304`;
  const crc = computeCrc16Ccitt(bodyWithCrcPrefix);
  const dynamicPayload = `${bodyWithCrcPrefix}${crc}`;
  const metadata = extractQrisMetadata(dynamicPayload);

  return { payload: dynamicPayload, crc, metadata };
}

/**
 * Generates a dynamic QRIS payload + high-contrast PNG data URL for frontend display.
 */
export async function generateDynamicQris(
  staticPayload: string,
  amountRupiah: number,
): Promise<DynamicQrisResult> {
  const { payload, crc, metadata } = convertStaticQrisToDynamic(staticPayload, amountRupiah);
  const qrDataUrl = await QRCode.toDataURL(payload, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 360,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });

  return {
    payload,
    qrDataUrl,
    amount: Math.round(amountRupiah),
    merchantName: metadata.merchantName || process.env.QRIS_MERCHANT_NAME?.trim() || "PT Rasyatech Digital Zenith",
    merchantCity: metadata.merchantCity,
    nmid: metadata.nmid || process.env.QRIS_MERCHANT_NMID?.trim() || "ID1026653981021",
    crc,
  };
}

/**
 * Reads the static merchant QRIS payload strictly on the server:
 * 1. process.env.QRIS_STATIC_PAYLOAD
 * 2. Fallback: PlatformSetting key `platform_qris_static_payload`
 */
export async function resolveServerStaticQrisPayload(): Promise<string | null> {
  const fromEnv = process.env.QRIS_STATIC_PAYLOAD?.trim();
  if (fromEnv && fromEnv.startsWith("000201")) {
    return fromEnv;
  }
  try {
    const setting = await prisma.platformSetting.findUnique({
      where: { key: QRIS_STATIC_SETTING_KEY },
      select: { value: true },
    });
    const fromDb = setting?.value?.trim();
    if (fromDb && fromDb.startsWith("000201")) {
      return fromDb;
    }
  } catch {
    // Ignore optional DB lookup failure
  }
  return null;
}
