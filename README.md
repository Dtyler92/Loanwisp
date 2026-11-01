# LoanWisp

A local-only mortgage and installment-loan calculator for iPhone, Android, and installable web/PWA, built with Expo, React Native, and TypeScript.

## First-version features
- Exactly two tabs: Mortgage and Loans.
- Mortgage presets for 10, 15, 20, and 30 years plus a custom whole-month term.
- Loan terms editable in months or years; switching units preserves the duration and only exact whole-month results are calculated.
- Progressive advanced inputs, named local scenarios, open/edit/duplicate flows, monthly/yearly amortization, text sharing, and PDF reports containing the complete monthly schedule.
- Integer-cent calculation engine, explicit field/date errors, final partial payments, and reduce-motion-aware modal transitions.
- Launch monetization is disabled by default: all features are free and no ads are requested. The AdMob/StoreKit architecture remains behind `EXPO_PUBLIC_MONETIZATION_ENABLED=true` for a later owner-approved advertising/Pro phase.
- The PWA provides an install manifest, offline app-shell caching, and browser print/save-as-PDF. Android uses the stable package `com.dtyler.loanwisp` and the same local feature set.

## Run
```bash
npm install
npm start
npm run web
npm run android
```

Expo Go cannot exercise custom StoreKit or AdMob native modules; use a development build when testing future monetization. PWA service workers run only in production exports served over HTTPS or localhost.

## Verify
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

The pure engine lives in `src/engine/loan.ts`. The Linux web export validates the cross-platform bundle, but Linux cannot compile Swift, run StoreKit, generate an iOS native project with CocoaPods, or verify UMP/AdMob on a device. Complete the native checks in `CONFIGURATION.md` before release.
