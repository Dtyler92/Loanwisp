import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: storage,
}));

import { loadHomeTab, resetPreferences, saveHomeTab } from "./preferences";

describe("home tab preference", () => {
  beforeEach(() => vi.clearAllMocks());

  it("defaults to Loans when no preference has been saved", async () => {
    storage.getItem.mockResolvedValue(null);
    await expect(loadHomeTab()).resolves.toBe("loan");
  });

  it("loads each supported home tab and rejects stale values", async () => {
    for (const value of ["loan", "mortgage", "investment"]) {
      storage.getItem.mockResolvedValueOnce(value);
      await expect(loadHomeTab()).resolves.toBe(value);
    }
    storage.getItem.mockResolvedValueOnce("unknown");
    await expect(loadHomeTab()).resolves.toBe("loan");
  });

  it("persists a selected home tab and clears it on reset", async () => {
    await saveHomeTab("investment");
    expect(storage.setItem).toHaveBeenCalledWith(
      "@loanwisp/preferences/home-tab/v1",
      "investment",
    );
    await resetPreferences();
    expect(storage.removeItem).toHaveBeenCalledWith(
      "@loanwisp/preferences/home-tab/v1",
    );
  });
});
