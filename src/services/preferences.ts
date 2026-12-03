import AsyncStorage from "@react-native-async-storage/async-storage";
import { CurrencyCode, resolveCurrency } from "./currency";
import { Language, resolveLanguage } from "./localization";

export type HomeTab = "loan" | "mortgage" | "investment";

const HOME_TAB_KEY = "@loanwisp/preferences/home-tab/v1";
export const LANGUAGE_KEY = "@loanwisp/preferences/language/v1";
const CURRENCY_KEY = "@loanwisp/preferences/currency/v1";
const homeTabs: HomeTab[] = ["loan", "mortgage", "investment"];

async function read(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function loadHomeTab(): Promise<HomeTab> {
  const saved = await read(HOME_TAB_KEY);
  return homeTabs.includes(saved as HomeTab) ? (saved as HomeTab) : "loan";
}

export async function saveHomeTab(tab: HomeTab) {
  await AsyncStorage.setItem(HOME_TAB_KEY, tab);
}

export async function loadLanguage(): Promise<Language> {
  return resolveLanguage(await read(LANGUAGE_KEY));
}

export async function saveLanguage(language: Language) {
  await AsyncStorage.setItem(LANGUAGE_KEY, resolveLanguage(language));
}

export async function loadCurrency(): Promise<CurrencyCode> {
  return resolveCurrency(await read(CURRENCY_KEY));
}

export async function saveCurrency(currency: CurrencyCode) {
  await AsyncStorage.setItem(CURRENCY_KEY, resolveCurrency(currency));
}

export async function resetPreferences() {
  await Promise.all([
    AsyncStorage.removeItem(HOME_TAB_KEY),
    AsyncStorage.removeItem(LANGUAGE_KEY),
    AsyncStorage.removeItem(CURRENCY_KEY),
  ]);
}
