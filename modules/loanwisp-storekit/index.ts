import { EventSubscription, requireNativeModule } from "expo-modules-core";

export type LoanWispStoreKitEntitlement = {
  isPro: boolean;
  state:
    | "idle"
    | "verified"
    | "inGracePeriod"
    | "billingRetry"
    | "unverified"
    | "pending"
    | "cancelled"
    | "error"
    | "revoked"
    | "expired"
    | "wrongProductType";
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

export type LoanWispStoreKitEvents = {
  onEntitlementChanged: (entitlement: LoanWispStoreKitEntitlement) => void;
};

export default requireNativeModule<{
  getEntitlement(productId: string): Promise<LoanWispStoreKitEntitlement>;
  purchase(productId: string): Promise<LoanWispStoreKitEntitlement>;
  restore(productId: string): Promise<LoanWispStoreKitEntitlement>;
  addListener(
    eventName: "onEntitlementChanged",
    listener: LoanWispStoreKitEvents["onEntitlementChanged"],
  ): EventSubscription;
}>("LoanWispStoreKit");
