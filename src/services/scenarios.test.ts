import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  multiGet: vi.fn(),
  multiSet: vi.fn(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: storage }));

import {
  associateTabletScenario,
  clearTabletScenarioAssociations,
  findTabletScenario,
  loadDraft,
  loadScenarios,
  loadTabletScenarioAssociations,
  migratePersistedDrafts,
  resetLocalData,
  saveDraft,
  saveScenarios,
  saveScenarioState,
  saveTabletScenarioAssociations,
  type Scenario,
} from "./scenarios";

describe("scenario currency persistence", () => {
  beforeEach(() => vi.clearAllMocks());

  it("migrates legacy cent-based scenarios to USD without changing magnitude", async () => {
    storage.getItem.mockResolvedValue(JSON.stringify([{
      id: "old", kind: "loan", name: "Legacy", createdAt: "2026-01-01T00:00:00Z",
      values: { amount: "1,234.56", rate: "5" }, monthlyCents: 10567, totalInterestCents: 3404,
    }]));
    await expect(loadScenarios()).resolves.toEqual([expect.objectContaining({
      id: "old", currency: "USD", minorUnitDigits: 2, language: "en",
      values: { amount: "1,234.56", rate: "5" }, monthlyCents: 10567, totalInterestCents: 3404,
    })]);
  });

  it("preserves saved input strings and selected currency metadata", async () => {
    const scenario: Scenario = {
      id: "kwd", kind: "loan", name: "Kuwait", createdAt: "2026-01-01T00:00:00Z",
      values: { amount: "1.234,567", rate: "1,5" }, monthlyCents: 103000,
      totalInterestCents: 2000, currency: "KWD", minorUnitDigits: 3, language: "es",
    };
    await saveScenarios([scenario]);
    expect(storage.setItem).toHaveBeenCalledWith("@loanwisp/scenarios/v1", JSON.stringify([scenario]));
  });

  it("rejects stale currency metadata safely as legacy USD", async () => {
    storage.getItem.mockResolvedValue(JSON.stringify([{
      id: "bad", kind: "mortgage", name: "Bad", createdAt: "2026-01-01T00:00:00Z",
      values: {}, monthlyCents: 1, totalInterestCents: 2, currency: "BTC", minorUnitDigits: 8,
    }]));
    await expect(loadScenarios()).resolves.toEqual([expect.objectContaining({
      currency: "USD", minorUnitDigits: 2, language: "en",
    })]);
  });
});

