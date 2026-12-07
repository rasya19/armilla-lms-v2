const STORAGE_PREFIX = "siput_raport_titi_mangsa_v1:";

export function parseRaportDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

export function readRaportDate(storage: Pick<Storage, "getItem">, tahunId: string): string {
  const value = storage.getItem(`${STORAGE_PREFIX}${tahunId}`) ?? "";
  if (value && !parseRaportDate(value)) throw new Error("Tanggal rapor yang tersimpan tidak valid.");
  return value;
}

export function writeRaportDate(storage: Pick<Storage, "setItem" | "removeItem">, tahunId: string, value: string): void {
  if (value && !parseRaportDate(value)) throw new Error("Tanggal rapor tidak valid.");
  const key = `${STORAGE_PREFIX}${tahunId}`;
  if (value) storage.setItem(key, value);
  else storage.removeItem(key);
}
