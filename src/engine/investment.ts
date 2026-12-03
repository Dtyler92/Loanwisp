export type InvestmentInput = {
  initialCents: number;
  monthlyContributionCents: number;
  annualReturnPercent: number;
  years: number;
};

export type InvestmentYear = {
  year: number;
  valueCents: number;
  contributedCents: number;
  growthCents: number;
};

export type InvestmentResult = {
  futureValueCents: number;
  totalContributedCents: number;
  growthCents: number;
  yearly: InvestmentYear[];
};

export function investmentChartScaleMax(
  points: ReadonlyArray<Pick<InvestmentYear, "valueCents">>,
): number {
  return Math.max(1, ...points.map((point) => Math.max(0, point.valueCents)));
}

export function investmentChartBarHeight(
  valueCents: number,
  scaleMaxCents: number,
): number {
  const ratio = Math.max(0, valueCents) / Math.max(1, scaleMaxCents);
  return Math.min(102, Math.max(10, 10 + 92 * ratio));
}

export function validateInvestment(input: InvestmentInput): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(input.initialCents)) errors.push("Enter a starting amount.");
  else if (!Number.isSafeInteger(input.initialCents))
    errors.push("Starting amount must be a safe integer minor-unit value.");
  else if (input.initialCents < 0)
    errors.push("Starting amount cannot be negative.");
  if (!Number.isFinite(input.monthlyContributionCents))
    errors.push("Enter a monthly contribution.");
  else if (!Number.isSafeInteger(input.monthlyContributionCents))
    errors.push("Monthly contribution must be a safe integer minor-unit value.");
  else if (input.monthlyContributionCents < 0)
    errors.push("Monthly contribution cannot be negative.");
  if (
    !Number.isFinite(input.annualReturnPercent) ||
    input.annualReturnPercent < -100 ||
    input.annualReturnPercent > 100
  )
    errors.push("Return must be between -100% and 100%.");
  if (!Number.isInteger(input.years) || input.years < 1 || input.years > 100)
    errors.push("Years must be between 1 and 100.");
  return errors;
}

function projectedValue(
  initialCents: number,
  monthlyContributionCents: number,
  monthlyReturn: number,
  months: number,
) {
  if (monthlyReturn === 0)
    return initialCents + monthlyContributionCents * months;
  const exponent = months * Math.log1p(monthlyReturn);
  const growthFactor = Math.exp(exponent);
  return (
    initialCents * growthFactor +
    monthlyContributionCents * (Math.expm1(exponent) / monthlyReturn)
  );
}

export function investmentChartPoints(
  yearly: readonly InvestmentYear[],
  maximumPoints = 18,
): InvestmentYear[] {
  if (yearly.length <= maximumPoints) return [...yearly];
  const step = Math.ceil(yearly.length / maximumPoints);
  const points = yearly.filter((_, index) => index % step === 0);
  const final = yearly.at(-1);
  if (final && points.at(-1)?.year !== final.year) points.push(final);
  return points;
}

export function calculateInvestment(input: InvestmentInput): InvestmentResult {
  const errors = validateInvestment(input);
  if (errors.length) throw new Error(errors.join(" "));

  const initialCents = input.initialCents;
  const monthlyContributionCents = input.monthlyContributionCents;
  const monthlyReturn = input.annualReturnPercent / 1200;
  const yearly = Array.from({ length: input.years }, (_, index) => {
    const year = index + 1;
    const months = year * 12;
    const contributedCents = initialCents + monthlyContributionCents * months;
    const projected = projectedValue(
      initialCents,
      monthlyContributionCents,
      monthlyReturn,
      months,
    );
    const valueCents = Math.round(projected);
    const growthCents = valueCents - contributedCents;
    if (
      !Number.isSafeInteger(contributedCents) ||
      !Number.isFinite(projected) ||
      !Number.isSafeInteger(valueCents) ||
      !Number.isSafeInteger(growthCents)
    ) throw new Error("Investment projection exceeds the safe integer renderable range.");
    return {
      year,
      valueCents,
      contributedCents,
      growthCents,
    };
  });
  const final = yearly.at(-1)!;
  return {
    futureValueCents: final.valueCents,
    totalContributedCents: final.contributedCents,
    growthCents: final.growthCents,
    yearly,
  };
}
