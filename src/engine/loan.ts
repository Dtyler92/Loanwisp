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
): string {
  if (from === to || !value.trim()) return value;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return value;
  return String(to === "years" ? parsed / 12 : parsed * 12);
}

export function termToMonths(value: string, unit: TermUnit): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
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
    !Number.isFinite(input.extraPaymentCents ?? 0) ||
    (input.extraPaymentCents ?? 0) < 0
  )
    throw new Error("Extra payment cannot be negative or empty.");
  const start = input.startDate || currentLocalIsoDate();
  if (!isValidIsoDate(start))
    throw new Error("First payment date must be a real date using YYYY-MM-DD.");
  const principal = Math.round(input.principalCents);
  const extra = Math.round(input.extraPaymentCents ?? 0);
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
        (1 - Math.pow(1 + monthlyRate, -input.termMonths));
  // Contractual payments use conventional nearest-cent rounding. Cent-level
  // interest can leave the last installment slightly above or below that amount,
  // so the final term month is adjusted to clear the exact remaining balance.
  const regularPaymentCents = Math.max(1, Math.round(raw));
  const schedule: ScheduleRow[] = [];
  let balance = principal;
  let totalInterestCents = 0;
  for (let month = 1; balance > 0 && month <= input.termMonths; month += 1) {
    const interestCents = Math.round(balance * monthlyRate);
    const due = balance + interestCents;
    const paymentCents =
      month === input.termMonths
        ? due
        : Math.min(due, regularPaymentCents + extra);
    const principalCents = paymentCents - interestCents;
    if (principalCents <= 0)
      throw new Error("Payment is too small to reduce principal.");
    balance -= principalCents;
    totalInterestCents += interestCents;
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
  return {
    regularPaymentCents,
    schedule,
    totalInterestCents,
    totalPaidCents: principal + totalInterestCents,
    payoffDate: schedule.at(-1)?.date ?? start,
  };
}

export function calculateMortgage(input: MortgageInput) {
  if (!Number.isFinite(input.priceCents))
    throw new Error("Enter a home price.");
  if (input.priceCents < 0) throw new Error("Home price cannot be negative.");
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
  if (costs.some((value) => !Number.isFinite(value) || value < 0))
    throw new Error(
      "Property costs and extra principal must be zero or greater.",
    );
  const financedCents = Math.round(input.priceCents - input.downPaymentCents);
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
  return {
    ...loan,
    financedCents,
    monthlyTaxesCents,
    monthlyInsuranceCents,
    firstFinancedPaymentCents,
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
