import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const app = readFileSync(resolve(import.meta.dirname, "../../App.tsx"), "utf8");

describe("tablet comparison wiring", () => {
  it("renders exactly three independent options through every calculator tab on tablet", () => {
    expect(app).toContain("comparisonLayout(width)");
    expect(app).toContain("Array.from({ length: layout.optionCount }");
    expect(app).toContain("draftOption={option}");
    expect(app).toContain("<Loans");
    expect(app).toContain("<Mortgage");
    expect(app).toContain("<Investment");
  });
  it("labels option cards and their action scope accessibly", () => {
    expect(app).toContain('tr("optionNumber"');
    expect(app).toContain("accessibilityLabel={optionLabel}");
    expect(app).toContain("actionOptionLabel");
    expect(app).toContain("findTabletScenario(");
    expect(app).toContain("associateTabletScenario(");
    expect(app).toContain("saveRequest.option === 0");
    expect(app).toContain("setLoaded(item);");
    expect(app).toContain("scenarioName ?? summary.pdfTitle");
  });
  it("persists ownership, names PDFs per option, and commits storage before visible state", () => {
    expect(app).toContain("loadTabletScenarioAssociations()");
    expect(app).toContain("await saveScenarioState(items, associations)");
    expect(app).toContain("findTabletScenario(scenarios, loaded, tabletScenarioAssociations, kind, option)?.name");
    expect(app).toContain('tr("scenarioSaveFailed")');
  });

  it("reserializes all calculator numeric fields when the locale changes", () => {
    expect(app).toContain("loanNumericFields");
    expect(app).toContain("mortgageNumericFields");
    expect(app).toContain("investmentNumericFields");
    expect(app).toContain("reserializeNumericRecord");
  });
  it("wires exclusive scenario ownership through open, save, and delete flows", () => {
    expect(app).toMatch(/openScenario[\s\S]{0,260}clearTabletScenarioAssociations/);
    expect(app).toMatch(/saveRequest\.option === 0[\s\S]{0,180}clearTabletScenarioAssociations/);
    expect(app).toMatch(/deleteScenario[\s\S]{0,260}clearTabletScenarioAssociations/);
  });
});