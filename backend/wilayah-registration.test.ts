import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import { parseRegistration } from "./school-registration.js";
import { parseTrialSignup } from "./trial-utils.js";
import { saveRegistrationRecord, type PendaftaranSekolahCreateArgs } from "./registration-routes.js";
import { forwardRegistrationToMaster } from "./master-admin-registration.js";
import { normalizeRegionList, wilayahProxyRoutes } from "./wilayah-proxy.js";

test("parseRegistration and parseTrialSignup capture structured region fields and compose wilayah", () => {
  const reg = parseRegistration({
    namaSekolah: "PKBM Harapan Bangsa",
    npsn: "P9988776",
    provinceId: "32",
    provinceName: "JAWA BARAT",
    regencyId: "3208",
    regencyName: "KAB. KUNINGAN",
    districtId: "320810",
    districtName: "LEBAKWANGI",
    namaKontak: "Budi Santoso",
    emailKontak: "budi@pkbm.id",
    teleponKontak: "081234567890",
    paket: "Pro",
  });
  assert.ok(reg);
  assert.equal(reg.provinceId, "32");
  assert.equal(reg.provinceName, "JAWA BARAT");
  assert.equal(reg.regencyId, "3208");
  assert.equal(reg.regencyName, "KAB. KUNINGAN");
  assert.equal(reg.districtId, "320810");
  assert.equal(reg.districtName, "LEBAKWANGI");
  assert.equal(reg.wilayah, "LEBAKWANGI, KAB. KUNINGAN, JAWA BARAT");

  const trial = parseTrialSignup({
    namaSekolah: "PKBM Harapan Bangsa",
    npsn: "P9988776",
    provinceId: "32",
    provinceName: "JAWA BARAT",
    regencyId: "3208",
    regencyName: "KAB. KUNINGAN",
    districtId: "320810",
    districtName: "LEBAKWANGI",
    namaKontak: "Budi Santoso",
    emailKontak: "budi@pkbm.id",
    teleponKontak: "081234567890",
    password: "password123",
  });
  assert.equal(trial.ok, true);
  if (trial.ok) {
    assert.equal(trial.data.provinceId, "32");
    assert.equal(trial.data.regencyName, "KAB. KUNINGAN");
    assert.equal(trial.data.districtName, "LEBAKWANGI");
    assert.equal(trial.data.wilayah, "LEBAKWANGI, KAB. KUNINGAN, JAWA BARAT");
  }
});

test("saveRegistrationRecord and forwardRegistrationToMaster persist and forward structured region fields", async () => {
  const reg = parseRegistration({
    namaSekolah: "PKBM Armilla",
    npsn: "P9984421",
    provinceId: "32",
    provinceName: "JAWA BARAT",
    regencyId: "3208",
    regencyName: "KAB. KUNINGAN",
    districtId: "320810",
    districtName: "LEBAKWANGI",
    namaKontak: "Admin PKBM",
    emailKontak: "admin@armilla.id",
    teleponKontak: "081234567890",
    paket: "Pro",
  });
  assert.ok(reg);

  const savedCalls: PendaftaranSekolahCreateArgs[] = [];
  await saveRegistrationRecord(
    {
      create: async (args) => {
        savedCalls.push(args);
        return { id: args.data.id };
      },
    },
    "reg-123",
    reg,
  );
  assert.equal(savedCalls.length, 1);
  assert.equal(savedCalls[0].data.provinceId, "32");
  assert.equal(savedCalls[0].data.regencyName, "KAB. KUNINGAN");
  assert.equal(savedCalls[0].data.districtId, "320810");

  let forwardedBody: Record<string, unknown> | null = null;
  await forwardRegistrationToMaster("reg-123", reg, {
    endpoint: "https://master.rasyatech.web.id/api/pkbm-registrations",
    token: "secret-token",
    production: true,
    fetcher: (async (_url, init) => {
      forwardedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
  });
  assert.ok(forwardedBody);
  assert.equal((forwardedBody as Record<string, unknown>).provinceId, "32");
  assert.equal((forwardedBody as Record<string, unknown>).regencyId, "3208");
  assert.equal((forwardedBody as Record<string, unknown>).districtName, "LEBAKWANGI");
  assert.equal((forwardedBody as Record<string, unknown>).region, "LEBAKWANGI, KAB. KUNINGAN, JAWA BARAT");
});

test("wilayahProxyRoutes normalizes siput.id region responses and validates parent codes", async () => {
  assert.deepEqual(
    normalizeRegionList({ data: [{ code: "32", nama: "Jawa Barat" }, { id: "31", name: "DKI Jakarta" }] }),
    [
      { id: "31", name: "DKI Jakarta" },
      { id: "32", name: "Jawa Barat" },
    ],
  );

  const mockFetcher = (async (input: string | URL) => {
    const url = String(input);
    if (url.includes("provinces")) {
      return new Response(JSON.stringify({ data: [{ id: "32", name: "JAWA BARAT" }] }), { status: 200 });
    }
    if (url.includes("regencies")) {
      return new Response(JSON.stringify({ data: [{ id: "3208", name: "KAB. KUNINGAN" }] }), { status: 200 });
    }
    if (url.includes("districts")) {
      return new Response(JSON.stringify({ data: [{ id: "320810", name: "LEBAKWANGI" }] }), { status: 200 });
    }
    return new Response("Not found", { status: 404 });
  }) as typeof fetch;

  const server = express().use("/api/wilayah", wilayahProxyRoutes(mockFetcher)).listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/wilayah`;

    const provRes = await fetch(`${base}/provinces`);
    assert.equal(provRes.status, 200);
    assert.deepEqual(await provRes.json(), { data: [{ id: "32", name: "JAWA BARAT" }] });

    const regRes = await fetch(`${base}/regencies?provinceId=32`);
    assert.equal(regRes.status, 200);
    assert.deepEqual(await regRes.json(), { data: [{ id: "3208", name: "KAB. KUNINGAN" }] });

    const distRes = await fetch(`${base}/districts?regencyId=3208`);
    assert.equal(distRes.status, 200);
    assert.deepEqual(await distRes.json(), { data: [{ id: "320810", name: "LEBAKWANGI" }] });

    assert.equal((await fetch(`${base}/regencies?provinceId=../etc`)).status, 400);
    assert.equal((await fetch(`${base}/districts`)).status, 400);
  } finally {
    server.close();
    await once(server, "close");
  }
});
