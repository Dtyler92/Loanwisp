import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("PWA and Android launch configuration", () => {
  it("defines an installable standalone PWA", () => {
    const manifest = JSON.parse(read("public/manifest.webmanifest"));
    expect(manifest).toMatchObject({
      name: "LoanWisp",
      short_name: "LoanWisp",
      display: "standalone",
      start_url: "/",
      scope: "/",
    });
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: "192x192", purpose: expect.stringContaining("any") }),
        expect.objectContaining({ sizes: "512x512", purpose: expect.stringContaining("maskable") }),
      ]),
    );
  });

  it("registers an offline service worker only on web", () => {
    const app = read("App.tsx");
    const webPwa = read("src/services/pwa.web.ts");
    const nativePwa = read("src/services/pwa.ts");
    const worker = read("public/service-worker.js");
    const webPdf = read("src/services/pdfExport.web.ts");

    expect(app).toContain("initializePwa");
    expect(webPwa).toContain("serviceWorker.register");
    expect(webPwa).toContain("manifest.webmanifest");
    expect(nativePwa).not.toContain("serviceWorker");
    expect(worker).toContain('addEventListener("fetch"');
    expect(worker).toContain("caches.open");
    expect(webPdf).toContain("target.print()");
  });

  it("uses the stable Android package and explicit version code", () => {
    const appJson = JSON.parse(read("app.json"));
    expect(appJson.expo.android.package).toBe("com.dtyler.loanwisp");
    expect(appJson.expo.android.versionCode).toBeGreaterThan(0);
    expect(appJson.expo.android.allowBackup).toBe(false);
  });

  it("treats distributable web exports as production builds", () => {
    const packageJson = JSON.parse(read("package.json"));
    expect(packageJson.scripts["build:web"]).toContain(
      "EXPO_PUBLIC_BUILD_PROFILE=production",
    );
  });

  it("publishes release-ready legal and support pages at clean URLs", () => {
    const vercel = JSON.parse(read("vercel.json"));
    expect(vercel).toMatchObject({
      buildCommand: "npm run build:web",
      outputDirectory: "dist",
      cleanUrls: true,
    });

    for (const page of ["privacy", "terms", "support"]) {
      const html = read(`public/${page}.html`);
      expect(html).toContain("<!doctype html>");
      expect(html).toContain("Tourbillion LLC");
      expect(html).toContain("Tyler@tourbillionenergy.com");
      expect(html).not.toMatch(/development (privacy|terms|support|draft)/i);
      expect(html).not.toContain("not a release-ready");
    }

    const privacy = read("public/privacy.html");
    expect(privacy).not.toMatch(/clear site\/app storage, or remove the app/i);
    expect(privacy).toMatch(/uninstalling an installed web app does not reliably clear/i);

    const terms = read("public/terms.html");
    expect(terms).toContain("Commonwealth of Pennsylvania");
    expect(terms).toContain("United States");

    const app = read("App.tsx");
    expect(app).toContain('? "/privacy"');
    expect(app).toContain('? "/terms"');
    expect(app).toContain('? "/support"');
    expect(app).not.toMatch(/\/(privacy|terms|support)\.md/);

    const configuration = read("CONFIGURATION.md");
    expect(configuration).toContain("https://loanwisp.vercel.app/privacy");
    expect(configuration).toContain("Tourbillion LLC");
    expect(configuration).not.toMatch(/public\/(privacy|terms|support)\.md/);

    const worker = read("public/service-worker.js");
    expect(worker).toContain('"/privacy"');
    expect(worker).toContain('"/terms"');
    expect(worker).toContain('"/support"');
    expect(worker).toContain("cache.put(url.pathname");
    expect(worker).not.toContain('cache.put("/", response.clone())');
  });

  it("keeps launch monetization disabled by default", () => {
    const monetization = read("src/services/monetization.ts");
    const app = read("App.tsx");
    expect(monetization).toContain('EXPO_PUBLIC_MONETIZATION_ENABLED === "true"');
    expect(app).toContain("!monetizationEnabled");
    expect(app).toContain("monetizationEnabled &&");
  });
});
