import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const appConfig = JSON.parse(readFileSync(resolve(root, "app.json"), "utf8")).expo;
const validAds = {
  EXPO_PUBLIC_ADMOB_ANDROID_APP_ID: "ca-app-pub-1234567890123456~1234567890",
  EXPO_PUBLIC_ADMOB_IOS_APP_ID: "ca-app-pub-1234567890123456~1234567891",
  EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID: "ca-app-pub-1234567890123456/1234567892",
  EXPO_PUBLIC_ADMOB_IOS_BANNER_ID: "ca-app-pub-1234567890123456/1234567893",
};

const runConfig = (legal: Record<string, string>) => {
  const env = { ...process.env };
  delete env.EXPO_PUBLIC_PRIVACY_URL;
  delete env.EXPO_PUBLIC_TERMS_URL;
  delete env.EXPO_PUBLIC_SUPPORT_URL;
  return spawnSync(process.execPath, ["-e", "require('./app.config.js')({config:{}})"], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...env,
      ...validAds,
      EXPO_PUBLIC_BUILD_PROFILE: "production",
      EXPO_PUBLIC_MONETIZATION_ENABLED: "true",
      ...legal,
    },
  });
};

const runFreeProductionConfig = () => {
  const env = { ...process.env };
  for (const key of [
    "EXPO_PUBLIC_ADMOB_ANDROID_APP_ID",
    "EXPO_PUBLIC_ADMOB_IOS_APP_ID",
    "EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID",
    "EXPO_PUBLIC_ADMOB_IOS_BANNER_ID",
  ])
    delete env[key];
  return spawnSync(process.execPath, ["-e", "require('./app.config.js')({config:{}})"], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...env,
      EXPO_PUBLIC_BUILD_PROFILE: "production",
      EXPO_PUBLIC_MONETIZATION_ENABLED: "false",
      EXPO_PUBLIC_PRIVACY_URL: "https://loanwisp.app/privacy",
      EXPO_PUBLIC_TERMS_URL: "https://loanwisp.app/terms",
      EXPO_PUBLIC_SUPPORT_URL: "https://loanwisp.app/support",
    },
  });
};

const runMonetizedProductionWithoutAds = () => {
  const env = { ...process.env };
  for (const key of Object.keys(validAds)) delete env[key];
  return spawnSync(process.execPath, ["-e", "require('./app.config.js')({config:{}})"], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...env,
      EXPO_PUBLIC_BUILD_PROFILE: "production",
      EXPO_PUBLIC_MONETIZATION_ENABLED: "true",
      EXPO_PUBLIC_PRIVACY_URL: "https://loanwisp.app/privacy",
      EXPO_PUBLIC_TERMS_URL: "https://loanwisp.app/terms",
      EXPO_PUBLIC_SUPPORT_URL: "https://loanwisp.app/support",
    },
  });
};

const runResolvedProductionConfig = () =>
  spawnSync(
    process.execPath,
    [
      "-e",
      "const base=require('./app.json').expo; console.log(JSON.stringify(require('./app.config.js')({config:base})))",
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        EAS_BUILD_PROFILE: "production",
        EXPO_PUBLIC_MONETIZATION_ENABLED: "false",
        EXPO_PUBLIC_PRIVACY_URL: "https://loanwisp.app/privacy",
        EXPO_PUBLIC_TERMS_URL: "https://loanwisp.app/terms",
        EXPO_PUBLIC_SUPPORT_URL: "https://loanwisp.app/support",
      },
    },
  );

describe("production legal URL configuration", () => {
  it("allows the free launch phase without AdMob credentials", () => {
    const result = runFreeProductionConfig();
    expect(result.status, result.stderr).toBe(0);
  });

  it("still rejects missing AdMob credentials when monetization is enabled", () => {
    const result = runMonetizedProductionWithoutAds();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("EXPO_PUBLIC_ADMOB_ANDROID_APP_ID");
    expect(result.stderr).toContain("EXPO_PUBLIC_ADMOB_IOS_APP_ID");
  });
  it("rejects missing legal URLs", () => {
    const result = runConfig({});
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("EXPO_PUBLIC_PRIVACY_URL");
    expect(result.stderr).toContain("EXPO_PUBLIC_TERMS_URL");
    expect(result.stderr).toContain("EXPO_PUBLIC_SUPPORT_URL");
  });

  it.each([
    ["EXPO_PUBLIC_PRIVACY_URL", "https://example.com/privacy"],
    ["EXPO_PUBLIC_TERMS_URL", "http://loanwisp.app/terms"],
    ["EXPO_PUBLIC_SUPPORT_URL", "https://placeholder.invalid/support"],
  ])("rejects invalid %s", (key, value) => {
    const result = runConfig({
      EXPO_PUBLIC_PRIVACY_URL: "https://loanwisp.app/privacy",
      EXPO_PUBLIC_TERMS_URL: "https://loanwisp.app/terms",
      EXPO_PUBLIC_SUPPORT_URL: "https://loanwisp.app/support",
      [key]: value,
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(key);
  });

  it("accepts non-placeholder HTTPS legal URLs", () => {
    const result = runConfig({
      EXPO_PUBLIC_PRIVACY_URL: "https://loanwisp.app/privacy",
      EXPO_PUBLIC_TERMS_URL: "https://loanwisp.app/terms",
      EXPO_PUBLIC_SUPPORT_URL: "https://loanwisp.app/support",
    });
    expect(result.status, result.stderr).toBe(0);
  });
});

describe("iOS release identity", () => {
  it("keeps the approved identity and universal device layout", () => {
    expect(appConfig).toMatchObject({
      name: "LoanWisp",
      slug: "loanwisp",
      scheme: "loanwisp",
      orientation: "default",
      icon: "./assets/icon.png",
      owner: "dtyler92",
      ios: {
        supportsTablet: true,
        bundleIdentifier: "com.dtyler.loanwisp",
        buildNumber: "1",
        deploymentTarget: "15.1",
        infoPlist: {
          CFBundleDisplayName: "LoanWisp",
          ITSAppUsesNonExemptEncryption: false,
        },
      },
    });
  });

  it("stays linked to the intended EAS project", () => {
    expect(appConfig.extra.eas.projectId).toBe(
      "10d4ef34-bc75-43e5-915b-8222b9e843da",
    );
  });

  it("preserves identity and legal URLs after dynamic config composition", () => {
    const result = runResolvedProductionConfig();
    expect(result.status, result.stderr).toBe(0);
    const resolved = JSON.parse(result.stdout);
    expect(resolved.ios).toMatchObject({
      supportsTablet: true,
      bundleIdentifier: "com.dtyler.loanwisp",
      buildNumber: "1",
    });
    expect(resolved.extra).toMatchObject({
      buildProfile: "production",
      monetizationEnabled: false,
      privacyUrl: "https://loanwisp.app/privacy",
      termsUrl: "https://loanwisp.app/terms",
      supportUrl: "https://loanwisp.app/support",
      eas: { projectId: "10d4ef34-bc75-43e5-915b-8222b9e843da" },
    });
  });
});