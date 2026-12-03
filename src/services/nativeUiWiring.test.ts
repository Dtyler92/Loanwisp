import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const app = readFileSync(resolve(import.meta.dirname, "../../App.tsx"), "utf8");

describe("native minimalist calculator UI wiring", () => {
  it("uses replacement-mode numeric editing and a native keyboard accessory", () => {
    expect(app).toContain("replacementEditValue");
    expect(app).toContain("inputAccessoryViewID={NUMERIC_ACCESSORY_ID}");
    expect(app).toContain("<InputAccessoryView nativeID={NUMERIC_ACCESSORY_ID}>");
    expect(app).toContain("Keyboard.dismiss()");
    expect(app).not.toContain("selectTextOnFocus");
  });

  it("formats monetary inputs on blur and uses brand focus treatment", () => {
    expect(app).toContain("formatNumericInputOnBlur");
    expect(app).toContain("selectionColor={t.accent}");
    expect(app).toContain("focused ? t.accent");
  });

  it("uses the approved warm sage palette and emphasizes the result card", () => {
    for (const color of ["#F7F4ED", "#E5E9DE", "#6B8068", "#36543C", "#292F29", "#EEECE3", "#DCDDD2"]) {
      expect(app).toContain(color);
    }
    expect(app).toContain("backgroundColor: t.paymentCard");
    expect(app).toContain("color: t.accent");
  });

  it("animates progressive disclosure while respecting reduced-motion preferences", () => {
    expect(app).toContain("LayoutAnimation.configureNext");
    expect(app).toContain("if (!reducedMotion)");
  });

  it("removes oversized calculator intro cards while keeping all three product tabs", () => {
    expect(app).not.toContain('tr("mortgageEyebrow")');
    expect(app).not.toContain('tr("investmentEyebrow")');
    expect(app).not.toContain('tr("mortgageIntro")');
    expect(app).not.toContain('tr("investmentIntro")');
    expect(app).toContain('const primaryTabs: Tab[] = ["loan", "mortgage", "investment"]');
  });
});
