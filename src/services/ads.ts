export type AdRequest = { testMode: true; nonPersonalizedOnly: true; keywords?: never };
export interface AdsAdapter { initialize(): Promise<void>; canRequestAds(isPro: boolean): boolean; getBannerUnitId(): string; }

// No financial fields are accepted by this interface. Production IDs are deliberately absent.
export const ads: AdsAdapter = {
  async initialize() { /* Development placeholder: no SDK/network request. */ },
  canRequestAds(isPro) { return !isPro; },
  getBannerUnitId() { return 'ca-app-pub-3940256099942544/2934735716'; }, // Google's iOS adaptive banner test ID
};
