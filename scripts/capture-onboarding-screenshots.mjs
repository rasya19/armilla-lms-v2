import path from "node:path";
import { chromium } from "@playwright/test";

const OUT_DIR = path.resolve(process.cwd(), "docs/panduan-sosialisasi/screenshots");

async function settle(page, ms = 1400) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll(".animate-pulse").length === 0, { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    permissions: ["notifications"],
  });
  const page = await context.newPage();

  try {
    // 00a. Domain Utama pkbm.siput.id
    await page.goto("https://pkbm.siput.id", { waitUntil: "networkidle", timeout: 30_000 });
    await settle(page, 1500);
    await page.screenshot({ path: path.join(OUT_DIR, "00a-landing-utama.png") });
    console.log("[SS] Saved 00a-landing-utama.png");

    // 00b. Form Pendaftaran & Pembuatan Subdomain (/daftar)
    await page.goto("https://pkbm.siput.id/daftar", { waitUntil: "networkidle", timeout: 30_000 });
    await settle(page, 1500);
    await page.screenshot({ path: path.join(OUT_DIR, "00b-form-pendaftaran-subdomain.png") });
    console.log("[SS] Saved 00b-form-pendaftaran-subdomain.png");

    // 00c. Contoh Portal Subdomain Sekolah yang sudah aktif
    await page.goto("https://sandbox.pkbm.siput.id", { waitUntil: "networkidle", timeout: 30_000 });
    await settle(page, 1500);
    await page.screenshot({ path: path.join(OUT_DIR, "00c-portal-subdomain-sekolah.png") });
    console.log("[SS] Saved 00c-portal-subdomain-sekolah.png");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("[ONBOARDING CAPTURE ERROR]", err);
  process.exit(1);
});