describe("tablet option drafts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("persists three independent option keys while retaining the phone-compatible first key", async () => {
    await saveDraft("loan", { amount: "1" }, 0);
    await saveDraft("loan", { amount: "2" }, 1);
    await saveDraft("loan", { amount: "3" }, 2);
    expect(storage.setItem.mock.calls).toEqual([
      ["@loanwisp/draft/v1/loan", JSON.stringify({ amount: "1" })],
      ["@loanwisp/draft/v1/loan/option-2", JSON.stringify({ amount: "2" })],
      ["@loanwisp/draft/v1/loan/option-3", JSON.stringify({ amount: "3" })],
    ]);
  });

  it("persists and hydrates tablet scenario ownership across restarts", async () => {
    const associations = { "loan:1": "second", "investment:2": "third" };
    await saveTabletScenarioAssociations(associations);
    expect(storage.setItem).toHaveBeenCalledWith(
      "@loanwisp/tablet-scenario-associations/v1",
      JSON.stringify(associations),
    );
    storage.getItem.mockResolvedValue(JSON.stringify(associations));
    await expect(loadTabletScenarioAssociations()).resolves.toEqual(associations);
  });

  it("drops malformed tablet scenario ownership", async () => {
    storage.getItem.mockResolvedValue(JSON.stringify({
      "loan:1": "ok", "loan:0": "bad", "wat:2": "bad", "mortgage:2": 7,
    }));
    await expect(loadTabletScenarioAssociations()).resolves.toEqual({ "loan:1": "ok" });
  });

  it("persists scenarios and tablet ownership in one storage batch", async () => {
    const scenario = loanScenario("second");
    const associations = { "loan:1": scenario.id };
    await saveScenarioState([scenario], associations);
    expect(storage.multiSet).toHaveBeenCalledWith([
      ["@loanwisp/scenarios/v1", JSON.stringify([scenario])],
      ["@loanwisp/tablet-scenario-associations/v1", JSON.stringify(associations)],
    ]);
  });

  it("hydrates a saved Spanish option draft unchanged", async () => {
    storage.getItem.mockResolvedValue(JSON.stringify({ amount: "25000", rate: "8,25", term: "60" }));
    await expect(loadDraft("loan", {}, 1)).resolves.toEqual({ amount: "25000", rate: "8,25", term: "60" });
    expect(storage.getItem).toHaveBeenCalledWith("@loanwisp/draft/v1/loan/option-2");
  });

  it("clears all three options for every calculator", async () => {
    await resetLocalData();
    const removed = storage.removeItem.mock.calls.map(([key]) => key);
    expect(removed).toHaveLength(11);
    expect(removed).toContain("@loanwisp/tablet-scenario-associations/v1");
    for (const kind of ["loan", "mortgage", "investment"])
      for (const suffix of ["", "/option-2", "/option-3"])
        expect(removed).toContain(`@loanwisp/draft/v1/${kind}${suffix}`);
  });

  it("associates Options 2 and 3 with only their own saved scenario", () => {
    const loan = (id: string): Scenario => ({
      id, kind: "loan", name: id, createdAt: "2026-01-01T00:00:00Z", values: {},
      monthlyCents: 1, totalInterestCents: 2, currency: "USD", minorUnitDigits: 2, language: "en",
    });
    const option1 = loan("option-1");
    const option2 = loan("option-2");
    const option3 = loan("option-3");
    let associations = associateTabletScenario({}, "loan", 1, option2.id);
    associations = associateTabletScenario(associations, "loan", 2, option3.id);

    expect(findTabletScenario([option1, option2, option3], option1, associations, "loan", 0)).toBe(option1);
    expect(findTabletScenario([option1, option2, option3], option1, associations, "loan", 1)).toBe(option2);
    expect(findTabletScenario([option1, option2, option3], option1, associations, "loan", 2)).toBe(option3);
    expect(associateTabletScenario(associations, "loan", 0, "replacement")).toBe(associations);
  });

  it("rejects an option association that collides with loaded Option 1", () => {
    const option1 = loanScenario("shared");
    const associations = { "loan:1": "shared", "loan:2": "other" };

    expect(findTabletScenario([option1], option1, associations, "loan", 1)).toBeNull();
  });

  it("moves scenario ownership when saving it to another tablet option", () => {
    const associations = associateTabletScenario(
      { "loan:1": "shared", "mortgage:2": "shared", "loan:2": "other" },
      "loan", 2, "shared",
    );

    expect(associations).toEqual({ "loan:2": "shared" });
  });

  it("clears every association when opening into Option 1 or deleting a scenario", () => {
    const collided = { "loan:1": "shared", "loan:2": "other", "mortgage:2": "shared" };
    const afterOpen = clearTabletScenarioAssociations(collided, "shared");
    expect(afterOpen).toEqual({ "loan:2": "other" });

    const afterSave = associateTabletScenario(afterOpen, "loan", 1, "other");
    expect(afterSave).toEqual({ "loan:1": "other" });

    expect(clearTabletScenarioAssociations(afterSave, "other")).toEqual({});
  });
});

const loanScenario = (id: string): Scenario => ({
  id, kind: "loan", name: id, createdAt: "2026-01-01T00:00:00Z", values: {},
  monthlyCents: 1, totalInterestCents: 2, currency: "USD", minorUnitDigits: 2, language: "en",
});

