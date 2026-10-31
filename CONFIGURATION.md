# Production configuration

This checkout is development-safe: placeholder bundle/product identifiers, a non-native StoreKit fallback, Google sample app IDs, and Google test ad unit IDs only. Do not submit it unchanged.

## StoreKit / iOS
1. Replace `com.example.loanwell` with the stable bundle identifier.
2. Create one App Store Connect non-consumable and set `EXPO_PUBLIC_PRO_PRODUCT_ID`. Keep rendering StoreKit `displayPrice`.
3. `modules/loanwell-storekit` is an npm-wired local Expo module with `package.json`, JS export, Expo module config, podspec, and Swift source. Autolinking discovery can be checked on Linux, but compile it in an iOS development build with EAS or macOS/Xcode/CocoaPods.
4. Device-test success, cancellation, pending/Ask to Buy, restore, refund/revocation, reinstall, offline cache, and later reconciliation. The web/Android fallback charges nothing and is not production entitlement logic.
5. Verify the final PrivacyInfo manifest, App Privacy answers, public support/privacy URLs, product localization, screenshots, and review notes.

## AdMob and consent
`react-native-google-mobile-ads` is installed and configured with Google's sample app IDs and delayed measurement initialization. `AdBanner.native.tsx`:
- receives only `eligible`; no financial input can enter the boundary;
- calls Google UMP `gatherConsent` before Mobile Ads initialization;
- makes no request unless consent says ads may be requested;
- uses `TestIds.ADAPTIVE_BANNER` only and requests non-personalized ads;
- is not mounted for Pro or while entitlement is loading.

`AdBanner.web.tsx` never imports/initializes the native SDK, so static web export remains functional.

Before production:
1. Create platform AdMob apps/units and use environment-separated production identifiers only in release builds; retain test IDs in development.
2. Configure the Google UMP message in AdMob for every served region and add an in-app privacy-options entry when required by the final UMP status.
3. Build and test on physical iOS/Android devices. Confirm consent form presentation, cold-start entitlement ordering, zero requests for cached Pro, adaptive sizing, network behavior, and SDK privacy manifests. These native/device flows cannot be verified on Linux and still require Xcode or EAS.
4. Do not add ATT unless the final setup actually performs cross-app tracking; if that changes, update permission copy, consent UX, policy, and store privacy labels first.

## Environment
```bash
EXPO_PUBLIC_PRO_PRODUCT_ID=com.yourcompany.loanwell.pro.lifetime
```
Do not commit credentials. App/product/ad unit IDs are identifiers, but production and development configuration must remain separate.

## Native verification commands
```bash
npx expo config --type public --json
npx expo-modules-autolinking search --platform ios
npx expo-modules-autolinking search --platform android
npx expo prebuild --clean   # run only in a disposable/clean branch or CI
```
The first three are safe Linux discovery checks. Prebuild changes the repository and native compilation still needs the platform toolchain.

## Costs
App logic, local storage, PDF generation, and static legal/support hosting need no runtime backend. Apple Developer membership and provider/store revenue terms still apply. There is no database, account system, analytics, or subscription SaaS in this version.
