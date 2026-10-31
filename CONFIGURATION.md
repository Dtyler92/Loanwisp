# Production configuration

This repository is development-safe: placeholder identifiers/URLs, a StoreKit development fallback, and Google's iOS test banner ID only. Do not submit it unchanged.

## Apple / iOS remaining steps
1. Replace `com.example.loanwell` in `app.json` with the stable App Store bundle identifier.
2. In App Store Connect, create one **non-consumable** product. Replace `EXPO_PUBLIC_PRO_PRODUCT_ID` (or the adapter default) with its exact product ID. Set the US target tier near **$5.99** and add all localizations. The app must continue rendering StoreKit `displayPrice`, never a hard-coded production price.
3. Add the local Expo module under `modules/loanwell-storekit` to an iOS development build (`npx expo prebuild --platform ios` / EAS on macOS or cloud). Confirm autolinking, then compile with Xcode. This Linux checkout cannot compile or validate Swift, StoreKit signing, or the generated native project.
4. Test with StoreKit Configuration, then App Store sandbox/TestFlight: purchase success, user cancellation, Ask to Buy/pending, Restore, refund/revocation, reinstall, device offline after a verified purchase, and later online reconciliation. Verify a revoked/refunded transaction removes Pro.
5. Add App Store screenshots, support/privacy URLs, age rating, App Privacy answers (purchase history and advertising SDK behavior as actually shipped), review notes, and the non-consumable to the app version.
6. Replace `https://example.com/privacy` and `/support` in the UI/docs with public static HTTPS pages. The included `public/` files can be hosted free.
7. Validate VoiceOver, Dynamic Type through accessibility sizes, dark mode, keyboard, PDF sharing, and purchase/restore on physical iPhones.
8. Generate and review the iOS PrivacyInfo manifest required by the exact final SDK versions. No ATT prompt is needed for the current non-tracking/test-ad implementation.

## AdMob remaining steps
1. Create an AdMob app and iOS banner unit; replace only after test acceptance. Keep Google's test ID in debug/development builds.
2. Install and configure a compatible native AdMob package in the development build, add its app ID to native configuration, and implement the `AdsAdapter` without expanding its API to accept financial inputs.
3. Integrate a consent management platform appropriate to served regions before the first ad request. Default to privacy-safe/non-personalized behavior when consent is unresolved.
4. Do not request ads when `isPro` is true. Verify no request is made during entitlement loading if a cached Pro entitlement exists.
5. Do not add ATT unless future ad settings actually perform cross-app tracking. If that changes, update consent UX, privacy policy, App Privacy labels, and permission copy before requesting tracking permission.
6. Confirm adaptive sizing and separation from inputs, actions, results, and bottom navigation on supported iPhone sizes.

## Environment
```bash
EXPO_PUBLIC_PRO_PRODUCT_ID=com.yourcompany.loanwell.pro.lifetime
```
Do not commit production credentials. Product and ad unit IDs are identifiers, but keep environment separation explicit.

## Costs / recurring fees
- App logic, local storage, on-device PDF generation, and static privacy/support hosting can run with **no recurring service fee**.
- Required commercial accounts may charge fees under their current terms: Apple Developer Program membership and any AdMob/account-related obligations. Apple and Google also retain their applicable store/ad revenue shares.
- There is no backend, database, analytics, subscription SaaS, or other recurring runtime dependency in this version.
