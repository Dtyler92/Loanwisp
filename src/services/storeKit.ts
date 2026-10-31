import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type PurchaseState = 'idle' | 'loading' | 'verified' | 'pending' | 'cancelled' | 'error' | 'revoked';
export type Entitlement = { isPro: boolean; state: PurchaseState; displayPrice: string | null; productId: string };
export type StoreKitAdapter = {
  getEntitlement(): Promise<Entitlement>;
  purchase(): Promise<Entitlement>;
  restore(): Promise<Entitlement>;
};

const productId = process.env.EXPO_PUBLIC_PRO_PRODUCT_ID || 'com.example.loanwell.pro.lifetime';
const module = requireOptionalNativeModule<{
  getEntitlement(id: string): Promise<Entitlement>;
  purchase(id: string): Promise<Entitlement>;
  restore(id: string): Promise<Entitlement>;
}>('LoanwellStoreKit');
let developmentPro = false;
const fallback: StoreKitAdapter = {
  async getEntitlement() { return { isPro: developmentPro, state: developmentPro ? 'verified' : 'idle', displayPrice: '$5.99', productId }; },
  async purchase() { developmentPro = true; return { isPro: true, state: 'verified', displayPrice: '$5.99', productId }; },
  async restore() { return { isPro: developmentPro, state: developmentPro ? 'verified' : 'idle', displayPrice: '$5.99', productId }; },
};

export const storeKit: StoreKitAdapter = Platform.OS === 'ios' && module ? {
  getEntitlement: () => module.getEntitlement(productId),
  purchase: () => module.purchase(productId),
  restore: () => module.restore(productId),
} : fallback;
