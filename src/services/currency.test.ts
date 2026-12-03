import { describe, expect, it } from "vitest";
import {
  CURRENCY_CODES,
  CURRENCY_MINOR_UNITS,
  currencyDisplay,
  formatMoney,
  majorToMinor,
  minorUnitDigits,
  resolveCurrency,
} from "./currency";

const SIX_LIST_ONE_NUMERIC_MINOR_UNITS = {
  AED:2, AFN:2, ALL:2, AMD:2, AOA:2, ARS:2, AUD:2, AWG:2, AZN:2, BAM:2, BBD:2, BDT:2, BHD:3, BIF:0, BMD:2, BND:2, BOB:2, BOV:2, BRL:2, BSD:2, BTN:2, BWP:2, BYN:2, BZD:2, CAD:2, CDF:2, CHE:2, CHF:2, CHW:2, CLF:4, CLP:0, CNY:2, COP:2, COU:2, CRC:2, CUP:2, CVE:2, CZK:2, DJF:0, DKK:2, DOP:2, DZD:2, EGP:2, ERN:2, ETB:2, EUR:2, FJD:2, FKP:2, GBP:2, GEL:2, GHS:2, GIP:2, GMD:2, GNF:0, GTQ:2, GYD:2, HKD:2, HNL:2, HTG:2, HUF:2, IDR:2, ILS:2, INR:2, IQD:3, IRR:2, ISK:0, JMD:2, JOD:3, JPY:0, KES:2, KGS:2, KHR:2, KMF:0, KPW:2, KRW:0, KWD:3, KYD:2, KZT:2, LAK:2, LBP:2, LKR:2, LRD:2, LSL:2, LYD:3, MAD:2, MDL:2, MGA:2, MKD:2, MMK:2, MNT:2, MOP:2, MRU:2, MUR:2, MVR:2, MWK:2, MXN:2, MXV:2, MYR:2, MZN:2, NAD:2, NGN:2, NIO:2, NOK:2, NPR:2, NZD:2, OMR:3, PAB:2, PEN:2, PGK:2, PHP:2, PKR:2, PLN:2, PYG:0, QAR:2, RON:2, RSD:2, RUB:2, RWF:0, SAR:2, SBD:2, SCR:2, SDG:2, SEK:2, SGD:2, SHP:2, SLE:2, SOS:2, SRD:2, SSP:2, STN:2, SVC:2, SYP:2, SZL:2, THB:2, TJS:2, TMT:2, TND:3, TOP:2, TRY:2, TTD:2, TWD:2, TZS:2, UAH:2, UGX:0, USD:2, USN:2, UYI:0, UYU:2, UYW:4, UZS:2, VED:2, VES:2, VND:0, VUV:0, WST:2, XAD:2, XAF:0, XCD:2, XCG:2, XOF:0, XPF:0, YER:2, ZAR:2, ZMW:2, ZWG:2,
} as const;

const excludedNonNumeric = ["XAG", "XAU", "XBA", "XBB", "XBC", "XBD", "XDR", "XPD", "XPT", "XSU", "XTS", "XUA", "XXX"];
const withdrawn = ["ANG", "BGN", "CUC", "HRK", "SLL", "ZWL"];

