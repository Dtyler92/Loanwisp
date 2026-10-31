import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const canonicalProductId = "com.dtyler.loanwisp.pro.annual";
const productSources = [
  "App.tsx",
  "README.md",
  "CONFIGURATION.md",
  "DESIGN.md",
  "app.config.js",
  "modules/loanwisp-storekit/ios/LoanWispStoreKit.podspec",
  "modules/loanwisp-storekit/ios/LoanWispStoreKitModule.swift",
  "public/privacy.md",
  "public/support.md",
  "public/terms.md",
  "src/services/storeKit.ts",
];

describe("annual Pro subscription source", () => {
  it("uses the canonical annual product ID and subscription configuration", () => {
    const storeKit = read("src/services/storeKit.ts");
    const configuration = read("CONFIGURATION.md");
    const appConfig = read("app.config.js");
    const swift = read("modules/loanwisp-storekit/ios/LoanWispStoreKitModule.swift");

    expect(storeKit).toContain(canonicalProductId);
    expect(configuration).toContain(canonicalProductId);
    expect(appConfig).toContain(canonicalProductId);
    expect(swift).toContain(canonicalProductId);
    expect(configuration).toMatch(/auto-renewable/i);
    expect(configuration).toContain("$2.99/year");
  });

  it("contains no legacy purchase model or price in product-facing sources", () => {
    const legacyModel = new RegExp(["life", "time"].join(""), "i");
    const nonConsumable = new RegExp(["non", "consumable"].join("[- ]?"), "i");
    const oldPrice = new RegExp(["5", "99"].join("[.$]"));

    for (const path of productSources) {
      const source = read(path);
      expect(source, path).not.toMatch(legacyModel);
      expect(source, path).not.toMatch(nonConsumable);
      expect(source, path).not.toMatch(oldPrice);
    }
  });

  it("shows localized annual pricing and required renewal disclosures near purchase", () => {
    const app = read("App.tsx");

    expect(app).toContain("entitlement.displayPrice");
    expect(app).toContain("/ year");
    expect(app).toMatch(/auto-renews annually until canceled/i);
    expect(app).toMatch(/charged\s+to your Apple ID/i);
    expect(app).toMatch(/cancel or manage[\s\S]*Apple account settings/i);
    expect(app).toContain("Restore purchases");
    expect(app).toContain("Manage subscription");
    expect(app).toContain("Terms of Use");
    expect(app).toContain("EXPO_PUBLIC_TERMS_URL");
  });

  it("keeps exactly the Mortgage and Loans primary tabs", () => {
    const app = read("App.tsx");
    expect(app).toContain('type Tab = "mortgage" | "loan"');
    expect(app).toContain('(["mortgage", "loan"] as Tab[])');
  });

  it("requires subscription type and expiry checks in every native entitlement path", () => {
    const swift = read("modules/loanwisp-storekit/ios/LoanWispStoreKitModule.swift");

    expect(swift).toContain(".autoRenewable");
    expect(swift).toContain("expirationDate");
    expect(swift).toContain("cachedExpirationDate");
    expect(swift).toContain("Transaction.currentEntitlements");
    expect(swift).toContain("Transaction.latest(for: productId)");
    expect(swift).toContain("Transaction.updates");
    expect(swift).toMatch(/expirationDate\s*>\s*now/);
    expect(swift).not.toMatch(/UserDefaults\.standard\.bool/);
    expect(swift).not.toMatch(/cache\(true/);
  });
});
