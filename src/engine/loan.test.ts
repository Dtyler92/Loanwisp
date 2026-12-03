import { describe, expect, it } from "vitest";
import {
  buildSchedule,
  calculateMortgage,
  convertTermValue,
  termToMonths,
  validateLoan,
} from "./loan";

describe("integer-cent amortization engine", () => {
  it("keeps principal and schedule exactly consistent", () => {
    const result = buildSchedule({
      principalCents: 30_000_000,
      annualRatePercent: 6.5,
      termMonths: 360,
      extraPaymentCents: 0,
      startDate: "2026-01-01",
    });
    expect(
      result.schedule.reduce((sum, row) => sum + row.principalCents, 0),
    ).toBe(30_000_000);
    expect(result.schedule.length).toBe(360);
    expect(result.schedule.at(-1)?.balanceCents).toBe(0);
  });

  it("supports zero percent and a final partial payment", () => {
    const result = buildSchedule({
      principalCents: 100_00,
      annualRatePercent: 0,
      termMonths: 3,
      extraPaymentCents: 10_00,
      startDate: "2026-01-01",
    });
    expect(result.schedule.map((row) => row.paymentCents)).toEqual([
      4333, 4333, 1334,
    ]);
    expect(result.totalInterestCents).toBe(0);
  });

  it("extra principal shortens payoff and saves interest", () => {
    const base = buildSchedule({
      principalCents: 25_000_00,
      annualRatePercent: 8,
      termMonths: 60,
      extraPaymentCents: 0,
      startDate: "2026-01-01",
    });
    const extra = buildSchedule({
      principalCents: 25_000_00,
      annualRatePercent: 8,
      termMonths: 60,
      extraPaymentCents: 10_000,
      startDate: "2026-01-01",
    });
    expect(extra.schedule.length).toBeLessThan(base.schedule.length);
    expect(extra.totalInterestCents).toBeLessThan(base.totalInterestCents);
  });

  it("accepts a 100% down mortgage with a zero monthly total", () => {
    const result = calculateMortgage({
      priceCents: 50_000_00,
      downPaymentCents: 50_000_00,
      annualRatePercent: 7,
      termMonths: 360,
      annualTaxesCents: 0,
      annualInsuranceCents: 0,
      monthlyHoaCents: 0,
      monthlyPmiCents: 0,
      extraPrincipalCents: 0,
      firstPaymentDate: "2026-01-01",
    });
    expect(result.financedCents).toBe(0);
    expect(result.monthlyTotalCents).toBe(0);
    expect(result.schedule).toEqual([]);
  });

  it("matches independently published fixed-payment references", () => {
    const mortgage = buildSchedule({
      principalCents: 100_000_00,
      annualRatePercent: 6,
      termMonths: 360,
      startDate: "2026-01-01",
    });
    const personal = buildSchedule({
      principalCents: 25_000_00,
      annualRatePercent: 8.25,
      termMonths: 60,
      startDate: "2026-01-01",
    });
    expect(mortgage.regularPaymentCents).toBe(59_955); // formula reference: $599.550525…
    expect(personal.regularPaymentCents).toBe(50_991); // formula reference: $509.906291…
    expect(mortgage.schedule).toHaveLength(360);
    expect(mortgage.schedule.at(-1)?.paymentCents).toBe(60_000);
    expect(
      mortgage.schedule.reduce((sum, row) => sum + row.principalCents, 0),
    ).toBe(100_000_00);
    expect(mortgage.totalPaidCents).toBe(
      100_000_00 + mortgage.totalInterestCents,
    );
    expect(
      mortgage.schedule.reduce((sum, row) => sum + row.paymentCents, 0),
    ).toBe(mortgage.totalPaidCents);
  });

  it("reports a complete mortgage housing breakdown with nonzero expenses", () => {
    const result = calculateMortgage({
      priceCents: 400_000_00,
      downPaymentCents: 80_000_00,
      annualRatePercent: 6,
      termMonths: 360,
      annualTaxesCents: 4_800_00,
      annualInsuranceCents: 1_200_00,
      monthlyHoaCents: 25_000,
      monthlyPmiCents: 10_000,
      extraPrincipalCents: 5_000,
      firstPaymentDate: "2026-01-01",
    });
    expect(result.monthlyTaxesCents).toBe(40_000);
    expect(result.monthlyInsuranceCents).toBe(10_000);
    expect(result.monthlyTotalCents).toBe(
      result.schedule[0].paymentCents + 40_000 + 10_000 + 25_000 + 10_000,
    );
  });

  it("keeps expenses in a 100% down mortgage total", () => {
    const result = calculateMortgage({
      priceCents: 50_000_00,
      downPaymentCents: 50_000_00,
      annualRatePercent: 7,
      termMonths: 360,
      annualTaxesCents: 1_200_00,
      annualInsuranceCents: 600_00,
      monthlyHoaCents: 10_000,
      monthlyPmiCents: 0,
      extraPrincipalCents: 0,
      firstPaymentDate: "2026-01-01",
    });
    expect(result.financedCents).toBe(0);
    expect(result.monthlyTotalCents).toBe(25_000);
    expect(result.schedule).toEqual([]);
  });

  it("caps a displayed payment at the actual first payoff payment", () => {
    const loan = buildSchedule({
      principalCents: 100_00,
      annualRatePercent: 12,
      termMonths: 12,
      extraPaymentCents: 100_000_00,
      startDate: "2026-01-01",
    });
    expect(loan.regularPaymentCents).toBe(888);
    expect(loan.schedule).toHaveLength(1);
    expect(loan.schedule[0].paymentCents).toBe(10_100);

    const mortgage = calculateMortgage({
      priceCents: 100_00,
      downPaymentCents: 0,
      annualRatePercent: 12,
      termMonths: 12,
      annualTaxesCents: 1_200_00,
      annualInsuranceCents: 600_00,
      monthlyHoaCents: 2_500,
      monthlyPmiCents: 500,
      extraPrincipalCents: 100_000_00,
      firstPaymentDate: "2026-01-01",
    });
    expect(mortgage.firstFinancedPaymentCents).toBe(10_100);
    expect(mortgage.monthlyTotalCents).toBe(
      10_100 + 10_000 + 5_000 + 2_500 + 500,
    );
  });

  it("converts precise terms to safe integer months", () => {
    expect(termToMonths("60", "months")).toBe(60);
    expect(termToMonths("5", "years")).toBe(60);
    expect(termToMonths("2.5", "years")).toBe(30);
    expect(termToMonths("2.51", "years")).toBeNull();
    expect(termToMonths("", "months")).toBeNull();
    const oneMonthInYears = convertTermValue("1", "months", "years");
    expect(oneMonthInYears).toBe("0.08333333333333333");
    expect(convertTermValue(oneMonthInYears, "years", "months")).toBe("1");
    expect(termToMonths(oneMonthInYears, "years")).toBe(1);
    expect(convertTermValue("18", "months", "years", "es")).toBe("1,5");
    expect(termToMonths("1,5", "years", "es")).toBe(18);
  });

  it("rejects impossible calendar dates", () => {
    expect(() =>
      buildSchedule({
        principalCents: 100_00,
        annualRatePercent: 5,
        termMonths: 12,
        startDate: "2026-02-30",
      }),
    ).toThrow(/date/i);
  });

  it("rejects empty, negative, over-price down payment, zero term, and unsupported ranges", () => {
    expect(
      validateLoan({
        principalCents: NaN,
        annualRatePercent: 5,
        termMonths: 12,
      }),
    ).toContain("Enter an amount.");
    expect(
      validateLoan({
        principalCents: -1,
        annualRatePercent: 5,
        termMonths: 12,
      }),
    ).toContain("Amount cannot be negative.");
    expect(
      validateLoan({
        principalCents: 100,
        annualRatePercent: 5,
        termMonths: 0,
      }),
    ).toContain("Term must be at least 1 month.");
    expect(
      validateLoan({
        principalCents: 100,
        annualRatePercent: 101,
        termMonths: 12,
      }),
    ).toContain("Rate must be between 0% and 100%.");
    expect(() =>
      buildSchedule({
        principalCents: 100_00,
        annualRatePercent: 5,
        termMonths: 12,
        extraPaymentCents: -1,
        startDate: "2026-01-01",
      }),
    ).toThrow(/Extra payment/);
    expect(() =>
      buildSchedule({
        principalCents: 100_00,
        annualRatePercent: 5,
        termMonths: 12,
        startDate: "not-a-date",
      }),
    ).toThrow(/date/);
    expect(() =>
      calculateMortgage({
        priceCents: 100_00,
        downPaymentCents: 101_00,
        annualRatePercent: 5,
        termMonths: 12,
        annualTaxesCents: 0,
        annualInsuranceCents: 0,
        monthlyHoaCents: 0,
        monthlyPmiCents: 0,
        extraPrincipalCents: 0,
        firstPaymentDate: "2026-01-01",
      }),
    ).toThrow(/Down payment/);
  });
});
