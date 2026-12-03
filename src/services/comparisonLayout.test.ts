import { describe, expect, it } from "vitest";
import { comparisonLayout } from "./comparisonLayout";

describe("responsive three-option calculator workspace", () => {
  it.each([320, 390])("keeps the existing single calculator at %ipx phone width", (width) => {
    expect(comparisonLayout(width)).toEqual({ tablet: false, optionCount: 1, panelWidth: width });
  });
  it("uses a discoverable horizontal three-card workspace at iPad portrait width", () => {
    expect(comparisonLayout(768)).toEqual({ tablet: true, optionCount: 3, panelWidth: 300 });
  });
  it("fits all three compact panels concurrently at iPad landscape width", () => {
    const layout = comparisonLayout(1024);
    expect(layout.tablet).toBe(true);
    expect(layout.optionCount).toBe(3);
    expect(layout.panelWidth * 3 + 24).toBeLessThanOrEqual(1024 - 28);
  });
});