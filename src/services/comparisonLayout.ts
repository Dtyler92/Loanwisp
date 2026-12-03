export type ComparisonLayout = {
  tablet: boolean;
  optionCount: 1 | 3;
  panelWidth: number;
};

/** Phone stays single-panel; iPad uses three peer panels. */
export function comparisonLayout(width: number): ComparisonLayout {
  if (width < 768) return { tablet: false, optionCount: 1, panelWidth: width };
  return {
    tablet: true,
    optionCount: 3,
    panelWidth: width >= 960 ? Math.floor((width - 52) / 3) : 300,
  };
}