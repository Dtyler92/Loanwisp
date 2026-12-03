import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({ default: storage }));

import {
  loadCurrency,
  loadHomeTab,
  loadLanguage,
  resetPreferences,
  saveCurrency,
  saveHomeTab,
  saveLanguage,
} from "./preferences";

describe("persistent preferences", () => {
  beforeEach(() => vi.clearAllMocks());

  it("defaults to Loans, English, and USD", async () => {
    storage.getItem.mockResolvedValue(null);
    await expect(loadHomeTab()).resolves.toBe("loan");
    await expect(loadLanguage()).resolves.toBe("en");
    await expect(loadCurrency()).resolves.toBe("USD");
  });

  it("loads supported values and rejects stale storage", async () => {
    for (const value of ["loan", "mortgage", "investment"]) {
      storage.getItem.mockResolvedValueOnce(value);
      await expect(loadHomeTab()).resolves.toBe(value);
    }
    storage.getItem.mockResolvedValueOnce("unknown");
    await expect(loadHomeTab()).resolves.toBe("loan");
    storage.getItem.mockResolvedValueOnce("es").mockResolvedValueOnce("fr");
    await expect(loadLanguage()).resolves.toBe("es");
    await expect(loadLanguage()).resolves.toBe("en");
    storage.getItem.mockResolvedValueOnce("EUR").mockResolvedValueOnce("BTC");
    await expect(loadCurrency()).resolves.toBe("EUR");
    await expect(loadCurrency()).resolves.toBe("USD");
  });

  it("persists each preference and clears all preferences on reset", async () => {
    await saveHomeTab("investment");
    await saveLanguage("es");
    await saveCurrency("EUR");
    expect(storage.setItem).toHaveBeenCalledWith("@loanwisp/preferences/home-tab/v1", "investment");
    expect(storage.setItem).toHaveBeenCalledWith("@loanwisp/preferences/language/v1", "es");
    expect(storage.setItem).toHaveBeenCalledWith("@loanwisp/preferences/currency/v1", "EUR");
    await resetPreferences();
    expect(storage.removeItem).toHaveBeenCalledTimes(3);
  });

  it("falls back when storage reads fail", async () => {
    storage.getItem.mockRejectedValue(new Error("offline storage failure"));
    await expect(loadHomeTab()).resolves.toBe("loan");
    await expect(loadLanguage()).resolves.toBe("en");
    await expect(loadCurrency()).resolves.toBe("USD");
  });
});
