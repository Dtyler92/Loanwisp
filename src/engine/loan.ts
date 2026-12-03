import type { Language } from "../services/localization";
import { parseLocalizedNumber } from "../services/numeric";

export type LoanInput = {
  principalCents: number;
  annualRatePercent: number;
  termMonths: number;
  extraPaymentCents?: number;
  startDate?: string;
};

export type ScheduleRow = {
  month: number;
  date: string;
  paymentCents: number;
  principalCents: number;
  interestCents: number;
  balanceCents: number;
};

export type LoanResult = {
  regularPaymentCents: number;
  schedule: ScheduleRow[];
  totalInterestCents: number;
  totalPaidCents: number;
  payoffDate: string;
};

export type MortgageInput = {
  priceCents: number;
  downPaymentCents: number;
  annualRatePercent: number;
  termMonths: number;
  annualTaxesCents: number;
  annualInsuranceCents: number;
  monthlyHoaCents: number;
  monthlyPmiCents: number;
  extraPrincipalCents: number;
  firstPaymentDate: string;
};

const MAX_TERM_MONTHS = 1200;
export type TermUnit = "months" | "years";

const currentLocalIsoDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export function convertTermValue(
  value: string,
  from: TermUnit,
  to: TermUnit,
  language: Language = "en",
): string {
  if (from === to || !value.trim()) return value;
  const parsed = parseLocalizedNumber(value, language);
  if (!Number.isFinite(parsed)) return value;
  const converted = to === "years" ? parsed / 12 : parsed * 12;
  const precise = String(converted);
  return language === "es" ? precise.replace(".", ",") : precise;
}

export function termToMonths(value: string, unit: TermUnit, language: Language = "en"): number | null {
  if (!value.trim()) return null;
  const parsed = parseLocalizedNumber(value, language);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  const months = unit === "years" ? parsed * 12 : parsed;
  return Number.isSafeInteger(months) && months <= MAX_TERM_MONTHS
    ? months
    : null;
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

const dateAtMonth = (iso: string, offset: number) => {
  const base = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const day = base.getUTCDate();
  base.setUTCDate(1);
  base.setUTCMonth(base.getUTCMonth() + offset);
  const end = new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0),
  ).getUTCDate();
  base.setUTCDate(Math.min(day, end));
  return base.toISOString().slice(0, 10);
};

export function validateLoan(
  input: Pick<LoanInput, "principalCents" | "annualRatePercent" | "termMonths">,
): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(input.principalCents)) errors.push("Enter an amount.");
  else if (!Number.isSafeInteger(input.principalCents)) errors.push("Amount must be a safe integer minor-unit value.");
  else if (input.principalCents < 0) errors.push("Amount cannot be negative.");
  if (
    !Number.isFinite(input.annualRatePercent) ||
    input.annualRatePercent < 0 ||
    input.annualRatePercent > 100
  )
    errors.push("Rate must be between 0% and 100%.");
  if (!Number.isInteger(input.termMonths) || input.termMonths < 1)
    errors.push("Term must be at least 1 month.");
  else if (input.termMonths > MAX_TERM_MONTHS)
    errors.push("Term cannot exceed 100 years.");
  return errors;
}

export function buildSchedule(input: LoanInput): LoanResult {
  const errors = validateLoan(input);
  if (errors.length) throw new Error(errors.join(" "));
  if (
    !Number.isSafeInteger(input.extraPaymentCents ?? 0) ||
    (input.extraPaymentCents ?? 0) < 0
  )
    throw new Error("Extra payment must be a non-negative safe integer minor-unit value.");
  const start = input.startDate || currentLocalIsoDate();
  if (!isValidIsoDate(start))
    throw new Error("First payment date must be a real date using YYYY-MM-DD.");
  const principal = input.principalCents;
  const extra = input.extraPaymentCents ?? 0;
  if (principal === 0)
    return {
      regularPaymentCents: 0,
      schedule: [],
      totalInterestCents: 0,
      totalPaidCents: 0,
      payoffDate: start,
    };
  const monthlyRate = input.annualRatePercent / 1200;
  const raw =
    monthlyRate === 0
      ? principal / input.termMonths
      : (principal * monthlyRate) /
        -Math.expm1(-input.termMonths * Math.log1p(monthlyRate));
  // Contractual payments use conventional nearest-cent rounding. Cent-level
  // interest can leave the last installment slightly above or below that amount,
  // so the final term month is adjusted to clear the exact remaining balance.
  if (!Number.isFinite(raw) || !Number.isSafeInteger(Math.round(raw)))
    throw new Error("Calculated payment exceeds the safe renderable range.");
  const firstInterestCents = Math.round(principal * monthlyRate);
  const regularPaymentCents = Math.max(1, Math.round(raw), firstInterestCents + 1);
  const schedule: ScheduleRow[] = [];
  let balance = principal;
  let totalInterestCents = 0;
  for (let month = 1; balance > 0 && month <= input.termMonths; month += 1) {
    const interestCents = Math.round(balance * monthlyRate);
    const due = balance + interestCents;
    const plannedPayment = regularPaymentCents + extra;
    if (!Number.isSafeInteger(interestCents) || !Number.isSafeInteger(due) || !Number.isSafeInteger(plannedPayment))
      throw new Error("Calculated payment exceeds the safe renderable range.");
    const paymentCents =
      month === input.termMonths
        ? due
        : Math.min(due, plannedPayment);
    const principalCents = paymentCents - interestCents;
    if (principalCents <= 0)
      throw new Error("Payment is too small to reduce principal.");
    balance -= principalCents;
    totalInterestCents += interestCents;
    if (!Number.isSafeInteger(balance) || !Number.isSafeInteger(totalInterestCents))
      throw new Error("Loan totals exceed the safe renderable range.");
    schedule.push({
      month,
      date: dateAtMonth(start, month - 1),
      paymentCents,
      principalCents,
      interestCents,
      balanceCents: balance,
    });
  }
  if (balance > 0)
    throw new Error("Loan did not amortize within the requested term.");
  const totalPaidCents = schedule.reduce((sum, row) => {
    const next = sum + row.paymentCents;
    if (!Number.isSafeInteger(next)) throw new Error("Loan totals exceed the safe renderable range.");
    return next;
  }, 0);
  if (totalPaidCents !== principal + totalInterestCents)
    throw new Error("Loan totals failed to reconcile.");
  return {
    regularPaymentCents,
    schedule,
    totalInterestCents,
    totalPaidCents,
    payoffDate: schedule.at(-1)?.date ?? start,
  };
}

