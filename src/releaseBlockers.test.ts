import { describe, expect, it, vi } from "vitest";
import { buildSchedule, calculateMortgage } from "./engine/loan";
import { calculateInvestment, investmentChartPoints } from "./engine/investment";
import { majorToMinor, minorToMajorInput, minorUnitsFromPercent } from "./services/currency";
import { buildInvestmentPdfHtml } from "./services/pdf";

const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn(), multiGet: vi.fn(), multiSet: vi.fn() }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: storage }));
import { loadScenarios } from "./services/scenarios";

describe("release-blocking numeric invariants", () => {
  it("rejects fractional and unsafe loan money", () => {
    for (const principalCents of [1.4, Number.MAX_SAFE_INTEGER + 1])
      expect(() => buildSchedule({ principalCents, annualRatePercent: 5, termMonths: 12, startDate: "2026-01-01" })).toThrow(/safe integer/i);
    expect(() => buildSchedule({ principalCents: 100, annualRatePercent: 5, termMonths: 12, extraPaymentCents: 0.5, startDate: "2026-01-01" })).toThrow(/safe integer/i);
  });

  it("amortizes the advertised high-rate boundary and reconciles", () => {
    const result = buildSchedule({ principalCents: 2_500_000, annualRatePercent: 100, termMonths: 360, startDate: "2026-01-01" });
    expect(result.schedule[0].interestCents).toBe(208_333);
    expect(result.regularPaymentCents).toBe(208_334);
    expect(result.schedule.at(-1)?.balanceCents).toBe(0);
    expect(result.schedule.reduce((sum, row) => sum + row.paymentCents, 0)).toBe(result.totalPaidCents);
  });

  it("uses a stable payment formula for near-zero positive loan rates", () => {
    const result = buildSchedule({
      principalCents: 10_000_000,
      annualRatePercent: 0.000000000001,
      termMonths: 360,
      startDate: "2026-01-01",
    });
    expect(result.regularPaymentCents).toBe(27_778);
    expect(result.schedule.at(-1)?.paymentCents).toBeLessThanOrEqual(27_778);
    expect(result.schedule.at(-1)?.balanceCents).toBe(0);
  });

  it("reconciles realistic randomized schedules exactly", () => {
    let seed = 0x5eed;
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    for (let index = 0; index < 250; index += 1) {
      const principalCents = 1 + Math.floor(random() * 50_000_000);
      const result = buildSchedule({ principalCents, annualRatePercent: random() * 100, termMonths: 1 + Math.floor(random() * 360), extraPaymentCents: Math.floor(random() * 100_000), startDate: "2026-01-01" });
      expect(result.schedule.at(-1)?.balanceCents).toBe(0);
      expect(result.schedule.reduce((sum, row) => sum + row.principalCents, 0)).toBe(principalCents);
      expect(result.schedule.reduce((sum, row) => sum + row.interestCents, 0)).toBe(result.totalInterestCents);
      expect(result.schedule.reduce((sum, row) => sum + row.paymentCents, 0)).toBe(result.totalPaidCents);
    }
  });

  it("defines mortgage total cost over actual payoff months", () => {
    const result = calculateMortgage({
      priceCents: 400_000_00, downPaymentCents: 80_000_00, annualRatePercent: 6,
      termMonths: 360, annualTaxesCents: 4_800_00, annualInsuranceCents: 1_200_00,
      monthlyHoaCents: 25_000, monthlyPmiCents: 10_000, extraPrincipalCents: 5_000,
      firstPaymentDate: "2026-01-01",
    });
    const monthlyRecurring = 40_000 + 10_000 + 25_000 + 10_000;
    expect(result.recurringTotalCents).toBe(monthlyRecurring * result.schedule.length);
    expect(result.totalCostCents).toBe(80_000_00 + result.totalPaidCents + monthlyRecurring * result.schedule.length);
  });

  it("counts recurring housing costs over the selected term for an all-cash home", () => {
    const result = calculateMortgage({
      priceCents: 5_000_000, downPaymentCents: 5_000_000, annualRatePercent: 6,
      termMonths: 360, annualTaxesCents: 120_000, annualInsuranceCents: 60_000,
      monthlyHoaCents: 10_000, monthlyPmiCents: 0, extraPrincipalCents: 0,
      firstPaymentDate: "2026-01-01",
    });
    expect(result.monthlyTotalCents).toBe(25_000);
    expect(result.recurringTotalCents).toBe(9_000_000);
    expect(result.totalCostCents).toBe(14_000_000);
  });

  it("rounds percent-derived money directly in selected minor units", () => {
    const cases = [
      ["USD", 10_000, "33.333", 3_333, "33.33"],
      ["JPY", 100, "20.5", 21, "21"],
      ["KWD", 100_000, "33.333", 33_333, "33.333"],
      ["CLF", 1_000_000, "33.3333", 333_333, "33.3333"],
    ] as const;
    for (const [currency, base, percent, expected, input] of cases) {
      const derived = minorUnitsFromPercent(base, percent, "en");
      expect(derived).toBe(expected);
      expect(minorToMajorInput(derived, "en", currency)).toBe(input);
      expect(majorToMinor(input, "en", currency)).toBe(expected);
    }
    expect(minorUnitsFromPercent(Number.MAX_SAFE_INTEGER, "100.0001", "en")).toBeNaN();
  });

  it("uses stable investment math and rejects unsafe results", () => {
    const tiny = calculateInvestment({ initialCents: 1, monthlyContributionCents: 1, annualReturnPercent: 0.00000000000001, years: 100 });
    expect([tiny.futureValueCents, tiny.totalContributedCents, tiny.growthCents]).toEqual([1201, 1201, 0]);
    expect(() => calculateInvestment({ initialCents: 1.4, monthlyContributionCents: 1, annualReturnPercent: 7, years: 10 })).toThrow(/safe integer/i);
    expect(() => calculateInvestment({ initialCents: Number.MAX_SAFE_INTEGER, monthlyContributionCents: 1, annualReturnPercent: 0, years: 1 })).toThrow(/safe integer/i);
    expect(() => calculateInvestment({ initialCents: 100, monthlyContributionCents: 100, annualReturnPercent: 100, years: 100 })).toThrow(/safe integer/i);
  });

  it("always includes the final investment chart point once", () => {
    for (const years of [20, 100]) {
      const points = investmentChartPoints(calculateInvestment({ initialCents: 100, monthlyContributionCents: 10, annualReturnPercent: 7, years }).yearly);
      expect(points.at(-1)?.year).toBe(years);
      expect(points.filter((point) => point.year === years)).toHaveLength(1);
    }
  });

  it("renders every investment PDF projection", () => {
    const html = buildInvestmentPdfHtml({ title: "Growth", subtitle: "Projection", metrics: [], yearly: [
      { year: 1, valueCents: 1234, contributedCents: 1000, growthCents: 234 },
      { year: 2, valueCents: 2500, contributedCents: 2000, growthCents: 500 },
    ], language: "es", currency: "EUR" });
    expect((html.match(/data-projection-row/g) ?? [])).toHaveLength(2);
    expect(html).toContain("25,00");
  });

  it("drops malformed and unsafe persisted scenarios", async () => {
    storage.getItem.mockResolvedValue(JSON.stringify([
      { id: "ok", kind: "investment", name: "Safe", createdAt: "2026-01-01T00:00:00Z", values: {}, monthlyCents: 1, totalInterestCents: -2, currency: "USD", language: "en", yearly: [{ year: 1, valueCents: 1, contributedCents: 3, growthCents: -2 }] },
      { id: "unsafe", kind: "loan", name: "Bad", createdAt: "x", values: {}, monthlyCents: Number.MAX_SAFE_INTEGER + 1, totalInterestCents: 2 },
      { id: "shape", kind: "wat", name: "Bad", values: [], monthlyCents: 1, totalInterestCents: 2 },
    ]));
    await expect(loadScenarios()).resolves.toEqual([expect.objectContaining({ id: "ok", kind: "investment" })]);
  });
});
