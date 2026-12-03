import { describe, expect, it } from "vitest";
import { formatNumericInputOnBlur, replacementEditValue } from "./numericInput";

describe("polished numeric entry", () => {
  it("replaces the existing value with the first inserted numeric text", () => {
    expect(replacementEditValue("25000", "250007")).toBe("7");
    expect(replacementEditValue("25000", "25900")).toBe("9");
    expect(replacementEditValue("25000", "25.5000")).toBe(".5");
    expect(replacementEditValue("25000", "25123000")).toBe("123");
    expect(replacementEditValue("25000", "2500")).toBe("2500");
  });

  it("groups valid localized values on blur without losing fractional digits", () => {
    expect(formatNumericInputOnBlur("10000", "en")).toBe("10,000");
    expect(formatNumericInputOnBlur("10000.50", "en")).toBe("10,000.50");
    expect(formatNumericInputOnBlur("10000,50", "es")).toBe("10.000,50");
    expect(formatNumericInputOnBlur(".50", "en")).toBe("0.50");
  });

  it("preserves incomplete or malformed edits instead of guessing", () => {
    expect(formatNumericInputOnBlur(".", "en")).toBe(".");
    expect(formatNumericInputOnBlur("1,23", "en")).toBe("1,23");
    expect(formatNumericInputOnBlur("", "en")).toBe("");
  });
});
