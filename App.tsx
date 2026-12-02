import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Alert,
  AppState,
  KeyboardAvoidingView,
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
  investmentChartScaleMax,
} from "./src/engine/investment";
import { Entitlement, storeKit } from "./src/services/storeKit";
import {
  hasEffectiveAccess,
  selectNewerEntitlement,
} from "./src/services/entitlementOrdering";
import {
  loadDraft,
  loadScenarios,
  resetLocalData,
  saveDraft,
  saveScenarios,
  DraftKind,
  Scenario,
  ScenarioKind,
} from "./src/services/scenarios";
import {
  HomeTab,
  loadHomeTab,
  resetPreferences,
  saveHomeTab,
} from "./src/services/preferences";
import { buildPdfHtml } from "./src/services/pdf";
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
type Summary = {
  monthlyCents: number;
  totalInterestCents: number;
  text: string;
  pdfTitle: string;
  pdfSubtitle: string;
  pdfMetrics: Array<[string, string]>;
  schedule: ScheduleRow[];
};
type ActionFactory = (
  kind: ScenarioKind,
  values: CalculatorValues,
  summary: Summary,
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
    bg: "#F5F0E7",
    card: "#FFFDF8",
    soft: "#EEE6DA",
    text: "#22201D",
    muted: "#746D63",
    accent: "#9A5038",
    accentSoft: "#EED8CD",
    border: "#DCD1C4",
    danger: "#A23E38",
  },
  dark: {
    bg: "#171613",
    card: "#24211D",
    soft: "#302C26",
    text: "#FAF4E9",
    muted: "#BAB0A3",
    accent: "#E29A7B",
    accentSoft: "#4B3128",
    border: "#494139",
    danger: "#FF9992",
  },
};
type Theme = typeof palettes.light;
const numberValue = (value: string) =>
  value.trim() === "" ? NaN : Number(value.replace(/[$,%\s,]/g, ""));
const cents = (value: string) => Math.round(numberValue(value) * 100);
const optionalCents = (value: string) =>
  value.trim() === "" ? 0 : cents(value);
const money = (value: number, exact = false) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: exact ? 2 : 0,
    maximumFractionDigits: exact ? 2 : 0,
  }).format((Number.isFinite(value) ? value : 0) / 100);
const precise = (value: number) =>
  Number.isInteger(value) ? String(value) : String(Number(value.toFixed(10)));
