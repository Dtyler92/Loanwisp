import type { InvestmentYear } from "../engine/investment";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CurrencyCode, minorUnitDigits, resolveCurrency } from "./currency";
import { Language, resolveLanguage } from "./localization";
import { reserializeNumericRecord } from "./numeric";
import { LANGUAGE_KEY } from "./preferences";

export type ScenarioKind = "mortgage" | "loan" | "investment";
export type DraftKind = ScenarioKind;
export type Scenario = {
  id: string;
  kind: ScenarioKind;
  name: string;
  createdAt: string;
  values: Record<string, string | number>;
  /** Integer values in `currency`'s minor unit; legacy field names remain for compatibility. */
  monthlyCents: number;
  totalInterestCents: number;
  currency: CurrencyCode;
  minorUnitDigits: 0 | 2 | 3 | 4;
  language: Language;
  /** Complete yearly projection for investment scenarios. */
  yearly?: InvestmentYear[];
};
export type TabletScenarioAssociations = Partial<Record<string, string>>;
const KEY = "@loanwisp/scenarios/v1";
const TABLET_ASSOCIATIONS_KEY = "@loanwisp/tablet-scenario-associations/v1";
const DRAFT_PREFIX = "@loanwisp/draft/v1/";
const draftKey = (kind: DraftKind, option = 0) =>
  `${DRAFT_PREFIX}${kind}${option > 0 ? `/option-${option + 1}` : ""}`;
const tabletScenarioKey = (kind: ScenarioKind, option: number) => `${kind}:${option}`;
const draftKinds: DraftKind[] = ["mortgage", "loan", "investment"];
const draftNumericFields: Record<DraftKind, readonly string[]> = {
  mortgage: [
    "price", "down", "downPct", "rate", "term", "taxes", "taxPct",
    "insurance", "hoa", "pmi", "extra",
  ],
  loan: ["amount", "rate", "term", "extra"],
  investment: ["initial", "monthly", "rate", "years"],
};
const allDraftKeys = draftKinds.flatMap((kind) =>
  [0, 1, 2].map((option) => draftKey(kind, option)),
);
let draftMutationQueue: Promise<void> = Promise.resolve();
let draftStorageLanguage: Language | null = null;
type DraftLanguageTransition = {
  from: Language;
  to: Language;
  status: "pending" | "success" | "failure";
};
let draftLanguageTransition: DraftLanguageTransition | null = null;

function enqueueDraftMutation<T>(operation: () => Promise<T>): Promise<T> {
  const result = draftMutationQueue.then(operation);
  draftMutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

function draftKindForKey(key: string): DraftKind | null {
  return draftKinds.find((kind) => key === draftKey(kind) || key.startsWith(`${draftKey(kind)}/`)) ?? null;
}

export function findTabletScenario(
  scenarios: Scenario[],
  loaded: Scenario | null,
  associations: TabletScenarioAssociations,
  kind: ScenarioKind,
  option: number,
): Scenario | null {
  const id = option === 0 && loaded?.kind === kind
    ? loaded.id
    : associations[tabletScenarioKey(kind, option)];
  if (option > 0 && id === loaded?.id) return null;
  return id ? scenarios.find((scenario) => scenario.id === id) ?? null : null;
}

export function clearTabletScenarioAssociations(
  associations: TabletScenarioAssociations,
  scenarioId: string,
): TabletScenarioAssociations {
  return Object.fromEntries(
    Object.entries(associations).filter(([, id]) => id !== scenarioId),
  );
}

export function associateTabletScenario(
  associations: TabletScenarioAssociations,
  kind: ScenarioKind,
  option: number,
  scenarioId: string,
): TabletScenarioAssociations {
  if (option === 0) return associations;
  return {
    ...clearTabletScenarioAssociations(associations, scenarioId),
    [tabletScenarioKey(kind, option)]: scenarioId,
  };
}

function isSafeInvestmentYear(value: unknown): value is InvestmentYear {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Number.isSafeInteger(row.year) && (row.year as number) > 0 &&
    Number.isSafeInteger(row.valueCents) && Number.isSafeInteger(row.contributedCents) &&
    Number.isSafeInteger(row.growthCents);
}

function migrateScenario(value: unknown): Scenario | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (
    typeof item.id !== "string" || !item.id ||
    (item.kind !== "loan" && item.kind !== "mortgage" && item.kind !== "investment") ||
    typeof item.name !== "string" || !item.name ||
    typeof item.createdAt !== "string" ||
    !item.values || typeof item.values !== "object" || Array.isArray(item.values) ||
    !Number.isSafeInteger(item.monthlyCents) || (item.monthlyCents as number) < 0 ||
    !Number.isSafeInteger(item.totalInterestCents) ||
    (item.kind !== "investment" && (item.totalInterestCents as number) < 0)
  ) return null;
  if (item.kind === "investment" && item.yearly !== undefined &&
      (!Array.isArray(item.yearly) || !item.yearly.every(isSafeInvestmentYear))) return null;
  const currency = resolveCurrency(item.currency);
  const language = resolveLanguage(item.language);
  return {
    ...item,
    kind: item.kind,
    currency,
    minorUnitDigits: minorUnitDigits(currency),
    language,
  } as Scenario;
}

