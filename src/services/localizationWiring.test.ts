import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const app = readFileSync(resolve(root, "App.tsx"), "utf8");

describe("localization and currency wiring", () => {
  it("hydrates and persists language and currency settings", () => {
    expect(app).toContain("loadLanguage");
    expect(app).toContain("migratePersistedDrafts");
    expect(app).toContain("loadCurrency");
    expect(app).toContain("saveCurrency");
    expect(app).toContain("CurrencyPicker");
  });

  it("keeps selected currency out of calculator numeric state", () => {
    expect(app).toContain("formatMoney");
    expect(app).toContain("currencyDisplay");
    expect(app).not.toMatch(/setV\([^)]*currency/);
  });

  it("keeps exactly three primary tabs and reset defaults", () => {
    expect(app).toContain('const primaryTabs: Tab[] = ["loan", "mortgage", "investment"]');
    expect(app).toContain('setLanguage("en")');
    expect(app).toContain('setCurrency("USD")');
  });

  it("wires strict locale parsing and localized date suffixes through calculators", () => {
    expect(app).toContain("parseLocalizedNumber(value, language)");
    expect(app).toContain("majorToMinor(value, language, currency)");
    expect(app.match(/suffix=\{tr\("dateFormat"\)\}/g)).toHaveLength(2);
    expect(app).not.toContain('suffix="YYYY-MM-DD"');
  });

  it("gives only the active currency row selected accessibility semantics", () => {
    expect(app).toContain('code === selected ? "selectedCurrency" : "currencyOption"');
    expect(app).toContain("accessibilityState={code === selected ? { selected: true } : undefined}");
    expect(app).not.toContain("accessibilityState={{ selected: code === selected }}");
  });

  it("migrates every persisted draft before changing language from settings or a scenario", () => {
    expect(app).toContain("migratePersistedDrafts(current, next)");
    expect(app).toMatch(/await migratePersistedDrafts\(current, next\);[\s\S]{0,180}setLanguage\(next\)/);
    expect(app).not.toContain("await saveLanguage");
    expect(app).toMatch(/openScenario = async[\s\S]{0,180}await changeLanguage\(item\.language\)[\s\S]{0,500}setLoaded\(item\)/);
    expect(app).toContain('saveDraft(kind, value, draftOption, language)');
    expect(app).toContain('loadDraft(kind, localizedDefaults, draftOption, requestedLanguage)');
    expect(app).toContain("languageRef.current");
    expect(app).toContain("currentLanguageRef.current");
    expect(app).toContain("languageChangeQueueRef.current.then");
  });
});
