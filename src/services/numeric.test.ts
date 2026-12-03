import { describe, expect, it } from "vitest";
import { formatLocalizedInputNumber, parseLocalizedNumber, reserializeNumericRecord } from "./numeric";

describe("locale-aware numeric parsing", () => {
  it("parses decimal and grouped English input", () => {
    expect(parseLocalizedNumber("1.5", "en")).toBe(1.5);
    expect(parseLocalizedNumber("1,234.56", "en")).toBe(1234.56);
    expect(parseLocalizedNumber("1234.56", "en")).toBe(1234.56);
  });

  it("parses decimal and grouped Spanish input", () => {
    expect(parseLocalizedNumber("1,5", "es")).toBe(1.5);
    expect(parseLocalizedNumber("1.234,56", "es")).toBe(1234.56);
    expect(parseLocalizedNumber("1234,56", "es")).toBe(1234.56);
  });

  it.each([
    ["12,34", "en"],
    ["1,23,456", "en"],
    ["1.234,5.6", "es"],
    ["12.34", "es"],
    ["1 234", "en"],
    ["1,234.5x", "en"],
  ] as const)("rejects invalid grouping or characters: %s (%s)", (value, language) => {
    expect(parseLocalizedNumber(value, language)).toBeNaN();
  });

  it("supports signs and rejects empty/non-finite input", () => {
    expect(parseLocalizedNumber("-1,5", "es")).toBe(-1.5);
    expect(parseLocalizedNumber("+2.5", "en")).toBe(2.5);
    expect(parseLocalizedNumber("", "en")).toBeNaN();
    expect(parseLocalizedNumber("Infinity", "en")).toBeNaN();
  });

  it("serializes derived editable values with the locale decimal separator", () => {
    expect(formatLocalizedInputNumber(12.5, "en")).toBe("12.5");
    expect(formatLocalizedInputNumber(12.5, "es")).toBe("12,5");
    expect(parseLocalizedNumber(formatLocalizedInputNumber(12.5, "es"), "es")).toBe(12.5);
  });

  it("reserializes every numeric draft field from English to Spanish without changing magnitude", () => {
    const result = reserializeNumericRecord(
      { amount: "1,234.56", rate: "8.25", term: "60", date: "2026-12-02", termUnit: "months" },
      ["amount", "rate", "term"], "en", "es",
    );
    expect(result).toEqual({ amount: "1.234,56", rate: "8,25", term: "60", date: "2026-12-02", termUnit: "months" });
  });

  it("reserializes Spanish numeric drafts back to English and preserves empty/invalid editing states", () => {
    const result = reserializeNumericRecord(
      { price: "1.234,56", down: "", rate: ",", date: "2026-12-02" },
      ["price", "down", "rate"], "es", "en",
    );
    expect(result).toEqual({ price: "1,234.56", down: "", rate: ".", date: "2026-12-02" });
  });

  it.each([
    ["en", "es", "90071992547409.91", "90071992547409,91"],
    ["es", "en", "90071992547409,91", "90071992547409.91"],
    ["en", "es", ".75", ",75"],
    ["es", "en", ",75", ".75"],
    ["en", "es", "-1,234,567.8900", "-1.234.567,8900"],
    ["es", "en", "+1.234.567,8900", "+1,234,567.8900"],
  ] as const)("reserializes exact digits and separator roles from %s to %s", (from, to, input, output) => {
    const result = reserializeNumericRecord({ amount: input }, ["amount"], from, to);
    expect(result.amount).toBe(output);
  });

  it.each([
    ["en", "es", "12,34", "12.34"],
    ["es", "en", "12.34", "12,34"],
    ["en", "es", "1,23,456.7", "1.23.456,7"],
    ["es", "en", "1.23.456,7", "1,23,456.7"],
  ] as const)("keeps malformed %s input malformed after switching to %s", (from, to, input, output) => {
    expect(parseLocalizedNumber(input, from)).toBeNaN();
    const result = reserializeNumericRecord({ amount: input }, ["amount"], from, to);
    expect(result.amount).toBe(output);
    expect(parseLocalizedNumber(result.amount, to)).toBeNaN();
  });
});