describe("ISO currency support", () => {
  it("matches the complete current SIX ISO 4217 List One numeric-minor-unit map", () => {
    expect(CURRENCY_MINOR_UNITS).toEqual(SIX_LIST_ONE_NUMERIC_MINOR_UNITS);
    expect(CURRENCY_CODES).toEqual(Object.keys(SIX_LIST_ONE_NUMERIC_MINOR_UNITS));
    expect(CURRENCY_CODES).toHaveLength(165);
    for (const code of [...excludedNonNumeric, ...withdrawn]) expect(CURRENCY_CODES).not.toContain(code);
    expect(CURRENCY_CODES).toContain("VED");
  });

  it("rejects stale currency values", () => {
    expect(resolveCurrency("USD")).toBe("USD");
    expect(resolveCurrency("usd")).toBe("USD");
    expect(resolveCurrency("BTC")).toBe("USD");
    expect(resolveCurrency(null)).toBe("USD");
  });

  it("converts major units using each currency minor-unit scale", () => {
    expect(majorToMinor("1234.5", "en", "USD")).toBe(123450);
    expect(majorToMinor("1234", "en", "JPY")).toBe(1234);
    expect(majorToMinor("1,234", "es", "KWD")).toBe(1234);
    expect(majorToMinor("1.234,5678", "es", "CLF")).toBe(12345678);
    expect(majorToMinor("1.234,5678", "es", "UYW")).toBe(12345678);
    expect(majorToMinor("12,34", "en", "USD")).toBeNaN();
  });

  it("rejects fractional precision beyond the selected currency minor unit", () => {
    expect(majorToMinor("1.5", "en", "JPY")).toBeNaN();
    expect(majorToMinor("1.005", "en", "USD")).toBeNaN();
    expect(majorToMinor("1.2345", "en", "KWD")).toBeNaN();
    expect(majorToMinor("1.2345", "en", "CLF")).toBe(12345);
    expect(majorToMinor("1,2345", "es", "UYW")).toBe(12345);
  });

  it("converts decimal strings directly without floating-point rounding", () => {
    expect(majorToMinor("90071992547409.91", "en", "USD")).toBe(9007199254740991);
    expect(majorToMinor("0.29", "en", "USD")).toBe(29);
    expect(majorToMinor("0,029", "es", "KWD")).toBe(29);
  });

  it("formats selected minor units with exact currency precision", () => {
    expect(formatMoney(123456, "en", "USD", true)).toBe("$1,234.56");
    expect(formatMoney(1234, "en", "JPY", true)).toMatch(/1,234/);
    expect(formatMoney(1234, "en", "JPY", true)).not.toContain(".00");
    expect(formatMoney(1234, "en", "KWD", true)).toContain("1.234");
    expect(formatMoney(12345678, "en", "CLF", true)).toContain("1,234.5678");
    expect(formatMoney(12345678, "en", "UYW", true)).toContain("1,234.5678");
    expect(formatMoney(123456, "es", "EUR", true)).toContain("1234,56");
    expect(currencyDisplay("en", "JPY")).toMatch(/JPY|¥/);
    expect(formatMoney(100, "en", "BTC" as never, true)).toBe("$1.00");
    expect(minorUnitDigits("KWD")).toBe(3);
  });

  it("formats every checked-in List One entry at its declared precision", () => {
    for (const code of CURRENCY_CODES) {
      const digits = CURRENCY_MINOR_UNITS[code];
      expect(() => formatMoney(10 ** digits, "en", code, true)).not.toThrow();
    }
  });

  it("formats the exact safe-integer upper bound at 0, 2, 3, and 4 minor digits", () => {
    const upper = Number.MAX_SAFE_INTEGER;
    expect(formatMoney(upper, "en", "USD", true)).toBe("$90,071,992,547,409.91");
    expect(formatMoney(upper, "es", "USD", true)).toBe("90.071.992.547.409,91\u00a0$");
    expect(formatMoney(upper, "en", "JPY", true)).toBe("¥9,007,199,254,740,991");
    expect(formatMoney(upper, "en", "KWD", true)).toBe("KWD\u00a09,007,199,254,740.991");
    expect(formatMoney(upper, "en", "CLF", true)).toBe("CLF\u00a0900,719,925,474.0991");
    expect(formatMoney(-upper, "en", "USD", true)).toBe("-$90,071,992,547,409.91");
    expect(formatMoney(-1, "es", "USD", true)).toBe("-0,01\u00a0$");
  });

  it.each([NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1])(
    "rejects a non-safe or non-integer minor-unit value: %s",
    (value) => expect(() => formatMoney(value, "en", "USD", true)).toThrow(RangeError),
  );
});
