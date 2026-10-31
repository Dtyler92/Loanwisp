import { Platform } from "react-native";
import {
  EventSubscription,
  requireOptionalNativeModule,
} from "expo-modules-core";

export type PurchaseState =
  | "idle"
  | "loading"
  | "verified"
  | "inGracePeriod"
  | "billingRetry"
  | "unverified"
  | "pending"
  | "cancelled"
  | "error"
  | "revoked"
  | "expired"
  | "wrongProductType"
  | "unavailable";
export type Entitlement = {
  isPro: boolean;
  state: PurchaseState;
  displayPrice: string | null;
  productId: string;
  productType?: "autoRenewable";
  expirationDate?: string | null;
  expirationTimestampMs?: number | null;
  effectiveExpirationTimestampMs?: number | null;
  signedDateTimestampMs?: number | null;
  transactionId?: string | null;
  sourceSessionId?: string | null;
  revision?: number | null;
  message?: string;
};
export type StoreKitAdapter = {
  readonly productId: string;
  readonly available: boolean;
  readonly isDevelopmentSimulation: boolean;
  getEntitlement(): Promise<Entitlement>;
  purchase(): Promise<Entitlement>;
  restore(): Promise<Entitlement>;
  onEntitlementChanged(
    listener: (entitlement: Entitlement) => void,
  ): () => void;
};

type NativeStoreKitModule = {
  getEntitlement(id: string): Promise<Entitlement>;
  purchase(id: string): Promise<Entitlement>;
  restore(id: string): Promise<Entitlement>;
  addListener(
    eventName: "onEntitlementChanged",
    listener: (entitlement: Entitlement) => void,
  ): EventSubscription;
};

export const PRO_PRODUCT_ID = "com.dtyler.loanwisp.pro.annual";
const nativeModule =
  requireOptionalNativeModule<NativeStoreKitModule>("LoanWispStoreKit");
const devProEnabled =
  __DEV__ && process.env.EXPO_PUBLIC_ENABLE_DEV_PRO === "true";
let developmentPro = false;

const unavailable = (message: string): Entitlement => ({
  isPro: false,
  state: "unavailable",
  displayPrice: null,
  productId: PRO_PRODUCT_ID,
  message,
});

let rememberedDisplayPrice: string | null = null;
const normalizeNativeEntitlement = (entitlement: Entitlement): Entitlement => {
  if (entitlement.displayPrice) rememberedDisplayPrice = entitlement.displayPrice;
  const normalized = {
    ...entitlement,
    displayPrice: entitlement.displayPrice || rememberedDisplayPrice,
  };
  if (!normalized.isPro) return normalized;
  if (
    normalized.productType !== "autoRenewable" ||
    !normalized.effectiveExpirationTimestampMs
  ) {
    return {
      ...normalized,
      isPro: false,
      state: "error",
      message: "Verified subscription expiration is unavailable.",
    };
  }
  if (normalized.effectiveExpirationTimestampMs <= Date.now()) {
    return { ...normalized, isPro: false, state: "expired" };
  }
  return normalized;
};

const fallback: StoreKitAdapter = {
  productId: PRO_PRODUCT_ID,
  available: devProEnabled,
  isDevelopmentSimulation: devProEnabled,
  async getEntitlement() {
    if (!devProEnabled)
      return unavailable(
        Platform.OS === "web"
          ? "Purchases are unavailable on web."
          : "StoreKit is unavailable in this build.",
      );
    return {
      isPro: developmentPro,
      state: developmentPro ? "verified" : "idle",
      displayPrice: null,
      productId: PRO_PRODUCT_ID,
      message: "Development-only entitlement simulation.",
    };
  },
  async purchase() {
    if (!devProEnabled)
      return unavailable("Purchases require the native StoreKit build.");
    developmentPro = true;
    return {
      isPro: true,
      state: "verified",
      displayPrice: null,
      productId: PRO_PRODUCT_ID,
      message: "Development-only entitlement simulation.",
    };
  },
  async restore() {
    return this.getEntitlement();
  },
  onEntitlementChanged() {
    return () => undefined;
  },
};

export const storeKit: StoreKitAdapter =
  Platform.OS === "ios" && nativeModule
    ? {
        productId: PRO_PRODUCT_ID,
        available: true,
        isDevelopmentSimulation: false,
        getEntitlement: async () =>
          normalizeNativeEntitlement(
            await nativeModule.getEntitlement(PRO_PRODUCT_ID),
          ),
        purchase: async () =>
          normalizeNativeEntitlement(await nativeModule.purchase(PRO_PRODUCT_ID)),
        restore: async () =>
          normalizeNativeEntitlement(await nativeModule.restore(PRO_PRODUCT_ID)),
        onEntitlementChanged: (listener) => {
          const subscription = nativeModule.addListener(
            "onEntitlementChanged",
            (entitlement) => {
              if (entitlement.productId === PRO_PRODUCT_ID)
                listener(normalizeNativeEntitlement(entitlement));
            },
          );
          return () => subscription.remove();
        },
      }
    : fallback;
