import { describe, expect, it } from "vitest";
import {
  calculateInvestment,
  investmentChartBarHeight,
  investmentChartScaleMax,
  validateInvestment,
} from "./investment";

describe("investment projection engine", () => {
  it("projects monthly end-of-period contributions with compound growth", () => {
    const result = calculateInvestment({
      initialCents: 1_000_000,
      monthlyContributionCents: 50_000,
      annualReturnPercent: 7,
      years: 10,
    });

    expect(result.futureValueCents).toBe(10_663_902);
    expect(result.totalContributedCents).toBe(7_000_000);
    expect(result.growthCents).toBe(3_663_902);
    expect(result.yearly).toHaveLength(10);
    expect(result.yearly.at(-1)?.valueCents).toBe(result.futureValueCents);
  });

  it("handles zero return without dividing by zero", () => {
    const result = calculateInvestment({
      initialCents: 200_000,
      monthlyContributionCents: 10_000,
      annualReturnPercent: 0,
      years: 2,
    });
    expect(result.futureValueCents).toBe(440_000);
    expect(result.growthCents).toBe(0);
  });

  it("supports a zero starting balance and zero monthly contribution", () => {
    expect(
      calculateInvestment({
        initialCents: 0,
        monthlyContributionCents: 0,
        annualReturnPercent: 8,
        years: 30,
      }).futureValueCents,
    ).toBe(0);
  });

  it("keeps chart scaling bounded when losses make the final value tiny", () => {
    const result = calculateInvestment({
      initialCents: 1_000_000,
      monthlyContributionCents: 0,
      annualReturnPercent: -10,
      years: 100,
    });
    const displayed = result.yearly.filter(
      (_, index) => index % Math.max(1, Math.ceil(result.yearly.length / 18)) === 0,
    );
    const scaleMax = investmentChartScaleMax(displayed);

    expect(result.futureValueCents).toBe(44);
    expect(scaleMax).toBe(displayed[0].valueCents);
    expect(Math.max(...displayed.map((point) => investmentChartBarHeight(point.valueCents, scaleMax)))).toBeLessThanOrEqual(102);
    expect(Math.min(...displayed.map((point) => investmentChartBarHeight(point.valueCents, scaleMax)))).toBeGreaterThanOrEqual(10);
    expect(investmentChartScaleMax([{ valueCents: 0 }])).toBe(1);
    expect(investmentChartBarHeight(10_000, 1)).toBe(102);
  });

  it("rejects negative money, unsupported returns, and invalid horizons", () => {
    expect(
      validateInvestment({
        initialCents: -1,
        monthlyContributionCents: 0,
        annualReturnPercent: 7,
        years: 10,
      }),
    ).toContain("Starting amount cannot be negative.");
    expect(
      validateInvestment({
        initialCents: 0,
        monthlyContributionCents: -1,
        annualReturnPercent: 7,
        years: 10,
      }),
    ).toContain("Monthly contribution cannot be negative.");
    expect(
      validateInvestment({
        initialCents: 0,
        monthlyContributionCents: 0,
        annualReturnPercent: 101,
        years: 10,
      }),
    ).toContain("Return must be between -100% and 100%.");
    expect(
      validateInvestment({
        initialCents: 0,
        monthlyContributionCents: 0,
        annualReturnPercent: 7,
        years: 0,
      }),
    ).toContain("Years must be between 1 and 100.");
  });
});
