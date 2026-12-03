import { describe, expect, it } from "vitest";
import { translations, translate, resolveLanguage } from "./localization";

describe("localization", () => {
  it("keeps Spanish complete with exactly the English message keys", () => {
    expect(Object.keys(translations.es).sort()).toEqual(Object.keys(translations.en).sort());
    expect(Object.keys(translations.en).length).toBeGreaterThan(100);
  });

  it("defaults stale languages and missing messages to English", () => {
    expect(resolveLanguage("fr")).toBe("en");
    expect(translate("settings", "es")).toBe("Configuración");
    expect(translate("settings", "fr" as never)).toBe("Settings");
  });

  it("interpolates named values without changing surrounding translation", () => {
    expect(translate("estimatedValueAfter", "es", { years: 10 })).toBe("Valor estimado después de 10 años");
  });

  it("uses homeowner-friendly Loan Details copy for secondary totals", () => {
    expect(translate("paymentDetails", "en")).toBe("Loan details");
    expect(translate("showPaymentDetails", "en")).toBe("Show loan details");
    expect(translate("paymentDetails", "es")).toBe("Detalles del préstamo");
  });

  it("localizes the ISO date-format suffix consistently", () => {
    expect(translate("dateFormat", "en")).toBe("YYYY-MM-DD");
    expect(translate("dateFormat", "es")).toBe("AAAA-MM-DD");
    expect(translate("realDate", "es")).toContain("AAAA-MM-DD");
  });
});
