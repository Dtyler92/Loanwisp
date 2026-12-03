import type { Language } from "./localization";

/** Strictly parses user-entered decimal numbers for LoanWisp's supported locales. */
export function parseLocalizedNumber(value: string, language: Language): number {
  const input = value.trim();
  if (!input) return NaN;

  const decimal = language === "es" ? "," : ".";
  const grouping = language === "es" ? "." : ",";
  const escapedDecimal = decimal === "." ? "\\." : decimal;
  const escapedGrouping = grouping === "." ? "\\." : grouping;
  const ungrouped = `(?:\\d+(?:${escapedDecimal}\\d*)?|${escapedDecimal}\\d+)`;
  const grouped = `(?:\\d{1,3}(?:${escapedGrouping}\\d{3})+(?:${escapedDecimal}\\d*)?)`;
  if (!new RegExp(`^[+-]?(?:${ungrouped}|${grouped})$`).test(input)) return NaN;

  const normalized = input.split(grouping).join("").replace(decimal, ".");
  const result = Number(normalized);
  return Number.isFinite(result) ? result : NaN;
}

export function formatLocalizedInputNumber(value: number, language: Language): string {
  const precise = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(10)));
  return language === "es" ? precise.replace(".", ",") : precise;
}

/** Reserializes editable numeric strings when the UI locale changes. */
export function reserializeNumericRecord<T extends Record<string, unknown>>(
  value: T,
  fields: readonly (keyof T)[],
  from: Language,
  to: Language,
): T {
  if (from === to) return value;
  const next = { ...value };
  for (const field of fields) {
    const raw = value[field];
    if (typeof raw !== "string" || raw.trim() === "") continue;
    // These locales assign opposite roles to the same two separators. Swapping
    // them directly preserves digits, signs, trailing zeros, grouping, and
    // malformed editing states without a lossy Number round-trip.
    next[field] = raw.replace(/[.,]/g, (separator) => separator === "." ? "," : ".") as T[keyof T];
  }
  return next;
}
