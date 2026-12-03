import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Alert,
  AppState,
  InputAccessoryView,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import {
  buildSchedule,
  calculateMortgage,
  convertTermValue,
  isValidIsoDate,
  ScheduleRow,
  termToMonths,
  TermUnit,
  yearlySchedule,
} from "./src/engine/loan";
import {
  calculateInvestment,
  investmentChartBarHeight,
  investmentChartPoints,
  investmentChartScaleMax,
  InvestmentYear,
} from "./src/engine/investment";
import { Entitlement, storeKit } from "./src/services/storeKit";
import {
  hasEffectiveAccess,
  selectNewerEntitlement,
} from "./src/services/entitlementOrdering";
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
  saveScenarioState,
  saveTabletScenarioAssociations,
  DraftKind,
  Scenario,
  ScenarioKind,
  TabletScenarioAssociations,
} from "./src/services/scenarios";
import {
  HomeTab,
  loadCurrency,
  loadHomeTab,
  loadLanguage,
  resetPreferences,
  saveCurrency,
  saveHomeTab,
} from "./src/services/preferences";
import { Language, MessageKey, translate } from "./src/services/localization";
import {
  CURRENCY_CODES,
  CurrencyCode,
  currencyDisplay,
  currencyName,
  formatMoney,
  majorToMinor,
  minorToMajorInput,
  minorUnitsFromPercent,
  minorUnitDigits,
} from "./src/services/currency";
import { formatLocalizedInputNumber, parseLocalizedNumber, reserializeNumericRecord } from "./src/services/numeric";
import { formatNumericInputOnBlur, replacementEditValue } from "./src/services/numericInput";
import { comparisonLayout } from "./src/services/comparisonLayout";
import { buildInvestmentPdfHtml, buildPdfHtml } from "./src/services/pdf";
import { exportPdfHtml } from "./src/services/pdfExport";
import { initializePwa } from "./src/services/pwa";
import { monetizationEnabled } from "./src/services/monetization";
import AdBanner from "./src/components/AdBanner";
import {
  privacyOptions,
  PrivacyOptionsState,
} from "./src/services/privacyOptions";

type Tab = "loan" | "mortgage" | "investment";
const primaryTabs: Tab[] = ["loan", "mortgage", "investment"];
const NUMERIC_ACCESSORY_ID = "loanwisp-numeric-accessory";
type MortgageValues = {
  price: string;
  down: string;
  downPct: string;
  rate: string;
  term: string;
  taxes: string;
  taxPct: string;
  taxMode: "$" | "%";
  insurance: string;
  hoa: string;
  pmi: string;
  extra: string;
  date: string;
};
type LoanValues = {
  amount: string;
  rate: string;
  term: string;
  termUnit: TermUnit;
  extra: string;
  date: string;
};
type InvestmentValues = {
  initial: string;
  monthly: string;
  rate: string;
  years: string;
};
type CalculatorValues = MortgageValues | LoanValues | InvestmentValues;
const mortgageNumericFields: readonly (keyof MortgageValues)[] = [
  "price", "down", "downPct", "rate", "term", "taxes", "taxPct",
  "insurance", "hoa", "pmi", "extra",
];
const loanNumericFields: readonly (keyof LoanValues)[] = ["amount", "rate", "term", "extra"];
const investmentNumericFields: readonly (keyof InvestmentValues)[] = ["initial", "monthly", "rate", "years"];
type Summary = {
  monthlyCents: number;
  totalInterestCents: number;
  text: string;
  pdfTitle: string;
  pdfSubtitle: string;
  pdfMetrics: Array<[string, string]>;
  schedule: ScheduleRow[];
  yearly?: InvestmentYear[];
};
type ActionFactory = (
  kind: ScenarioKind,
  values: CalculatorValues,
  summary: Summary,
  optionLabel?: string,
  option?: number,
) => React.ReactNode;
const localIsoDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const today = localIsoDate();
const mortgageDefaults: MortgageValues = {
  price: "450000",
  down: "90000",
  downPct: "20",
  rate: "6.5",
  term: "360",
  taxes: "5400",
  taxPct: "1.2",
  taxMode: "$",
  insurance: "1800",
  hoa: "0",
  pmi: "0",
  extra: "0",
  date: today,
};
const loanDefaults: LoanValues = {
  amount: "25000",
  rate: "8.25",
  term: "60",
  termUnit: "months",
  extra: "0",
  date: today,
};
const investmentDefaults: InvestmentValues = {
  initial: "10000",
  monthly: "500",
  rate: "7",
  years: "10",
};
const palettes = {
  light: {
    bg: "#F7F4ED",
    card: "#FBF9F4",
    paymentCard: "#E5E9DE",
    soft: "#EEECE3",
    text: "#292F29",
    muted: "#596A57",
    accent: "#36543C",
    secondaryAccent: "#6B8068",
    accentSoft: "#C9D3C5",
    border: "#DCDDD2",
    onAccent: "#FFFFFF",
    danger: "#9B3D38",
  },
  dark: {
    bg: "#181B18",
    card: "#222721",
    paymentCard: "#2B352B",
    soft: "#30362E",
    text: "#EFF2EA",
    muted: "#AAB3A5",
    accent: "#AFC4AB",
    secondaryAccent: "#7F957B",
    accentSoft: "#435143",
    border: "#464D43",
    onAccent: "#1B251C",
    danger: "#FF9A93",
  },
};
type Theme = typeof palettes.light;
type Tr = (key: MessageKey, values?: Record<string, string | number>) => string;
type LocaleContextValue = {
  language: Language;
  currency: CurrencyCode;
  tr: Tr;
  money: (value: number, exact?: boolean) => string;
  currencyLabel: string;
};
const LocaleContext = createContext<LocaleContextValue>({
  language: "en",
  currency: "USD",
  tr: (key, values) => translate(key, "en", values),
  money: (value, exact) => formatMoney(value, "en", "USD", exact),
  currencyLabel: currencyDisplay("en", "USD"),
});
const useLocale = () => useContext(LocaleContext);
const nonNegativeError = (value: string, label: string, tr: Tr, parseNumber: (value: string) => number, allowEmpty = true) => {
  if (value.trim() === "")
    return allowEmpty ? "" : tr("enterRequired", { label: label.toLowerCase() });
  const parsed = parseNumber(value);
  if (!Number.isFinite(parsed)) return tr("enterValid", { label: label.toLowerCase() });
  return parsed < 0 ? tr("cannotNegative", { label }) : "";
};
const nonNegativeMoneyError = (
  value: string,
  label: string,
  tr: Tr,
  parseMinor: (value: string) => number,
  allowEmpty = true,
) => {
  if (value.trim() === "")
    return allowEmpty ? "" : tr("enterRequired", { label: label.toLowerCase() });
  const parsed = parseMinor(value);
  if (!Number.isFinite(parsed)) return tr("enterValid", { label: label.toLowerCase() });
  return parsed < 0 ? tr("cannotNegative", { label }) : "";
};
function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => subscription.remove();
  }, []);
  return reduced;
}
function useCalculatorDraft<T extends CalculatorValues>(
  kind: DraftKind,
  defaults: T,
  loaded?: Record<string, string | number>,
  draftOption = 0,
  numericFields: readonly (keyof T)[] = [],
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const { language } = useLocale();
  const previousLanguage = useRef(language);
  const languageRef = useRef(language);
  languageRef.current = language;
  const localizedDefaults = reserializeNumericRecord(defaults, numericFields, "en", language);
  const initial = loaded ? ({ ...localizedDefaults, ...loaded } as T) : localizedDefaults;
  const [value, setValue] = useState<T>(initial);
  const [hydrated, setHydrated] = useState(Boolean(loaded));
  useEffect(() => {
    if (loaded) return;
    const requestedLanguage = language;
    loadDraft(kind, localizedDefaults, draftOption, requestedLanguage).then((saved) => {
      const currentLanguage = languageRef.current;
      if (currentLanguage !== requestedLanguage)
        previousLanguage.current = currentLanguage;
      setValue(currentLanguage === requestedLanguage
        ? saved
        : reserializeNumericRecord(saved, numericFields, requestedLanguage, currentLanguage));
      setHydrated(true);
    });
  }, [kind, draftOption]);
  useEffect(() => {
    const previous = previousLanguage.current;
    if (previous === language) return;
    setValue((current) => reserializeNumericRecord(current, numericFields, previous, language));
    previousLanguage.current = language;
  }, [language, numericFields]);
  useEffect(() => {
    if (hydrated) void saveDraft(kind, value, draftOption, language);
  }, [kind, value, hydrated, draftOption, language]);
  return [value, setValue];
}

function useNumericEditor(
  value: string,
  onChange: (value: string) => void,
  enabled: boolean,
  formatOnBlur: boolean,
) {
  const { language } = useLocale();
  const [focused, setFocused] = useState(false);
  const replaceNext = useRef(false);
  const focusValue = useRef(value);
  const onFocus = () => {
    setFocused(true);
    focusValue.current = value;
    replaceNext.current = enabled;
  };
  const onChangeText = (next: string) => {
    if (!enabled || !replaceNext.current) {
      onChange(next);
      return;
    }
    replaceNext.current = false;
    onChange(replacementEditValue(focusValue.current, next));
  };
  const onBlur = () => {
    setFocused(false);
    replaceNext.current = false;
    if (enabled && formatOnBlur) onChange(formatNumericInputOnBlur(value, language));
  };
  return { focused, onFocus, onBlur, onChangeText };
}

