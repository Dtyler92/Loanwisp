import AsyncStorage from "@react-native-async-storage/async-storage";

export type HomeTab = "loan" | "mortgage" | "investment";

const HOME_TAB_KEY = "@loanwisp/preferences/home-tab/v1";
const homeTabs: HomeTab[] = ["loan", "mortgage", "investment"];

export async function loadHomeTab(): Promise<HomeTab> {
  try {
    const saved = await AsyncStorage.getItem(HOME_TAB_KEY);
    return homeTabs.includes(saved as HomeTab) ? (saved as HomeTab) : "loan";
  } catch {
    return "loan";
  }
}

export async function saveHomeTab(tab: HomeTab) {
  await AsyncStorage.setItem(HOME_TAB_KEY, tab);
}

export async function resetPreferences() {
  await AsyncStorage.removeItem(HOME_TAB_KEY);
}