export async function loadScenarios(): Promise<Scenario[]> {
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(KEY)) || "[]");
    return Array.isArray(parsed)
      ? parsed.map(migrateScenario).filter((item): item is Scenario => item !== null)
      : [];
  } catch {
    return [];
  }
}
export async function saveScenarios(items: Scenario[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(items));
}

function validTabletAssociationKey(key: string): boolean {
  return /^(loan|mortgage|investment):[12]$/.test(key);
}

export async function loadTabletScenarioAssociations(): Promise<TabletScenarioAssociations> {
  try {
    const parsed: unknown = JSON.parse(
      (await AsyncStorage.getItem(TABLET_ASSOCIATIONS_KEY)) || "{}",
    );
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([key, id]) => validTabletAssociationKey(key) && typeof id === "string" && id.length > 0,
      ),
    );
  } catch {
    return {};
  }
}

export async function saveTabletScenarioAssociations(
  associations: TabletScenarioAssociations,
): Promise<void> {
  await AsyncStorage.setItem(TABLET_ASSOCIATIONS_KEY, JSON.stringify(associations));
}

export async function saveScenarioState(
  items: Scenario[],
  associations: TabletScenarioAssociations,
): Promise<void> {
  await AsyncStorage.multiSet([
    [KEY, JSON.stringify(items)],
    [TABLET_ASSOCIATIONS_KEY, JSON.stringify(associations)],
  ]);
}
export async function loadDraft<T>(
  kind: DraftKind,
  fallback: T,
  option = 0,
  language?: Language,
): Promise<T> {
  return enqueueDraftMutation(async () => {
    const storedLanguage = draftStorageLanguage ?? language;
    if (language && !draftStorageLanguage) draftStorageLanguage = language;
    try {
      const raw = await AsyncStorage.getItem(draftKey(kind, option));
      if (!raw) return fallback;
      const parsed: unknown = JSON.parse(raw);
      if (
        language && storedLanguage && storedLanguage !== language && parsed !== null &&
        typeof parsed === "object" && !Array.isArray(parsed)
      ) {
        return reserializeNumericRecord(
          parsed as Record<string, unknown>,
          draftNumericFields[kind],
          storedLanguage,
          language,
        ) as T;
      }
      return parsed as T;
    } catch {
      return fallback;
    }
  });
}
export async function saveDraft(
  kind: DraftKind,
  value: unknown,
  option = 0,
  language?: Language,
) {
  const transition = draftLanguageTransition?.status === "pending"
    ? draftLanguageTransition
    : null;
  return enqueueDraftMutation(async () => {
    const writeLanguage = transition && language === transition.from && transition.status === "success"
      ? transition.to
      : language;
    const serialized = language && writeLanguage && language !== writeLanguage &&
      value !== null && typeof value === "object" && !Array.isArray(value)
      ? reserializeNumericRecord(
          value as Record<string, unknown>,
          draftNumericFields[kind],
          language,
          writeLanguage,
        )
      : value;
    await AsyncStorage.setItem(draftKey(kind, option), JSON.stringify(serialized));
  });
}

/** Migrates all nine persisted calculator drafts before the UI locale changes. */
export function migratePersistedDrafts(from: Language, to: Language): Promise<void> {
  const transition: DraftLanguageTransition = { from, to, status: "pending" };
  draftLanguageTransition = transition;
  return enqueueDraftMutation(async () => {
    if (from === to) {
      transition.status = "success";
      draftStorageLanguage = to;
      return;
    }
    draftStorageLanguage = from;
    try {
      const stored = await AsyncStorage.multiGet(allDraftKeys);
      const writes: [string, string][] = [];
      for (const [key, raw] of stored) {
        if (raw === null) continue;
        const kind = draftKindForKey(key);
        if (!kind) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw);
        } catch {
          continue;
        }
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        const migrated = reserializeNumericRecord(
          parsed as Record<string, unknown>,
          draftNumericFields[kind],
          from,
          to,
        );
        writes.push([key, JSON.stringify(migrated)]);
      }
      writes.push([LANGUAGE_KEY, to]);
      await AsyncStorage.multiSet(writes);
      draftStorageLanguage = to;
      transition.status = "success";
    } catch (error) {
      draftStorageLanguage = from;
      transition.status = "failure";
      throw error;
    }
  });
}
export async function resetLocalData() {
  await Promise.all([
    AsyncStorage.removeItem(KEY),
    AsyncStorage.removeItem(TABLET_ASSOCIATIONS_KEY),
    ...draftKinds.flatMap((kind) =>
      [0, 1, 2].map((option) => AsyncStorage.removeItem(draftKey(kind, option))),
    ),
  ]);
}