export function calculateMortgage(input: MortgageInput) {
  if (!Number.isFinite(input.priceCents))
    throw new Error("Enter a home price.");
  if (!Number.isSafeInteger(input.priceCents))
    throw new Error("Home price must be a safe integer minor-unit value.");
  if (input.priceCents < 0) throw new Error("Home price cannot be negative.");
  if (!Number.isSafeInteger(input.downPaymentCents))
    throw new Error("Down payment must be a safe integer minor-unit value.");
  if (input.downPaymentCents < 0)
    throw new Error("Down payment cannot be negative.");
  if (input.downPaymentCents > input.priceCents)
    throw new Error("Down payment cannot exceed home price.");
  const costs = [
    input.annualTaxesCents,
    input.annualInsuranceCents,
    input.monthlyHoaCents,
    input.monthlyPmiCents,
    input.extraPrincipalCents,
  ];
  if (costs.some((value) => !Number.isSafeInteger(value) || value < 0))
    throw new Error(
      "Property costs and extra principal must be non-negative safe integer minor-unit values.",
    );
  const financedCents = input.priceCents - input.downPaymentCents;
  const loan = buildSchedule({
    principalCents: financedCents,
    annualRatePercent: input.annualRatePercent,
    termMonths: input.termMonths,
    extraPaymentCents: input.extraPrincipalCents,
    startDate: input.firstPaymentDate,
  });
  const monthlyTaxesCents = Math.round(input.annualTaxesCents / 12);
  const monthlyInsuranceCents = Math.round(input.annualInsuranceCents / 12);
  const firstFinancedPaymentCents = loan.schedule[0]?.paymentCents ?? 0;
  const monthlyTotalCents =
    firstFinancedPaymentCents +
    monthlyTaxesCents +
    monthlyInsuranceCents +
    input.monthlyHoaCents +
    input.monthlyPmiCents;
  const baseline = buildSchedule({
    principalCents: financedCents,
    annualRatePercent: input.annualRatePercent,
    termMonths: input.termMonths,
    startDate: input.firstPaymentDate,
  });
  const payoffMonths = financedCents === 0 ? input.termMonths : loan.schedule.length;
  const recurringMonthlyCents = monthlyTaxesCents + monthlyInsuranceCents + input.monthlyHoaCents + input.monthlyPmiCents;
  const recurringTotalCents = recurringMonthlyCents * payoffMonths;
  const totalCostCents = input.downPaymentCents + loan.totalPaidCents + recurringTotalCents;
  if (![monthlyTotalCents, recurringMonthlyCents, recurringTotalCents, totalCostCents].every(Number.isSafeInteger))
    throw new Error("Mortgage totals exceed the safe renderable range.");
  return {
    ...loan,
    financedCents,
    monthlyTaxesCents,
    monthlyInsuranceCents,
    firstFinancedPaymentCents,
    recurringTotalCents,
    totalCostCents,
    monthlyTotalCents:
      financedCents === 0
        ? monthlyTaxesCents +
          monthlyInsuranceCents +
          input.monthlyHoaCents +
          input.monthlyPmiCents
        : monthlyTotalCents,
    interestSavedCents: baseline.totalInterestCents - loan.totalInterestCents,
    monthsSaved: baseline.schedule.length - loan.schedule.length,
  };
}

export function yearlySchedule(rows: ScheduleRow[]) {
  const groups = new Map<string, ScheduleRow[]>();
  rows.forEach((row) => {
    const year = row.date.slice(0, 4);
    groups.set(year, [...(groups.get(year) ?? []), row]);
  });
  return [...groups.entries()].map(([year, entries]) => ({
    year,
    paymentCents: entries.reduce((s, r) => s + r.paymentCents, 0),
    principalCents: entries.reduce((s, r) => s + r.principalCents, 0),
    interestCents: entries.reduce((s, r) => s + r.interestCents, 0),
    balanceCents: entries.at(-1)?.balanceCents ?? 0,
  }));
}
