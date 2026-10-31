import { EventSubscription, requireNativeModule } from "expo-modules-core";

export type LoanwellStoreKitEntitlement = {
  isPro: boolean;
  state: "idle" | "verified" | "pending" | "cancelled" | "error" | "revoked";
  displayPrice: string | null;
  productId: string;
  message?: string;
};

export type LoanwellStoreKitEvents = {
  onEntitlementChanged: (entitlement: LoanwellStoreKitEntitlement) => void;
};

export default requireNativeModule<{
  getEntitlement(productId: string): Promise<LoanwellStoreKitEntitlement>;
  purchase(productId: string): Promise<LoanwellStoreKitEntitlement>;
  restore(productId: string): Promise<LoanwellStoreKitEntitlement>;
  addListener(
    eventName: "onEntitlementChanged",
    listener: LoanwellStoreKitEvents["onEntitlementChanged"],
  ): EventSubscription;
}>("LoanwellStoreKit");