const nonNegativeError = (value: string, label: string, allowEmpty = true) => {
  if (value.trim() === "")
    return allowEmpty ? "" : `Enter ${label.toLowerCase()}.`;
  const parsed = numberValue(value);
  if (!Number.isFinite(parsed)) return `Enter a valid ${label.toLowerCase()}.`;
  return parsed < 0 ? `${label} cannot be negative.` : "";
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
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const initial = loaded ? ({ ...defaults, ...loaded } as T) : defaults;
  const [value, setValue] = useState<T>(initial);
  const [hydrated, setHydrated] = useState(Boolean(loaded));
  useEffect(() => {
    if (loaded) return;
    loadDraft(kind, defaults).then((saved) => {
      setValue(saved);
      setHydrated(true);
    });
  }, [kind]);
  useEffect(() => {
    if (hydrated) void saveDraft(kind, value);
  }, [kind, value, hydrated]);
  return [value, setValue];
}
function Field({
  t,
  label,
  value,
  onChange,
  suffix,
  error,
  text = false,
}: {
  t: Theme;
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix?: string;
  error?: string;
  text?: boolean;
}) {
  return (
    <View style={s.field}>
      <Text style={[s.label, { color: t.muted }]}>{label}</Text>
      <View
        style={[
          s.inputBox,
          { backgroundColor: t.soft, borderColor: error ? t.danger : t.border },
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          keyboardType={text ? "default" : "decimal-pad"}
          style={[s.input, { color: t.text }]}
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
}: {
  t: Theme;
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix: string;
  error?: string;
}) {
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
          { backgroundColor: t.soft, borderColor: error ? t.danger : t.border },
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          selectTextOnFocus
          style={[s.compactInput, { color: t.text }]}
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
function PaymentDetails({
  t,
  monthlyInterestCents,
  totalInterestCents,
  totalCostCents,
}: {
  t: Theme;
  monthlyInterestCents: number;
  totalInterestCents: number;
  totalCostCents: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[s.paymentDetails, { borderColor: t.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? "Hide payment details" : "Show payment details"}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={s.paymentDetailsButton}
      >
        <Text style={[s.paymentDetailsLabel, { color: t.muted }]}>Payment details</Text>
        <Text style={[s.paymentDetailsChevron, { color: t.muted }]}>{open ? "⌃" : "⌄"}</Text>
      </Pressable>
      {open && (
        <View style={s.metricGrid}>
          <Metric
            t={t}
            label="Monthly interest"
            value={money(monthlyInterestCents, true)}
          />
          <Metric
            t={t}
            label="Total interest"
            value={money(totalInterestCents)}
          />
          <Metric t={t} label="Total cost" value={money(totalCostCents)} />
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
  const points = rows
    .filter(
      (_, index) => index % Math.max(1, Math.ceil(rows.length / 18)) === 0,
    )
    .slice(0, 18);
  const max = rows[0]?.balanceCents || 1;
  return (
    <View accessibilityLabel="Balance declining to zero" style={s.chart}>
      {points.map((row, index) => (
        <View
          key={row.month}
          style={[
            s.bar,
            {
              height: 10 + (92 * row.balanceCents) / max,
              backgroundColor:
                index > points.length * 0.65 ? t.accent : t.accentSoft,
            },
          ]}
        />
      ))}
    </View>
  );
}
function Schedule({ t, rows }: { t: Theme; rows: ScheduleRow[] }) {
  const [annual, setAnnual] = useState(true);
  const [all, setAll] = useState(false);
  const data = annual ? yearlySchedule(rows) : rows;
  return (
    <Card t={t} title="Amortization schedule">
      <View style={s.between}>
        <Toggle
          t={t}
          options={["Monthly", "Yearly"]}
          selected={annual ? "Yearly" : "Monthly"}
          onSelect={(value) => {
            setAnnual(value === "Yearly");
            setAll(false);
          }}
        />
        <Text style={{ color: t.muted }}>{rows.length} payments</Text>
      </View>
      <View style={[s.scheduleHeader, { borderColor: t.border }]}>
        <Text style={[s.scheduleLead, { color: t.muted }]}>Period</Text>
        {["Payment", "Principal", "Interest", "Balance"].map((x) => (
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
          label={all ? "Show less" : `View all ${data.length}`}
          onPress={() => setAll((value) => !value)}
        />
      )}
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
}: {
  t: Theme;
  save: () => void;
  share: () => void;
  pdf: () => void;
  scenarios: () => void;
  saveEnabled: boolean;
}) {
  return (
    <View style={s.actions}>
      {[
        ["Save", save, true],
        ["Share text", share, false],
        ["Export PDF", pdf, false],
        ["Scenarios", scenarios, false],
      ].map(([label, onPress, primary]) => {
        const disabled = label === "Save" && !saveEnabled;
        return (
          <Pressable
            key={String(label)}
            accessibilityRole="button"
            accessibilityLabel={String(label)}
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
              style={{ color: primary ? "#FFF" : t.text, fontWeight: "800" }}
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        open ? "Hide advanced options" : "Add advanced options"
      }
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={[s.advancedButton, { borderColor: t.border }]}
    >
      <Text style={{ color: t.accent, fontWeight: "800" }}>
        {open ? "Hide advanced options" : "Add advanced options"}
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
}: {
  t: Theme;
  actions: ActionFactory;
  loaded?: Record<string, string | number>;
}) {
  const [v, setV] = useCalculatorDraft("mortgage", mortgageDefaults, loaded);
  const [advanced, setAdvanced] = useState(false);
  const set = <K extends keyof MortgageValues>(
    key: K,
    value: MortgageValues[K],
  ) => setV((old) => ({ ...old, [key]: value }));
  const price = cents(v.price);
  const down = cents(v.down);
  const term = termToMonths(v.term, "months");
  const errors = {
    price: nonNegativeError(v.price, "Home price", false),
    down: nonNegativeError(v.down, "Down payment", false),
    downPct: nonNegativeError(v.downPct, "Down percent"),
    rate: nonNegativeError(v.rate, "Interest rate", false),
    term: term === null ? "Use a whole number from 1 to 1,200 months." : "",
    taxes: nonNegativeError(
      v.taxMode === "$" ? v.taxes : v.taxPct,
      "Property taxes",
    ),
    insurance: nonNegativeError(v.insurance, "Insurance"),
    hoa: nonNegativeError(v.hoa, "HOA"),
    pmi: nonNegativeError(v.pmi, "PMI"),
    extra: nonNegativeError(v.extra, "Extra principal"),
    date: isValidIsoDate(v.date) ? "" : "Enter a real date using YYYY-MM-DD.",
  };
  if (!errors.down && down > price)
    errors.down = "Down payment cannot exceed home price.";
  if (!errors.downPct && numberValue(v.downPct) > 100)
    errors.downPct = "Down percent cannot exceed 100%.";
  if (!errors.rate && numberValue(v.rate) > 100)
    errors.rate = "Interest rate must be 100% or less.";
  const taxCents =
    v.taxMode === "%"
      ? Math.round(
          ((Number.isFinite(price) ? price : 0) *
            (v.taxPct.trim() ? numberValue(v.taxPct) : 0)) /
            100,
        )
      : optionalCents(v.taxes);
  const visibleErrors = Object.values(errors).filter(Boolean);
  const computed = useMemo(() => {
    if (visibleErrors.length || term === null)
      return {
        result: null,
        error: visibleErrors[0] || "Check the highlighted fields.",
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
    } catch (error) {
      return {
        result: null,
        error:
          error instanceof Error
            ? error.message
            : "Check the highlighted fields.",
      };
    }
  }, [v, price, down, term, taxCents, visibleErrors.join("|")]);
  const result = computed.result;
  const priceChange = (value: string) =>
    setV((old) => ({
      ...old,
      price: value,
      down:
        Number.isFinite(numberValue(value)) &&
        Number.isFinite(numberValue(old.downPct))
          ? precise((numberValue(value) * numberValue(old.downPct)) / 100)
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
        Number.isFinite(numberValue(old.price))
          ? precise((numberValue(old.price) * numberValue(value)) / 100)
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
              Number.isFinite(numberValue(old.price))
                ? precise((numberValue(old.price) * numberValue(value)) / 100)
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
        text: `Mortgage estimate\nMonthly housing total: ${money(result.monthlyTotalCents, true)}\nFirst principal & interest payment: ${money(result.firstFinancedPaymentCents, true)}\nScheduled payment: ${money(result.regularPaymentCents, true)}\nTaxes: ${money(result.monthlyTaxesCents, true)}\nInsurance: ${money(result.monthlyInsuranceCents, true)}\nTotal interest: ${money(result.totalInterestCents)}\nPayoff: ${result.payoffDate}`,
        pdfTitle: "Mortgage plan",
        pdfSubtitle: "Complete mortgage summary and amortization schedule",
        pdfMetrics: [
          ["Monthly housing total", money(result.monthlyTotalCents, true)],
          [
            "First principal & interest payment",
            money(result.firstFinancedPaymentCents, true),
          ],
          ["Scheduled payment", money(result.regularPaymentCents, true)],
          ["Financed", money(result.financedCents, true)],
          ["Monthly taxes", money(result.monthlyTaxesCents, true)],
          ["Monthly insurance", money(result.monthlyInsuranceCents, true)],
          ["Total interest", money(result.totalInterestCents, true)],
          ["Payoff date", result.payoffDate],
        ],
        schedule: result.schedule,
      }
    : null;
  const mortgageTotalCostCents = result
    ? down +
      result.totalPaidCents +
      (result.monthlyTaxesCents +
        result.monthlyInsuranceCents +
        optionalCents(v.hoa) +
        optionalCents(v.pmi)) *
        result.schedule.length
    : 0;
  return (
    <>
      <Card t={t}>
        <Text style={[s.eyebrow, { color: t.accent }]}>HOME FINANCING</Text>
        <Text style={[s.title, { color: t.text }]}>Mortgage</Text>
        <Text style={[s.intro, { color: t.muted }]}>
          A clear view of the payment and the years ahead.
        </Text>
      </Card>
      <Card t={t} title="Home & down payment">
        <Field
          t={t}
          label="Home price"
          value={v.price}
          onChange={priceChange}
          error={errors.price}
          suffix="$"
        />
        <View style={s.two}>
          <View style={s.flex}>
            <Field
              t={t}
              label="Down payment"
              value={v.down}
              onChange={downChange}
              error={errors.down}
              suffix="$"
            />
          </View>
          <View style={s.flex}>
            <Field
              t={t}
              label="Down percent"
              value={v.downPct}
              onChange={pctChange}
              error={errors.downPct}
              suffix="%"
            />
          </View>
        </View>
      </Card>
      <Card t={t} title="Loan terms">
        <Field
          t={t}
          label="Interest rate"
          value={v.rate}
          onChange={(value) => set("rate", value)}
          error={errors.rate}
          suffix="%"
        />
        <Toggle
          t={t}
          options={["10 yr", "15 yr", "20 yr", "30 yr", "Custom"]}
          selected={
            selectedPreset === "custom"
              ? "Custom"
              : `${Number(selectedPreset) / 12} yr`
          }
          onSelect={(value) => {
            if (value !== "Custom")
              set("term", String(Number.parseInt(value, 10) * 12));
            else if (presets.includes(term ?? 0)) set("term", "");
          }}
        />
        {selectedPreset === "custom" && (
          <Field
            t={t}
            label="Custom term"
            value={v.term}
            onChange={(value) => set("term", value)}
            error={errors.term}
            suffix="months"
          />
        )}
      </Card>
      <AdvancedButton
        t={t}
        open={advanced}
        onPress={() => setAdvanced((value) => !value)}
      />
      {advanced && (
        <Card t={t} title="Advanced housing costs">
          <Text style={[s.label, { color: t.muted }]}>
            Property taxes entered as
          </Text>
          <Toggle
            t={t}
            options={["$ / year", "% / year"]}
            selected={v.taxMode === "$" ? "$ / year" : "% / year"}
            onSelect={(value) =>
              set("taxMode", value === "$ / year" ? "$" : "%")
            }
          />
          <Field
            t={t}
            label={v.taxMode === "$" ? "Property taxes" : "Property tax rate"}
            value={v.taxMode === "$" ? v.taxes : v.taxPct}
            onChange={taxChange}
            error={errors.taxes}
            suffix={v.taxMode === "$" ? "$ / year" : "% / year"}
          />
          <Field
            t={t}
            label="Home insurance"
            value={v.insurance}
            onChange={(value) => set("insurance", value)}
            error={errors.insurance}
            suffix="$ / year"
          />
          <View style={s.two}>
            <View style={s.flex}>
              <Field
                t={t}
                label="HOA"
                value={v.hoa}
                onChange={(value) => set("hoa", value)}
                error={errors.hoa}
                suffix="$ / month"
              />
            </View>
            <View style={s.flex}>
              <Field
                t={t}
                label="PMI (entered)"
                value={v.pmi}
                onChange={(value) => set("pmi", value)}
                error={errors.pmi}
                suffix="$ / month"
              />
            </View>
          </View>
          <Field
            t={t}
            label="Extra principal"
            value={v.extra}
            onChange={(value) => set("extra", value)}
            error={errors.extra}
            suffix="$ / month"
          />
          <Field
            t={t}
            label="First payment"
            text
            value={v.date}
            onChange={(value) => set("date", value)}
            error={errors.date}
            suffix="YYYY-MM-DD"
          />
        </Card>
      )}
      {computed.error && <ResultError t={t} message={computed.error} />}{" "}
      {result && summary && (
        <>
          <Card t={t}>
            <Metric
              t={t}
              hero
              label="Estimated monthly housing payment"
              value={money(result.monthlyTotalCents, true)}
            />
            <PaymentDetails
              t={t}
              monthlyInterestCents={result.schedule[0]?.interestCents ?? 0}
              totalInterestCents={result.totalInterestCents}
              totalCostCents={mortgageTotalCostCents}
            />
            <View style={s.metricGrid}>
              <Metric
                t={t}
                label="First principal & interest payment"
                value={money(result.firstFinancedPaymentCents, true)}
              />
              <Metric
                t={t}
                label="Scheduled payment"
                value={money(result.regularPaymentCents, true)}
              />
              <Metric
                t={t}
                label="Taxes"
                value={money(result.monthlyTaxesCents, true)}
              />
              <Metric
                t={t}
                label="Insurance"
                value={money(result.monthlyInsuranceCents, true)}
              />
              <Metric
                t={t}
                label="HOA"
                value={money(optionalCents(v.hoa), true)}
              />
              <Metric
                t={t}
                label="PMI"
                value={money(optionalCents(v.pmi), true)}
              />
              <Metric t={t} label="Payoff" value={result.payoffDate} />
            </View>
            <Chart t={t} rows={result.schedule} />
          </Card>
          <Schedule t={t} rows={result.schedule} />
          {actions("mortgage", v, summary)}
        </>
      )}
    </>
  );
}
function Loans({
  t,
  actions,
  loaded,
}: {
  t: Theme;
  actions: ActionFactory;
  loaded?: Record<string, string | number>;
}) {
  const [v, setV] = useCalculatorDraft("loan", loanDefaults, loaded);
  const [advanced, setAdvanced] = useState(false);
  const set = <K extends keyof LoanValues>(key: K, value: LoanValues[K]) =>
    setV((old) => ({ ...old, [key]: value }));
  const months = termToMonths(v.term, v.termUnit);
  const errors = {
    amount: nonNegativeError(v.amount, "Loan amount", false),
    rate: nonNegativeError(v.rate, "Interest rate", false),
    term:
      months === null
        ? "Enter a term that converts exactly to 1–1,200 whole months."
        : "",
    extra: nonNegativeError(v.extra, "Extra principal"),
    date: isValidIsoDate(v.date) ? "" : "Enter a real date using YYYY-MM-DD.",
  };
  if (!errors.rate && numberValue(v.rate) > 100)
    errors.rate = "Interest rate must be 100% or less.";
  const visibleErrors = Object.values(errors).filter(Boolean);
  const computed = useMemo(() => {
    if (visibleErrors.length || months === null)
      return {
        result: null,
        base: null,
        error: visibleErrors[0] || "Check the highlighted fields.",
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
    } catch (error) {
      return {
        result: null,
        base: null,
        error:
          error instanceof Error
            ? error.message
            : "Check the highlighted fields.",
      };
    }
  }, [v, months, visibleErrors.join("|")]);
  const switchUnit = (unit: TermUnit) => {
    if (unit === v.termUnit) return;
    setV((old) => ({
      ...old,
      termUnit: unit,
      term: convertTermValue(old.term, old.termUnit, unit),
    }));
  };
  const result = computed.result;
  const monthly = result?.schedule[0]?.paymentCents ?? 0;
  const summary: Summary | null = result
    ? {
        monthlyCents: monthly,
        totalInterestCents: result.totalInterestCents,
        text: `Loan estimate\nMonthly payment: ${money(monthly, true)}\nTotal interest: ${money(result.totalInterestCents)}\nTotal paid: ${money(result.totalPaidCents)}\nPayoff: ${result.payoffDate}`,
        pdfTitle: "Loan plan",
        pdfSubtitle:
          "Complete installment loan summary and amortization schedule",
        pdfMetrics: [
          ["Monthly payment", money(monthly, true)],
          ["Scheduled payment", money(result.regularPaymentCents, true)],
          ["Borrowed", money(cents(v.amount), true)],
          ["Total interest", money(result.totalInterestCents, true)],
          ["Total paid", money(result.totalPaidCents, true)],
          ["Payoff date", result.payoffDate],
        ],
        schedule: result.schedule,
      }
    : null;
  return (
    <>
      <Card t={t}>
        <Text style={[s.eyebrow, { color: t.accent }]}>
          PERSONAL · AUTO · MORE
        </Text>
        <Text style={[s.title, { color: t.text }]}>Loans</Text>
        <Text style={[s.intro, { color: t.muted }]}>
          Test a payoff plan, then make it yours.
        </Text>
      </Card>
      <Card t={t} title="Loan calculator">
        <CompactField
          t={t}
          label="Amount"
          value={v.amount}
          onChange={(value) => set("amount", value)}
          error={errors.amount}
          suffix="$"
        />
        <CompactField
          t={t}
          label="Term"
          value={v.term}
          onChange={(value) => set("term", value)}
          error={errors.term}
          suffix={v.termUnit === "months" ? "mo" : "yr"}
        />
        <Toggle
          t={t}
          options={["Months", "Years"]}
          selected={v.termUnit === "months" ? "Months" : "Years"}
          onSelect={(value) =>
            switchUnit(value === "Months" ? "months" : "years")
          }
        />
        <CompactField
          t={t}
          label="Rate"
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
        <Card t={t} title="Advanced payoff options">
          <Field
            t={t}
            label="Extra principal"
            value={v.extra}
            onChange={(value) => set("extra", value)}
            error={errors.extra}
            suffix="$ / month"
          />
          <Field
            t={t}
            label="First payment"
            text
            value={v.date}
            onChange={(value) => set("date", value)}
            error={errors.date}
            suffix="YYYY-MM-DD"
          />
        </Card>
      )}
      {computed.error && <ResultError t={t} message={computed.error} />}{" "}
      {result && summary && (
        <>
          <Card t={t}>
            <Metric
              t={t}
              hero
              label="Estimated monthly payment"
              value={money(monthly, true)}
            />
            <PaymentDetails
              t={t}
              monthlyInterestCents={result.schedule[0]?.interestCents ?? 0}
              totalInterestCents={result.totalInterestCents}
              totalCostCents={result.totalPaidCents}
            />
            <View style={s.metricGrid}>
              <Metric
                t={t}
                label="Scheduled payment"
                value={money(result.regularPaymentCents, true)}
              />
              <Metric t={t} label="Payoff" value={result.payoffDate} />
              <Metric
                t={t}
                label="Interest saved"
                value={money(
                  (computed.base?.totalInterestCents || 0) -
                    result.totalInterestCents,
                )}
              />
              <Metric
                t={t}
                label="Time saved"
                value={`${(computed.base?.schedule.length || 0) - result.schedule.length} mo`}
              />
            </View>
            <Chart t={t} rows={result.schedule} />
          </Card>
          <Schedule t={t} rows={result.schedule} />
          {actions("loan", v, summary)}
        </>
      )}
    </>
  );
}
function Investment({ t }: { t: Theme }) {
  const [v, setV] = useCalculatorDraft("investment", investmentDefaults);
  const set = <K extends keyof InvestmentValues>(
    key: K,
    value: InvestmentValues[K],
  ) => setV((old) => ({ ...old, [key]: value }));
  const years = numberValue(v.years);
  const errors = {
    initial: nonNegativeError(v.initial, "Starting amount", false),
    monthly: nonNegativeError(v.monthly, "Monthly contribution", false),
    rate:
      !Number.isFinite(numberValue(v.rate)) ||
      numberValue(v.rate) < -100 ||
      numberValue(v.rate) > 100
        ? "Return must be between -100% and 100%."
        : "",
    years:
      !Number.isInteger(years) || years < 1 || years > 100
        ? "Years must be a whole number from 1 to 100."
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
    } catch (error) {
      return {
        result: null,
        error: error instanceof Error ? error.message : "Check the highlighted fields.",
      };
    }
  }, [v, years, visibleErrors.join("|")]);
  const result = computed.result;
  const chartPoints = result?.yearly.filter(
    (_, index) => index % Math.max(1, Math.ceil(result.yearly.length / 18)) === 0,
  );
  const maxValue = investmentChartScaleMax(chartPoints ?? []);
  return (
    <>
      <Card t={t}>
        <Text style={[s.eyebrow, { color: t.accent }]}>COMPOUND GROWTH</Text>
        <Text style={[s.title, { color: t.text }]}>Investment</Text>
        <Text style={[s.intro, { color: t.muted }]}>See what steady investing could become.</Text>
      </Card>
      <Card t={t} title="Investment calculator">
        <CompactField
          t={t}
          label="Starting amount"
          value={v.initial}
          onChange={(value) => set("initial", value)}
          error={errors.initial}
          suffix="$"
        />
        <CompactField
          t={t}
          label="Monthly addition"
          value={v.monthly}
          onChange={(value) => set("monthly", value)}
          error={errors.monthly}
          suffix="$"
        />
        <CompactField
          t={t}
          label="Annual return"
          value={v.rate}
          onChange={(value) => set("rate", value)}
          error={errors.rate}
          suffix="%"
        />
        <CompactField
          t={t}
          label="Time"
          value={v.years}
          onChange={(value) => set("years", value)}
          error={errors.years}
          suffix="yr"
        />
      </Card>
      {computed.error && <ResultError t={t} message={computed.error} />}
      {result && (
        <Card t={t}>
          <Metric
            t={t}
            hero
            label={`Estimated value after ${v.years} years`}
            value={money(result.futureValueCents, true)}
          />
          <View style={s.metricGrid}>
            <Metric
              t={t}
              label="Total contributed"
              value={money(result.totalContributedCents)}
            />
            <Metric t={t} label="Estimated growth" value={money(result.growthCents)} />
          </View>
          <View accessibilityLabel="Projected investment growth" style={s.chart}>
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
          <Text style={[s.caption, { color: t.muted }]}>Monthly compounding with contributions added at month end. Estimates are not guaranteed returns.</Text>
        </Card>
      )}
    </>
  );
}
const purchaseStatus: Partial<Record<Entitlement["state"], string>> = {
  pending: "Purchase pending approval. Pro unlocks after Apple verifies it.",
  cancelled: "Purchase cancelled. Nothing was charged.",
  error: "Apple could not complete that request. Try again or restore.",
  revoked: "This subscription was refunded or revoked.",
  expired: "This subscription has expired. Renew to restore Pro access.",
  wrongProductType: "The App Store product is not configured as a subscription.",
  billingRetry: "Apple is retrying billing. Pro requires an active grace period.",
  unverified: "Apple could not verify this subscription.",
  unavailable: "Purchases are unavailable in this build.",
};
export default function App() {
  const reducedMotion = useReducedMotion();
  const scheme = useColorScheme();
  const [dark, setDark] = useState(scheme === "dark");
  const t = dark ? palettes.dark : palettes.light;
  const [tab, setTab] = useState<Tab>("loan");
  const [homeTab, setHomeTab] = useState<HomeTab>("loan");
  const [settings, setSettings] = useState(false);
  const [scenarioSheet, setScenarioSheet] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const [compare, setCompare] = useState(false);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [scenariosHydrated, setScenariosHydrated] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [resetToken, setResetToken] = useState(0);
  const [loaded, setLoaded] = useState<Scenario | null>(null);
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
  } | null>(null);
  const [scenarioName, setScenarioName] = useState("");
  const [nameError, setNameError] = useState("");
  useEffect(() => initializePwa(), []);
  useEffect(() => {
    let active = true;
    void loadHomeTab().then((saved) => {
      if (!active) return;
      setHomeTab(saved);
      setTab(saved);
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
        message: "Apple could not refresh the subscription.",
      });
    }
  }, [applyEntitlement]);
  useEffect(() => {
    let active = true;
    void loadScenarios()
      .then((items) => {
        if (active) setScenarios(items);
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
      AccessibilityInfo.announceForAccessibility("Name this scenario dialog");
  }, [saveRequest]);
  const persist = async (items: Scenario[]) => {
    setScenarios(items);
    await saveScenarios(items);
  };
  const requestSave = (
    kind: ScenarioKind,
    values: CalculatorValues,
    summary: Summary,
  ) => {
    if (!scenariosHydrated) {
      Alert.alert(
        "Still loading",
        "Wait for saved scenarios to finish loading, then try again.",
      );
      return;
    }
    const existing =
      loaded?.kind === kind && scenarios.some((item) => item.id === loaded.id)
        ? loaded
        : null;
    if (!existing && !hasProAccess && scenarios.length >= 3) {
      setPaywall(true);
      return;
    }
    setSaveRequest({ kind, values, summary });
    setScenarioName(
      existing?.name || `${kind === "mortgage" ? "Mortgage" : "Loan"} plan`,
    );
    setNameError("");
  };
  const confirmSave = async () => {
    if (!saveRequest || !scenariosHydrated) return;
    const name = scenarioName.trim();
    if (!name) {
      setNameError("Enter a scenario name.");
      return;
    }
    const existing =
      loaded?.kind === saveRequest.kind &&
      scenarios.some((item) => item.id === loaded.id)
        ? loaded
        : null;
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
      name,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    await persist(
      existing
        ? scenarios.map((value) => (value.id === existing.id ? item : value))
        : [item, ...scenarios],
    );
    setLoaded(item);
    setSaveRequest(null);
  };
  const openScenario = (item: Scenario) => {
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
      name: `${item.name} copy`,
      values: { ...item.values },
      createdAt: new Date().toISOString(),
    };
    await persist([copy, ...scenarios]);
    openScenario(copy);
  };
  const deleteScenario = async (item: Scenario) => {
    await persist(scenarios.filter((value) => value.id !== item.id));
    setSelected((ids) => ids.filter((id) => id !== item.id));
    if (loaded?.id === item.id) {
      setLoaded(null);
      setResetToken((value) => value + 1);
    }
  };
  const exportPdf = async (summary: Summary) => {
    if (!hasProAccess) {
      setPaywall(true);
      return;
    }
    const title = loaded?.name || summary.pdfTitle;
    try {
      const result = await exportPdfHtml(
        buildPdfHtml({
          title,
          subtitle: summary.pdfSubtitle,
          metrics: summary.pdfMetrics,
          schedule: summary.schedule,
        }),
        title,
      );
      if (!result.shared) {
        Alert.alert(
          "Sharing unavailable",
          `The PDF was created${result.uri ? ` at ${result.uri}` : ""}, but sharing is unavailable on this device.`,
        );
      }
    } catch {
      Alert.alert(
        "Could not export PDF",
        "Check available storage and sharing permissions, then try again.",
      );
    }
  };
  const shareText = async (summary: Summary) => {
    try {
      await Share.share({ message: summary.text });
    } catch {
      Alert.alert(
        "Could not share",
        "Sharing is unavailable right now. Copy the visible results or try again.",
      );
    }
  };
  const actions: ActionFactory = (kind, values, summary) => (
    <Actions
      t={t}
      saveEnabled={scenariosHydrated}
      save={() => requestSave(kind, values, summary)}
      share={() => void shareText(summary)}
      pdf={() => void exportPdf(summary)}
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
          "No active subscription found",
          "No active LoanWisp Pro subscription is available to restore for this Apple ID.",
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
        "Could not restore purchases",
        "Apple could not complete the restore. Check your connection and try again.",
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
        "Privacy choices unavailable",
        "The privacy choices form could not be opened. Check your connection and try again.",
      );
    }
  };
  const openLink = async (url: string, label: string) => {
    try {
      if (!(await Linking.canOpenURL(url))) throw new Error("Unsupported URL");
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        `Could not open ${label}`,
        "Check your connection or configure the final public URL before release.",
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
    ? `${entitlement.displayPrice} / year`
    : storeKit.isDevelopmentSimulation
      ? "Development-only Pro simulation"
      : storeKit.available
        ? "Price unavailable"
        : "Unavailable";
  return (
    <SafeAreaProvider>
      <SafeAreaView style={[s.safe, { backgroundColor: t.bg }]}>
        <StatusBar style={dark ? "light" : "dark"} />
        <KeyboardAvoidingView
          style={s.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={[s.top, { borderColor: t.border }]}>
            <View>
              <Text style={[s.brand, { color: t.text }]}>LoanWisp</Text>
              <Text style={[s.tiny, { color: t.muted }]}>
                {loaded ? `Editing · ${loaded.name}` : "Private by design"}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Open settings"
              onPress={() => setSettings(true)}
              style={[s.icon, { backgroundColor: t.card }]}
            >
              <Text style={{ color: t.text, fontSize: 20 }}>•••</Text>
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.content}
          >
            {tab === "loan" ? (
              <Loans
                key={`loan-${resetToken}`}
                t={t}
                actions={actions}
                loaded={loaded?.kind === "loan" ? loaded.values : undefined}
              />
            ) : tab === "mortgage" ? (
              <Mortgage
                key={`mortgage-${resetToken}`}
                t={t}
                actions={actions}
                loaded={loaded?.kind === "mortgage" ? loaded.values : undefined}
              />
            ) : (
              <Investment key={`investment-${resetToken}`} t={t} />
            )}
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
              const label =
                value === "loan"
                  ? "Loans"
                  : value === "mortgage"
                    ? "Mortgage"
                    : "Investment";
              const icon = value === "loan" ? "▣" : value === "mortgage" ? "⌂" : "↗";
              return (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: tab === value }}
                onPress={() => {
                  setTab(value);
                  if (value === "investment" || loaded?.kind !== value) setLoaded(null);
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
              accessibilityLabel="Name this scenario"
              style={[s.nameDialog, { backgroundColor: t.card }]}
            >
              <Text style={[s.cardTitle, { color: t.text }]}>
                Name this scenario
              </Text>
              <Field
                t={t}
                text
                label="Scenario name"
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
                  label="Cancel"
                  onPress={() => setSaveRequest(null)}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Save scenario"
                  onPress={() => void confirmSave()}
                  style={[s.dialogSave, { backgroundColor: t.accent }]}
                >
                  <Text style={s.buyText}>Save scenario</Text>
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
          <Sheet t={t} title="Settings" close={() => setSettings(false)}>
            <View style={s.between}>
              <Text style={[s.strong, { color: t.text }]}>Dark appearance</Text>
              <Switch
                accessibilityLabel="Dark appearance"
                value={dark}
                onValueChange={setDark}
              />
            </View>
            <View style={s.settingGroup}>
              <Text style={[s.strong, { color: t.text }]}>Home tab</Text>
              <Text style={[s.caption, { color: t.muted }]}>Choose what opens when LoanWisp starts.</Text>
              <Toggle
                t={t}
                options={["Loans", "Mortgage", "Investment"]}
                selected={
                  homeTab === "loan"
                    ? "Loans"
                    : homeTab === "mortgage"
                      ? "Mortgage"
                      : "Investment"
                }
                onSelect={(value) => {
                  const next: HomeTab =
                    value === "Loans"
                      ? "loan"
                      : value === "Mortgage"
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
                      ? "LoanWisp Pro · Active"
                      : `Upgrade to Pro · ${entitlement.displayPrice ? `${entitlement.displayPrice} / year` : storeKit.available ? "Loading…" : "Unavailable"}`
                  }
                  onPress={() => setPaywall(true)}
                />
                <Setting
                  t={t}
                  label="Restore purchases"
                  onPress={() => void restore()}
                />
                <Setting
                  t={t}
                  label="Manage subscription"
                  onPress={() =>
                    void openLink(manageSubscriptionUrl, "subscription settings")
                  }
                />
              </>
            )}
            <Setting
              t={t}
              label="Saved scenarios"
              onPress={() => {
                setSettings(false);
                setScenarioSheet(true);
              }}
            />
            {monetizationEnabled && privacyState.required && (
              <Setting
                t={t}
                label="Privacy choices"
                onPress={() => void showPrivacyChoices()}
              />
            )}
            <Setting
              t={t}
              label="Privacy policy"
              onPress={() => void openLink(privacyUrl, "privacy policy")}
            />
            <Setting
              t={t}
              label="Terms of Use"
              onPress={() => void openLink(termsUrl, "terms of use")}
            />
            <Setting
              t={t}
              label="Support"
              onPress={() => void openLink(supportUrl, "support")}
            />
            <Setting
              t={t}
              danger
              label="Reset local data"
              onPress={() =>
                Alert.alert(
                  "Reset LoanWisp?",
                  "Permanently remove saved scenarios, calculator drafts, and preferences?",
                  [
                    { text: "Cancel" },
                    {
                      text: "Reset",
                      style: "destructive",
                      onPress: async () => {
                        await Promise.all([resetLocalData(), resetPreferences()]);
                        setScenarios([]);
                        setSelected([]);
                        setLoaded(null);
                        setHomeTab("loan");
                        setTab("loan");
                        setResetToken((x) => x + 1);
                        setSettings(false);
                      },
                    },
                  ],
                )
              }
            />
            <Text style={[s.caption, { color: t.muted }]}>
              No LoanWisp account or server. Scenarios stay in local app storage.
            </Text>
          </Sheet>
        </Modal>
        <Modal
          transparent
          visible={monetizationEnabled && paywall}
          animationType={reducedMotion ? "none" : "slide"}
          onRequestClose={() => setPaywall(false)}
        >
          <Sheet t={t} title="LoanWisp Pro" close={() => setPaywall(false)}>
            <Text style={[s.price, { color: t.accent }]}>{annualPrice}</Text>
            {purchaseStatus[entitlement.state] && (
              <Text accessibilityRole="alert" style={{ color: t.danger }}>
                {purchaseStatus[entitlement.state]}
              </Text>
            )}
            {storeKit.available &&
              !storeKit.isDevelopmentSimulation &&
              !entitlement.displayPrice && (
                <TextButton
                  t={t}
                  label="Retry App Store"
                  onPress={() => void refreshEntitlement()}
                />
              )}
            {[
              "Unlimited saved scenarios",
              "Compare up to 3 plans",
              "Complete PDF amortization reports",
              "Removes advertising",
            ].map((value) => (
              <Text key={value} style={[s.bullet, { color: t.text }]}>
                ✓ {value}
              </Text>
            ))}
            <Text style={[s.disclosure, { color: t.muted }]}>
              Subscription auto-renews annually until canceled. Payment is charged
              to your Apple ID at confirmation. Cancel or manage your subscription
              in Apple account settings. Restore purchases at any time.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Subscribe to Pro annually"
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
              <Text style={s.buyText}>
                {storeBusy
                  ? "Checking…"
                  : storeKit.isDevelopmentSimulation
                    ? "Enable development Pro"
                    : purchaseReady
                      ? `Subscribe · ${entitlement.displayPrice} / year`
                      : "Purchases unavailable"}
              </Text>
            </Pressable>
            <TextButton
              t={t}
              label="Restore purchases"
              onPress={() => void restore()}
            />
            <TextButton
              t={t}
              label="Manage subscription"
              onPress={() =>
                void openLink(manageSubscriptionUrl, "subscription settings")
              }
            />
            <TextButton
              t={t}
              label="Terms of Use"
              onPress={() => void openLink(termsUrl, "terms of use")}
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
            title={`Scenarios · ${scenarios.length}${hasProAccess ? "" : "/3"}`}
            close={() => setScenarioSheet(false)}
          >
            {!scenarios.length && (
              <Text style={{ color: t.muted }}>No saved scenarios yet.</Text>
            )}
            {scenarios.map((item) => (
              <View key={item.id} style={[s.saved, { borderColor: t.border }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${item.name}`}
                  style={[s.flex, s.savedOpen]}
                  onPress={() => openScenario(item)}
                >
                  <Text style={[s.strong, { color: t.text }]}>{item.name}</Text>
                  <Text style={{ color: t.muted }}>
                    {money(item.monthlyCents, true)} monthly ·{" "}
                    {money(item.totalInterestCents)} interest
                  </Text>
                  <Text style={[s.tiny, { color: t.accent }]}>
                    Open and edit
                  </Text>
                </Pressable>
                <View style={s.savedActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${selected.includes(item.id) ? "Deselect" : "Select"} ${item.name}`}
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
                      {selected.includes(item.id) ? "Selected ✓" : "Select"}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Duplicate ${item.name}`}
                    style={s.savedAction}
                    onPress={() => void duplicate(item)}
                  >
                    <Text style={{ color: t.accent, fontWeight: "800" }}>
                      Duplicate
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${item.name}`}
                    style={s.savedAction}
                    onPress={() => void deleteScenario(item)}
                  >
                    <Text style={{ color: t.danger, fontWeight: "800" }}>
                      Delete
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Compare selected, ${selected.length} selected`}
              onPress={() =>
                selected.length < 2
                  ? Alert.alert("Select 2 or 3 plans.")
                  : hasProAccess
                    ? setCompare(true)
                    : setPaywall(true)
              }
              style={[s.buy, { backgroundColor: t.accent }]}
            >
              <Text style={s.buyText}>
                Compare selected ({selected.length})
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
          <Sheet t={t} title="Plan comparison" close={() => setCompare(false)}>
            {scenarios
              .filter((x) => selected.includes(x.id))
              .map((item) => (
                <Card key={item.id} t={t}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${item.name}`}
                    style={s.savedOpen}
                    onPress={() => openScenario(item)}
                  >
                    <Text style={[s.strong, { color: t.text }]}>
                      {item.name}
                    </Text>
                    <Metric
                      t={t}
                      label="Monthly"
                      value={money(item.monthlyCents, true)}
                    />
                    <Metric
                      t={t}
                      label="Total interest"
                      value={money(item.totalInterestCents)}
                    />
                    <Text style={{ color: t.accent }}>Open and edit</Text>
                  </Pressable>
                </Card>
              ))}
          </Sheet>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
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
            accessibilityLabel={`Close ${title}`}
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
    minHeight: 62,
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: { fontSize: 22, fontWeight: "900" },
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
    padding: 14,
    gap: 10,
  },
  card: {
    padding: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardTitle: { fontSize: 17, fontWeight: "800", marginBottom: 12 },
  eyebrow: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 7,
  },
  title: { fontSize: 30, lineHeight: 36, fontWeight: "900" },
  intro: { fontSize: 16, lineHeight: 23, marginTop: 4 },
  field: { marginBottom: 13 },
  label: { fontSize: 13, fontWeight: "700", marginBottom: 6 },
  inputBox: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    flexDirection: "row",
    alignItems: "center",
  },
  input: { flex: 1, fontSize: 17, fontWeight: "600", paddingVertical: 10 },
  suffix: { marginLeft: 6, fontSize: 11 },
  error: { fontSize: 12, marginTop: 4 },
  compactField: {
    minHeight: 70,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  compactLabelWrap: { flex: 1, minWidth: 0 },
  compactLabel: { fontSize: 16, fontWeight: "800" },
  compactError: { fontSize: 10, marginTop: 2 },
  compactInputBox: {
    width: "48%",
    minWidth: 132,
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  compactInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 23,
    fontWeight: "800",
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
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  metric: { flex: 1, minWidth: 130, paddingVertical: 5 },
  metricLabel: { fontSize: 12, fontWeight: "700" },
  metricValue: { fontSize: 18, fontWeight: "800" },
  hero: { fontSize: 36, fontWeight: "900" },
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
  buy: {
    minHeight: 53,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  buyText: { color: "#FFF", fontSize: 16, fontWeight: "900" },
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