function Field({
  t,
  label,
  value,
  onChange,
  suffix,
  error,
  text = false,
  formatOnBlur = false,
}: {
  t: Theme;
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix?: string;
  error?: string;
  text?: boolean;
  formatOnBlur?: boolean;
}) {
  const editor = useNumericEditor(value, onChange, !text, formatOnBlur);
  return (
    <View style={s.field}>
      <Text style={[s.label, { color: t.muted }]}>{label}</Text>
      <View
        style={[
          s.inputBox,
          {
            backgroundColor: t.soft,
            borderColor: error ? t.danger : editor.focused ? t.accent : "transparent",
          },
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={text ? onChange : editor.onChangeText}
          onFocus={editor.onFocus}
          onBlur={editor.onBlur}
          keyboardType={text ? "default" : "decimal-pad"}
          inputAccessoryViewID={text ? undefined : NUMERIC_ACCESSORY_ID}
          returnKeyType="done"
          blurOnSubmit
          selectionColor={t.accent}
          cursorColor={t.accent}
          style={[s.input, { color: t.text }, Platform.OS === "web" && s.webInput]}
        />
        {suffix && <Text style={[s.suffix, { color: t.muted }]}>{suffix}</Text>}
      </View>
      {Boolean(error) && (
        <Text accessibilityRole="alert" style={[s.error, { color: t.danger }]}>
          {error}
        </Text>
      )}
    </View>
  );
}
function CompactField({
  t,
  label,
  value,
  onChange,
  suffix,
  error,
  formatOnBlur = false,
}: {
  t: Theme;
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix: string;
  error?: string;
  formatOnBlur?: boolean;
}) {
  const editor = useNumericEditor(value, onChange, true, formatOnBlur);
  return (
    <View style={[s.compactField, { borderColor: t.border }]}>
      <View style={s.compactLabelWrap}>
        <Text style={[s.compactLabel, { color: t.text }]}>{label}</Text>
        {Boolean(error) && (
          <Text accessibilityRole="alert" style={[s.compactError, { color: t.danger }]}>
            {error}
          </Text>
        )}
      </View>
      <View
        style={[
          s.compactInputBox,
          {
            backgroundColor: t.soft,
            borderColor: error ? t.danger : editor.focused ? t.accent : "transparent",
          },
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={editor.onChangeText}
          onFocus={editor.onFocus}
          onBlur={editor.onBlur}
          keyboardType="decimal-pad"
          inputAccessoryViewID={NUMERIC_ACCESSORY_ID}
          returnKeyType="done"
          blurOnSubmit
          selectionColor={t.accent}
          cursorColor={t.accent}
          style={[s.compactInput, { color: t.text }, Platform.OS === "web" && s.webInput]}
        />
        <Text style={[s.compactSuffix, { color: t.muted }]}>{suffix}</Text>
      </View>
    </View>
  );
}
function Card({
  t,
  title,
  children,
}: {
  t: Theme;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={[s.card, { backgroundColor: t.card, borderColor: t.border }]}>
      {title && <Text style={[s.cardTitle, { color: t.text }]}>{title}</Text>}
      {children}
    </View>
  );
}
function Metric({
  t,
  label,
  value,
  hero = false,
}: {
  t: Theme;
  label: string;
  value: string;
  hero?: boolean;
}) {
  return (
    <View style={s.metric}>
      <Text style={[s.metricLabel, { color: t.muted }]}>{label}</Text>
      <Text
        selectable
        adjustsFontSizeToFit={hero}
        style={[
          hero ? s.hero : s.metricValue,
          { color: hero ? t.accent : t.text },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}
function ResultHero({ t, label, value }: { t: Theme; label: string; value: string }) {
  return (
    <View style={[s.resultHero, { backgroundColor: t.paymentCard }]}>
      <Text style={[s.resultHeroLabel, { color: t.muted }]}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={[s.resultHeroValue, { color: t.accent }]}>{value}</Text>
    </View>
  );
}

function PaymentDetails({
  t,
  monthlyInterestCents,
  totalInterestCents,
  totalCostCents,
  totalLabel,
  additionalMetrics = [],
}: {
  t: Theme;
  monthlyInterestCents: number;
  totalInterestCents: number;
  totalCostCents: number;
  totalLabel?: string;
  additionalMetrics?: Array<[string, string]>;
}) {
  const [open, setOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const { tr, money } = useLocale();
  const toggleOpen = () => {
    if (!reducedMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((value) => !value);
  };
  return (
    <View style={[s.paymentDetails, { borderColor: t.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr(open ? "hidePaymentDetails" : "showPaymentDetails")}
        accessibilityState={{ expanded: open }}
        onPress={toggleOpen}
        style={s.paymentDetailsButton}
      >
        <Text style={[s.paymentDetailsLabel, { color: t.muted }]}>{tr("paymentDetails")}</Text>
        <Text style={[s.paymentDetailsChevron, { color: t.muted }]}>{open ? "⌃" : "⌄"}</Text>
      </Pressable>
      {open && (
        <View style={s.metricGrid}>
          <Metric
            t={t}
            label={tr("monthlyInterest")}
            value={money(monthlyInterestCents, true)}
          />
          <Metric
            t={t}
            label={tr("totalInterest")}
            value={money(totalInterestCents)}
          />
          <Metric t={t} label={totalLabel ?? tr("totalRepayment")} value={money(totalCostCents)} />
          {additionalMetrics.map(([label, value]) => (
            <Metric key={label} t={t} label={label} value={value} />
          ))}
        </View>
      )}
    </View>
  );
}
function TextButton({
  t,
  label,
  onPress,
}: {
  t: Theme;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={s.textButton}
    >
      <Text style={{ color: t.accent, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );
}
function Toggle({
  t,
  options,
  selected,
  onSelect,
}: {
  t: Theme;
  options: string[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  return (
    <View style={[s.toggle, { backgroundColor: t.soft }]}>
      {options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="button"
          accessibilityLabel={option}
          accessibilityState={{ selected: selected === option }}
          onPress={() => onSelect(option)}
          style={[
            s.toggleItem,
            selected === option && { backgroundColor: t.card },
          ]}
        >
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{
              color: selected === option ? t.accent : t.muted,
              fontWeight: "800",
            }}
          >
            {option}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
function Chart({ t, rows }: { t: Theme; rows: ScheduleRow[] }) {
  const { tr } = useLocale();
  const points = rows
    .filter(
      (_, index) => index % Math.max(1, Math.ceil(rows.length / 18)) === 0,
    )
    .slice(0, 18);
  const max = rows[0]?.balanceCents || 1;
  return (
    <View accessibilityLabel={tr("balanceChart")} style={s.chart}>
      {points.map((row, index) => (
        <View
          key={row.month}
          style={[
            s.bar,
            {
              height: 10 + (92 * row.balanceCents) / max,
              backgroundColor:
                index > points.length * 0.65 ? t.secondaryAccent : t.accentSoft,
            },
          ]}
        />
      ))}
    </View>
  );
}
function Schedule({ t, rows }: { t: Theme; rows: ScheduleRow[] }) {
  const [open, setOpen] = useState(false);
  const [annual, setAnnual] = useState(true);
  const [all, setAll] = useState(false);
  const reducedMotion = useReducedMotion();
  const { tr, money } = useLocale();
  const data = annual ? yearlySchedule(rows) : rows;
  const toggleOpen = () => {
    if (!reducedMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((value) => !value);
  };
  return (
    <Card t={t}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr("amortizationSchedule")}
        accessibilityState={{ expanded: open }}
        onPress={toggleOpen}
        style={s.disclosureButton}
      >
        <Text style={[s.cardTitleInline, { color: t.text }]}>{tr("amortizationSchedule")}</Text>
        <Text style={[s.paymentDetailsChevron, { color: t.muted }]}>{open ? "⌃" : "⌄"}</Text>
      </Pressable>
      {open && <>
      <Chart t={t} rows={rows} />
      <View style={s.between}>
        <Toggle
          t={t}
          options={[tr("monthly"), tr("yearly")]}
          selected={annual ? tr("yearly") : tr("monthly")}
          onSelect={(value) => {
            setAnnual(value === tr("yearly"));
            setAll(false);
          }}
        />
        <Text style={{ color: t.muted }}>{tr("payments", { count: rows.length })}</Text>
      </View>
      <View style={[s.scheduleHeader, { borderColor: t.border }]}>
        <Text style={[s.scheduleLead, { color: t.muted }]}>{tr("period")}</Text>
        {[tr("payment"), tr("principal"), tr("interest"), tr("balance")].map((x) => (
          <Text key={x} style={[s.scheduleCell, { color: t.muted }]}>
            {x}
          </Text>
        ))}
      </View>
      {(all ? data : data.slice(0, 6)).map((row) => (
        <View
          key={
            annual && "year" in row ? row.year : "month" in row ? row.month : ""
          }
          style={[s.scheduleRow, { borderColor: t.border }]}
        >
          <View style={s.scheduleLead}>
            <Text style={[s.strong, { color: t.text }]}>
              {annual && "year" in row
                ? row.year
                : `#${"month" in row ? row.month : ""}`}
            </Text>
            {!annual && "date" in row && (
              <Text style={[s.tiny, { color: t.muted }]}>{row.date}</Text>
            )}
          </View>
          {[
            row.paymentCents,
            row.principalCents,
            row.interestCents,
            row.balanceCents,
          ].map((x, i) => (
            <Text key={i} style={[s.scheduleCell, { color: t.text }]}>
              {money(x)}
            </Text>
          ))}
        </View>
      ))}
      {data.length > 6 && (
        <TextButton
          t={t}
          label={all ? tr("showLess") : tr("viewAll", { count: data.length })}
          onPress={() => setAll((value) => !value)}
        />
      )}
      </>}
    </Card>
  );
}
function Actions({
  t,
  save,
  share,
  pdf,
  scenarios,
  saveEnabled,
  optionLabel,
}: {
  t: Theme;
  save: () => void;
  share: () => void;
  pdf: () => void;
  scenarios: () => void;
  saveEnabled: boolean;
  optionLabel?: string;
}) {
  const { tr } = useLocale();
  return (
    <View style={s.actions}>
      {[
        [tr("save"), save, true],
        [tr("shareText"), share, false],
        [tr("exportPdf"), pdf, false],
        [tr("scenarios"), scenarios, false],
      ].map(([label, onPress, primary]) => {
        const disabled = label === tr("save") && !saveEnabled;
        return (
          <Pressable
            key={String(label)}
            accessibilityRole="button"
            accessibilityLabel={optionLabel ? tr("actionOptionLabel", { action: String(label), option: optionLabel }) : String(label)}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onPress as () => void}
            style={[
              s.action,
              { borderColor: t.border },
              primary && { backgroundColor: t.accent },
              disabled && s.disabled,
            ]}
          >
            <Text
              style={{ color: primary ? t.onAccent : t.text, fontWeight: "800" }}
            >
              {String(label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
function AdvancedButton({
  t,
  open,
  onPress,
}: {
  t: Theme;
  open: boolean;
  onPress: () => void;
}) {
  const { tr } = useLocale();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr(open ? "hideAdvanced" : "addAdvanced")}
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={[s.advancedButton, { borderColor: t.border, backgroundColor: t.card }]}
    >
      <Text style={{ color: t.accent, fontWeight: "800" }}>
        {tr(open ? "hideAdvanced" : "addAdvanced")}
      </Text>
      <Text style={{ color: t.muted }}>{open ? "−" : "+"}</Text>
    </Pressable>
  );
}
function ResultError({ t, message }: { t: Theme; message: string }) {
  return (
    <Card t={t}>
      <Text
        accessibilityRole="alert"
        style={[s.errorSummary, { color: t.danger }]}
      >
        {message}
      </Text>
    </Card>
  );
}
function Mortgage({
  t,
  actions,
  loaded,
  draftOption = 0,
  optionLabel,
}: {
  t: Theme;
  actions: ActionFactory;
  loaded?: Record<string, string | number>;
  draftOption?: number;
  optionLabel?: string;
}) {
  const [v, setV] = useCalculatorDraft("mortgage", mortgageDefaults, loaded, draftOption, mortgageNumericFields);
  const [advanced, setAdvanced] = useState(false);
  const { language, currency, tr, money, currencyLabel } = useLocale();
  const numberValue = (value: string) => parseLocalizedNumber(value, language);
  const cents = (value: string) => majorToMinor(value, language, currency);
  const optionalCents = (value: string) => value.trim() === "" ? 0 : cents(value);
  const precise = (value: number) => formatLocalizedInputNumber(value, language);
  const derivedMoney = (base: number, percent: string) => {
    const minor = minorUnitsFromPercent(base, percent, language);
    return Number.isSafeInteger(minor) ? minorToMajorInput(minor, language, currency) : "";
  };
  const set = <K extends keyof MortgageValues>(
    key: K,
    value: MortgageValues[K],
  ) => setV((old) => ({ ...old, [key]: value }));
  const price = cents(v.price);
  const down = cents(v.down);
  const term = termToMonths(v.term, "months", language);
  const errors = {
    price: nonNegativeMoneyError(v.price, tr("homePrice"), tr, cents, false),
    down: nonNegativeMoneyError(v.down, tr("downPayment"), tr, cents, false),
    downPct: nonNegativeError(v.downPct, tr("downPercent"), tr, numberValue),
    rate: nonNegativeError(v.rate, tr("interestRate"), tr, numberValue, false),
    term: term === null ? tr("wholeMonths") : "",
    taxes: (v.taxMode === "$" ? nonNegativeMoneyError : nonNegativeError)(
      v.taxMode === "$" ? v.taxes : v.taxPct,
      tr("propertyTaxes"),
      tr,
      v.taxMode === "$" ? cents : numberValue,
    ),
    insurance: nonNegativeMoneyError(v.insurance, tr("insurance"), tr, cents),
    hoa: nonNegativeMoneyError(v.hoa, tr("hoa"), tr, cents),
    pmi: nonNegativeMoneyError(v.pmi, tr("pmi"), tr, cents),
    extra: nonNegativeMoneyError(v.extra, tr("extraPrincipal"), tr, cents),
    date: isValidIsoDate(v.date) ? "" : tr("realDate"),
  };
  if (!errors.down && down > price)
    errors.down = tr("downExceedsPrice");
  if (!errors.downPct && numberValue(v.downPct) > 100)
    errors.downPct = tr("downPercentMax");
  if (!errors.rate && numberValue(v.rate) > 100)
    errors.rate = tr("rateMax");
  const taxCents = v.taxMode === "%"
    ? minorUnitsFromPercent(Number.isSafeInteger(price) ? price : 0, v.taxPct.trim() ? v.taxPct : "0", language)
    : optionalCents(v.taxes);
  const visibleErrors = Object.values(errors).filter(Boolean);
  const computed = useMemo(() => {
    if (visibleErrors.length || term === null)
      return {
        result: null,
        error: visibleErrors[0] || tr("checkFields"),
      };
    try {
      return {
        result: calculateMortgage({
          priceCents: price,
          downPaymentCents: down,
          annualRatePercent: numberValue(v.rate),
          termMonths: term,
          annualTaxesCents: taxCents,
          annualInsuranceCents: optionalCents(v.insurance),
          monthlyHoaCents: optionalCents(v.hoa),
          monthlyPmiCents: optionalCents(v.pmi),
          extraPrincipalCents: optionalCents(v.extra),
          firstPaymentDate: v.date,
        }),
        error: "",
      };
    } catch {
      return {
        result: null,
        error: tr("checkFields"),
      };
    }
  }, [v, price, down, term, taxCents, visibleErrors.join("|"), tr, currency]);
  const result = computed.result;
  const priceChange = (value: string) =>
    setV((old) => ({
      ...old,
      price: value,
      down:
        Number.isSafeInteger(cents(value)) &&
        Number.isFinite(numberValue(old.downPct))
          ? derivedMoney(cents(value), old.downPct)
          : old.down,
    }));
  const downChange = (value: string) =>
    setV((old) => ({
      ...old,
      down: value,
      downPct:
        numberValue(old.price) > 0 && Number.isFinite(numberValue(value))
          ? precise((numberValue(value) / numberValue(old.price)) * 100)
          : old.downPct,
    }));
  const pctChange = (value: string) =>
    setV((old) => ({
      ...old,
      downPct: value,
      down:
        Number.isFinite(numberValue(value)) &&
        Number.isSafeInteger(cents(old.price))
          ? derivedMoney(cents(old.price), value)
          : old.down,
    }));
  const taxChange = (value: string) =>
    setV((old) =>
      old.taxMode === "$"
        ? {
            ...old,
            taxes: value,
            taxPct:
              numberValue(old.price) > 0 && Number.isFinite(numberValue(value))
                ? precise((numberValue(value) / numberValue(old.price)) * 100)
                : old.taxPct,
          }
        : {
            ...old,
            taxPct: value,
            taxes:
              Number.isFinite(numberValue(value)) &&
              Number.isSafeInteger(cents(old.price))
                ? derivedMoney(cents(old.price), value)
                : old.taxes,
          },
    );
  const presets = [120, 180, 240, 360];
  const selectedPreset =
    term !== null && presets.includes(term) ? String(term) : "custom";
  const summary: Summary | null = result
    ? {
        monthlyCents: result.monthlyTotalCents,
        totalInterestCents: result.totalInterestCents,
        text: `${tr("mortgageEstimate")}\n${tr("monthlyHousingTotal")}: ${money(result.monthlyTotalCents, true)}\n${tr("firstPrincipalInterest")}: ${money(result.firstFinancedPaymentCents, true)}\n${tr("scheduledPayment")}: ${money(result.regularPaymentCents, true)}\n${tr("downPayment")}: ${money(down, true)}\n${tr("taxes")}: ${money(result.monthlyTaxesCents, true)}\n${tr("insurance")}: ${money(result.monthlyInsuranceCents, true)}\n${tr("hoa")}: ${money(optionalCents(v.hoa), true)}\n${tr("pmi")}: ${money(optionalCents(v.pmi), true)}\n${tr("totalInterest")}: ${money(result.totalInterestCents)}\n${tr("totalCost")}: ${money(result.totalCostCents)}\n${tr("payoff")}: ${result.payoffDate}`,
        pdfTitle: tr("mortgagePlan"),
        pdfSubtitle: tr("mortgagePdfSubtitle"),
        pdfMetrics: [
          [tr("monthlyHousingTotal"), money(result.monthlyTotalCents, true)],
          [
            tr("firstPrincipalInterest"),
            money(result.firstFinancedPaymentCents, true),
          ],
          [tr("scheduledPayment"), money(result.regularPaymentCents, true)],
          [tr("financed"), money(result.financedCents, true)],
          [tr("downPayment"), money(down, true)],
          [tr("taxes"), money(result.monthlyTaxesCents, true)],
          [tr("insurance"), money(result.monthlyInsuranceCents, true)],
          [tr("hoa"), money(optionalCents(v.hoa), true)],
          [tr("pmi"), money(optionalCents(v.pmi), true)],
          [tr("totalInterest"), money(result.totalInterestCents, true)],
          [tr("totalCost"), money(result.totalCostCents, true)],
          [tr("payoffDate"), result.payoffDate],
        ],
        schedule: result.schedule,
      }
    : null;
  const mortgageTotalCostCents = result?.totalCostCents ?? 0;
  return (
    <>
      {result && (
        <ResultHero t={t} label={tr("estimatedHousingPayment")} value={money(result.monthlyTotalCents, true)} />
      )}
      <Card t={t} title={tr("mortgage")}>
        <Field
          t={t}
          label={tr("homePrice")}
          formatOnBlur
          value={v.price}
          onChange={priceChange}
          error={errors.price}
          suffix={currencyLabel}
        />
        <View style={s.two}>
          <View style={s.flex}>
            <Field
              t={t}
              label={tr("downPayment")}
              formatOnBlur
              value={v.down}
              onChange={downChange}
              error={errors.down}
              suffix={currencyLabel}
            />
          </View>
          <View style={s.flex}>
            <Field
              t={t}
              label={tr("downPercent")}
              value={v.downPct}
              onChange={pctChange}
              error={errors.downPct}
              suffix="%"
            />
          </View>
        </View>
        <Text style={[s.sectionLabel, { color: t.muted }]}>{tr("loanTerms")}</Text>
        <Field
          t={t}
          label={tr("interestRate")}
          value={v.rate}
          onChange={(value) => set("rate", value)}
          error={errors.rate}
          suffix="%"
        />
        <Toggle
          t={t}
          options={[10, 15, 20, 30].map((count) => tr("yearPreset", { count })).concat(tr("custom"))}
          selected={
            selectedPreset === "custom"
              ? tr("custom")
              : tr("yearPreset", { count: Number(selectedPreset) / 12 })
          }
          onSelect={(value) => {
            if (value !== tr("custom"))
              set("term", String(Number.parseInt(value, 10) * 12));
            else if (presets.includes(term ?? 0)) set("term", "");
          }}
        />
        {selectedPreset === "custom" && (
          <Field
            t={t}
            label={tr("customTerm")}
            value={v.term}
            onChange={(value) => set("term", value)}
            error={errors.term}
            suffix={tr("monthsLower")}
          />
        )}
      </Card>
      <AdvancedButton
        t={t}
        open={advanced}
        onPress={() => setAdvanced((value) => !value)}
      />
      {advanced && (
        <Card t={t} title={tr("advancedHousing")}>
          <Text style={[s.label, { color: t.muted }]}>
            {tr("propertyTaxesEnteredAs")}
          </Text>
          <Toggle
            t={t}
            options={[tr("currencyPerYear", { currency: currencyLabel }), tr("percentPerYear")]}
            selected={v.taxMode === "$" ? tr("currencyPerYear", { currency: currencyLabel }) : tr("percentPerYear")}
            onSelect={(value) =>
              set("taxMode", value === tr("currencyPerYear", { currency: currencyLabel }) ? "$" : "%")
            }
          />
          <Field
            t={t}
            label={v.taxMode === "$" ? tr("propertyTaxes") : tr("propertyTaxRate")}
            formatOnBlur={v.taxMode === "$"}
            value={v.taxMode === "$" ? v.taxes : v.taxPct}
            onChange={taxChange}
            error={errors.taxes}
            suffix={v.taxMode === "$" ? tr("currencyPerYear", { currency: currencyLabel }) : tr("percentPerYear")}
          />
          <Field
            t={t}
            label={tr("homeInsurance")}
            formatOnBlur
            value={v.insurance}
            onChange={(value) => set("insurance", value)}
            error={errors.insurance}
            suffix={tr("currencyPerYear", { currency: currencyLabel })}
          />
          <View style={s.two}>
            <View style={s.flex}>
              <Field
                t={t}
                label={tr("hoa")}
                formatOnBlur
                value={v.hoa}
                onChange={(value) => set("hoa", value)}
                error={errors.hoa}
                suffix={tr("perMonth", { currency: currencyLabel })}
              />
            </View>
            <View style={s.flex}>
              <Field
                t={t}
                label={tr("pmiEntered")}
                formatOnBlur
                value={v.pmi}
                onChange={(value) => set("pmi", value)}
                error={errors.pmi}
                suffix={tr("perMonth", { currency: currencyLabel })}
              />
            </View>
          </View>
          <Field
            t={t}
            label={tr("extraPrincipal")}
            formatOnBlur
            value={v.extra}
            onChange={(value) => set("extra", value)}
            error={errors.extra}
            suffix={tr("perMonth", { currency: currencyLabel })}
          />
          <Field
            t={t}
            label={tr("firstPayment")}
            text
            value={v.date}
            onChange={(value) => set("date", value)}
            error={errors.date}
            suffix={tr("dateFormat")}
          />
        </Card>
      )}
      {computed.error && <ResultError t={t} message={computed.error} />}{" "}
      {result && summary && (
        <>
          <Card t={t}>
            <PaymentDetails
              t={t}
              monthlyInterestCents={result.schedule[0]?.interestCents ?? 0}
              totalInterestCents={result.totalInterestCents}
              totalCostCents={mortgageTotalCostCents}
              totalLabel={tr("totalCost")}
              additionalMetrics={[
                [tr("firstPrincipalInterest"), money(result.firstFinancedPaymentCents, true)],
                [tr("scheduledPayment"), money(result.regularPaymentCents, true)],
                [tr("taxes"), money(result.monthlyTaxesCents, true)],
                [tr("insurance"), money(result.monthlyInsuranceCents, true)],
                [tr("hoa"), money(optionalCents(v.hoa), true)],
                [tr("pmi"), money(optionalCents(v.pmi), true)],
                [tr("payoff"), result.payoffDate],
              ]}
            />
          </Card>
          <Schedule t={t} rows={result.schedule} />
          {actions("mortgage", v, summary, optionLabel, draftOption)}
        </>
      )}
    </>
  );
}
function Loans({
  t,
  actions,
  loaded,
  draftOption = 0,
  optionLabel,
}: {
  t: Theme;
  actions: ActionFactory;
  loaded?: Record<string, string | number>;
  draftOption?: number;
  optionLabel?: string;
}) {
  const [v, setV] = useCalculatorDraft("loan", loanDefaults, loaded, draftOption, loanNumericFields);
  const [advanced, setAdvanced] = useState(false);
  const { language, currency, tr, money, currencyLabel } = useLocale();
  const numberValue = (value: string) => parseLocalizedNumber(value, language);
  const cents = (value: string) => majorToMinor(value, language, currency);
  const optionalCents = (value: string) => value.trim() === "" ? 0 : cents(value);
  const set = <K extends keyof LoanValues>(key: K, value: LoanValues[K]) =>
    setV((old) => ({ ...old, [key]: value }));
  const months = termToMonths(v.term, v.termUnit, language);
  const errors = {
    amount: nonNegativeMoneyError(v.amount, tr("amount"), tr, cents, false),
    rate: nonNegativeError(v.rate, tr("interestRate"), tr, numberValue, false),
    term:
      months === null
        ? tr("exactTerm")
        : "",
    extra: nonNegativeMoneyError(v.extra, tr("extraPrincipal"), tr, cents),
    date: isValidIsoDate(v.date) ? "" : tr("realDate"),
  };
  if (!errors.rate && numberValue(v.rate) > 100)
    errors.rate = tr("rateMax");
  const visibleErrors = Object.values(errors).filter(Boolean);
  const computed = useMemo(() => {
    if (visibleErrors.length || months === null)
      return {
        result: null,
        base: null,
        error: visibleErrors[0] || tr("checkFields"),
      };
    try {
      return {
        result: buildSchedule({
          principalCents: cents(v.amount),
          annualRatePercent: numberValue(v.rate),
          termMonths: months,
          extraPaymentCents: optionalCents(v.extra),
          startDate: v.date,
        }),
        base: buildSchedule({
          principalCents: cents(v.amount),
          annualRatePercent: numberValue(v.rate),
          termMonths: months,
          startDate: v.date,
        }),
        error: "",
      };
    } catch {
      return {
        result: null,
        base: null,
        error: tr("checkFields"),
      };
    }
  }, [v, months, visibleErrors.join("|"), tr, currency]);
  const switchUnit = (unit: TermUnit) => {
    if (unit === v.termUnit) return;
    setV((old) => ({
      ...old,
      termUnit: unit,
      term: convertTermValue(old.term, old.termUnit, unit, language),
    }));
  };
  const result = computed.result;
  const monthly = result?.schedule[0]?.paymentCents ?? 0;
  const summary: Summary | null = result
    ? {
        monthlyCents: monthly,
        totalInterestCents: result.totalInterestCents,
        text: `${tr("loanEstimate")}\n${tr("monthlyPayment")}: ${money(monthly, true)}\n${tr("totalInterest")}: ${money(result.totalInterestCents)}\n${tr("totalPaid")}: ${money(result.totalPaidCents)}\n${tr("payoff")}: ${result.payoffDate}`,
        pdfTitle: tr("loanPlan"),
        pdfSubtitle: tr("loanPdfSubtitle"),
        pdfMetrics: [
          [tr("monthlyPayment"), money(monthly, true)],
          [tr("scheduledPayment"), money(result.regularPaymentCents, true)],
          [tr("borrowed"), money(cents(v.amount), true)],
          [tr("totalInterest"), money(result.totalInterestCents, true)],
          [tr("totalPaid"), money(result.totalPaidCents, true)],
          [tr("payoffDate"), result.payoffDate],
        ],
        schedule: result.schedule,
      }
    : null;
  return (
    <>
      {result && (
        <ResultHero t={t} label={tr("estimatedMonthlyPayment")} value={money(monthly, true)} />
      )}
      <Card t={t} title={tr("loanCalculator")}>
        <CompactField
          t={t}
          label={tr("amount")}
          formatOnBlur
          value={v.amount}
          onChange={(value) => set("amount", value)}
          error={errors.amount}
          suffix={currencyLabel}
        />
        <CompactField
          t={t}
          label={tr("term")}
          value={v.term}
          onChange={(value) => set("term", value)}
          error={errors.term}
          suffix={v.termUnit === "months" ? tr("monthShort") : tr("yearShort")}
        />
        <Toggle
          t={t}
          options={[tr("months"), tr("years")]}
          selected={v.termUnit === "months" ? tr("months") : tr("years")}
          onSelect={(value) =>
            switchUnit(value === tr("months") ? "months" : "years")
          }
        />
        <CompactField
          t={t}
          label={tr("rate")}
          value={v.rate}
          onChange={(value) => set("rate", value)}
          error={errors.rate}
          suffix="%"
        />
      </Card>
      <AdvancedButton
        t={t}
        open={advanced}
        onPress={() => setAdvanced((value) => !value)}
      />
      {advanced && (
        <Card t={t} title={tr("advancedPayoff")}>
          <Field
            t={t}
            label={tr("extraPrincipal")}
            formatOnBlur
            value={v.extra}
            onChange={(value) => set("extra", value)}
            error={errors.extra}
            suffix={tr("perMonth", { currency: currencyLabel })}
          />
          <Field
            t={t}
            label={tr("firstPayment")}
            text
            value={v.date}
            onChange={(value) => set("date", value)}
            error={errors.date}
            suffix={tr("dateFormat")}
          />
        </Card>
      )}
      {computed.error && <ResultError t={t} message={computed.error} />}{" "}
      {result && summary && (
        <>
          <Card t={t}>
            <PaymentDetails
              t={t}
              monthlyInterestCents={result.schedule[0]?.interestCents ?? 0}
              totalInterestCents={result.totalInterestCents}
              totalCostCents={result.totalPaidCents}
              additionalMetrics={[
                [tr("scheduledPayment"), money(result.regularPaymentCents, true)],
                [tr("payoff"), result.payoffDate],
                [tr("interestSaved"), money((computed.base?.totalInterestCents || 0) - result.totalInterestCents)],
                [tr("timeSaved"), tr("monthsShortValue", { count: (computed.base?.schedule.length || 0) - result.schedule.length })],
              ]}
            />
          </Card>
          <Schedule t={t} rows={result.schedule} />
          {actions("loan", v, summary, optionLabel, draftOption)}
        </>
      )}
    </>
  );
}
function Investment({
  t,
  actions,
  loaded,
  draftOption = 0,
  optionLabel,
}: {
  t: Theme;
  actions: ActionFactory;
  loaded?: Record<string, string | number>;
  draftOption?: number;
  optionLabel?: string;
}) {
  const [v, setV] = useCalculatorDraft("investment", investmentDefaults, loaded, draftOption, investmentNumericFields);
  const { language, currency, tr, money, currencyLabel } = useLocale();
  const numberValue = (value: string) => parseLocalizedNumber(value, language);
  const cents = (value: string) => majorToMinor(value, language, currency);
  const set = <K extends keyof InvestmentValues>(
    key: K,
    value: InvestmentValues[K],
  ) => setV((old) => ({ ...old, [key]: value }));
  const years = numberValue(v.years);
  const errors = {
    initial: nonNegativeMoneyError(v.initial, tr("startingAmount"), tr, cents, false),
    monthly: nonNegativeMoneyError(v.monthly, tr("monthlyContribution"), tr, cents, false),
    rate:
      !Number.isFinite(numberValue(v.rate)) ||
      numberValue(v.rate) < -100 ||
      numberValue(v.rate) > 100
        ? tr("returnRange")
        : "",
    years:
      !Number.isInteger(years) || years < 1 || years > 100
        ? tr("yearsRange")
        : "",
  };
  const visibleErrors = Object.values(errors).filter(Boolean);
  const computed = useMemo(() => {
    if (visibleErrors.length)
      return { result: null, error: visibleErrors[0] };
    try {
      return {
        result: calculateInvestment({
          initialCents: cents(v.initial),
          monthlyContributionCents: cents(v.monthly),
          annualReturnPercent: numberValue(v.rate),
          years,
        }),
        error: "",
      };
    } catch {
      return {
        result: null,
        error: tr("checkFields"),
      };
    }
  }, [v, years, visibleErrors.join("|"), tr, currency]);
  const result = computed.result;
  const chartPoints = result ? investmentChartPoints(result.yearly) : [];
  const maxValue = investmentChartScaleMax(chartPoints);
  const summary: Summary | null = result ? {
    monthlyCents: result.futureValueCents,
    totalInterestCents: result.growthCents,
    text: `${tr("investment")}\n${tr("estimatedValueAfter", { years: v.years })}: ${money(result.futureValueCents, true)}\n${tr("totalContributed")}: ${money(result.totalContributedCents, true)}\n${tr("estimatedGrowth")}: ${money(result.growthCents, true)}`,
    pdfTitle: tr("investmentPlan"),
    pdfSubtitle: tr("investmentPdfSubtitle"),
    pdfMetrics: [
      [tr("estimatedValueAfter", { years: v.years }), money(result.futureValueCents, true)],
      [tr("totalContributed"), money(result.totalContributedCents, true)],
      [tr("estimatedGrowth"), money(result.growthCents, true)],
    ],
    schedule: [],
    yearly: result.yearly,
  } : null;
  return (
    <>
      {result && (
        <ResultHero
          t={t}
          label={tr("estimatedValueAfter", { years: v.years })}
          value={money(result.futureValueCents, true)}
        />
      )}
      <Card t={t} title={tr("investmentCalculator")}>
        <CompactField
          t={t}
          label={tr("startingAmount")}
          formatOnBlur
          value={v.initial}
          onChange={(value) => set("initial", value)}
          error={errors.initial}
          suffix={currencyLabel}
        />
        <CompactField
          t={t}
          label={tr("monthlyAddition")}
          formatOnBlur
          value={v.monthly}
          onChange={(value) => set("monthly", value)}
          error={errors.monthly}
          suffix={currencyLabel}
        />
        <CompactField
          t={t}
          label={tr("annualReturn")}
          value={v.rate}
          onChange={(value) => set("rate", value)}
          error={errors.rate}
          suffix="%"
        />
        <CompactField
          t={t}
          label={tr("time")}
          value={v.years}
          onChange={(value) => set("years", value)}
          error={errors.years}
          suffix={tr("yearShort")}
        />
      </Card>
      {computed.error && <ResultError t={t} message={computed.error} />}
      {result && summary && (
        <>
        <Card t={t}>
          <View style={s.metricGrid}>
            <Metric
              t={t}
              label={tr("totalContributed")}
              value={money(result.totalContributedCents)}
            />
            <Metric t={t} label={tr("estimatedGrowth")} value={money(result.growthCents)} />
          </View>
          <View accessibilityLabel={tr("investmentChart")} style={s.chart}>
            {chartPoints?.map((point) => (
              <View
                key={point.year}
                style={[
                  s.bar,
                  {
                    height: investmentChartBarHeight(point.valueCents, maxValue),
                    backgroundColor: t.accent,
                  },
                ]}
              />
            ))}
          </View>
          <Text style={[s.caption, { color: t.muted }]}>{tr("investmentDisclosure")}</Text>
        </Card>
        {actions("investment", v, summary, optionLabel, draftOption)}
        </>
      )}
    </>
  );
}
const purchaseStatusKeys: Partial<Record<Entitlement["state"], MessageKey>> = {
  pending: "purchasePending",
  cancelled: "purchaseCancelled",
  error: "purchaseError",
  revoked: "purchaseRevoked",
  expired: "purchaseExpired",
  wrongProductType: "wrongProduct",
  billingRetry: "billingRetry",
  unverified: "unverified",
  unavailable: "purchasesUnavailableBuild",
};
export default function App() {
  const { width } = useWindowDimensions();
  const layout = comparisonLayout(width);
  const reducedMotion = useReducedMotion();
  const scheme = useColorScheme();
  const [dark, setDark] = useState(scheme === "dark");
  const [language, setLanguage] = useState<Language>("en");
  const currentLanguageRef = useRef<Language>("en");
  currentLanguageRef.current = language;
  const languageChangeQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [preferencesHydrated, setPreferencesHydrated] = useState(false);
  const tr = useCallback<Tr>((key, values) => translate(key, language, values), [language]);
  const money = useCallback(
    (value: number, exact = false) => formatMoney(value, language, currency, exact),
    [language, currency],
  );
  const currencyLabel = useMemo(() => currencyDisplay(language, currency), [language, currency]);
  const localeContext = useMemo(
    () => ({ language, currency, tr, money, currencyLabel }),
    [language, currency, tr, money, currencyLabel],
  );
  const t = dark ? palettes.dark : palettes.light;
  const [tab, setTab] = useState<Tab>("loan");
  const [homeTab, setHomeTab] = useState<HomeTab>("loan");
  const [settings, setSettings] = useState(false);
  const [currencyPicker, setCurrencyPicker] = useState(false);
  const [scenarioSheet, setScenarioSheet] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const [compare, setCompare] = useState(false);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [scenariosHydrated, setScenariosHydrated] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [resetToken, setResetToken] = useState(0);
  const [loaded, setLoaded] = useState<Scenario | null>(null);
  const [tabletScenarioAssociations, setTabletScenarioAssociations] =
    useState<TabletScenarioAssociations>({});

  const [entitlement, setEntitlement] = useState<Entitlement>({
    isPro: false,
    state: "loading",
    displayPrice: null,
    productId: storeKit.productId,
  });
  const entitlementRef = useRef(entitlement);
  const [storeBusy, setStoreBusy] = useState(false);
  const [, setBoundaryRevision] = useState(0);
  const hasProAccess =
    !monetizationEnabled ||
    storeKit.isDevelopmentSimulation ||
    hasEffectiveAccess(entitlement);
  const [privacyState, setPrivacyState] = useState<PrivacyOptionsState>(
    privacyOptions.getState(),
  );
  const [saveRequest, setSaveRequest] = useState<{
    kind: ScenarioKind;
    values: CalculatorValues;
    summary: Summary;
    option: number;
  } | null>(null);
  const [scenarioName, setScenarioName] = useState("");
  const [nameError, setNameError] = useState("");
  useEffect(() => initializePwa(), []);
  useEffect(() => {
    let active = true;
    void Promise.all([loadHomeTab(), loadLanguage(), loadCurrency()]).then(([saved, savedLanguage, savedCurrency]) => {
      if (!active) return;
      setHomeTab(saved);
      setTab(saved);
      currentLanguageRef.current = savedLanguage;
      setLanguage(savedLanguage);
      setCurrency(savedCurrency);
      setPreferencesHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);
  const applyEntitlement = useCallback((next: Entitlement) => {
    const selected = selectNewerEntitlement(entitlementRef.current, next);
    entitlementRef.current = selected;
    setEntitlement((current) => selectNewerEntitlement(current, selected));
    return selected;
  }, []);
  const refreshEntitlement = useCallback(async () => {
    try {
      applyEntitlement(await storeKit.getEntitlement());
    } catch {
      applyEntitlement({
        isPro: false,
        state: "error",
        displayPrice: entitlementRef.current.displayPrice,
        productId: storeKit.productId,
        message: tr("refreshFailed"),
      });
    }
  }, [applyEntitlement, tr]);
  useEffect(() => {
    let active = true;
    void Promise.all([loadScenarios(), loadTabletScenarioAssociations()])
      .then(([items, associations]) => {
        if (active) {
          setScenarios(items);
          setTabletScenarioAssociations(associations);
        }
      })
      .finally(() => {
        if (active) setScenariosHydrated(true);
      });
    if (monetizationEnabled) void refreshEntitlement();
    const removeEntitlementListener = monetizationEnabled
      ? storeKit.onEntitlementChanged((next) => {
          if (active) applyEntitlement(next);
        })
      : () => undefined;
    const appStateSubscription = AppState.addEventListener(
      "change",
      (state) => {
        if (monetizationEnabled && state === "active")
          void refreshEntitlement().finally(() =>
            setBoundaryRevision((value) => value + 1),
          );
      },
    );
    const removePrivacyListener = monetizationEnabled
      ? privacyOptions.subscribe(setPrivacyState)
      : () => undefined;
    if (monetizationEnabled)
      void privacyOptions.refresh().catch(() => undefined);
    return () => {
      active = false;
      removeEntitlementListener();
      appStateSubscription.remove();
      removePrivacyListener();
    };
  }, [applyEntitlement, refreshEntitlement]);
  useEffect(() => {
    const boundary = entitlement.effectiveExpirationTimestampMs;
    if (!entitlement.isPro || !boundary) return;
    const version = `${entitlement.sourceSessionId || ""}:${entitlement.revision || 0}:${entitlement.signedDateTimestampMs || 0}:${boundary}`;
    let timeout: ReturnType<typeof setTimeout>;
    const refreshWhenDue = () => {
      const current = entitlementRef.current;
      const currentVersion = `${current.sourceSessionId || ""}:${current.revision || 0}:${current.signedDateTimestampMs || 0}:${current.effectiveExpirationTimestampMs || 0}`;
      if (currentVersion !== version) return;
      const remaining = boundary - Date.now();
      if (remaining <= 0) {
        void refreshEntitlement().finally(() =>
          setBoundaryRevision((value) => value + 1),
        );
        return;
      }
      timeout = setTimeout(
        refreshWhenDue,
        Math.min(remaining + 50, 2_147_483_647),
      );
    };
    refreshWhenDue();
    return () => clearTimeout(timeout);
  }, [
    entitlement.effectiveExpirationTimestampMs,
    entitlement.isPro,
    entitlement.revision,
    entitlement.signedDateTimestampMs,
    entitlement.sourceSessionId,
    refreshEntitlement,
  ]);
  useEffect(() => {
    if (saveRequest)
      AccessibilityInfo.announceForAccessibility(tr("nameDialogAnnouncement"));
  }, [saveRequest, tr]);
  const persist = async (
    items: Scenario[],
    associations: TabletScenarioAssociations = tabletScenarioAssociations,
  ): Promise<boolean> => {
    try {
      await saveScenarioState(items, associations);
      setScenarios(items);
      setTabletScenarioAssociations(associations);
      return true;
    } catch {
      Alert.alert(tr("scenarioSaveFailed"), tr("scenarioSaveFailedHelp"));
      return false;
    }
  };
  const persistAssociations = async (
    associations: TabletScenarioAssociations,
  ): Promise<boolean> => {
    try {
      await saveTabletScenarioAssociations(associations);
      setTabletScenarioAssociations(associations);
      return true;
    } catch {
      Alert.alert(tr("scenarioSaveFailed"), tr("scenarioSaveFailedHelp"));
      return false;
    }
  };
  const changeLanguage = async (next: Language): Promise<boolean> => {
    const transition = languageChangeQueueRef.current.then(async () => {
      const current = currentLanguageRef.current;
      if (next === current) return true;
      try {
        await migratePersistedDrafts(current, next);
        currentLanguageRef.current = next;
        setLanguage(next);
        return true;
      } catch {
        return false;
      }
    });
    languageChangeQueueRef.current = transition;
    return transition;
  };
  const requestSave = (
    kind: ScenarioKind,
    values: CalculatorValues,
    summary: Summary,
    option: number,
  ) => {
    if (!scenariosHydrated) {
      Alert.alert(
        tr("stillLoading"),
        tr("waitScenarios"),
      );
      return;
    }
    const existing = findTabletScenario(
      scenarios, loaded, tabletScenarioAssociations, kind, option,
    );
    if (!existing && !hasProAccess && scenarios.length >= 3) {
      setPaywall(true);
      return;
    }
    setSaveRequest({ kind, values, summary, option });
    setScenarioName(
      existing?.name || tr(kind === "mortgage" ? "defaultMortgagePlan" : kind === "investment" ? "defaultInvestmentPlan" : "defaultLoanPlan"),
    );
    setNameError("");
  };
  const confirmSave = async () => {
    if (!saveRequest || !scenariosHydrated) return;
    const name = scenarioName.trim();
    if (!name) {
      setNameError(tr("enterScenarioName"));
      return;
    }
    const existing = findTabletScenario(
      scenarios, loaded, tabletScenarioAssociations, saveRequest.kind, saveRequest.option,
    );
    if (!existing && !hasProAccess && scenarios.length >= 3) {
      setSaveRequest(null);
      setPaywall(true);
      return;
    }
    const item: Scenario = {
      id: existing?.id || `${Date.now()}`,
      kind: saveRequest.kind,
      values: saveRequest.values as unknown as Record<string, string | number>,
      monthlyCents: saveRequest.summary.monthlyCents,
      totalInterestCents: saveRequest.summary.totalInterestCents,
      currency,
      minorUnitDigits: minorUnitDigits(currency),
      language,
      yearly: saveRequest.summary.yearly,
      name,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    const nextItems = existing
      ? scenarios.map((value) => (value.id === existing.id ? item : value))
      : [item, ...scenarios];
    const nextAssociations = saveRequest.option === 0
      ? clearTabletScenarioAssociations(tabletScenarioAssociations, item.id)
      : associateTabletScenario(
          tabletScenarioAssociations,
          saveRequest.kind,
          saveRequest.option,
          item.id,
        );
    if (!await persist(nextItems, nextAssociations)) return;
    if (saveRequest.option === 0) setLoaded(item);
    setSaveRequest(null);
  };
  const openScenario = async (item: Scenario) => {
    if (!await changeLanguage(item.language)) return;
    const nextAssociations = clearTabletScenarioAssociations(
      tabletScenarioAssociations,
      item.id,
    );
    if (!await persistAssociations(nextAssociations)) return;
    setCurrency(item.currency);
    void saveCurrency(item.currency);
    setLoaded(item);
    setTab(item.kind);
    setScenarioSheet(false);
    setCompare(false);
    setResetToken((value) => value + 1);
  };
  const duplicate = async (item: Scenario) => {
    if (!scenariosHydrated || (!hasProAccess && scenarios.length >= 3)) {
      setScenarioSheet(false);
      setPaywall(true);
      return;
    }
    const copy: Scenario = {
      ...item,
      id: `${Date.now()}`,
      name: tr("copy", { name: item.name }),
      values: { ...item.values },
      createdAt: new Date().toISOString(),
    };
    if (!await persist([copy, ...scenarios])) return;
    await openScenario(copy);
  };
  const deleteScenario = async (item: Scenario) => {
    const nextAssociations = clearTabletScenarioAssociations(
      tabletScenarioAssociations,
      item.id,
    );
    if (!await persist(
      scenarios.filter((value) => value.id !== item.id),
      nextAssociations,
    )) return;
    setSelected((ids) => ids.filter((id) => id !== item.id));
    if (loaded?.id === item.id) {
      setLoaded(null);
      setResetToken((value) => value + 1);
    }
  };
  const exportPdf = async (
    summary: Summary,
    option: number,
    kind: ScenarioKind,
  ) => {
    if (!hasProAccess) {
      setPaywall(true);
      return;
    }
    const scenarioName = findTabletScenario(scenarios, loaded, tabletScenarioAssociations, kind, option)?.name;
    const title = scenarioName ?? summary.pdfTitle;
    try {
      const html = summary.yearly
        ? buildInvestmentPdfHtml({
            title,
            subtitle: summary.pdfSubtitle,
            metrics: summary.pdfMetrics,
            yearly: summary.yearly,
            language,
            currency,
          })
        : buildPdfHtml({
            title,
            subtitle: summary.pdfSubtitle,
            metrics: summary.pdfMetrics,
            schedule: summary.schedule,
            language,
            currency,
          });
      const result = await exportPdfHtml(
        html,
        title,
      );
      if (!result.shared) {
        Alert.alert(
          tr("sharingUnavailable"),
          tr("pdfCreatedNoShare", { location: result.uri ? tr("atLocation", { uri: result.uri }) : "" }),
        );
      }
    } catch {
      Alert.alert(
        tr("exportFailed"),
        tr("exportFailedHelp"),
      );
    }
  };
  const shareText = async (summary: Summary) => {
    try {
      await Share.share({ message: summary.text });
    } catch {
      Alert.alert(
        tr("shareFailed"),
        tr("shareFailedHelp"),
      );
    }
  };
  const actions: ActionFactory = (kind, values, summary, optionLabel, option = 0) => (
    <Actions
      t={t}
      saveEnabled={scenariosHydrated}
      optionLabel={optionLabel}
      save={() => requestSave(kind, values, summary, option)}
      share={() => void shareText(summary)}
      pdf={() => void exportPdf(summary, option, kind)}
      scenarios={() => setScenarioSheet(true)}
    />
  );
  const purchase = async () => {
    setStoreBusy(true);
    try {
      const next = await storeKit.purchase();
      const applied = applyEntitlement(next);
      if (storeKit.isDevelopmentSimulation || hasEffectiveAccess(applied))
        setPaywall(false);
    } catch {
      applyEntitlement({
        isPro: false,
        state: "error",
        displayPrice: entitlementRef.current.displayPrice,
        productId: storeKit.productId,
      });
    } finally {
      setStoreBusy(false);
    }
  };
  const restore = async () => {
    setStoreBusy(true);
    try {
      const next = await storeKit.restore();
      const applied = applyEntitlement(next);
      if (!(storeKit.isDevelopmentSimulation || hasEffectiveAccess(applied))) {
        Alert.alert(
          tr("noActiveSubscription"),
          tr("noActiveSubscriptionHelp"),
        );
      }
    } catch {
      applyEntitlement({
        isPro: false,
        state: "error",
        displayPrice: entitlementRef.current.displayPrice,
        productId: storeKit.productId,
      });
      Alert.alert(
        tr("restoreFailed"),
        tr("restoreFailedHelp"),
      );
    } finally {
      setStoreBusy(false);
    }
  };
  const showPrivacyChoices = async () => {
    try {
      await privacyOptions.show();
    } catch {
      Alert.alert(
        tr("privacyUnavailable"),
        tr("privacyUnavailableHelp"),
      );
    }
  };
  const openLink = async (url: string, label: string) => {
    try {
      if (!(await Linking.canOpenURL(url))) throw new Error("Unsupported URL");
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        tr("couldNotOpen", { label }),
        tr("openLinkHelp"),
      );
    }
  };
  const privacyUrl =
    process.env.EXPO_PUBLIC_PRIVACY_URL ||
    (Platform.OS === "web"
      ? "/privacy"
      : "https://example.com/loanwisp/privacy");
  const supportUrl =
    process.env.EXPO_PUBLIC_SUPPORT_URL ||
    (Platform.OS === "web"
      ? "/support"
      : "https://example.com/loanwisp/support");
  const termsUrl =
    process.env.EXPO_PUBLIC_TERMS_URL ||
    (Platform.OS === "web"
      ? "/terms"
      : "https://example.com/loanwisp/terms");
  const manageSubscriptionUrl = "https://apps.apple.com/account/subscriptions";
  const purchaseReady =
    storeKit.available &&
    (storeKit.isDevelopmentSimulation || Boolean(entitlement.displayPrice));
  const annualPrice = entitlement.displayPrice
    ? `${entitlement.displayPrice} ${tr("perYear")}`
    : storeKit.isDevelopmentSimulation
      ? tr("devPro")
      : storeKit.available
        ? tr("priceUnavailable")
        : tr("unavailable");
  const renderCalculator = (option: number, optionLabel?: string) =>
    tab === "loan" ? (
      <Loans
        key={`loan-${option}-${resetToken}`}
        t={t}
        actions={actions}
        draftOption={option}
        optionLabel={optionLabel}
        loaded={option === 0 && loaded?.kind === "loan" ? loaded.values : undefined}
      />
    ) : tab === "mortgage" ? (
      <Mortgage
        key={`mortgage-${option}-${resetToken}`}
        t={t}
        actions={actions}
        draftOption={option}
        optionLabel={optionLabel}
        loaded={option === 0 && loaded?.kind === "mortgage" ? loaded.values : undefined}
      />
    ) : (
      <Investment
        key={`investment-${option}-${resetToken}`}
        t={t}
        actions={actions}
        draftOption={option}
        optionLabel={optionLabel}
        loaded={option === 0 && loaded?.kind === "investment" ? loaded.values : undefined}
      />
    );
  return (
    <LocaleContext.Provider value={localeContext}>
    <SafeAreaProvider>
      <SafeAreaView style={[s.safe, { backgroundColor: t.bg }]}>
        <StatusBar style={dark ? "light" : "dark"} />
        <KeyboardAvoidingView
          style={s.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={[s.top, { borderColor: t.border }]}>
            <Text style={[s.brand, { color: t.text }]}>LoanWisp</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("openSettings")}
              onPress={() => setSettings(true)}
              style={[s.icon, { backgroundColor: t.card }]}
            >
              <Text style={{ color: t.text, fontSize: 20 }}>•••</Text>
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={layout.tablet ? s.tabletContent : s.content}
          >
            {preferencesHydrated && (layout.tablet ? (
              <>
                <Text accessibilityRole="summary" style={[s.comparisonHint, { color: t.muted }]}>
                  {tr("comparisonHint")}
                </Text>
                <ScrollView
                  horizontal
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator
                  contentContainerStyle={s.comparisonRow}
                >
                  {Array.from({ length: layout.optionCount }, (_, option) => {
                    const optionLabel = tr("optionNumber", { number: option + 1 });
                    return (
                      <View
                        key={`${tab}-option-${option}`}
                        accessibilityLabel={optionLabel}
                        style={[s.comparisonPanel, { width: layout.panelWidth }]}
                      >
                        <Text style={[s.optionTitle, { color: t.accent }]}>{optionLabel}</Text>
                        {renderCalculator(option, optionLabel)}
                      </View>
                    );
                  })}
                </ScrollView>
              </>
            ) : renderCalculator(0))}
            <AdBanner
              eligible={
                monetizationEnabled &&
                entitlement.state !== "loading" &&
                !storeBusy &&
                !hasProAccess
              }
            />
          </ScrollView>
          <View
            accessibilityRole="tablist"
            style={[s.tabs, { backgroundColor: t.card, borderColor: t.border }]}
          >
            {primaryTabs.map((value) => {
              const label = tr(value === "loan" ? "loans" : value);
              const icon = value === "loan" ? "▣" : value === "mortgage" ? "⌂" : "↗";
              return (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: tab === value }}
                onPress={() => {
                  setTab(value);
                  if (loaded?.kind !== value) setLoaded(null);
                }}
                style={s.tab}
              >
                <Text style={{ fontSize: 18, color: tab === value ? t.accent : t.muted }}>
                  {icon}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{
                    color: tab === value ? t.accent : t.muted,
                    fontWeight: "800",
                  }}
                >
                  {label}
                </Text>
                {tab === value && (
                  <View style={[s.tabDot, { backgroundColor: t.accent }]} />
                )}
              </Pressable>
              );
            })}
          </View>
        </KeyboardAvoidingView>
        {Platform.OS === "ios" && (
          <InputAccessoryView nativeID={NUMERIC_ACCESSORY_ID}>
            <View style={[s.keyboardAccessory, { backgroundColor: t.card, borderColor: t.border }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("done")}
                onPress={() => Keyboard.dismiss()}
                style={s.keyboardDone}
              >
                <Text style={{ color: t.accent, fontSize: 16, fontWeight: "800" }}>{tr("done")}</Text>
              </Pressable>
            </View>
          </InputAccessoryView>
        )}
        <Modal
          transparent
          visible={Boolean(saveRequest)}
          animationType={reducedMotion ? "none" : "fade"}
          onRequestClose={() => setSaveRequest(null)}
        >
          <View style={s.shade}>
            <View
              accessibilityViewIsModal
              accessibilityRole="alert"
              accessibilityLabel={tr("nameScenario")}
              style={[s.nameDialog, { backgroundColor: t.card }]}
            >
              <Text style={[s.cardTitle, { color: t.text }]}>
                {tr("nameScenario")}
              </Text>
              <Field
                t={t}
                text
                label={tr("scenarioName")}
                value={scenarioName}
                onChange={(value) => {
                  setScenarioName(value);
                  setNameError("");
                }}
                error={nameError}
              />
              <View style={s.dialogActions}>
                <TextButton
                  t={t}
                  label={tr("cancel")}
                  onPress={() => setSaveRequest(null)}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr("saveScenario")}
                  onPress={() => void confirmSave()}
                  style={[s.dialogSave, { backgroundColor: t.accent }]}
                >
                  <Text style={[s.buyText, { color: t.onAccent }]}>{tr("saveScenario")}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
        <Modal
          transparent
          visible={settings}
          animationType={reducedMotion ? "none" : "slide"}
          onRequestClose={() => setSettings(false)}
        >
          <Sheet t={t} title={tr("settings")} close={() => setSettings(false)}>
            <View style={s.between}>
              <Text style={[s.strong, { color: t.text }]}>{tr("darkAppearance")}</Text>
              <Switch
                accessibilityLabel={tr("darkAppearance")}
                value={dark}
                onValueChange={setDark}
              />
            </View>
            <View style={s.settingGroup}>
              <Text style={[s.strong, { color: t.text }]}>{tr("language")}</Text>
              <Toggle
                t={t}
                options={[tr("english"), tr("spanish")]}
                selected={language === "en" ? tr("english") : tr("spanish")}
                onSelect={(value) => {
                  const next: Language = value === tr("spanish") ? "es" : "en";
                  void changeLanguage(next);
                }}
              />
            </View>
            <View style={s.settingGroup}>
              <Text style={[s.strong, { color: t.text }]}>{tr("currency")}</Text>
              <Text style={[s.caption, { color: t.muted }]}>{tr("currencyHelp")}</Text>
              <Setting
                t={t}
                label={`${currencyLabel} · ${currencyName(language, currency)}`}
                onPress={() => setCurrencyPicker(true)}
              />
            </View>
            <View style={s.settingGroup}>
              <Text style={[s.strong, { color: t.text }]}>{tr("homeTab")}</Text>
              <Text style={[s.caption, { color: t.muted }]}>{tr("homeTabHelp")}</Text>
              <Toggle
                t={t}
                options={[tr("loans"), tr("mortgage"), tr("investment")]}
                selected={
                  homeTab === "loan"
                    ? tr("loans")
                    : homeTab === "mortgage"
                      ? tr("mortgage")
                      : tr("investment")
                }
                onSelect={(value) => {
                  const next: HomeTab =
                    value === tr("loans")
                      ? "loan"
                      : value === tr("mortgage")
                        ? "mortgage"
                        : "investment";
                  setHomeTab(next);
                  void saveHomeTab(next);
                }}
              />
            </View>
            {monetizationEnabled && (
              <>
                <Setting
                  t={t}
                  label={
                    hasProAccess
                      ? tr("proActive")
                      : tr("upgradePro", { price: entitlement.displayPrice ? `${entitlement.displayPrice} ${tr("perYear")}` : storeKit.available ? tr("loading") : tr("unavailable") })
                  }
                  onPress={() => setPaywall(true)}
                />
                <Setting
                  t={t}
                  label={tr("restorePurchases")}
                  onPress={() => void restore()}
                />
                <Setting
                  t={t}
                  label={tr("manageSubscription")}
                  onPress={() =>
                    void openLink(manageSubscriptionUrl, tr("subscriptionSettings"))
                  }
                />
              </>
            )}
            <Setting
              t={t}
              label={tr("savedScenarios")}
              onPress={() => {
                setSettings(false);
                setScenarioSheet(true);
              }}
            />
            {monetizationEnabled && privacyState.required && (
              <Setting
                t={t}
                label={tr("privacyChoices")}
                onPress={() => void showPrivacyChoices()}
              />
            )}
            <Setting
              t={t}
              label={tr("privacyPolicy")}
              onPress={() => void openLink(privacyUrl, tr("privacyPolicy"))}
            />
            <Setting
              t={t}
              label={tr("termsUse")}
              onPress={() => void openLink(termsUrl, tr("termsUse"))}
            />
            <Setting
              t={t}
              label={tr("support")}
              onPress={() => void openLink(supportUrl, tr("support"))}
            />
            <Setting
              t={t}
              danger
              label={tr("resetLocalData")}
              onPress={() =>
                Alert.alert(
                  tr("resetTitle"),
                  tr("resetMessage"),
                  [
                    { text: tr("cancel") },
                    {
                      text: tr("reset"),
                      style: "destructive",
                      onPress: async () => {
                        await Promise.all([resetLocalData(), resetPreferences()]);
                        setScenarios([]);
                        setSelected([]);
                        setLoaded(null);
                        setTabletScenarioAssociations({});
                        setHomeTab("loan");
                        setTab("loan");
                        currentLanguageRef.current = "en";
                        setLanguage("en");
                        setCurrency("USD");
                        setResetToken((x) => x + 1);
                        setSettings(false);
                      },
                    },
                  ],
                )
              }
            />
            <Text style={[s.caption, { color: t.muted }]}>
              {tr("localOnly")}
            </Text>
          </Sheet>
        </Modal>
        <Modal
          transparent
          visible={currencyPicker}
          animationType={reducedMotion ? "none" : "slide"}
          onRequestClose={() => setCurrencyPicker(false)}
        >
          <CurrencyPicker
            t={t}
            selected={currency}
            onSelect={(next) => {
              setCurrency(next);
              void saveCurrency(next);
              setCurrencyPicker(false);
            }}
            close={() => setCurrencyPicker(false)}
          />
        </Modal>
        <Modal
          transparent
          visible={monetizationEnabled && paywall}
          animationType={reducedMotion ? "none" : "slide"}
          onRequestClose={() => setPaywall(false)}
        >
          <Sheet t={t} title="LoanWisp Pro" close={() => setPaywall(false)}>
            <Text style={[s.price, { color: t.accent }]}>{annualPrice}</Text>
            {purchaseStatusKeys[entitlement.state] && (
              <Text accessibilityRole="alert" style={{ color: t.danger }}>
                {tr(purchaseStatusKeys[entitlement.state]!)}
              </Text>
            )}
            {storeKit.available &&
              !storeKit.isDevelopmentSimulation &&
              !entitlement.displayPrice && (
                <TextButton
                  t={t}
                  label={tr("retryStore")}
                  onPress={() => void refreshEntitlement()}
                />
              )}
            {[
              tr("unlimitedScenarios"),
              tr("compareThree"),
              tr("pdfReports"),
              tr("removesAds"),
            ].map((value) => (
              <Text key={value} style={[s.bullet, { color: t.text }]}>
                ✓ {value}
              </Text>
            ))}
            <Text style={[s.disclosure, { color: t.muted }]}>
              {tr("renewalDisclosure")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("subscribeA11y")}
              accessibilityState={{
                disabled: storeBusy || !purchaseReady,
              }}
              disabled={storeBusy || !purchaseReady}
              onPress={() => void purchase()}
              style={[
                s.buy,
                { backgroundColor: t.accent },
                !purchaseReady && s.disabled,
              ]}
            >
              <Text style={[s.buyText, { color: t.onAccent }]}>
                {storeBusy
                  ? tr("checking")
                  : storeKit.isDevelopmentSimulation
                    ? tr("enableDevPro")
                    : purchaseReady
                      ? tr("subscribePrice", { price: entitlement.displayPrice || "" })
                      : tr("purchaseUnavailable")}
              </Text>
            </Pressable>
            <TextButton
              t={t}
              label={tr("restorePurchases")}
              onPress={() => void restore()}
            />
            <TextButton
              t={t}
              label={tr("manageSubscription")}
              onPress={() =>
                void openLink(manageSubscriptionUrl, tr("subscriptionSettings"))
              }
            />
            <TextButton
              t={t}
              label={tr("termsUse")}
              onPress={() => void openLink(termsUrl, tr("termsUse"))}
            />
          </Sheet>
        </Modal>
        <Modal
          transparent
          visible={scenarioSheet}
          animationType={reducedMotion ? "none" : "slide"}
          onRequestClose={() => setScenarioSheet(false)}
        >
          <Sheet
            t={t}
            title={tr("scenariosTitle", { count: scenarios.length, limit: hasProAccess ? "" : "/3" })}
            close={() => setScenarioSheet(false)}
          >
            {!scenarios.length && (
              <Text style={{ color: t.muted }}>{tr("noSavedScenarios")}</Text>
            )}
            {scenarios.map((item) => (
              <View key={item.id} style={[s.saved, { borderColor: t.border }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr("openNamed", { name: item.name })}
                  style={[s.flex, s.savedOpen]}
                  onPress={() => void openScenario(item)}
                >
                  <Text style={[s.strong, { color: t.text }]}>{item.name}</Text>
                  <Text style={{ color: t.muted }}>
                    {item.kind === "investment"
                      ? `${tr("estimatedValueAfter", { years: String(item.values.years ?? "") })}: ${formatMoney(item.monthlyCents, language, item.currency, true)} · ${tr("estimatedGrowth")}: ${formatMoney(item.totalInterestCents, language, item.currency)}`
                      : tr("scenarioSummary", { monthly: formatMoney(item.monthlyCents, language, item.currency, true), interest: formatMoney(item.totalInterestCents, language, item.currency) })}
                  </Text>
                  <Text style={[s.tiny, { color: t.accent }]}>
                    {tr("openEdit")}
                  </Text>
                </Pressable>
                <View style={s.savedActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr(selected.includes(item.id) ? "deselectNamed" : "selectNamed", { name: item.name })}
                    style={s.savedAction}
                    onPress={() =>
                      setSelected((x) =>
                        x.includes(item.id)
                          ? x.filter((id) => id !== item.id)
                          : x.length < 3
                            ? [...x, item.id]
                            : x,
                      )
                    }
                  >
                    <Text style={{ color: t.accent, fontWeight: "800" }}>
                      {selected.includes(item.id) ? tr("selected") : tr("select")}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr("duplicateNamed", { name: item.name })}
                    style={s.savedAction}
                    onPress={() => void duplicate(item)}
                  >
                    <Text style={{ color: t.accent, fontWeight: "800" }}>
                      {tr("duplicate")}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr("deleteNamed", { name: item.name })}
                    style={s.savedAction}
                    onPress={() => void deleteScenario(item)}
                  >
                    <Text style={{ color: t.danger, fontWeight: "800" }}>
                      {tr("delete")}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("compareSelectedA11y", { count: selected.length })}
              onPress={() =>
                selected.length < 2
                  ? Alert.alert(tr("selectPlans"))
                  : hasProAccess
                    ? setCompare(true)
                    : setPaywall(true)
              }
              style={[s.buy, { backgroundColor: t.accent }]}
            >
              <Text style={[s.buyText, { color: t.onAccent }]}>
                {tr("compareSelected", { count: selected.length })}
              </Text>
            </Pressable>
          </Sheet>
        </Modal>
        <Modal
          transparent
          visible={compare}
          animationType={reducedMotion ? "none" : "fade"}
          onRequestClose={() => setCompare(false)}
        >
          <Sheet t={t} title={tr("planComparison")} close={() => setCompare(false)}>
            {scenarios
              .filter((x) => selected.includes(x.id))
              .map((item) => (
                <Card key={item.id} t={t}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={tr("openNamed", { name: item.name })}
                    style={s.savedOpen}
                    onPress={() => void openScenario(item)}
                  >
                    <Text style={[s.strong, { color: t.text }]}>
                      {item.name}
                    </Text>
                    <Metric
                      t={t}
                      label={item.kind === "investment" ? tr("investment") : tr("monthly")}
                      value={formatMoney(item.monthlyCents, language, item.currency, true)}
                    />
                    <Metric
                      t={t}
                      label={item.kind === "investment" ? tr("estimatedGrowth") : tr("totalInterest")}
                      value={formatMoney(item.totalInterestCents, language, item.currency)}
                    />
                    <Text style={{ color: t.accent }}>{tr("openEdit")}</Text>
                  </Pressable>
                </Card>
              ))}
          </Sheet>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
    </LocaleContext.Provider>
  );
}
function CurrencyPicker({
  t,
  selected,
  onSelect,
  close,
}: {
  t: Theme;
  selected: CurrencyCode;
  onSelect: (currency: CurrencyCode) => void;
  close: () => void;
}) {
  const { language, tr } = useLocale();
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLocaleLowerCase(language);
  const currencies = CURRENCY_CODES.filter((code) =>
    !normalized || `${code} ${currencyName(language, code)}`.toLocaleLowerCase(language).includes(normalized),
  );
  return (
    <Sheet t={t} title={tr("selectCurrency")} close={close}>
      <TextInput
        accessibilityLabel={tr("searchCurrencies")}
        placeholder={tr("searchCurrencies")}
        placeholderTextColor={t.muted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="characters"
        style={[s.currencySearch, { color: t.text, backgroundColor: t.soft, borderColor: t.border }]}
      />
      {!currencies.length && <Text style={{ color: t.muted }}>{tr("noCurrencies")}</Text>}
      {currencies.map((code) => (
        <Pressable
          key={code}
          accessibilityRole="button"
          accessibilityLabel={tr(code === selected ? "selectedCurrency" : "currencyOption", { currency: `${code} ${currencyName(language, code)}` })}
          accessibilityState={code === selected ? { selected: true } : undefined}
          onPress={() => onSelect(code)}
          style={[s.currencyRow, { borderColor: t.border }]}
        >
          <Text style={[s.strong, { color: code === selected ? t.accent : t.text }]}>{code}</Text>
          <Text numberOfLines={1} style={[s.currencyName, { color: t.muted }]}>{currencyName(language, code)}</Text>
          {code === selected && <Text style={{ color: t.accent }}>✓</Text>}
        </Pressable>
      ))}
    </Sheet>
  );
}
function Sheet({
  t,
  title,
  close,
  children,
}: {
  t: Theme;
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const { tr } = useLocale();
  return (
    <View style={s.shade}>
      <View
        accessibilityViewIsModal
        accessibilityLabel={title}
        style={[s.sheet, { backgroundColor: t.bg }]}
      >
        <View style={s.between}>
          <Text style={[s.title, { color: t.text }]}>{title}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("closeSheet", { title })}
            onPress={close}
            style={s.icon}
          >
            <Text style={{ color: t.text, fontSize: 24 }}>×</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={s.sheetContent}>
          {children}
        </ScrollView>
      </View>
    </View>
  );
}
function Setting({
  t,
  label,
  onPress,
  danger = false,
}: {
  t: Theme;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[s.setting, { borderColor: t.border }]}
    >
      <Text style={[s.strong, { color: danger ? t.danger : t.text }]}>
        {label}
      </Text>
      <Text style={{ color: t.muted }}>›</Text>
    </Pressable>
  );
}
const s = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  top: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  icon: {
    width: 44,
    height: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    width: "100%",
    maxWidth: 660,
    alignSelf: "center",
    padding: 12,
    gap: 8,
  },
  tabletContent: { width: "100%", paddingBottom: 14 },
  comparisonHint: { fontSize: 12, fontWeight: "700", paddingHorizontal: 14, paddingTop: 10 },
  comparisonRow: { padding: 12, gap: 10, alignItems: "flex-start" },
  comparisonPanel: { gap: 8, minWidth: 0 },
  optionTitle: { fontSize: 17, fontWeight: "900", paddingHorizontal: 4 },
  card: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 0,
  },
  cardTitle: { fontSize: 17, fontWeight: "700", marginBottom: 10, letterSpacing: -0.2 },
  cardTitleInline: { fontSize: 16, fontWeight: "700", letterSpacing: -0.2 },
  sectionLabel: { fontSize: 12, fontWeight: "700", marginTop: 2, marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.6 },
  eyebrow: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 7,
  },
  title: { fontSize: 30, lineHeight: 36, fontWeight: "900" },
  intro: { fontSize: 16, lineHeight: 23, marginTop: 4 },
  field: { marginBottom: 10 },
  label: { fontSize: 13, fontWeight: "700", marginBottom: 6 },
  inputBox: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    flexDirection: "row",
    alignItems: "center",
  },
  input: { flex: 1, fontSize: 17, fontWeight: "600", paddingVertical: 10 },
  webInput: Platform.select({ web: { outlineStyle: "none" } as never, default: {} }),
  suffix: { marginLeft: 6, fontSize: 11 },
  error: { fontSize: 12, marginTop: 4 },
  compactField: {
    minHeight: 62,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  compactLabelWrap: { flex: 1, minWidth: 0 },
  compactLabel: { fontSize: 15, fontWeight: "700" },
  compactError: { fontSize: 10, marginTop: 2 },
  compactInputBox: {
    width: "48%",
    minWidth: 132,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  compactInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 21,
    fontWeight: "700",
    textAlign: "right",
    paddingVertical: 8,
  },
  compactSuffix: { marginLeft: 5, fontSize: 12, fontWeight: "700" },
  errorSummary: { fontSize: 14, fontWeight: "700" },
  two: { flexDirection: "row", gap: 10 },
  toggle: {
    flexDirection: "row",
    minHeight: 46,
    borderRadius: 13,
    padding: 3,
    marginBottom: 13,
  },
  toggleItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  advancedButton: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  metric: { flex: 1, minWidth: 130, paddingVertical: 5 },
  metricLabel: { fontSize: 12, fontWeight: "700" },
  metricValue: { fontSize: 18, fontWeight: "800" },
  hero: { fontSize: 36, fontWeight: "800", letterSpacing: -1 },
  resultHero: { paddingHorizontal: 16, paddingVertical: 14, borderRadius: 16, alignItems: "center" },
  resultHeroLabel: { fontSize: 12, fontWeight: "600", marginBottom: 3 },
  resultHeroValue: { fontSize: 38, lineHeight: 44, fontWeight: "800", letterSpacing: -1.4, maxWidth: "100%" },
  paymentDetails: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 12,
  },
  paymentDetailsButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  disclosureButton: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  paymentDetailsLabel: { fontSize: 12, fontWeight: "800" },
  paymentDetailsChevron: { fontSize: 17, fontWeight: "800" },
  metricGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 12,
  },
  chart: {
    height: 112,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 5,
    marginTop: 18,
  },
  bar: { flex: 1, minWidth: 3, borderRadius: 3 },
  scheduleHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  scheduleRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
  },
  scheduleLead: { flex: 1.15, minWidth: 60 },
  scheduleCell: { flex: 1, minWidth: 0, textAlign: "right", fontSize: 10 },
  tiny: { fontSize: 10 },
  strong: { fontSize: 15, fontWeight: "800" },
  textButton: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: {
    minHeight: 48,
    minWidth: "47%",
    flex: 1,
    borderWidth: 1,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  tabs: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth },
  tab: {
    flex: 1,
    minHeight: 61,
    alignItems: "center",
    justifyContent: "center",
  },
  tabDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    position: "absolute",
    bottom: 2,
  },
  keyboardAccessory: { minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, alignItems: "flex-end", justifyContent: "center" },
  keyboardDone: { minHeight: 44, paddingHorizontal: 18, justifyContent: "center" },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  shade: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,.48)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "90%",
    minHeight: "45%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 18,
  },
  sheetContent: { gap: 13, paddingVertical: 18, paddingBottom: 40 },
  setting: {
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  settingGroup: { gap: 8, paddingTop: 6 },
  currencySearch: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  currencyRow: {
    minHeight: 50,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  currencyName: { flex: 1, minWidth: 0, fontSize: 14 },
  buy: {
    minHeight: 53,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  buyText: { fontSize: 16, fontWeight: "900" },
  price: { fontSize: 34, fontWeight: "900" },
  bullet: { fontSize: 15, lineHeight: 26 },
  caption: { fontSize: 12 },
  disclosure: { fontSize: 12, lineHeight: 18 },
  saved: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 13,
    flexDirection: "row",
    gap: 10,
  },
  savedActions: { alignItems: "flex-end", justifyContent: "center", gap: 9 },
  savedOpen: { minHeight: 44, justifyContent: "center" },
  savedAction: {
    minHeight: 44,
    minWidth: 72,
    justifyContent: "center",
    alignItems: "flex-end",
  },
  disabled: { opacity: 0.45 },
  nameDialog: {
    width: "88%",
    maxWidth: 440,
    alignSelf: "center",
    marginBottom: "35%",
    borderRadius: 22,
    padding: 20,
  },
  dialogActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
  },
  dialogSave: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 13,
    justifyContent: "center",
  },
});
