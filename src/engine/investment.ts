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
  else if (input.initialCents < 0)
    errors.push("Starting amount cannot be negative.");
  if (!Number.isFinite(input.monthlyContributionCents))
    errors.push("Enter a monthly contribution.");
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
  const growthFactor = Math.pow(1 + monthlyReturn, months);
  return (
    initialCents * growthFactor +
    monthlyContributionCents * ((growthFactor - 1) / monthlyReturn)
  );
}

export function calculateInvestment(input: InvestmentInput): InvestmentResult {
  const errors = validateInvestment(input);
  if (errors.length) throw new Error(errors.join(" "));

  const initialCents = Math.round(input.initialCents);
  const monthlyContributionCents = Math.round(input.monthlyContributionCents);
  const monthlyReturn = input.annualReturnPercent / 1200;
  const yearly = Array.from({ length: input.years }, (_, index) => {
    const year = index + 1;
    const months = year * 12;
    const contributedCents = initialCents + monthlyContributionCents * months;
    const valueCents = Math.round(
      projectedValue(
        initialCents,
        monthlyContributionCents,
        monthlyReturn,
        months,
      ),
    );
    return {
      year,
      valueCents,
      contributedCents,
      growthCents: valueCents - contributedCents,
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
