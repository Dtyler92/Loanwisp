import { describe, expect, it } from 'vitest';
import { buildSchedule, calculateMortgage, validateLoan } from './loan';

describe('integer-cent amortization engine', () => {
  it('keeps principal and schedule exactly consistent', () => {
    const result = buildSchedule({ principalCents: 30_000_000, annualRatePercent: 6.5, termMonths: 360, extraPaymentCents: 0, startDate: '2026-01-01' });
    expect(result.schedule.reduce((sum, row) => sum + row.principalCents, 0)).toBe(30_000_000);
    expect(result.schedule.length).toBe(360);
    expect(result.schedule.at(-1)?.balanceCents).toBe(0);
  });

  it('supports zero percent and a final partial payment', () => {
    const result = buildSchedule({ principalCents: 100_00, annualRatePercent: 0, termMonths: 3, extraPaymentCents: 10_00, startDate: '2026-01-01' });
    expect(result.schedule.map(row => row.paymentCents)).toEqual([4333, 4333, 1334]);
    expect(result.totalInterestCents).toBe(0);
  });

  it('extra principal shortens payoff and saves interest', () => {
    const base = buildSchedule({ principalCents: 25_000_00, annualRatePercent: 8, termMonths: 60, extraPaymentCents: 0, startDate: '2026-01-01' });
    const extra = buildSchedule({ principalCents: 25_000_00, annualRatePercent: 8, termMonths: 60, extraPaymentCents: 10_000, startDate: '2026-01-01' });
    expect(extra.schedule.length).toBeLessThan(base.schedule.length);
    expect(extra.totalInterestCents).toBeLessThan(base.totalInterestCents);
  });

  it('accepts a 100% down mortgage with a zero monthly total', () => {
    const result = calculateMortgage({ priceCents: 50_000_00, downPaymentCents: 50_000_00, annualRatePercent: 7, termMonths: 360, annualTaxesCents: 0, annualInsuranceCents: 0, monthlyHoaCents: 0, monthlyPmiCents: 0, extraPrincipalCents: 0, firstPaymentDate: '2026-01-01' });
    expect(result.financedCents).toBe(0);
    expect(result.monthlyTotalCents).toBe(0);
    expect(result.schedule).toEqual([]);
  });

  it('rejects empty, negative, over-price down payment, zero term, and unsupported ranges', () => {
    expect(validateLoan({ principalCents: NaN, annualRatePercent: 5, termMonths: 12 })).toContain('Enter an amount.');
    expect(validateLoan({ principalCents: -1, annualRatePercent: 5, termMonths: 12 })).toContain('Amount cannot be negative.');
    expect(validateLoan({ principalCents: 100, annualRatePercent: 5, termMonths: 0 })).toContain('Term must be at least 1 month.');
    expect(validateLoan({ principalCents: 100, annualRatePercent: 101, termMonths: 12 })).toContain('Rate must be between 0% and 100%.');
    expect(() => buildSchedule({ principalCents: 100_00, annualRatePercent: 5, termMonths: 12, extraPaymentCents: -1, startDate: '2026-01-01' })).toThrow(/Extra payment/);
    expect(() => buildSchedule({ principalCents: 100_00, annualRatePercent: 5, termMonths: 12, startDate: 'not-a-date' })).toThrow(/date/);
    expect(() => calculateMortgage({ priceCents: 100_00, downPaymentCents: 101_00, annualRatePercent: 5, termMonths: 12, annualTaxesCents: 0, annualInsuranceCents: 0, monthlyHoaCents: 0, monthlyPmiCents: 0, extraPrincipalCents: 0, firstPaymentDate: '2026-01-01' })).toThrow(/Down payment/);
  });
});
