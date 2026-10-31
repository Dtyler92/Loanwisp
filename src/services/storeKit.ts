import { Platform } from "react-native";
import {
  EventSubscription,
  requireOptionalNativeModule,
} from "expo-modules-core";

export type PurchaseState =
  | "idle"
  | "loading"
  | "verified"
  | "pending"
  | "cancelled"
  | "error"
  | "revoked"
  | "unavailable";
export type Entitlement = {
  isPro: boolean;
  state: PurchaseState;
  displayPrice: string | null;
  productId: string;
  message?: string;
};
export type StoreKitAdapter = {
  readonly productId: string;
  readonly available: boolean;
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

export const PRO_PRODUCT_ID =
  process.env.EXPO_PUBLIC_PRO_PRODUCT_ID || "com.example.loanwell.pro.lifetime";
const nativeModule =
  requireOptionalNativeModule<NativeStoreKitModule>("LoanwellStoreKit");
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

const fallback: StoreKitAdapter = {
  productId: PRO_PRODUCT_ID,
  available: devProEnabled,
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
      displayPrice: "Development unlock",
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
      displayPrice: "Development unlock",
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
        getEntitlement: () => nativeModule.getEntitlement(PRO_PRODUCT_ID),
        purchase: () => nativeModule.purchase(PRO_PRODUCT_ID),
        restore: () => nativeModule.restore(PRO_PRODUCT_ID),
        onEntitlementChanged: (listener) => {
          const subscription = nativeModule.addListener(
            "onEntitlementChanged",
            (entitlement) => {
              if (entitlement.productId === PRO_PRODUCT_ID)
                listener(entitlement);
            },
          );
          return () => subscription.remove();
        },
      }
    : fallback;
