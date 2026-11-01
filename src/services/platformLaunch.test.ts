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

  it("keeps launch monetization disabled by default", () => {
    const monetization = read("src/services/monetization.ts");
    const app = read("App.tsx");
    expect(monetization).toContain('EXPO_PUBLIC_MONETIZATION_ENABLED === "true"');
    expect(app).toContain("!monetizationEnabled");
    expect(app).toContain("monetizationEnabled &&");
  });
});
