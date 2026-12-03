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
  "public/privacy.html",
  "public/support.html",
  "public/terms.html",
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
    const copy = `${app}\n${read("src/services/localization.ts")}`;

    expect(app).toContain("entitlement.displayPrice");
    expect(copy).toContain("/ year");
    expect(copy).toMatch(/auto-renews annually until canceled/i);
    expect(copy).toMatch(/charged\s+to your Apple ID/i);
    expect(copy).toMatch(/cancel or manage[\s\S]*Apple account settings/i);
    expect(copy).toContain("Restore purchases");
    expect(copy).toContain("Manage subscription");
    expect(copy).toContain("Terms of Use");
    expect(app).toContain("EXPO_PUBLIC_TERMS_URL");
  });

  it("keeps exactly the Loans, Mortgage, and Investment primary tabs", () => {
    const app = read("App.tsx");
    expect(app).toContain('type Tab = "loan" | "mortgage" | "investment"');
    expect(app).toContain('const primaryTabs: Tab[] = ["loan", "mortgage", "investment"]');
    expect(app).toContain('useState<Tab>("loan")');
    expect(app).toContain("function Investment(");
    expect(app).toContain("saveHomeTab");
    expect(app).not.toContain("PERSONAL · AUTO · MORE");
    expect(app).not.toContain("Test a payoff plan, then make it yours.");
  });

  it("keeps payment cost details collapsed until the user expands them", () => {
    const app = read("App.tsx");
    expect(app).toContain("function PaymentDetails(");
    expect(app).toContain("useState(false)");
    expect(app).toContain('label={tr("monthlyInterest")}');
    expect(app).toContain('label={tr("totalInterest")}');
    expect(app).toContain('totalLabel ?? tr("totalRepayment")');
    expect(app).toContain('totalLabel={tr("totalCost")}');
    expect(app).toContain('accessibilityState={{ expanded: open }}');
  });

  it("requires subscription type and expiry checks in every native entitlement path", () => {
    const swift = read("modules/loanwisp-storekit/ios/LoanWispStoreKitModule.swift");

    expect(swift).toContain(".autoRenewable");
    expect(swift).toContain("expirationDate");
    expect(swift).toContain("cachedEntitlement");
    expect(swift).toContain("Transaction.currentEntitlements");
    expect(swift).toContain("Transaction.latest(for: productId)");
    expect(swift).toContain("Transaction.updates");
    expect(swift).toMatch(/expiration\s*>\s*now/);
    expect(swift).not.toMatch(/UserDefaults\.standard\.bool/);
    expect(swift).not.toMatch(/cache\(true/);
  });

  it("handles verified billing grace periods without native expiry timers", () => {
    const swift = read("modules/loanwisp-storekit/ios/LoanWispStoreKitModule.swift");

    expect(swift).toContain("Product.SubscriptionInfo.Status");
    expect(swift).toContain("gracePeriodExpirationDate");
    expect(swift).toContain(".inGracePeriod");
    expect(swift).toContain(".inBillingRetryPeriod");
    expect(swift).toContain(".subscribed");
    expect(swift).toContain(".expired");
    expect(swift).toContain(".revoked");
    expect(swift).toContain("guard case .verified(let renewalInfo)");
    expect(swift).toContain("guard case .verified(let transaction)");
    expect(swift).not.toContain("expirationTasks");
    expect(swift).not.toContain("scheduleExpiration");
    expect(swift).toContain("signedDateTimestampMs");
    expect(swift).toContain("transactionId");
  });

  it("re-queries StoreKit at the effective boundary with ordering guards", () => {
    const app = read("App.tsx");
    const ordering = read("src/services/entitlementOrdering.ts");

    expect(app).toContain("refreshEntitlement");
    expect(app).toContain("effectiveExpirationTimestampMs");
    expect(app).not.toMatch(/isPro:\s*false,\s*state:\s*"expired"/);
    expect(ordering).toContain("signedDateTimestampMs");
    expect(ordering).toContain("denialPriority");
  });

  it("shows explicit feedback when restore finds no active subscription", () => {
    const source = `${read("App.tsx")}\n${read("src/services/localization.ts")}`;
    expect(source).toContain("No active subscription found");
    expect(source).toContain("Could not restore purchases");
  });

  it("keeps Expo protocol conformance nonisolated under actor isolation", () => {
    const swift = read("modules/loanwisp-storekit/ios/LoanWispStoreKitModule.swift");
    expect(swift).toContain("nonisolated public func definition()");
  });
});