describe("persisted draft locale migration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storage.multiSet.mockResolvedValue(undefined);
  });

  it("migrates every existing English draft in one batch using per-kind numeric allowlists", async () => {
    const huge = "9,007,199,254,740,991.0000";
    const persisted = new Map<string, string>([
      ["@loanwisp/draft/v1/loan/option-2", JSON.stringify({ amount: huge, rate: "12,34", term: "60", extra: ".50", date: "2026-12-02", termUnit: "months", note: "1,234.56" })],
      ["@loanwisp/draft/v1/mortgage/option-3", JSON.stringify({ price: "1,234.56", downPct: "20.0", taxMode: "$", date: "2026-12-02" })],
      ["@loanwisp/draft/v1/investment", JSON.stringify({ initial: "10,000.00", monthly: "500.00", rate: "7.25", years: "30", label: "1,000.00" })],
    ]);
    storage.multiGet.mockImplementation(async (keys: string[]) => keys.map((key) => [key, persisted.get(key) ?? null]));

    await migratePersistedDrafts("en", "es");

    expect(storage.multiGet).toHaveBeenCalledWith(expect.arrayContaining([
      "@loanwisp/draft/v1/loan", "@loanwisp/draft/v1/loan/option-2", "@loanwisp/draft/v1/loan/option-3",
      "@loanwisp/draft/v1/mortgage", "@loanwisp/draft/v1/investment/option-3",
    ]));
    expect(storage.multiGet.mock.calls[0][0]).toHaveLength(9);
    expect(storage.multiSet).toHaveBeenCalledTimes(1);
    const writes = new Map<string, string>(
      storage.multiSet.mock.calls[0][0] as [string, string][],
    );
    expect(JSON.parse(writes.get("@loanwisp/draft/v1/loan/option-2")!)).toEqual({
      amount: "9.007.199.254.740.991,0000", rate: "12.34", term: "60", extra: ",50",
      date: "2026-12-02", termUnit: "months", note: "1,234.56",
    });
    expect(JSON.parse(writes.get("@loanwisp/draft/v1/mortgage/option-3")!)).toEqual({
      price: "1.234,56", downPct: "20,0", taxMode: "$", date: "2026-12-02",
    });
    expect(JSON.parse(writes.get("@loanwisp/draft/v1/investment")!)).toEqual({
      initial: "10.000,00", monthly: "500,00", rate: "7,25", years: "30", label: "1,000.00",
    });
    expect(writes.get("@loanwisp/preferences/language/v1")).toBe("es");
  });

  it("migrates Spanish drafts back to English while missing drafts remain missing", async () => {
    storage.multiGet.mockImplementation(async (keys: string[]) => keys.map((key) => [
      key,
      key === "@loanwisp/draft/v1/mortgage" ? JSON.stringify({ price: "1.234,56", rate: "6,5", date: "2026-12-02" }) : null,
    ]));

    await migratePersistedDrafts("es", "en");

    expect(storage.multiSet).toHaveBeenCalledWith([
      ["@loanwisp/draft/v1/mortgage", JSON.stringify({ price: "1,234.56", rate: "6.5", date: "2026-12-02" })],
      ["@loanwisp/preferences/language/v1", "en"],
    ]);
  });

  it("does not create missing drafts and still persists the target language atomically", async () => {
    storage.multiGet.mockImplementation(async (keys: string[]) => keys.map((key) => [key, null]));
    await migratePersistedDrafts("en", "es");
    expect(storage.multiSet).toHaveBeenCalledWith([
      ["@loanwisp/preferences/language/v1", "es"],
    ]);
  });

  it("rejects persistence failures and keeps queued old-locale saves in the old locale", async () => {
    storage.multiGet.mockResolvedValue([["@loanwisp/draft/v1/loan", JSON.stringify({ amount: "1,234.56" })]]);
    storage.multiSet.mockRejectedValueOnce(new Error("disk full"));

    const migration = migratePersistedDrafts("en", "es");
    const queuedSave = saveDraft("loan", { amount: "2,345.67" }, 0, "en");

    await expect(migration).rejects.toThrow("disk full");
    await queuedSave;
    expect(storage.setItem).toHaveBeenLastCalledWith(
      "@loanwisp/draft/v1/loan", JSON.stringify({ amount: "2,345.67" }),
    );
  });

  it("normalizes old-locale saves queued behind a successful migration", async () => {
    storage.multiGet.mockResolvedValue([]);
    const migration = migratePersistedDrafts("en", "es");
    const queuedSave = saveDraft("investment", { initial: "1,234.50", label: "1,234.50" }, 2, "en");
    await Promise.all([migration, queuedSave]);
    expect(storage.setItem).toHaveBeenLastCalledWith(
      "@loanwisp/draft/v1/investment/option-3",
      JSON.stringify({ initial: "1.234,50", label: "1,234.50" }),
    );
  });

  it("migrates a source-locale save that was queued before the migration request", async () => {
    const values = new Map<string, string>();
    storage.setItem.mockImplementation(async (key: string, value: string) => { values.set(key, value); });
    storage.multiGet.mockImplementation(async (keys: string[]) => keys.map((key) => [key, values.get(key) ?? null]));

    const save = saveDraft("loan", { amount: "1,234.50" }, 0, "en");
    const migration = migratePersistedDrafts("en", "es");
    await Promise.all([save, migration]);

    const writes = new Map<string, string>(storage.multiSet.mock.calls[0][0] as [string, string][]);
    expect(JSON.parse(writes.get("@loanwisp/draft/v1/loan")!)).toEqual({ amount: "1.234,50" });
  });

  it("does not double-swap a draft load queued behind migration", async () => {
    const values = new Map<string, string>([
      ["@loanwisp/draft/v1/loan/option-2", JSON.stringify({ amount: "1,234.50" })],
    ]);
    storage.multiGet.mockImplementation(async (keys: string[]) => keys.map((key) => [key, values.get(key) ?? null]));
    storage.multiSet.mockImplementation(async (writes: [string, string][]) => {
      for (const [key, value] of writes) values.set(key, value);
    });
    storage.getItem.mockImplementation(async (key: string) => values.get(key) ?? null);

    const migration = migratePersistedDrafts("en", "es");
    const load = loadDraft("loan", {}, 1, "en");

    await migration;
    await expect(load).resolves.toEqual({ amount: "1,234.50" });
  });

  it("serializes a delayed save, migration, and target-locale load with exactly one swap", async () => {
    const values = new Map<string, string>();
    let releaseSave!: () => void;
    const saveGate = new Promise<void>((resolve) => { releaseSave = resolve; });
    storage.setItem.mockImplementation(async (key: string, value: string) => {
      await saveGate;
      values.set(key, value);
    });
    storage.multiGet.mockImplementation(async (keys: string[]) => keys.map((key) => [key, values.get(key) ?? null]));
    storage.multiSet.mockImplementation(async (writes: [string, string][]) => {
      for (const [key, value] of writes) values.set(key, value);
    });
    storage.getItem.mockImplementation(async (key: string) => values.get(key) ?? null);

    const save = saveDraft("loan", { amount: "1,234.50" }, 0, "en");
    const migration = migratePersistedDrafts("en", "es");
    const load = loadDraft("loan", {}, 0, "es");
    releaseSave();

    await Promise.all([save, migration]);
    await expect(load).resolves.toEqual({ amount: "1.234,50" });
  });

  it("serializes rapid English to Spanish to English migrations", async () => {
    const values = new Map<string, string>([
      ["@loanwisp/draft/v1/investment", JSON.stringify({ initial: "1,234.50", label: "1,234.50" })],
    ]);
    storage.multiGet.mockImplementation(async (keys: string[]) => keys.map((key) => [key, values.get(key) ?? null]));
    storage.multiSet.mockImplementation(async (writes: [string, string][]) => {
      for (const [key, value] of writes) values.set(key, value);
    });

    await Promise.all([
      migratePersistedDrafts("en", "es"),
      migratePersistedDrafts("es", "en"),
    ]);

    expect(JSON.parse(values.get("@loanwisp/draft/v1/investment")!)).toEqual({
      initial: "1,234.50", label: "1,234.50",
    });
    expect(values.get("@loanwisp/preferences/language/v1")).toBe("en");
  });
});
