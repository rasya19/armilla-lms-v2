import { strict as assert } from "node:assert";
import { test } from "node:test";
import { verifyLoginSession } from "../frontend/src/components/fetchWithTimeout.js";

test("login verifies the session cookie and expected role before navigating", async () => {
  const originalFetch = globalThis.fetch;
  let response = new Response(JSON.stringify({ nama: "Guru", peran: "GURU" }), { status: 200 });
  let lastUrl = "";
  let lastCache: RequestCache | undefined;
  globalThis.fetch = async (input, init) => {
    lastUrl = String(input);
    lastCache = init?.cache;
    return response;
  };
  try {
    await verifyLoginSession("lms", "GURU");
    assert.equal(lastUrl, "/api/auth/lms/session");
    assert.equal(lastCache, "no-store");
    response = new Response(JSON.stringify({ nama: "Siswa", peran: "SISWA" }), { status: 200 });
    await assert.rejects(verifyLoginSession("lms", "GURU"), /Respons sesi login tidak valid/);
    response = new Response(null, { status: 401 });
    await assert.rejects(verifyLoginSession("sekolah"), /cookie browser/);
    response = new Response(JSON.stringify({ error: "Layanan sesi tidak tersedia." }), { status: 503 });
    await assert.rejects(verifyLoginSession("sekolah"), /Layanan sesi tidak tersedia/);
    response = new Response(JSON.stringify({ nama: "Admin" }), { status: 200 });
    await verifyLoginSession("sekolah");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
