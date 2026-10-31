import AsyncStorage from '@react-native-async-storage/async-storage';

export type ScenarioKind = 'mortgage' | 'loan';
export type Scenario = { id: string; kind: ScenarioKind; name: string; createdAt: string; values: Record<string, string | number>; monthlyCents: number; totalInterestCents: number };
const KEY = '@loanwell/scenarios/v1';
const DRAFT_PREFIX = '@loanwell/draft/v1/';
export async function loadScenarios(): Promise<Scenario[]> { try { return JSON.parse((await AsyncStorage.getItem(KEY)) || '[]'); } catch { return []; } }
export async function saveScenarios(items: Scenario[]) { await AsyncStorage.setItem(KEY, JSON.stringify(items)); }
export async function loadDraft<T>(kind: ScenarioKind, fallback: T): Promise<T> { try { const raw = await AsyncStorage.getItem(`${DRAFT_PREFIX}${kind}`); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
export async function saveDraft(kind: ScenarioKind, value: unknown) { await AsyncStorage.setItem(`${DRAFT_PREFIX}${kind}`, JSON.stringify(value)); }
export async function resetLocalData() { await Promise.all([AsyncStorage.removeItem(KEY), AsyncStorage.removeItem(`${DRAFT_PREFIX}mortgage`), AsyncStorage.removeItem(`${DRAFT_PREFIX}loan`)]); }
