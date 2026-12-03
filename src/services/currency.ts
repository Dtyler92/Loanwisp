import type { Language } from "./localization";
import { parseLocalizedNumber } from "./numeric";

/**
 * ISO 4217 currency codes with numeric minor units from SIX List One XML.
 * Source: https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
 * Snapshot verified 2026-12-02. Entries whose CcyMnrUnts is "N.A." are intentionally excluded.
 */
export const CURRENCY_MINOR_UNITS = {
  AED:2, AFN:2, ALL:2, AMD:2, AOA:2, ARS:2, AUD:2, AWG:2, AZN:2, BAM:2, BBD:2, BDT:2, BHD:3, BIF:0, BMD:2, BND:2, BOB:2, BOV:2, BRL:2, BSD:2, BTN:2, BWP:2, BYN:2, BZD:2, CAD:2, CDF:2, CHE:2, CHF:2, CHW:2, CLF:4, CLP:0, CNY:2, COP:2, COU:2, CRC:2, CUP:2, CVE:2, CZK:2, DJF:0, DKK:2, DOP:2, DZD:2, EGP:2, ERN:2, ETB:2, EUR:2, FJD:2, FKP:2, GBP:2, GEL:2, GHS:2, GIP:2, GMD:2, GNF:0, GTQ:2, GYD:2, HKD:2, HNL:2, HTG:2, HUF:2, IDR:2, ILS:2, INR:2, IQD:3, IRR:2, ISK:0, JMD:2, JOD:3, JPY:0, KES:2, KGS:2, KHR:2, KMF:0, KPW:2, KRW:0, KWD:3, KYD:2, KZT:2, LAK:2, LBP:2, LKR:2, LRD:2, LSL:2, LYD:3, MAD:2, MDL:2, MGA:2, MKD:2, MMK:2, MNT:2, MOP:2, MRU:2, MUR:2, MVR:2, MWK:2, MXN:2, MXV:2, MYR:2, MZN:2, NAD:2, NGN:2, NIO:2, NOK:2, NPR:2, NZD:2, OMR:3, PAB:2, PEN:2, PGK:2, PHP:2, PKR:2, PLN:2, PYG:0, QAR:2, RON:2, RSD:2, RUB:2, RWF:0, SAR:2, SBD:2, SCR:2, SDG:2, SEK:2, SGD:2, SHP:2, SLE:2, SOS:2, SRD:2, SSP:2, STN:2, SVC:2, SYP:2, SZL:2, THB:2, TJS:2, TMT:2, TND:3, TOP:2, TRY:2, TTD:2, TWD:2, TZS:2, UAH:2, UGX:0, USD:2, USN:2, UYI:0, UYU:2, UYW:4, UZS:2, VED:2, VES:2, VND:0, VUV:0, WST:2, XAD:2, XAF:0, XCD:2, XCG:2, XOF:0, XPF:0, YER:2, ZAR:2, ZMW:2, ZWG:2,
} as const satisfies Record<string, 0 | 2 | 3 | 4>;

export type CurrencyCode = keyof typeof CURRENCY_MINOR_UNITS;
export const CURRENCY_CODES = Object.keys(CURRENCY_MINOR_UNITS) as CurrencyCode[];
const currencySet = new Set<string>(CURRENCY_CODES);
const localeFor = (language: Language) => language === "es" ? "es-ES" : "en-US";

export function resolveCurrency(value: unknown): CurrencyCode {
  const normalized = typeof value === "string" ? value.toUpperCase() : "";
  return currencySet.has(normalized) ? normalized as CurrencyCode : "USD";
}

export function minorUnitDigits(currency: CurrencyCode): 0 | 2 | 3 | 4 {
  return CURRENCY_MINOR_UNITS[resolveCurrency(currency)];
}

