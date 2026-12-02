# Production configuration

This checkout is development-safe. Launch monetization defaults off, all features remain free, and no ads are requested. StoreKit/AdMob remain implemented behind an explicit future build-time opt-in. No live identifiers are committed.

## Free launch phase, PWA, and Android
- Leave `EXPO_PUBLIC_MONETIZATION_ENABLED` unset or set to `false` for launch. The app unlocks all local features, hides purchase/restore/manage UI, skips StoreKit reconciliation, and never makes an ad request.
- The production web export includes `manifest.webmanifest`, 192/512 icons, and a same-origin service worker. Serve it over HTTPS (localhost is allowed for development) for installation and offline app-shell behavior.
- Android package identity is `com.dtyler.loanwisp`. Version code starts at 1 and must increase for every uploaded Play artifact. Android and PWA are free during launch; future Android paid digital features require a compliant Google Play Billing implementation before monetization is enabled there.

## StoreKit / iOS
1. The owner-approved stable bundle identifier is `com.dtyler.loanwisp`.
2. Create one App Store Connect **auto-renewable subscription** in an annual subscription group with product ID `com.dtyler.loanwisp.pro.annual`. The commercial target is US **$2.99/year**, but the app must render only StoreKit's localized `displayPrice` followed by `/ year`; the target is never a UI price fallback.
3. Configure a one-year subscription period, localization, availability, pricing, review screenshot, and required subscription metadata in App Store Connect. Creating those records remains an explicitly approved production action and is not performed by this repository change.
4. `modules/loanwisp-storekit` is an npm-wired local Expo module. Its typed payload includes signed ordering and effective-expiration metadata. It grants subscribed access only through a verified transaction expiry and grace-period access only through verified renewal info's future grace boundary. It caches only that verified effective boundary for bounded offline use, observes transaction updates, and reconciles on launch, restore, reinstall/current entitlement, foreground, and effective-boundary refresh. No native timer authoritatively revokes or grants access.
5. The app filters events by product ID and removes its listener on cleanup. A missing bridge, wrong product type, unverifiable transaction, missing expiration, expiration, refund, or revocation fails closed.
6. The non-native adapter never grants Pro. A simulated entitlement exists only when both React Native `__DEV__` and `EXPO_PUBLIC_ENABLE_DEV_PRO=true` are present. Never set that flag in a release environment.
7. Device-test new purchase, cancellation, pending/Ask to Buy, renewal, billing retry/grace behavior, expiration, restore, refund/revocation, reinstall, offline-before-expiry, offline-after-expiry, foreground reconciliation, and transaction updates in StoreKit sandbox/TestFlight.

## Subscription links and disclosure
The purchase sheet states that the subscription auto-renews annually until canceled, charges the Apple ID at confirmation, can be canceled or managed in Apple account settings, and supports restoring purchases. It links to Apple's subscription-management page and the configured Terms of Use without adding a primary tab.

Set `EXPO_PUBLIC_PRIVACY_URL`, `EXPO_PUBLIC_TERMS_URL`, and `EXPO_PUBLIC_SUPPORT_URL` to the published HTTPS destinations. Production config evaluation rejects missing, non-HTTPS, and common placeholder values. The production pages are operated by Tourbillion LLC and published at `https://loanwisp.vercel.app/privacy`, `https://loanwisp.vercel.app/terms`, and `https://loanwisp.vercel.app/support`; support uses `Tyler@tourbillionenergy.com`. Keep those links functional in the binary and include required legal/support links in App Store metadata.

## AdMob build profiles and consent
When `EXPO_PUBLIC_MONETIZATION_ENABLED=true`, `app.config.js` and `eas.json` provide separate development and production ad paths:
- development/preview use Google's documented sample app IDs and `TestIds.ADAPTIVE_BANNER`;
- production obtains app IDs and banner unit IDs from its environment;
- evaluating public config with monetization enabled and `EAS_BUILD_PROFILE=production` or `EXPO_PUBLIC_BUILD_PROFILE=production` rejects missing values and common sample/placeholders before build;
- UMP completes before Mobile Ads initialization, and ads are not requested for Pro users or while entitlement is loading;
- Settings conditionally shows **Privacy choices** when UMP reports that privacy options are required.

Required production legal values, plus monetization values only after its future activation (use EAS's `production` environment or equivalent CI secrets; do not put live IDs in source):
```bash
EXPO_PUBLIC_BUILD_PROFILE=production
EXPO_PUBLIC_MONETIZATION_ENABLED=false
EXPO_PUBLIC_PRIVACY_URL=https://loanwisp.vercel.app/privacy
EXPO_PUBLIC_SUPPORT_URL=https://loanwisp.vercel.app/support
EXPO_PUBLIC_TERMS_URL=https://loanwisp.vercel.app/terms
# Future monetized builds only:
EXPO_PUBLIC_MONETIZATION_ENABLED=true
EXPO_PUBLIC_ADMOB_ANDROID_APP_ID=ca-app-pub-<publisher>~<app>
EXPO_PUBLIC_ADMOB_IOS_APP_ID=ca-app-pub-<publisher>~<app>
EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID=ca-app-pub-<publisher>/<unit>
EXPO_PUBLIC_ADMOB_IOS_BANNER_ID=ca-app-pub-<publisher>/<unit>
EXPO_PUBLIC_PRO_PRODUCT_ID=com.dtyler.loanwisp.pro.annual
```

`npm run validate:release` is expected to fail when the three legal URL environment variables are absent. Vercel production config supplies the canonical URLs above. Future monetized builds additionally require the opt-in flag and all four AdMob values.

Configure the Google UMP message in AdMob for every served region. Do not add ATT unless the final setup actually performs cross-app tracking; if that changes, update permission copy, consent UX, policy, and store privacy labels first.

## Privacy manifest and legal/support pages
`modules/loanwisp-storekit/ios/PrivacyInfo.xcprivacy` declares the module's own `UserDefaults` access with Apple's `CA92.1` required reason. The podspec places it in the `LoanWispStoreKitPrivacy` resource bundle. On macOS after prebuild/pod install:
1. inspect the Pods project and built `.app` for `PrivacyInfo.xcprivacy`;
2. use Xcode's privacy report/archive validation to ensure the manifest is discovered and merged;
3. reconcile it with every dependency privacy manifest and the final App Privacy answers.

`public/privacy.html`, `public/terms.html`, and `public/support.html` are the source for the clean production routes `/privacy`, `/terms`, and `/support`. They identify Tourbillion LLC as operator, use `Tyler@tourbillionenergy.com` as the monitored contact, and state Pennsylvania, USA as the governing jurisdiction. Reconcile these pages with shipped SDK behavior and store disclosures before every release.

## Verification commands
```bash
npm test
npm run typecheck
npm run lint
npx expo-doctor
npm run build:web
npx expo config --type public --json
npx expo-modules-autolinking search --platform ios
npx expo-modules-autolinking search --platform android
git diff --check
```

Linux can verify JavaScript, static web export, public Expo configuration, and autolinking discovery. It cannot compile Swift, run CocoaPods/Xcode archive privacy validation, exercise StoreKit subscription lifecycle/UMP/AdMob on a physical device, or verify App Store behavior. Complete those Xcode/device checks before release.

## Costs
App logic, local storage, PDF generation, and static legal/support hosting need no runtime backend. Apple Developer membership and provider/store revenue terms still apply. There is no database, account system, analytics, or separate subscription backend in this version.
