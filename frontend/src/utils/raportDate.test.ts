import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readRaportDate, writeRaportDate } from "./raportDate";

test("report date persists per semester and clearing it does not affect another semester", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  writeRaportDate(storage, "ganjil", "2026-12-15");
  writeRaportDate(storage, "genap", "2027-06-20");
  assert.equal(readRaportDate(storage, "ganjil"), "2026-12-15");
  assert.equal(readRaportDate(storage, "genap"), "2027-06-20");
  writeRaportDate(storage, "ganjil", "");
  assert.equal(readRaportDate(storage, "ganjil"), "");
  assert.equal(readRaportDate(storage, "genap"), "2027-06-20");
});

test("invalid dates and storage failures are reported", () => {
  const storage = {
    getItem: () => "2026-02-29",
    setItem: () => { throw new Error("storage unavailable"); },
    removeItem: () => { throw new Error("storage unavailable"); },
  };
  assert.throws(() => readRaportDate(storage, "ganjil"), /tidak valid/);
  assert.throws(() => writeRaportDate(storage, "ganjil", "2026-02-29"), /tidak valid/);
  assert.throws(() => writeRaportDate(storage, "ganjil", "2026-12-15"), /storage unavailable/);
  assert.throws(() => writeRaportDate(storage, "ganjil", ""), /storage unavailable/);
});
