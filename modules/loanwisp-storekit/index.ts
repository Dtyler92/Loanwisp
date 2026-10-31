import { EventSubscription, requireNativeModule } from "expo-modules-core";

export type LoanWispStoreKitEntitlement = {
  isPro: boolean;
  state: "idle" | "verified" | "pending" | "cancelled" | "error" | "revoked";
  displayPrice: string | null;
  productId: string;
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