export function majorToMinor(value: string, language: Language, currency: CurrencyCode): number {
  if (!Number.isFinite(parseLocalizedNumber(value, language))) return NaN;
  const input = value.trim();
  const grouping = language === "es" ? "." : ",";
  const decimal = language === "es" ? "," : ".";
  const sign = input.startsWith("-") ? -1 : 1;
  const unsigned = input.replace(/^[+-]/, "").split(grouping).join("");
  const [whole = "0", fraction = ""] = unsigned.split(decimal);
  const digits = minorUnitDigits(currency);
  if (fraction.length > digits) return NaN;
  const minor = Number(`${whole || "0"}${fraction.padEnd(digits, "0")}`);
  return Number.isSafeInteger(minor) ? sign * minor : NaN;
}

/** Serializes integer minor units without a floating-point round trip. */
export function minorToMajorInput(minorUnits: number, language: Language, currency: CurrencyCode): string {
  if (!Number.isSafeInteger(minorUnits)) return "";
  const digits = minorUnitDigits(currency);
  const absolute = BigInt(Math.abs(minorUnits)).toString().padStart(digits + 1, "0");
  const whole = digits ? absolute.slice(0, -digits) : absolute;
  const fraction = digits ? absolute.slice(-digits) : "";
  return `${minorUnits < 0 ? "-" : ""}${whole}${digits ? (language === "es" ? "," : ".") + fraction : ""}`;
}

/** Applies a localized decimal percentage using exact integer arithmetic. */
export function minorUnitsFromPercent(baseMinorUnits: number, percent: string, language: Language): number {
  if (!Number.isSafeInteger(baseMinorUnits)) return NaN;
  const input = percent.trim();
  const decimal = language === "es" ? "," : ".";
  const grouping = language === "es" ? "." : ",";
  if (!Number.isFinite(parseLocalizedNumber(input, language))) return NaN;
  const normalized = input.split(grouping).join("").replace(/^[+]/, "");
  const negative = normalized.startsWith("-");
  const [whole = "0", fraction = ""] = normalized.replace(/^-/, "").split(decimal);
  const scale = 10n ** BigInt(fraction.length);
  const numerator = BigInt(`${whole || "0"}${fraction}`) * (negative ? -1n : 1n);
  const product = BigInt(baseMinorUnits) * numerator;
  const divisor = 100n * scale;
  const sign = product < 0n ? -1n : 1n;
  const absolute = product < 0n ? -product : product;
  const result = Number(sign * ((absolute + divisor / 2n) / divisor));
  return Number.isSafeInteger(result) ? result : NaN;
}

/** Monetary engine values are integers in the selected currency's minor unit. */
export function formatMoney(minorUnits: number, language: Language, currency: CurrencyCode, _exact = false): string {
  if (!Number.isSafeInteger(minorUnits))
    throw new RangeError("Minor units must be a safe integer.");
  const safeCurrency = resolveCurrency(currency);
  const digits = minorUnitDigits(safeCurrency);
  const scale = 10n ** BigInt(digits);
  const absolute = BigInt(Math.abs(minorUnits));
  const whole = absolute / scale;
  const fraction = (absolute % scale).toString().padStart(digits, "0");
  const majorUnits: number | bigint = whole === 0n
    ? (minorUnits < 0 ? -0 : 0)
    : (minorUnits < 0 ? -whole : whole);
  const parts = new Intl.NumberFormat(localeFor(language), {
    style: "currency",
    currency: safeCurrency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).formatToParts(majorUnits);
  return parts.map((part) => part.type === "fraction" ? fraction : part.value).join("");
}

export function currencyDisplay(language: Language, currency: CurrencyCode): string {
  const safeCurrency = resolveCurrency(currency);
  const parts = new Intl.NumberFormat(localeFor(language), {
    style: "currency",
    currency: safeCurrency,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: minorUnitDigits(safeCurrency),
  }).formatToParts(0);
  const symbol = parts.find((part) => part.type === "currency")?.value || safeCurrency;
  return symbol === safeCurrency ? safeCurrency : `${symbol} ${safeCurrency}`;
}

export function currencyName(language: Language, currency: CurrencyCode): string {
  const safeCurrency = resolveCurrency(currency);
  try {
    return new Intl.DisplayNames([localeFor(language)], { type: "currency" }).of(safeCurrency) || safeCurrency;
  } catch {
    return safeCurrency;
  }
}
