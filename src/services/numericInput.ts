import type { Language } from "./localization";
import { parseLocalizedNumber } from "./numeric";

/** Returns only the text inserted into an existing value, for first-key replacement mode. */
export function replacementEditValue(previous: string, next: string): string {
  if (previous === next) return next;
  let prefix = 0;
  while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix]) prefix += 1;

  let suffix = 0;
  while (
    suffix < previous.length - prefix &&
    suffix < next.length - prefix &&
    previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) suffix += 1;
  const replacement = next.slice(prefix, next.length - suffix);
  return replacement || next;
}

/** Adds locale grouping on blur while preserving exact fractional text. */
export function formatNumericInputOnBlur(value: string, language: Language): string {
  if (!value.trim() || !Number.isFinite(parseLocalizedNumber(value, language))) return value;
  const decimal = language === "es" ? "," : ".";
  const grouping = language === "es" ? "." : ",";
  const input = value.trim();
  const sign = input.match(/^[+-]/)?.[0] ?? "";
  const unsigned = input.replace(/^[+-]/, "").split(grouping).join("");
  const [rawWhole = "", fraction] = unsigned.split(decimal);
  const whole = (rawWhole || "0").replace(/^0+(?=\d)/, "");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, grouping);
  return `${sign}${grouped}${fraction === undefined ? "" : decimal + fraction}`;
}
