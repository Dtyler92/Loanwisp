import { describe, expect, it } from 'vitest';
import { buildSchedule } from '../engine/loan';
import { buildPdfHtml } from './pdf';

describe('PDF report', () => {
  it('includes every monthly amortization row and all four money columns', () => {
    const result = buildSchedule({ principalCents: 1_000_00, annualRatePercent: 5, termMonths: 12, startDate: '2026-01-01' });
    const html = buildPdfHtml({
      title: 'Named plan',
      subtitle: 'Loan summary',
      metrics: [['Monthly payment', '$85.61'], ['Total interest', '$27.30']],
      schedule: result.schedule,
    });
    expect((html.match(/data-schedule-row/g) ?? [])).toHaveLength(12);
    expect(html).toContain('<th>Payment</th>');
    expect(html).toContain('<th>Principal</th>');
    expect(html).toContain('<th>Interest</th>');
    expect(html).toContain('<th>Balance</th>');
    expect(html).toContain('Named plan');
  });

  it('escapes user-provided scenario names', () => {
    const html = buildPdfHtml({ title: '<script>alert(1)</script>', subtitle: 'Summary', metrics: [], schedule: [] });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
